class SymbolSpec {
  final String symbol;
  final String name;
  final int decimals;
  final double pipSize;
  final double pointSize;
  final double pipValuePerLot;
  final int baseSpreadPoints;
  final double basePrice;
  final double volatility;

  const SymbolSpec({
    required this.symbol,
    required this.name,
    required this.decimals,
    required this.pipSize,
    required this.pointSize,
    required this.pipValuePerLot,
    required this.baseSpreadPoints,
    required this.basePrice,
    required this.volatility,
  });
}

const Map<String, SymbolSpec> kSymbolSpecs = {
  'XAUUSD': SymbolSpec(
    symbol: 'XAUUSD',
    name: 'Gold Spot / USD',
    decimals: 2,
    pipSize: 0.1,
    pointSize: 0.01,
    pipValuePerLot: 10.0,
    baseSpreadPoints: 18,
    basePrice: 3772.00,
    volatility: 0.0014,
  ),
  'XAGUSD': SymbolSpec(
    symbol: 'XAGUSD',
    name: 'Silver Spot / USD',
    decimals: 3,
    pipSize: 0.01,
    pointSize: 0.001,
    pipValuePerLot: 5.0,
    baseSpreadPoints: 20,
    basePrice: 45.640,
    volatility: 0.0018,
  ),
  'BTCUSD': SymbolSpec(
    symbol: 'BTCUSD',
    name: 'Bitcoin / USD',
    decimals: 2,
    pipSize: 10.0,
    pointSize: 1.0,
    pipValuePerLot: 1.0,
    baseSpreadPoints: 28,
    basePrice: 49780.0,
    volatility: 0.0028,
  ),
  'ETHUSD': SymbolSpec(
    symbol: 'ETHUSD',
    name: 'Ethereum / USD',
    decimals: 2,
    pipSize: 1.0,
    pointSize: 0.1,
    pipValuePerLot: 1.0,
    baseSpreadPoints: 22,
    basePrice: 1485.00,
    volatility: 0.0030,
  ),
  'EURUSD': SymbolSpec(
    symbol: 'EURUSD',
    name: 'Euro / US Dollar',
    decimals: 5,
    pipSize: 0.0001,
    pointSize: 0.00001,
    pipValuePerLot: 10.0,
    baseSpreadPoints: 10,
    basePrice: 1.08770,
    volatility: 0.00055,
  ),
  'GBPUSD': SymbolSpec(
    symbol: 'GBPUSD',
    name: 'British Pound / USD',
    decimals: 5,
    pipSize: 0.0001,
    pointSize: 0.00001,
    pipValuePerLot: 10.0,
    baseSpreadPoints: 13,
    basePrice: 1.30375,
    volatility: 0.00065,
  ),
  'USDJPY': SymbolSpec(
    symbol: 'USDJPY',
    name: 'US Dollar / Yen',
    decimals: 3,
    pipSize: 0.01,
    pointSize: 0.001,
    pipValuePerLot: 6.6,
    baseSpreadPoints: 12,
    basePrice: 161.160,
    volatility: 0.00062,
  ),
  'AUDUSD': SymbolSpec(
    symbol: 'AUDUSD',
    name: 'Australian Dollar / USD',
    decimals: 5,
    pipSize: 0.0001,
    pointSize: 0.00001,
    pipValuePerLot: 10.0,
    baseSpreadPoints: 12,
    basePrice: 0.65746,
    volatility: 0.0006,
  ),
  'USDCAD': SymbolSpec(
    symbol: 'USDCAD',
    name: 'US Dollar / CAD',
    decimals: 5,
    pipSize: 0.0001,
    pointSize: 0.00001,
    pipValuePerLot: 7.0,
    baseSpreadPoints: 13,
    basePrice: 1.43120,
    volatility: 0.00058,
  ),
  'NZDUSD': SymbolSpec(
    symbol: 'NZDUSD',
    name: 'NZ Dollar / USD',
    decimals: 5,
    pipSize: 0.0001,
    pointSize: 0.00001,
    pipValuePerLot: 10.0,
    baseSpreadPoints: 14,
    basePrice: 0.54220,
    volatility: 0.00062,
  ),
  'EURJPY': SymbolSpec(
    symbol: 'EURJPY',
    name: 'Euro / Japanese Yen',
    decimals: 3,
    pipSize: 0.01,
    pointSize: 0.001,
    pipValuePerLot: 6.5,
    baseSpreadPoints: 15,
    basePrice: 175.305,
    volatility: 0.00070,
  ),
  'GBPJPY': SymbolSpec(
    symbol: 'GBPJPY',
    name: 'British Pound / Yen',
    decimals: 3,
    pipSize: 0.01,
    pointSize: 0.001,
    pipValuePerLot: 6.5,
    baseSpreadPoints: 18,
    basePrice: 210.138,
    volatility: 0.00080,
  ),
};

