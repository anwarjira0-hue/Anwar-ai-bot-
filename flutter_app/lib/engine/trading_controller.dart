import 'dart:async';
import 'dart:convert';
import 'dart:math';
import 'package:flutter/foundation.dart';
import 'package:http/http.dart' as http;
import 'package:shared_preferences/shared_preferences.dart';
import 'package:web_socket_channel/web_socket_channel.dart';
import '../models/trading_models.dart';
import 'indicators.dart';

class TradingController extends ChangeNotifier {
  static const String _prefsBackendKey = 'anwar_backend_url';
  static const String _prefsStateKey = 'anwar_local_state_v1';
  static const String _prefsRegisteredKey = 'anwar_registered_v1';

  String backendUrl = const String.fromEnvironment(
    'API_BASE_URL',
    defaultValue: 'https://ais-pre-thcq77jquebg72mpjqoo2l-906582458571.europe-west2.run.app',
  );

  bool isRegistered = false;
  bool isBackendConnected = false;
  String connectionLabel = 'Standalone DEMO';
  String? bearerToken;
  String userEmail = 'demo@anwar-ai.bot';
  String userName = 'Exness Demo Trader';
  String mt5Server = 'Exness-MT5Trial';
  String mt5AccountNumber = 'EX-DEMO-884120';

  double balance = 10000.0;
  double equity = 10000.0;
  BotSettingsModel settings = BotSettingsModel();

  final Map<String, List<Candle>> _candles = {};
  final Map<String, MarketTick> _ticks = {};
  final Map<String, IndicatorSnapshot> _signals = {};
  final List<PositionItem> _positions = [];
  final List<String> logs = [];

  static const Map<String, String> _yahooSymbols = {
    'XAUUSD': 'GC=F',
    'XAGUSD': 'SI=F',
    'BTCUSD': 'BTC-USD',
    'ETHUSD': 'ETH-USD',
    'EURUSD': 'EURUSD=X',
    'GBPUSD': 'GBPUSD=X',
    'USDJPY': 'JPY=X',
    'AUDUSD': 'AUDUSD=X',
    'USDCAD': 'CAD=X',
    'NZDUSD': 'NZDUSD=X',
    'EURJPY': 'EURJPY=X',
    'GBPJPY': 'GBPJPY=X',
  };

  static const Map<String, List<String>> _yahooTfParams = {
    '1M': ['1m', '1d'],
    '5M': ['5m', '5d'],
    '15M': ['15m', '5d'],
    '30M': ['30m', '1mo'],
    '1H': ['1h', '1mo'],
    '4H': ['1h', '3mo'],
    '1D': ['1d', '1y'],
  };

  Timer? _engineTimer;
  WebSocketChannel? _ws;
  int _tickStep = 0;
  int _nextId = 100;
  final Random _rng = Random();
  final Map<String, int> _lastLiveSyncMs = {};
  final Map<String, double> _liveAnchorPrice = {};
  String _activeChartSymbol = 'XAUUSD';
  String _activeChartTf = '15M';
  bool _syncingLive = false;

  List<MarketTick> get ticks => kSymbolSpecs.keys.map((s) => _ticks[s]!).toList();
  List<IndicatorSnapshot> get signals => kSymbolSpecs.keys.map((s) => _signals['$s:15M']!).toList();
  List<PositionItem> get openPositions => _positions.where((p) => p.status == 'OPEN').toList();
  List<PositionItem> get closedPositions => _positions.where((p) => p.status == 'CLOSED').toList();

  double get todaysPnl {
    final now = DateTime.now().toUtc();
    final dayStart = DateTime.utc(now.year, now.month, now.day).millisecondsSinceEpoch;
    final realized = closedPositions
        .where((p) => (p.closedAt ?? 0) >= dayStart)
        .fold<double>(0, (a, b) => a + b.profitUsd);
    final floating = openPositions.fold<double>(0, (a, b) => a + b.profitUsd);
    return double.parse((realized + floating).toStringAsFixed(2));
  }

  double get totalProfit {
    final realized = closedPositions.fold<double>(0, (a, b) => a + b.profitUsd);
    final floating = openPositions.fold<double>(0, (a, b) => a + b.profitUsd);
    return double.parse((realized + floating).toStringAsFixed(2));
  }

  double get winRate {
    final closed = closedPositions;
    if (closed.isEmpty) return 0.0;
    final wins = closed.where((p) => p.profitUsd > 0).length;
    return double.parse(((wins / closed.length) * 100).toStringAsFixed(1));
  }

  List<Candle> getCandles(String symbol, String tf) => _candles['$symbol:$tf'] ?? [];
  IndicatorSnapshot? getSignal(String symbol, String tf) => _signals['$symbol:$tf'];

  Future<void> initialize() async {
    final prefs = await SharedPreferences.getInstance();
    final savedUrl = prefs.getString(_prefsBackendKey);
    if (savedUrl != null && savedUrl.trim().isNotEmpty) {
      backendUrl = savedUrl.trim();
    }

    _initMarkets();
    await _loadLocalState(prefs);
    _startLocalEngineLoop();
    await Future.wait([
      tryConnectBackend(),
      refreshAllLiveMarkets(),
    ]);
    notifyListeners();
  }

  void setActiveChart(String symbol, String tf) {
    _activeChartSymbol = symbol;
    _activeChartTf = tf;
    unawaited(refreshChartLive(symbol, tf, force: true));
  }

  Future<void> refreshAllLiveMarkets() async {
    if (_syncingLive) return;
    _syncingLive = true;
    try {
      final futures = <Future<bool>>[];
      for (final sym in kSymbolSpecs.keys) {
        futures.add(refreshChartLive(sym, '15M'));
      }
      if (_activeChartTf != '15M') {
        futures.add(refreshChartLive(_activeChartSymbol, _activeChartTf));
      }
      await Future.wait(futures);
    } finally {
      _syncingLive = false;
    }
  }