const Map<String, int> kTimeframeSeconds = {
  '1M': 60,
  '5M': 300,
  '15M': 900,
  '30M': 1800,
  '1H': 3600,
  '4H': 14400,
  '1D': 86400,
};

class Candle {
  int time;
  double open;
  double high;
  double low;
  double close;
  int volume;

  Candle({
    required this.time,
    required this.open,
    required this.high,
    required this.low,
    required this.close,
    required this.volume,
  });

  factory Candle.fromJson(Map<String, dynamic> j) => Candle(
        time: (j['time'] as num).toInt(),
        open: (j['open'] as num).toDouble(),
        high: (j['high'] as num).toDouble(),
        low: (j['low'] as num).toDouble(),
        close: (j['close'] as num).toDouble(),
        volume: (j['volume'] as num?)?.toInt() ?? 100,
      );
}

class MarketTick {
  final String symbol;
  final double bid;
  final double ask;
  final int spreadPoints;
  final double changePct;

  MarketTick({
    required this.symbol,
    required this.bid,
    required this.ask,
    required this.spreadPoints,
    required this.changePct,
  });

  factory MarketTick.fromJson(Map<String, dynamic> j) => MarketTick(
        symbol: j['symbol'] as String,
        bid: (j['bid'] as num).toDouble(),
        ask: (j['ask'] as num).toDouble(),
        spreadPoints: (j['spreadPoints'] as num).toInt(),
        changePct: (j['changePct'] as num).toDouble(),
      );
}

class IndicatorSnapshot {
  final String symbol;
  final String timeframe;
  final double price;
  final double ema9;
  final double ema21;
  final double ema50;
  final double rsi14;
  final double macdLine;
  final double macdSignal;
  final double macdHistogram;
  final double nearestSupport;
  final double nearestResistance;
  final String trend;
  final String signal;
  final int confidence;
  final double entryPrice;
  final double slPrice;
  final double tpPrice;
  final int spreadPoints;
  final bool marketDanger;
  final List<String> reasons;

  IndicatorSnapshot({
    required this.symbol,
    required this.timeframe,
    required this.price,
    required this.ema9,
    required this.ema21,
    required this.ema50,
    required this.rsi14,
    required this.macdLine,
    required this.macdSignal,
    required this.macdHistogram,
    required this.nearestSupport,
    required this.nearestResistance,
    required this.trend,
    required this.signal,
    required this.confidence,
    required this.entryPrice,
    required this.slPrice,
    required this.tpPrice,
    required this.spreadPoints,
    required this.marketDanger,
    required this.reasons,
  });

  factory IndicatorSnapshot.fromJson(Map<String, dynamic> j) => IndicatorSnapshot(
        symbol: j['symbol'] as String,
        timeframe: (j['timeframe'] as String?) ?? '15M',
        price: (j['price'] as num).toDouble(),
        ema9: ((j['ema9'] ?? j['ema20'] ?? j['price']) as num).toDouble(),
        ema21: ((j['ema21'] ?? j['ema50'] ?? j['price']) as num).toDouble(),
        ema50: ((j['ema50'] ?? j['ema200'] ?? j['price']) as num).toDouble(),
        rsi14: (j['rsi14'] as num).toDouble(),
        macdLine: (j['macdLine'] as num).toDouble(),
        macdSignal: (j['macdSignal'] as num).toDouble(),
        macdHistogram: (j['macdHistogram'] as num).toDouble(),
        nearestSupport: (j['nearestSupport'] as num).toDouble(),
        nearestResistance: (j['nearestResistance'] as num).toDouble(),
        trend: (j['trend'] as String?) ?? 'RANGING',
        signal: (j['signal'] as String?) ?? 'HOLD',
        confidence: (j['confidence'] as num).toInt(),
        entryPrice: (j['entryPrice'] as num).toDouble(),
        slPrice: (j['slPrice'] as num).toDouble(),
        tpPrice: (j['tpPrice'] as num).toDouble(),
        spreadPoints: (j['spreadPoints'] as num).toInt(),
        marketDanger: (j['marketDanger'] as bool?) ?? false,
        reasons: (j['reasons'] as List<dynamic>? ?? []).map((e) => e.toString()).toList(),
      );
}