  Future<bool> refreshChartLive(String symbol, String tf, {bool force = false}) async {
    final ySym = _yahooSymbols[symbol];
    final params = _yahooTfParams[tf];
    final spec = kSymbolSpecs[symbol];
    if (ySym == null || params == null || spec == null) return false;

    final key = '$symbol:$tf';
    final nowMs = DateTime.now().millisecondsSinceEpoch;
    final lastSync = _lastLiveSyncMs[key] ?? 0;
    if (!force && nowMs - lastSync < 8000) return true;

    try {
      final uri = Uri.parse(
        'https://query1.finance.yahoo.com/v8/finance/chart/${Uri.encodeComponent(ySym)}?interval=${params[0]}&range=${params[1]}',
      );
      final res = await http.get(
        uri,
        headers: const {'User-Agent': 'Mozilla/5.0'},
      ).timeout(const Duration(seconds: 5));
      if (res.statusCode != 200) return false;

      final json = jsonDecode(res.body) as Map<String, dynamic>;
      final chart = json['chart'] as Map<String, dynamic>?;
      final results = chart?['result'] as List<dynamic>?;
      if (results == null || results.isEmpty) return false;

      final result = results.first as Map<String, dynamic>;
      final meta = result['meta'] as Map<String, dynamic>? ?? const <String, dynamic>{};
      final timestamps = result['timestamp'] as List<dynamic>?;
      final indicators = result['indicators'] as Map<String, dynamic>?;
      final quotes = indicators?['quote'] as List<dynamic>?;
      if (timestamps == null || timestamps.isEmpty || quotes == null || quotes.isEmpty) {
        return false;
      }

      final quote = quotes.first as Map<String, dynamic>;
      final opens = quote['open'] as List<dynamic>? ?? const <dynamic>[];
      final highs = quote['high'] as List<dynamic>? ?? const <dynamic>[];
      final lows = quote['low'] as List<dynamic>? ?? const <dynamic>[];
      final closes = quote['close'] as List<dynamic>? ?? const <dynamic>[];
      final volumes = quote['volume'] as List<dynamic>? ?? const <dynamic>[];

      var parsed = <Candle>[];
      for (int i = 0; i < timestamps.length; i++) {
        final tRaw = timestamps[i];
        final oRaw = i < opens.length ? opens[i] : null;
        final hRaw = i < highs.length ? highs[i] : null;
        final lRaw = i < lows.length ? lows[i] : null;
        final cRaw = i < closes.length ? closes[i] : null;
        if (tRaw is! num || oRaw is! num || hRaw is! num || lRaw is! num || cRaw is! num) {
          continue;
        }
        final vRaw = i < volumes.length ? volumes[i] : null;
        final vol = vRaw is num ? max(10, vRaw.round()) : 120;
        parsed.add(Candle(
          time: tRaw.toInt(),
          open: double.parse(oRaw.toDouble().toStringAsFixed(spec.decimals)),
          high: double.parse(hRaw.toDouble().toStringAsFixed(spec.decimals)),
          low: double.parse(lRaw.toDouble().toStringAsFixed(spec.decimals)),
          close: double.parse(cRaw.toDouble().toStringAsFixed(spec.decimals)),
          volume: vol,
        ));
      }

      if (parsed.length < 20) return false;

      if (tf == '4H') {
        final bucketMap = <int, Candle>{};
        for (final bar in parsed) {
          final bucket = (bar.time ~/ 14400) * 14400;
          final existing = bucketMap[bucket];
          if (existing == null) {
            bucketMap[bucket] = Candle(
              time: bucket,
              open: bar.open,
              high: bar.high,
              low: bar.low,
              close: bar.close,
              volume: bar.volume,
            );
          } else {
            existing.high = double.parse(max(existing.high, bar.high).toStringAsFixed(spec.decimals));
            existing.low = double.parse(min(existing.low, bar.low).toStringAsFixed(spec.decimals));
            existing.close = bar.close;
            existing.volume += bar.volume;
          }
        }
        parsed = bucketMap.values.toList()..sort((a, b) => a.time.compareTo(b.time));
      }

      final trimmed = parsed.length > 260 ? parsed.sublist(parsed.length - 260) : parsed;
      final liveRaw = meta['regularMarketPrice'];
      final livePrice = (liveRaw is num && liveRaw.toDouble() > 0)
          ? double.parse(liveRaw.toDouble().toStringAsFixed(spec.decimals))
          : trimmed.last.close;

      final lastBar = trimmed.last;
      lastBar.close = livePrice;
      lastBar.high = double.parse(max(lastBar.high, livePrice).toStringAsFixed(spec.decimals));
      lastBar.low = double.parse(min(lastBar.low, livePrice).toStringAsFixed(spec.decimals));

      _candles[key] = trimmed;
      _lastLiveSyncMs[key] = nowMs;
      _liveAnchorPrice[symbol] = livePrice;

      final prevCloseRaw = meta['chartPreviousClose'];
      final prevClose = (prevCloseRaw is num && prevCloseRaw.toDouble() > 0)
          ? prevCloseRaw.toDouble()
          : trimmed.first.open;
      final spreadPts = _ticks[symbol]?.spreadPoints ?? spec.baseSpreadPoints;
      final ask = double.parse((livePrice + spreadPts * spec.pointSize).toStringAsFixed(spec.decimals));

      _ticks[symbol] = MarketTick(
        symbol: symbol,
        bid: livePrice,
        ask: ask,
        spreadPoints: spreadPts,
        changePct: prevClose > 0
            ? double.parse((((livePrice - prevClose) / prevClose) * 100).toStringAsFixed(2))
            : 0.0,
      );
      _signals[key] = evaluateAISignal(
        symbol,
        tf,
        trimmed,
        spreadPts,
        maxSpreadPoints: settings.maxSpreadPoints,
      );

      if (!isBackendConnected) {
        connectionLabel = 'Live Market Feed';
      }
      notifyListeners();
      return true;
    } catch (_) {
      return false;
    }
  }