class PositionItem {
  int id;
  String mt5Ticket;
  String symbol;
  String side;
  String timeframe;
  String status;
  double lotSize;
  double entryPrice;
  double currentPrice;
  double? exitPrice;
  double slPrice;
  double tpPrice;
  bool breakEvenApplied;
  double trailingHighWater;
  double profitUsd;
  String? closeReason;
  int aiConfidence;
  int openedAt;
  int? closedAt;

  PositionItem({
    required this.id,
    required this.mt5Ticket,
    required this.symbol,
    required this.side,
    required this.timeframe,
    required this.status,
    required this.lotSize,
    required this.entryPrice,
    required this.currentPrice,
    this.exitPrice,
    required this.slPrice,
    required this.tpPrice,
    required this.breakEvenApplied,
    required this.trailingHighWater,
    required this.profitUsd,
    this.closeReason,
    required this.aiConfidence,
    required this.openedAt,
    this.closedAt,
  });

  factory PositionItem.fromJson(Map<String, dynamic> j) => PositionItem(
        id: (j['id'] as num).toInt(),
        mt5Ticket: j['mt5_ticket'] as String,
        symbol: j['symbol'] as String,
        side: j['side'] as String,
        timeframe: (j['timeframe'] as String?) ?? '15M',
        status: j['status'] as String,
        lotSize: (j['lot_size'] as num).toDouble(),
        entryPrice: (j['entry_price'] as num).toDouble(),
        currentPrice: (j['current_price'] as num).toDouble(),
        exitPrice: (j['exit_price'] as num?)?.toDouble(),
        slPrice: (j['sl_price'] as num).toDouble(),
        tpPrice: (j['tp_price'] as num).toDouble(),
        breakEvenApplied: ((j['break_even_applied'] as num?) ?? 0) == 1 || j['break_even_applied'] == true,
        trailingHighWater: (j['trailing_high_water'] as num?)?.toDouble() ?? (j['entry_price'] as num).toDouble(),
        profitUsd: (j['profit_usd'] as num).toDouble(),
        closeReason: j['close_reason'] as String?,
        aiConfidence: (j['ai_confidence'] as num?)?.toInt() ?? 70,
        openedAt: (j['opened_at'] as num).toInt(),
        closedAt: (j['closed_at'] as num?)?.toInt(),
      );

  Map<String, dynamic> toJson() => {
        'id': id,
        'mt5_ticket': mt5Ticket,
        'symbol': symbol,
        'side': side,
        'timeframe': timeframe,
        'status': status,
        'lot_size': lotSize,
        'entry_price': entryPrice,
        'current_price': currentPrice,
        'exit_price': exitPrice,
        'sl_price': slPrice,
        'tp_price': tpPrice,
        'break_even_applied': breakEvenApplied ? 1 : 0,
        'trailing_high_water': trailingHighWater,
        'profit_usd': profitUsd,
        'close_reason': closeReason,
        'ai_confidence': aiConfidence,
        'opened_at': openedAt,
        'closed_at': closedAt,
      };
}

class BotSettingsModel {
  String accountMode;
  bool realTradingConfirmed;
  bool autoTradingEnabled;
  double riskPercent;
  bool autoLotSize;
  double fixedLotSize;
  double slPips;
  double tpPips;
  bool breakEvenEnabled;
  double breakEvenTriggerPips;
  bool trailingStopEnabled;
  double trailingStopPips;
  int maxOpenTrades;
  double maxDailyLossUsd;
  double maxDrawdownPct;
  double maxSpreadPoints;
  int dailyTradeLimit;
  int maxConsecutiveLosses;
  int maxHoldingMinutes;
  bool tokyoSession;
  bool londonSession;
  bool newYorkSession;
  bool newsFilterEnabled;
  bool soundNotifications;
  String language;
  bool emergencyStopActive;

  BotSettingsModel({
    this.accountMode = 'DEMO',
    this.realTradingConfirmed = false,
    this.autoTradingEnabled = true,
    this.riskPercent = 1.0,
    this.autoLotSize = true,
    this.fixedLotSize = 0.05,
    this.slPips = 45.0,
    this.tpPips = 25.0,
    this.breakEvenEnabled = true,
    this.breakEvenTriggerPips = 10.0,
    this.trailingStopEnabled = true,
    this.trailingStopPips = 10.0,
    this.maxOpenTrades = 8,
    this.maxDailyLossUsd = 300.0,
    this.maxDrawdownPct = 8.0,
    this.maxSpreadPoints = 45.0,
    this.dailyTradeLimit = 25,
    this.maxConsecutiveLosses = 3,
    this.maxHoldingMinutes = 240,
    this.tokyoSession = true,
    this.londonSession = true,
    this.newYorkSession = true,
    this.newsFilterEnabled = true,
    this.soundNotifications = true,
    this.language = 'en',
    this.emergencyStopActive = false,
  });