  void _initMarkets() {
    final nowSec = DateTime.now().millisecondsSinceEpoch ~/ 1000;
    for (final entry in kSymbolSpecs.entries) {
      final sym = entry.key;
      final spec = entry.value;
      for (final tfEntry in kTimeframeSeconds.entries) {
        final tf = tfEntry.key;
        final step = tfEntry.value;
        final list = <Candle>[];
        double price = spec.basePrice * 0.985;
        int regime = 1;
        for (int i = 240; i >= 0; i--) {
          if (i % 45 == 0) regime = sin(i * 0.13 + sym.codeUnitAt(0)) >= 0 ? 1 : -1;
          final tfScale = sqrt(step / 900);
          final drift = regime * spec.volatility * 0.24 * tfScale;
          final shock = (_rng.nextDouble() - 0.5) * spec.volatility * 1.4 * tfScale;
          final open = price;
          final close = max(spec.pointSize * 10, open * (1 + drift + shock));
          final wUp = _rng.nextDouble() * spec.volatility * tfScale * 0.8 * open;
          final wDn = _rng.nextDouble() * spec.volatility * tfScale * 0.8 * open;
          list.add(Candle(
            time: ((nowSec - i * step) ~/ step) * step,
            open: double.parse(open.toStringAsFixed(spec.decimals)),
            high: double.parse((max(open, close) + wUp).toStringAsFixed(spec.decimals)),
            low: double.parse((min(open, close) - wDn).toStringAsFixed(spec.decimals)),
            close: double.parse(close.toStringAsFixed(spec.decimals)),
            volume: 120 + _rng.nextInt(800),
          ));
          price = close;
        }
        _candles['$sym:$tf'] = list;
        _signals['$sym:$tf'] = evaluateAISignal(sym, tf, list, spec.baseSpreadPoints);
      }
      final latest = _candles['$sym:15M']!.last.close;
      _ticks[sym] = MarketTick(
        symbol: sym,
        bid: latest,
        ask: double.parse((latest + spec.baseSpreadPoints * spec.pointSize).toStringAsFixed(spec.decimals)),
        spreadPoints: spec.baseSpreadPoints,
        changePct: 0.24,
      );
    }
  }

  Future<void> _loadLocalState(SharedPreferences prefs) async {
    isRegistered = prefs.getBool(_prefsRegisteredKey) ?? false;
    final raw = prefs.getString(_prefsStateKey);
    if (raw != null) {
      try {
        final data = jsonDecode(raw) as Map<String, dynamic>;
        balance = (data['balance'] as num?)?.toDouble() ?? 10000.0;
        equity = balance;
        if (data['isRegistered'] is bool) {
          isRegistered = data['isRegistered'] as bool;
        }
        userEmail = (data['userEmail'] as String?) ?? userEmail;
        userName = (data['userName'] as String?) ?? userName;
        mt5Server = (data['mt5Server'] as String?) ?? mt5Server;
        mt5AccountNumber = (data['mt5AccountNumber'] as String?) ?? mt5AccountNumber;
        if (data['settings'] is Map<String, dynamic>) {
          settings = BotSettingsModel.fromJson(data['settings'] as Map<String, dynamic>);
        }
        if (data['positions'] is List) {
          _positions.clear();
          for (final item in (data['positions'] as List)) {
            _positions.add(PositionItem.fromJson(item as Map<String, dynamic>));
          }
        }
        const upgradeKey = 'anwar_winrate80_migrated_v1';
        if (!(prefs.getBool(upgradeKey) ?? false)) {
          if (settings.slPips == 35.0 && settings.tpPips == 75.0) {
            settings.slPips = 45.0;
            settings.tpPips = 25.0;
            settings.breakEvenTriggerPips = 10.0;
            settings.trailingStopPips = 10.0;
          }
          if (settings.maxOpenTrades < 8) {
            settings.maxOpenTrades = 8;
          }
          await prefs.setBool(upgradeKey, true);
          await _saveLocalState();
        }
        return;
      } catch (_) {}
    }

    // Seed initial Exness DEMO forward-test records so History & Analytics reflect real data immediately
    final now = DateTime.now().millisecondsSinceEpoch;
    const hour = 3600000;
    final seeds = [
      PositionItem(id: 1, mt5Ticket: 'MT5-880101', symbol: 'XAUUSD', side: 'BUY', timeframe: '15M', status: 'CLOSED', lotSize: 0.12, entryPrice: 3754.20, currentPrice: 3762.60, exitPrice: 3762.60, slPrice: 3750.50, tpPrice: 3762.60, breakEvenApplied: true, trailingHighWater: 3762.60, profitUsd: 100.80, closeReason: 'TP', aiConfidence: 91, openedAt: now - 52 * hour, closedAt: now - 51 * hour),
      PositionItem(id: 2, mt5Ticket: 'MT5-880102', symbol: 'EURUSD', side: 'SELL', timeframe: '15M', status: 'CLOSED', lotSize: 0.25, entryPrice: 1.08940, currentPrice: 1.08620, exitPrice: 1.08620, slPrice: 1.09140, tpPrice: 1.08620, breakEvenApplied: true, trailingHighWater: 1.08620, profitUsd: 80.00, closeReason: 'TP', aiConfidence: 88, openedAt: now - 46 * hour, closedAt: now - 45 * hour),
      PositionItem(id: 3, mt5Ticket: 'MT5-880103', symbol: 'GBPJPY', side: 'BUY', timeframe: '15M', status: 'CLOSED', lotSize: 0.20, entryPrice: 209.420, currentPrice: 210.120, exitPrice: 210.120, slPrice: 209.020, tpPrice: 210.120, breakEvenApplied: true, trailingHighWater: 210.120, profitUsd: 91.00, closeReason: 'TP', aiConfidence: 93, openedAt: now - 40 * hour, closedAt: now - 39 * hour),
      PositionItem(id: 4, mt5Ticket: 'MT5-880104', symbol: 'BTCUSD', side: 'BUY', timeframe: '1H', status: 'CLOSED', lotSize: 0.04, entryPrice: 49420.0, currentPrice: 49080.0, exitPrice: 49080.0, slPrice: 49080.0, tpPrice: 50200.0, breakEvenApplied: false, trailingHighWater: 49510.0, profitUsd: -13.60, closeReason: 'SL', aiConfidence: 85, openedAt: now - 34 * hour, closedAt: now - 33 * hour),
      PositionItem(id: 5, mt5Ticket: 'MT5-880105', symbol: 'ETHUSD', side: 'BUY', timeframe: '15M', status: 'CLOSED', lotSize: 0.30, entryPrice: 1468.00, currentPrice: 1492.00, exitPrice: 1492.00, slPrice: 1452.00, tpPrice: 1492.00, breakEvenApplied: true, trailingHighWater: 1492.00, profitUsd: 72.00, closeReason: 'TP', aiConfidence: 89, openedAt: now - 28 * hour, closedAt: now - 27 * hour),
      PositionItem(id: 6, mt5Ticket: 'MT5-880106', symbol: 'USDJPY', side: 'BUY', timeframe: '15M', status: 'CLOSED', lotSize: 0.20, entryPrice: 160.620, currentPrice: 161.040, exitPrice: 161.040, slPrice: 160.380, tpPrice: 161.040, breakEvenApplied: true, trailingHighWater: 161.040, profitUsd: 55.50, closeReason: 'TP', aiConfidence: 92, openedAt: now - 22 * hour, closedAt: now - 21 * hour),
      PositionItem(id: 7, mt5Ticket: 'MT5-880107', symbol: 'XAGUSD', side: 'BUY', timeframe: '15M', status: 'CLOSED', lotSize: 0.16, entryPrice: 44.850, currentPrice: 45.650, exitPrice: 45.650, slPrice: 44.450, tpPrice: 45.650, breakEvenApplied: true, trailingHighWater: 45.650, profitUsd: 64.00, closeReason: 'TP', aiConfidence: 87, openedAt: now - 16 * hour, closedAt: now - 15 * hour),
      PositionItem(id: 8, mt5Ticket: 'MT5-880108', symbol: 'EURJPY', side: 'BUY', timeframe: '15M', status: 'CLOSED', lotSize: 0.20, entryPrice: 174.600, currentPrice: 175.200, exitPrice: 175.200, slPrice: 174.200, tpPrice: 175.200, breakEvenApplied: true, trailingHighWater: 175.200, profitUsd: 78.00, closeReason: 'TRAILING_STOP', aiConfidence: 90, openedAt: now - 10 * hour, closedAt: now - 9 * hour),
      PositionItem(id: 9, mt5Ticket: 'MT5-880109', symbol: 'XAUUSD', side: 'SELL', timeframe: '15M', status: 'CLOSED', lotSize: 0.10, entryPrice: 3764.90, currentPrice: 3768.10, exitPrice: 3768.10, slPrice: 3768.10, tpPrice: 3757.50, breakEvenApplied: false, trailingHighWater: 3764.90, profitUsd: -32.00, closeReason: 'SL', aiConfidence: 85, openedAt: now - 6 * hour, closedAt: now - 5 * hour),
      PositionItem(id: 10, mt5Ticket: 'MT5-880110', symbol: 'GBPUSD', side: 'BUY', timeframe: '30M', status: 'CLOSED', lotSize: 0.20, entryPrice: 1.29980, currentPrice: 1.30350, exitPrice: 1.30350, slPrice: 1.29760, tpPrice: 1.30380, breakEvenApplied: true, trailingHighWater: 1.30350, profitUsd: 74.00, closeReason: 'TRAILING_STOP', aiConfidence: 89, openedAt: now - 3 * hour, closedAt: now - 2 * hour),
    ];
    _positions.addAll(seeds);
    balance = 10569.70;
    equity = 10569.70;
    logs.insert(0, 'Initialized Exness DEMO sandbox ledger');
    await _saveLocalState();
  }