  factory BotSettingsModel.fromJson(Map<String, dynamic> j) {
    bool sessionVal(String key) {
      final raw = j['trading_sessions'];
      if (raw is String && raw.contains('"$key":false')) return false;
      return true;
    }

    return BotSettingsModel(
      accountMode: (j['account_mode'] as String?) ?? 'DEMO',
      realTradingConfirmed: ((j['real_trading_confirmed'] as num?) ?? 0) == 1,
      autoTradingEnabled: ((j['auto_trading_enabled'] as num?) ?? 1) == 1,
      riskPercent: ((j['risk_percent'] as num?) ?? 1.0).toDouble(),
      autoLotSize: ((j['auto_lot_size'] as num?) ?? 1) == 1,
      fixedLotSize: ((j['fixed_lot_size'] as num?) ?? 0.05).toDouble(),
      slPips: ((j['sl_pips'] as num?) ?? 45.0).toDouble(),
      tpPips: ((j['tp_pips'] as num?) ?? 25.0).toDouble(),
      breakEvenEnabled: ((j['break_even_enabled'] as num?) ?? 1) == 1,
      breakEvenTriggerPips: ((j['break_even_trigger_pips'] as num?) ?? 10.0).toDouble(),
      trailingStopEnabled: ((j['trailing_stop_enabled'] as num?) ?? 1) == 1,
      trailingStopPips: ((j['trailing_stop_pips'] as num?) ?? 10.0).toDouble(),
      maxOpenTrades: ((j['max_open_trades'] as num?) ?? 8).toInt(),
      maxDailyLossUsd: ((j['max_daily_loss_usd'] as num?) ?? 300.0).toDouble(),
      maxDrawdownPct: ((j['max_drawdown_pct'] as num?) ?? 8.0).toDouble(),
      maxSpreadPoints: ((j['max_spread_points'] as num?) ?? 45.0).toDouble(),
      dailyTradeLimit: ((j['daily_trade_limit'] as num?) ?? 25).toInt(),
      maxConsecutiveLosses: ((j['max_consecutive_losses'] as num?) ?? 3).toInt(),
      maxHoldingMinutes: ((j['max_holding_minutes'] as num?) ?? 240).toInt(),
      tokyoSession: sessionVal('tokyo'),
      londonSession: sessionVal('london'),
      newYorkSession: sessionVal('newYork'),
      newsFilterEnabled: ((j['news_filter_enabled'] as num?) ?? 1) == 1,
      soundNotifications: ((j['sound_notifications'] as num?) ?? 1) == 1,
      language: (j['language'] as String?) ?? 'en',
      emergencyStopActive: ((j['emergency_stop_active'] as num?) ?? 0) == 1,
    );
  }

  Map<String, dynamic> toApiJson() => {
        'account_mode': accountMode,
        'real_trading_confirmed': realTradingConfirmed,
        'auto_trading_enabled': autoTradingEnabled,
        'risk_percent': riskPercent,
        'auto_lot_size': autoLotSize,
        'fixed_lot_size': fixedLotSize,
        'sl_pips': slPips,
        'tp_pips': tpPips,
        'break_even_enabled': breakEvenEnabled,
        'break_even_trigger_pips': breakEvenTriggerPips,
        'trailing_stop_enabled': trailingStopEnabled,
        'trailing_stop_pips': trailingStopPips,
        'max_open_trades': maxOpenTrades.clamp(1, 10),
        'max_daily_loss_usd': maxDailyLossUsd,
        'max_drawdown_pct': maxDrawdownPct,
        'max_spread_points': maxSpreadPoints,
        'daily_trade_limit': dailyTradeLimit,
        'max_consecutive_losses': maxConsecutiveLosses,
        'max_holding_minutes': maxHoldingMinutes,
        'trading_sessions': {
          'tokyo': tokyoSession,
          'london': londonSession,
          'newYork': newYorkSession,
        },
        'news_filter_enabled': newsFilterEnabled,
        'sound_notifications': soundNotifications,
        'language': language,
      };
}

class BacktestReportModel {
  final String symbol;
  final String timeframe;
  final int totalTrades;
  final int winningTrades;
  final int losingTrades;
  final double winRatePct;
  final double profitFactor;
  final double maxDrawdownPct;
  final double netProfit;
  final double finalBalance;

  BacktestReportModel({
    required this.symbol,
    required this.timeframe,
    required this.totalTrades,
    required this.winningTrades,
    required this.losingTrades,
    required this.winRatePct,
    required this.profitFactor,
    required this.maxDrawdownPct,
    required this.netProfit,
    required this.finalBalance,
  });
}