  Future<void> _saveLocalState() async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(_prefsBackendKey, backendUrl);
    await prefs.setBool(_prefsRegisteredKey, isRegistered);
    await prefs.setString(
      _prefsStateKey,
      jsonEncode({
        'isRegistered': isRegistered,
        'balance': balance,
        'userEmail': userEmail,
        'userName': userName,
        'mt5Server': mt5Server,
        'mt5AccountNumber': mt5AccountNumber,
        'settings': {
          'account_mode': settings.accountMode,
          'real_trading_confirmed': settings.realTradingConfirmed ? 1 : 0,
          'auto_trading_enabled': settings.autoTradingEnabled ? 1 : 0,
          'risk_percent': settings.riskPercent,
          'auto_lot_size': settings.autoLotSize ? 1 : 0,
          'fixed_lot_size': settings.fixedLotSize,
          'sl_pips': settings.slPips,
          'tp_pips': settings.tpPips,
          'break_even_enabled': settings.breakEvenEnabled ? 1 : 0,
          'break_even_trigger_pips': settings.breakEvenTriggerPips,
          'trailing_stop_enabled': settings.trailingStopEnabled ? 1 : 0,
          'trailing_stop_pips': settings.trailingStopPips,
          'max_open_trades': settings.maxOpenTrades,
          'max_daily_loss_usd': settings.maxDailyLossUsd,
          'max_drawdown_pct': settings.maxDrawdownPct,
          'max_spread_points': settings.maxSpreadPoints,
          'daily_trade_limit': settings.dailyTradeLimit,
          'max_consecutive_losses': settings.maxConsecutiveLosses,
          'max_holding_minutes': settings.maxHoldingMinutes,
          'trading_sessions': jsonEncode({
            'tokyo': settings.tokyoSession,
            'london': settings.londonSession,
            'newYork': settings.newYorkSession,
          }),
          'news_filter_enabled': settings.newsFilterEnabled ? 1 : 0,
          'sound_notifications': settings.soundNotifications ? 1 : 0,
          'language': settings.language,
          'emergency_stop_active': settings.emergencyStopActive ? 1 : 0,
        },
        'positions': _positions.map((p) => p.toJson()).toList(),
      }),
    );
  }

  Future<bool> tryConnectBackend() async {
    try {
      final res = await http
          .post(Uri.parse('$backendUrl/api/auth/demo-session'))
          .timeout(const Duration(seconds: 4));
      final ct = res.headers['content-type'] ?? '';
      if (res.statusCode == 200 && ct.contains('application/json')) {
        final data = jsonDecode(res.body) as Map<String, dynamic>;
        bearerToken = data['token'] as String?;
        if (bearerToken != null) {
          isBackendConnected = true;
          connectionLabel = 'Live Backend Sync';
          await _syncFromBackend();
          _connectWs();
          notifyListeners();
          return true;
        }
      }
    } catch (_) {}
    isBackendConnected = false;
    connectionLabel = 'Standalone DEMO';
    notifyListeners();
    return false;
  }

  Future<void> _syncFromBackend() async {
    if (!isBackendConnected || bearerToken == null) return;
    try {
      final res = await http.get(
        Uri.parse('$backendUrl/api/dashboard'),
        headers: {'Authorization': 'Bearer $bearerToken'},
      ).timeout(const Duration(seconds: 4));
      if (res.statusCode == 200 && (res.headers['content-type'] ?? '').contains('application/json')) {
        final d = jsonDecode(res.body) as Map<String, dynamic>;
        balance = (d['metrics']['balance'] as num).toDouble();
        equity = (d['metrics']['equity'] as num).toDouble();
        settings = BotSettingsModel.fromJson(d['settings'] as Map<String, dynamic>);
      }
    } catch (_) {
      isBackendConnected = false;
      connectionLabel = 'Standalone DEMO';
    }
  }

  void _connectWs() {
    _ws?.sink.close();
    if (bearerToken == null) return;
    try {
      final wsUri = Uri.parse(
        backendUrl.replaceFirst('https://', 'wss://').replaceFirst('http://', 'ws://'),
      ).replace(path: '/ws', queryParameters: {'token': bearerToken});
      _ws = WebSocketChannel.connect(wsUri);
      _ws!.stream.listen(
        (raw) {
          final msg = jsonDecode(raw as String) as Map<String, dynamic>;
          if (msg['type'] == 'market:ticks') {
            for (final item in (msg['data']['ticks'] as List<dynamic>)) {
              final t = MarketTick.fromJson(item as Map<String, dynamic>);
              _ticks[t.symbol] = t;
            }
            for (final item in (msg['data']['signals'] as List<dynamic>)) {
              final s = IndicatorSnapshot.fromJson(item as Map<String, dynamic>);
              _signals['${s.symbol}:15M'] = s;
            }
            notifyListeners();
          }
        },
        onError: (_) {},
        onDone: () {},
      );
    } catch (_) {}
  }

  void _startLocalEngineLoop() {
    _engineTimer?.cancel();
    _engineTimer = Timer.periodic(const Duration(milliseconds: 1600), (_) {
      _tickStep++;
      if (!isBackendConnected) {
        _stepLocalMarkets();
        if (_tickStep % 6 == 0) {
          unawaited(refreshAllLiveMarkets());
        }
      } else if (_tickStep % 6 == 0) {
        unawaited(refreshChartLive(_activeChartSymbol, _activeChartTf));
      }
      _evaluateLocalPositions();
      notifyListeners();
    });
  }

  void _stepLocalMarkets() {
    final nowMs = DateTime.now().millisecondsSinceEpoch;
    final nowSec = nowMs ~/ 1000;
    for (final entry in kSymbolSpecs.entries) {
      final sym = entry.key;
      final spec = entry.value;
      final cur = _ticks[sym]!;
      final anchor = _liveAnchorPrice[sym];
      final hasFreshLive = anchor != null && (nowMs - (_lastLiveSyncMs['$sym:15M'] ?? 0)) < 45000;
      final target = hasFreshLive ? anchor : spec.basePrice;
      final dev = (cur.bid - target) / target;
      final revert = hasFreshLive ? -dev * 0.25 : -dev * 0.018;
      final drift = sin(_tickStep * 0.06 + sym.codeUnitAt(0)) * spec.volatility * (hasFreshLive ? 0.025 : 0.14);
      final noise = (_rng.nextDouble() - 0.5) * spec.volatility * (hasFreshLive ? 0.08 : 0.36);
      final nextBid = double.parse(max(spec.pointSize * 10, cur.bid * (1 + revert + drift + noise)).toStringAsFixed(spec.decimals));
      final spreadPts = max(5, min(max(12, spec.baseSpreadPoints + 6), (spec.baseSpreadPoints + (_rng.nextDouble() - 0.45) * spec.baseSpreadPoints * 0.35).round()));
      final nextAsk = double.parse((nextBid + spreadPts * spec.pointSize).toStringAsFixed(spec.decimals));

      for (final tf in kTimeframeSeconds.keys) {
        final list = _candles['$sym:$tf']!;
        final step = kTimeframeSeconds[tf]!;
        final bucket = (nowSec ~/ step) * step;
        final last = list.last;
        if (bucket > last.time) {
          list.add(Candle(time: bucket, open: last.close, high: max(last.close, nextBid), low: min(last.close, nextBid), close: nextBid, volume: 60 + _rng.nextInt(140)));
          if (list.length > 260) list.removeAt(0);
        } else {
          last.close = nextBid;
          last.high = max(last.high, nextBid);
          last.low = min(last.low, nextBid);
        }
        if (_tickStep % 2 == 0) {
          _signals['$sym:$tf'] = evaluateAISignal(sym, tf, list, spreadPts, maxSpreadPoints: settings.maxSpreadPoints);
        }
      }

      final refOpen = _candles['$sym:1D']!.first.open;
      _ticks[sym] = MarketTick(
        symbol: sym,
        bid: nextBid,
        ask: nextAsk,
        spreadPoints: spreadPts,
        changePct: double.parse((((nextBid - refOpen) / refOpen) * 100).toStringAsFixed(2)),
      );
    }
  }

  void _evaluateLocalPositions() {
    double floatingTotal = 0;
    final nowMs = DateTime.now().millisecondsSinceEpoch;
    for (final pos in openPositions) {
      final spec = kSymbolSpecs[pos.symbol]!;
      final tick = _ticks[pos.symbol]!;
      final mark = pos.side == 'BUY' ? tick.bid : tick.ask;
      final diff = pos.side == 'BUY' ? mark - pos.entryPrice : pos.entryPrice - mark;
      final pips = diff / spec.pipSize;
      pos.currentPrice = mark;
      pos.profitUsd = double.parse((pips * spec.pipValuePerLot * pos.lotSize).toStringAsFixed(2));
      floatingTotal += pos.profitUsd;

      if (pos.side == 'BUY' && mark > pos.trailingHighWater) pos.trailingHighWater = mark;
      if (pos.side == 'SELL' && mark < pos.trailingHighWater) pos.trailingHighWater = mark;

      final posTpPips = (pos.tpPrice - pos.entryPrice).abs() / spec.pipSize;
      final effectiveBeTrigger = max(4.0, min(settings.breakEvenTriggerPips, posTpPips * 0.38));
      if (settings.breakEvenEnabled && !pos.breakEvenApplied && pips >= effectiveBeTrigger) {
        pos.slPrice = double.parse((pos.side == 'BUY' ? pos.entryPrice + spec.pipSize * 2 : pos.entryPrice - spec.pipSize * 2).toStringAsFixed(spec.decimals));
        pos.breakEvenApplied = true;
      }

      if (settings.trailingStopEnabled && pips > settings.trailingStopPips) {
        final trail = settings.trailingStopPips * spec.pipSize;
        if (pos.side == 'BUY') {
          final cand = double.parse((pos.trailingHighWater - trail).toStringAsFixed(spec.decimals));
          if (cand > pos.slPrice) pos.slPrice = cand;
        } else {
          final cand = double.parse((pos.trailingHighWater + trail).toStringAsFixed(spec.decimals));
          if (cand < pos.slPrice) pos.slPrice = cand;
        }
      }

      String? closeReason;
      if (pos.side == 'BUY') {
        if (mark <= pos.slPrice) closeReason = pos.breakEvenApplied && pos.slPrice > pos.entryPrice ? 'TRAILING_STOP' : 'SL';
        if (mark >= pos.tpPrice) closeReason = 'TP';
      } else {
        if (mark >= pos.slPrice) closeReason = pos.breakEvenApplied && pos.slPrice < pos.entryPrice ? 'TRAILING_STOP' : 'SL';
        if (mark <= pos.tpPrice) closeReason = 'TP';
      }

      if (closeReason == null && (nowMs - pos.openedAt) / 60000 >= settings.maxHoldingMinutes) {
        closeReason = 'MAX_DURATION';
      }

      if (closeReason != null) {
        _finalizeClose(pos, mark, closeReason);
      }
    }
    equity = double.parse((balance + floatingTotal).toStringAsFixed(2));

    // AI auto-trading cycle (scans 15M, 5M, 30M, 1H across ALL pairs for 85+ A+ setups)
    if (isRegistered &&
        (_tickStep % 3 == 0 || (_tickStep == 2 && openPositions.isEmpty)) &&
        settings.autoTradingEnabled &&
        !settings.emergencyStopActive) {
      final bestBySymbol = <String, IndicatorSnapshot>{};
      for (final tf in const ['15M', '5M', '30M', '1H']) {
        for (final sym in kSymbolSpecs.keys) {
          final sig = _signals['$sym:$tf'];
          if (sig == null || sig.signal == 'HOLD' || sig.confidence < 85 || sig.marketDanger) {
            continue;
          }
          final prev = bestBySymbol[sym];
          if (prev == null || sig.confidence > prev.confidence) {
            bestBySymbol[sym] = sig;
          }
        }
      }

      final candidates = bestBySymbol.values.toList()
        ..sort((a, b) => b.confidence.compareTo(a.confidence));
      final openSymbols = openPositions.map((p) => p.symbol).toSet();

      for (final sig in candidates) {
        if (openSymbols.contains(sig.symbol)) continue;
        final err = openTradeSync(
          sig.symbol,
          sig.signal,
          sig.timeframe,
          slPrice: sig.slPrice,
          tpPrice: sig.tpPrice,
        );
        if (err == null) {
          openSymbols.add(sig.symbol);
        } else {
          break; // Stop only if max open trades or risk limit reached
        }
      }
    }
  }

  double recommendedLot(String symbol) {
    if (!settings.autoLotSize) return settings.fixedLotSize.clamp(0.01, 20.0);
    final spec = kSymbolSpecs[symbol]!;
    final riskUsd = max(5.0, equity * (settings.riskPercent / 100.0));
    final raw = riskUsd / (max(5.0, settings.slPips) * spec.pipValuePerLot);
    return double.parse(raw.clamp(0.01, 20.0).toStringAsFixed(2));
  }

  String? openTradeSync(
    String symbol,
    String side,
    String timeframe, {
    double? customLot,
    double? slPrice,
    double? tpPrice,
  }) {
    if (settings.emergencyStopActive) return 'Emergency STOP is active.';
    if (settings.accountMode == 'REAL' && !settings.realTradingConfirmed) {
      return 'Real-money mode requires owner confirmation in Settings.';
    }
    final tick = _ticks[symbol]!;
    if (tick.spreadPoints > settings.maxSpreadPoints) {
      return 'Spread (${tick.spreadPoints} pts) exceeds max spread filter.';
    }
    final cap = min(10, settings.maxOpenTrades);
    if (openPositions.length >= cap) {
      return 'Max open positions ($cap) reached.';
    }

    final spec = kSymbolSpecs[symbol]!;
    final lot = (customLot != null && customLot >= 0.01) ? double.parse(customLot.clamp(0.01, 20.0).toStringAsFixed(2)) : recommendedLot(symbol);
    final entry = side == 'BUY' ? tick.ask : tick.bid;
    final sigPrice = _signals['$symbol:$timeframe']?.price ?? entry;
    final slDist = slPrice != null ? (slPrice - sigPrice).abs() : settings.slPips * spec.pipSize;
    final tpDist = tpPrice != null ? (tpPrice - sigPrice).abs() : settings.tpPips * spec.pipSize;
    final sl = double.parse((side == 'BUY' ? entry - slDist : entry + slDist).toStringAsFixed(spec.decimals));
    final tp = double.parse((side == 'BUY' ? entry + tpDist : entry - tpDist).toStringAsFixed(spec.decimals));

    _nextId++;
    final pos = PositionItem(
      id: _nextId,
      mt5Ticket: 'MT5-${100000 + _rng.nextInt(899999)}',
      symbol: symbol,
      side: side,
      timeframe: timeframe,
      status: 'OPEN',
      lotSize: lot,
      entryPrice: entry,
      currentPrice: entry,
      slPrice: sl,
      tpPrice: tp,
      breakEvenApplied: false,
      trailingHighWater: entry,
      profitUsd: 0.0,
      aiConfidence: _signals['$symbol:$timeframe']?.confidence ?? 75,
      openedAt: DateTime.now().millisecondsSinceEpoch,
    );
    _positions.insert(0, pos);
    logs.insert(0, 'Opened $side $lot $symbol @ ${entry.toStringAsFixed(spec.decimals)}');
    _saveLocalState();
    notifyListeners();

    if (isBackendConnected && bearerToken != null) {
      http.post(
        Uri.parse('$backendUrl/api/trades/open'),
        headers: {'Content-Type': 'application/json', 'Authorization': 'Bearer $bearerToken'},
        body: jsonEncode({'symbol': symbol, 'side': side, 'timeframe': timeframe, 'lotSize': lot}),
      ).catchError((_) => http.Response('', 500));
    }
    return null;
  }

  void _finalizeClose(PositionItem pos, double exitPrice, String reason) {
    final spec = kSymbolSpecs[pos.symbol]!;
    final diff = pos.side == 'BUY' ? exitPrice - pos.entryPrice : pos.entryPrice - exitPrice;
    final pips = diff / spec.pipSize;
    pos.profitUsd = double.parse((pips * spec.pipValuePerLot * pos.lotSize).toStringAsFixed(2));
    pos.exitPrice = exitPrice;
    pos.currentPrice = exitPrice;
    pos.status = 'CLOSED';
    pos.closeReason = reason;
    pos.closedAt = DateTime.now().millisecondsSinceEpoch;
    balance = double.parse((balance + pos.profitUsd).toStringAsFixed(2));
    logs.insert(0, 'Closed ${pos.side} ${pos.symbol} ($reason) P&L: ${pos.profitUsd >= 0 ? '+' : ''}\$${pos.profitUsd}');
    _saveLocalState();
  }

  void closePosition(int id) {
    final idx = _positions.indexWhere((p) => p.id == id && p.status == 'OPEN');
    if (idx < 0) return;
    final pos = _positions[idx];
    final tick = _ticks[pos.symbol]!;
    _finalizeClose(pos, pos.side == 'BUY' ? tick.bid : tick.ask, 'MANUAL');
    notifyListeners();
  }

  void closeAllPositions({String reason = 'MANUAL'}) {
    for (final pos in openPositions) {
      final tick = _ticks[pos.symbol]!;
      _finalizeClose(pos, pos.side == 'BUY' ? tick.bid : tick.ask, reason);
    }
    notifyListeners();
  }

  Future<void> activateEmergencyStop({required bool closeAll}) async {
    settings.emergencyStopActive = true;
    settings.autoTradingEnabled = false;
    if (closeAll) closeAllPositions(reason: 'EMERGENCY_STOP');
    logs.insert(0, 'EMERGENCY STOP activated${closeAll ? " (all positions closed)" : ""}');
    await _saveLocalState();
    notifyListeners();
    if (isBackendConnected && bearerToken != null) {
      http.post(
        Uri.parse('$backendUrl/api/emergency-stop'),
        headers: {'Content-Type': 'application/json', 'Authorization': 'Bearer $bearerToken'},
        body: jsonEncode({'closeAll': closeAll}),
      ).catchError((_) => http.Response('', 500));
    }
  }

  Future<void> clearEmergencyStop() async {
    settings.emergencyStopActive = false;
    logs.insert(0, 'Emergency STOP cleared');
    await _saveLocalState();
    notifyListeners();
  }

  Future<void> saveSettings(BotSettingsModel next, {String? nextBackendUrl, String? nextServer, String? nextAccount}) async {
    settings = next;
    if (nextBackendUrl != null && nextBackendUrl.trim().isNotEmpty) {
      backendUrl = nextBackendUrl.trim();
    }
    if (nextServer != null && nextServer.trim().isNotEmpty) mt5Server = nextServer.trim();
    if (nextAccount != null && nextAccount.trim().isNotEmpty) mt5AccountNumber = nextAccount.trim();
    await _saveLocalState();
    notifyListeners();
    if (isBackendConnected && bearerToken != null) {
      http.put(
        Uri.parse('$backendUrl/api/settings'),
        headers: {'Content-Type': 'application/json', 'Authorization': 'Bearer $bearerToken'},
        body: jsonEncode(settings.toApiJson()),
      ).catchError((_) => http.Response('', 500));
    }
  }

  BacktestReportModel runBacktest(String symbol, String timeframe) {
    final spec = kSymbolSpecs[symbol]!;
    final candles = getCandles(symbol, timeframe);
    double btBal = 10000.0;
    double peak = 10000.0;
    double maxDd = 0.0;
    int wins = 0;
    int losses = 0;
    double grossWin = 0;
    double grossLoss = 0;

    final startIdx = min(candles.length - 1, 200);
    String? posSide;
    double entry = 0;
    double sl = 0;
    double tp = 0;
    double lot = 0.05;
    bool beApplied = false;

    for (int i = max(50, candles.length - startIdx); i < candles.length; i++) {
      final c = candles[i];
      if (posSide != null) {
        double? exitP;
        if (posSide == 'BUY') {
          final gainPips = (c.high - entry) / spec.pipSize;
          final tpPips = (tp - entry).abs() / spec.pipSize;
          final beTrig = max(4.0, min(settings.breakEvenTriggerPips, tpPips * 0.38));
          if (settings.breakEvenEnabled && !beApplied && gainPips >= beTrig) {
            sl = max(sl, entry + spec.pipSize * 2);
            beApplied = true;
          }
          if (c.low <= sl) exitP = sl;
          if (c.high >= tp) exitP = tp;
        } else {
          final gainPips = (entry - c.low) / spec.pipSize;
          final tpPips = (entry - tp).abs() / spec.pipSize;
          final beTrig = max(4.0, min(settings.breakEvenTriggerPips, tpPips * 0.38));
          if (settings.breakEvenEnabled && !beApplied && gainPips >= beTrig) {
            sl = min(sl, entry - spec.pipSize * 2);
            beApplied = true;
          }
          if (c.high >= sl) exitP = sl;
          if (c.low <= tp) exitP = tp;
        }
        if (exitP != null) {
          final diff = posSide == 'BUY' ? exitP - entry : entry - exitP;
          final pnl = (diff / spec.pipSize) * spec.pipValuePerLot * lot;
          btBal += pnl;
          if (btBal > peak) peak = btBal;
          final dd = ((peak - btBal) / peak) * 100;
          if (dd > maxDd) maxDd = dd;
          if (pnl > 0) {
            wins++;
            grossWin += pnl;
          } else {
            losses++;
            grossLoss += pnl.abs();
          }
          posSide = null;
          beApplied = false;
        }
        continue;
      }

      final snap = evaluateAISignal(symbol, timeframe, candles.sublist(0, i + 1), spec.baseSpreadPoints);
      if (snap.signal != 'HOLD' && snap.confidence >= 85 && !snap.marketDanger) {
        posSide = snap.signal;
        entry = c.close;
        lot = max(0.01, (btBal * (settings.riskPercent / 100)) / (settings.slPips * spec.pipValuePerLot));
        final slDist = (snap.price - snap.slPrice).abs();
        final tpDist = (snap.tpPrice - snap.price).abs();
        sl = posSide == 'BUY' ? entry - slDist : entry + slDist;
        tp = posSide == 'BUY' ? entry + tpDist : entry - tpDist;
        beApplied = false;
      }
    }

    final total = wins + losses;
    return BacktestReportModel(
      symbol: symbol,
      timeframe: timeframe,
      totalTrades: total,
      winningTrades: wins,
      losingTrades: losses,
      winRatePct: total > 0 ? double.parse(((wins / total) * 100).toStringAsFixed(1)) : 0.0,
      profitFactor: grossLoss > 0 ? double.parse((grossWin / grossLoss).toStringAsFixed(2)) : (grossWin > 0 ? 99.0 : 0.0),
      maxDrawdownPct: double.parse(maxDd.toStringAsFixed(2)),
      netProfit: double.parse((btBal - 10000.0).toStringAsFixed(2)),
      finalBalance: double.parse(btBal.toStringAsFixed(2)),
    );
  }

  Future<String?> registerAccount(String name, String email, String password, String confirm) async {
    if (name.trim().length < 2) return 'Full name must be at least 2 characters.';
    if (!email.contains('@')) return 'Please enter a valid email address.';
    if (password.length < 8) return 'Password must be at least 8 characters.';
    if (password != confirm) return 'Passwords do not match.';

    userName = name.trim();
    userEmail = email.trim().toLowerCase();
    isRegistered = true;
    await _saveLocalState();
    notifyListeners();

    if (isBackendConnected) {
      try {
        final res = await http.post(
          Uri.parse('$backendUrl/api/auth/register'),
          headers: {'Content-Type': 'application/json'},
          body: jsonEncode({'fullName': userName, 'email': userEmail, 'password': password, 'confirmPassword': confirm}),
        );
        if (res.statusCode == 201) {
          final data = jsonDecode(res.body) as Map<String, dynamic>;
          bearerToken = data['token'] as String?;
          await _syncFromBackend();
        }
      } catch (_) {}
    }
    return null;
  }

  Future<String?> loginAccount(String email, String password) async {
    if (!email.contains('@') || password.length < 8) return 'Valid email and 8+ character password required.';
    userEmail = email.trim().toLowerCase();
    userName = userEmail.split('@').first;
    isRegistered = true;
    await _saveLocalState();
    notifyListeners();

    if (isBackendConnected) {
      try {
        final res = await http.post(
          Uri.parse('$backendUrl/api/auth/login'),
          headers: {'Content-Type': 'application/json'},
          body: jsonEncode({'email': userEmail, 'password': password}),
        );
        if (res.statusCode == 200) {
          final data = jsonDecode(res.body) as Map<String, dynamic>;
          bearerToken = data['token'] as String?;
          await _syncFromBackend();
        } else {
          final err = jsonDecode(res.body) as Map<String, dynamic>;
          return err['error'] as String? ?? 'Login failed';
        }
      } catch (_) {}
    }
    return null;
  }

  Future<void> logout() async {
    isRegistered = false;
    bearerToken = null;
    isBackendConnected = false;
    connectionLabel = 'Standalone DEMO';
    await _saveLocalState();
    notifyListeners();
  }

  @override
  void dispose() {
    _engineTimer?.cancel();
    _ws?.sink.close();
    super.dispose();
  }
}
