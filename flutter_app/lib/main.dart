import 'dart:math';
import 'package:flutter/material.dart';
import 'engine/trading_controller.dart';
import 'models/trading_models.dart';
import 'widgets/candlestick_chart.dart';

void main() {
  WidgetsFlutterBinding.ensureInitialized();
  runApp(const AnwarAiTradingApp());
}

final GlobalKey<ScaffoldMessengerState> kMessengerKey = GlobalKey<ScaffoldMessengerState>();

class AnwarAiTradingApp extends StatelessWidget {
  const AnwarAiTradingApp({super.key});

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      scaffoldMessengerKey: kMessengerKey,
      title: 'Anwar ai bot 🤖',
      debugShowCheckedModeBanner: false,
      theme: ThemeData.dark().copyWith(
        scaffoldBackgroundColor: const Color(0xFF060A14),
        colorScheme: const ColorScheme.dark(
          primary: Color(0xFF2563EB),
          secondary: Color(0xFFD4AF37),
          surface: Color(0xFF0B1120),
          error: Color(0xFFEF4444),
        ),
        appBarTheme: const AppBarTheme(
          backgroundColor: Color(0xFF080D1A),
          elevation: 0,
        ),
      ),
      home: const MainTerminalShell(),
    );
  }
}

class MainTerminalShell extends StatefulWidget {
  const MainTerminalShell({super.key});

  @override
  State<MainTerminalShell> createState() => _MainTerminalShellState();
}

class _MainTerminalShellState extends State<MainTerminalShell> {
  final TradingController _ctrl = TradingController();
  int _tabIndex = 0;
  bool _ready = false;

  // Chart screen state
  String _chartSymbol = 'XAUUSD';
  String _chartTf = '15M';
  bool _showEma9 = true;
  bool _showEma21 = true;
  bool _showEma50 = true;
  bool _showSR = true;
  bool _showRsi = true;
  bool _showMacd = true;
  bool _showLevels = true;
  final TextEditingController _lotCtrl = TextEditingController();

  // History filters
  String _histSide = 'ALL';
  String _histOutcome = 'ALL';
  String _histSymbol = 'ALL';

  // Analytics backtester
  String _btSymbol = 'XAUUSD';
  String _btTf = '15M';
  BacktestReportModel? _btReport;

  // Settings controllers
  final TextEditingController _backendUrlCtrl = TextEditingController();
  final TextEditingController _mt5ServerCtrl = TextEditingController();
  final TextEditingController _mt5AccCtrl = TextEditingController();

  // Auth screen state
  int _authMode = 0; // 0 = Register, 1 = Login, 2 = Forgot
  final TextEditingController _nameCtrl = TextEditingController();
  final TextEditingController _emailCtrl = TextEditingController();
  final TextEditingController _passCtrl = TextEditingController();
  final TextEditingController _confirmPassCtrl = TextEditingController();
  String? _authNotice;

  @override
  void initState() {
    super.initState();
    _ctrl.addListener(_onControllerUpdate);
    _ctrl.initialize().then((_) {
      if (mounted) {
        _backendUrlCtrl.text = _ctrl.backendUrl;
        _mt5ServerCtrl.text = _ctrl.mt5Server;
        _mt5AccCtrl.text = _ctrl.mt5AccountNumber;
        setState(() => _ready = true);
      }
    });
  }

  void _onControllerUpdate() {
    if (mounted) setState(() {});
  }

  @override
  void dispose() {
    _ctrl.removeListener(_onControllerUpdate);
    _ctrl.dispose();
    _lotCtrl.dispose();
    _backendUrlCtrl.dispose();
    _mt5ServerCtrl.dispose();
    _mt5AccCtrl.dispose();
    _nameCtrl.dispose();
    _emailCtrl.dispose();
    _passCtrl.dispose();
    _confirmPassCtrl.dispose();
    super.dispose();
  }

  void _showMessage(String text, {bool isError = false}) {
    kMessengerKey.currentState?.showSnackBar(
      SnackBar(
        content: Text(text),
        backgroundColor: isError ? const Color(0xFFDC2626) : const Color(0xFF059669),
        behavior: SnackBarBehavior.floating,
      ),
    );
  }

  Future<void> _openEmergencyStopDialog() async {
    final bool isStopped = _ctrl.settings.emergencyStopActive;
    if (isStopped) {
      await _ctrl.clearEmergencyStop();
      _showMessage('Emergency STOP cleared. Bot ready.');
      return;
    }

    final result = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        backgroundColor: const Color(0xFF0B1120),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
        title: const Text('EMERGENCY STOP', style: TextStyle(color: Color(0xFFEF4444), fontWeight: FontWeight.bold)),
        content: Text(
          'Halt all new trades and dispatch EMERGENCY_STOP to Exness MT5 EA.\n\nOpen positions: ${_ctrl.openPositions.length}',
          style: const TextStyle(fontSize: 13, color: Colors.white70),
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, null), child: const Text('Cancel')),
          OutlinedButton(
            onPressed: () => Navigator.pop(ctx, false),
            child: const Text('Stop New Only'),
          ),
          ElevatedButton(
            style: ElevatedButton.styleFrom(backgroundColor: const Color(0xFFDC2626)),
            onPressed: () => Navigator.pop(ctx, true),
            child: const Text('Stop & Close All', style: TextStyle(color: Colors.white)),
          ),
        ],
      ),
    );
    if (result == null) return;
    await _ctrl.activateEmergencyStop(closeAll: result);
    _showMessage(result ? 'EMERGENCY STOP active — all positions closed.' : 'EMERGENCY STOP active — new trades halted.', isError: true);
  }

  Widget _robotLogoAvatar({double size = 28}) {
    return ClipRRect(
      borderRadius: BorderRadius.circular(8),
      child: Image.asset(
        'assets/images/robot_logo.jpg',
        width: size,
        height: size,
        fit: BoxFit.cover,
        errorBuilder: (_, __, ___) => Icon(Icons.smart_toy, color: const Color(0xFF3B82F6), size: size * 0.8),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    if (!_ready) {
      return Scaffold(
        appBar: AppBar(
          title: Row(
            children: [
              _robotLogoAvatar(size: 28),
              const SizedBox(width: 8),
              const Text('Anwar ai bot 🤖', style: TextStyle(fontSize: 15, fontWeight: FontWeight.bold)),
            ],
          ),
        ),
        body: const Center(child: CircularProgressIndicator()),
      );
    }

    if (!_ctrl.isRegistered) {
      return _buildAuthGateScreen();
    }

    final labels = _navLabels(_ctrl.settings.language);
    final isStopped = _ctrl.settings.emergencyStopActive;

    final pages = [
      _buildDashboardTab(),
      _buildChartTab(),
      _buildHistoryTab(),
      _buildAnalyticsTab(),
      _buildSettingsTab(),
      _buildAccountTab(),
    ];

    return Scaffold(
      appBar: AppBar(
        titleSpacing: 12,
        title: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                _robotLogoAvatar(size: 26),
                const SizedBox(width: 8),
                const Text('Anwar ai bot 🤖', style: TextStyle(fontSize: 15, fontWeight: FontWeight.bold)),
              ],
            ),
            Text(
              '${_ctrl.settings.accountMode} · ${_ctrl.connectionLabel}',
              style: const TextStyle(fontSize: 11, color: Colors.white54),
            ),
          ],
        ),
        actions: [
          Padding(
            padding: const EdgeInsets.only(right: 10),
            child: ElevatedButton.icon(
              style: ElevatedButton.styleFrom(
                backgroundColor: isStopped ? const Color(0xFFF59E0B) : const Color(0xFFDC2626),
                padding: const EdgeInsets.symmetric(horizontal: 12),
                minimumSize: const Size(84, 38),
              ),
              onPressed: _openEmergencyStopDialog,
              icon: Icon(isStopped ? Icons.play_arrow : Icons.stop_circle, size: 16, color: isStopped ? Colors.black : Colors.white),
              label: Text(
                isStopped ? 'RESUME' : 'STOP',
                style: TextStyle(color: isStopped ? Colors.black : Colors.white, fontWeight: FontWeight.bold, fontSize: 12),
              ),
            ),
          ),
        ],
      ),
      body: SafeArea(child: pages[_tabIndex]),
      bottomNavigationBar: BottomNavigationBar(
        currentIndex: _tabIndex,
        type: BottomNavigationBarType.fixed,
        backgroundColor: const Color(0xFF080D1A),
        selectedItemColor: const Color(0xFF3B82F6),
        unselectedItemColor: Colors.grey,
        selectedFontSize: 11,
        unselectedFontSize: 10,
        onTap: (idx) {
          setState(() => _tabIndex = idx);
          if (idx == 1) {
            _ctrl.setActiveChart(_chartSymbol, _chartTf);
          }
        },
        items: [
          BottomNavigationBarItem(icon: const Icon(Icons.dashboard), label: labels[0]),
          BottomNavigationBarItem(icon: const Icon(Icons.candlestick_chart), label: labels[1]),
          BottomNavigationBarItem(icon: const Icon(Icons.history), label: labels[2]),
          BottomNavigationBarItem(icon: const Icon(Icons.analytics), label: labels[3]),
          BottomNavigationBarItem(icon: const Icon(Icons.settings), label: labels[4]),
          BottomNavigationBarItem(icon: const Icon(Icons.person), label: labels[5]),
        ],
      ),
    );
  }

  Widget _buildAuthGateScreen() {
    return Scaffold(
      appBar: AppBar(
        title: Row(
          children: [
            _robotLogoAvatar(size: 30),
            const SizedBox(width: 8),
            const Text('Anwar ai bot 🤖', style: TextStyle(fontSize: 16, fontWeight: FontWeight.bold)),
          ],
        ),
      ),
      body: SafeArea(
        child: ListView(
          padding: const EdgeInsets.all(20),
          children: [
            Container(
              padding: const EdgeInsets.all(16),
              decoration: BoxDecoration(
                color: const Color(0xFF0B1120),
                borderRadius: BorderRadius.circular(14),
                border: Border.all(color: const Color(0x333B82F6)),
              ),
              child: Row(
                children: [
                  _robotLogoAvatar(size: 52),
                  const SizedBox(width: 14),
                  const Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          'Create Trader Account',
                          style: TextStyle(fontSize: 17, fontWeight: FontWeight.bold, color: Color(0xFFD4AF37)),
                        ),
                        SizedBox(height: 5),
                        Text(
                          'Register or login to unlock live XAUUSD, BTCUSD & Forex AI automated trading (EMA 9 / 21 / 50 + Exness MT5 DEMO).',
                          style: TextStyle(fontSize: 12, color: Colors.white70),
                        ),
                      ],
                    ),
                  ),
                ],
              ),
            ),
            const SizedBox(height: 16),
            ..._buildAuthFormWidgets(),
          ],
        ),
      ),
    );
  }

  List<String> _navLabels(String lang) {
    if (lang == 'om') {
      return ['Daash', 'Chaartii', 'Seenaa', 'Xiinxala', 'Qindaa’ina', 'Akkaaw'];
    }
    if (lang == 'ar') {
      return ['الرئيسية', 'الشارت', 'السجل', 'التحليل', 'الإعدادات', 'الحساب'];
    }
    return ['Dashboard', 'Chart', 'History', 'Analytics', 'Settings', 'Account'];
  }

  // ---------------------------------------------------------------------------
  // 1. DASHBOARD SCREEN
  // ---------------------------------------------------------------------------
  Widget _buildDashboardTab() {
    final openPos = _ctrl.openPositions;
    final ticks = _ctrl.ticks;
    final signals = _ctrl.signals;
    final isStopped = _ctrl.settings.emergencyStopActive;
    final isAuto = _ctrl.settings.autoTradingEnabled && !isStopped;

    return Stack(
      children: [
        Positioned.fill(
          child: IgnorePointer(
            child: Opacity(
              opacity: 0.28,
              child: Image.asset(
                'assets/images/robot_bg.jpg',
                fit: BoxFit.cover,
                errorBuilder: (_, __, ___) => const SizedBox.shrink(),
              ),
            ),
          ),
        ),
        const Positioned.fill(
          child: IgnorePointer(
            child: DecoratedBox(
              decoration: BoxDecoration(
                gradient: LinearGradient(
                  begin: Alignment.topCenter,
                  end: Alignment.bottomCenter,
                  colors: [
                    Color(0xB3060A14),
                    Color(0x66060A14),
                    Color(0xCC060A14),
                  ],
                ),
              ),
            ),
          ),
        ),
        ListView(
          padding: const EdgeInsets.all(14),
          children: [
        if (isStopped)
          Container(
            margin: const EdgeInsets.only(bottom: 12),
            padding: const EdgeInsets.all(12),
            decoration: BoxDecoration(
              color: const Color(0xFF450A0A),
              borderRadius: BorderRadius.circular(12),
              border: Border.all(color: const Color(0xFFEF4444)),
            ),
            child: const Text(
              'EMERGENCY STOP ACTIVE — All new automated & manual entries are blocked.',
              style: TextStyle(color: Color(0xFFFCA5A5), fontSize: 12, fontWeight: FontWeight.w600),
            ),
          ),

        GridView.count(
          crossAxisCount: 2,
          shrinkWrap: true,
          physics: const NeverScrollableScrollPhysics(),
          mainAxisSpacing: 10,
          crossAxisSpacing: 10,
          childAspectRatio: 1.75,
          children: [
            _kpiTile('Balance', '\$${_ctrl.balance.toStringAsFixed(2)}', Colors.white),
            _kpiTile('Equity', '\$${_ctrl.equity.toStringAsFixed(2)}', const Color(0xFFD4AF37)),
            _kpiTile(
              "Today's P&L",
              '${_ctrl.todaysPnl >= 0 ? '+' : '-'}\$${_ctrl.todaysPnl.abs().toStringAsFixed(2)}',
              _ctrl.todaysPnl >= 0 ? const Color(0xFF10B981) : const Color(0xFFEF4444),
            ),
            _kpiTile(
              'Total Profit',
              '${_ctrl.totalProfit >= 0 ? '+' : '-'}\$${_ctrl.totalProfit.abs().toStringAsFixed(2)}',
              _ctrl.totalProfit >= 0 ? const Color(0xFF10B981) : const Color(0xFFEF4444),
            ),
            _kpiTile('Win Rate', '${_ctrl.winRate.toStringAsFixed(1)}%', const Color(0xFF3B82F6)),
            _kpiTile(
              'Bot Status',
              isStopped ? 'STOPPED' : (isAuto ? 'AUTO ON' : 'PAUSED'),
              isStopped ? const Color(0xFFEF4444) : (isAuto ? const Color(0xFF10B981) : const Color(0xFFF59E0B)),
            ),
          ],
        ),

        const SizedBox(height: 12),
        Row(
          children: [
            Expanded(
              child: ElevatedButton(
                style: ElevatedButton.styleFrom(
                  backgroundColor: isAuto ? const Color(0xFF1E293B) : const Color(0xFF2563EB),
                  minimumSize: const Size.fromHeight(44),
                ),
                onPressed: isStopped
                    ? null
                    : () async {
                        final next = _ctrl.settings;
                        next.autoTradingEnabled = !next.autoTradingEnabled;
                        await _ctrl.saveSettings(next);
                        _showMessage(next.autoTradingEnabled ? 'AI Auto-Trading enabled.' : 'AI Auto-Trading paused.');
                      },
                child: Text(
                  isAuto ? 'Pause AI Auto-Bot' : 'Enable AI Auto-Bot',
                  style: const TextStyle(color: Colors.white, fontWeight: FontWeight.w600),
                ),
              ),
            ),
            if (openPos.isNotEmpty) ...[
              const SizedBox(width: 10),
              ElevatedButton(
                style: ElevatedButton.styleFrom(
                  backgroundColor: const Color(0xFF7F1D1D),
                  minimumSize: const Size(110, 44),
                ),
                onPressed: () {
                  _ctrl.closeAllPositions();
                  _showMessage('Closed all open positions.');
                },
                child: const Text('Close All', style: TextStyle(color: Colors.white)),
              ),
            ],
          ],
        ),

        const SizedBox(height: 18),
        Text(
          'Open Positions (${openPos.length} / ${min(10, _ctrl.settings.maxOpenTrades)})',
          style: const TextStyle(fontSize: 15, fontWeight: FontWeight.bold),
        ),
        const SizedBox(height: 8),
        if (openPos.isEmpty)
          Container(
            padding: const EdgeInsets.all(16),
            decoration: BoxDecoration(
              color: const Color(0xFF0B1120),
              borderRadius: BorderRadius.circular(12),
              border: Border.all(color: Colors.white10),
            ),
            child: const Text(
              'No open positions. Tap Chart to open a trade manually or leave AI Auto-Bot enabled.',
              style: TextStyle(fontSize: 12, color: Colors.white60),
            ),
          )
        else
          ...openPos.map((p) {
            final spec = kSymbolSpecs[p.symbol]!;
            return Card(
              color: const Color(0xFF0B1120),
              margin: const EdgeInsets.only(bottom: 8),
              child: Padding(
                padding: const EdgeInsets.all(12),
                child: Row(
                  children: [
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            '${p.symbol} · ${p.side} · ${p.lotSize.toStringAsFixed(2)} lot',
                            style: TextStyle(
                              fontWeight: FontWeight.bold,
                              color: p.side == 'BUY' ? const Color(0xFF10B981) : const Color(0xFFEF4444),
                            ),
                          ),
                          const SizedBox(height: 4),
                          Text(
                            'Entry ${p.entryPrice.toStringAsFixed(spec.decimals)} · Now ${p.currentPrice.toStringAsFixed(spec.decimals)}',
                            style: const TextStyle(fontSize: 11, color: Colors.white70),
                          ),
                          Text(
                            'SL ${p.slPrice.toStringAsFixed(spec.decimals)} · TP ${p.tpPrice.toStringAsFixed(spec.decimals)}${p.breakEvenApplied ? " · BE" : ""}',
                            style: const TextStyle(fontSize: 11, color: Colors.white54),
                          ),
                        ],
                      ),
                    ),
                    Column(
                      crossAxisAlignment: CrossAxisAlignment.end,
                      children: [
                        Text(
                          '${p.profitUsd >= 0 ? '+' : '-'}\$${p.profitUsd.abs().toStringAsFixed(2)}',
                          style: TextStyle(
                            fontWeight: FontWeight.bold,
                            fontSize: 14,
                            color: p.profitUsd >= 0 ? const Color(0xFF10B981) : const Color(0xFFEF4444),
                          ),
                        ),
                        const SizedBox(height: 6),
                        OutlinedButton(
                          style: OutlinedButton.styleFrom(minimumSize: const Size(68, 30), padding: const EdgeInsets.symmetric(horizontal: 10)),
                          onPressed: () {
                            _ctrl.closePosition(p.id);
                            _showMessage('Closed ${p.symbol} position.');
                          },
                          child: const Text('Close', style: TextStyle(fontSize: 11)),
                        ),
                      ],
                    ),
                  ],
                ),
              ),
            );
          }),

        const SizedBox(height: 18),
        const Text('Live Market Prices & Spread', style: TextStyle(fontSize: 15, fontWeight: FontWeight.bold)),
        const SizedBox(height: 8),
        ...ticks.map((t) {
          final spec = kSymbolSpecs[t.symbol]!;
          return Card(
            color: const Color(0xFF0B1120),
            margin: const EdgeInsets.only(bottom: 6),
            child: ListTile(
              onTap: () {
                setState(() {
                  _chartSymbol = t.symbol;
                  _tabIndex = 1;
                });
                _ctrl.setActiveChart(t.symbol, _chartTf);
              },
              title: Text('${t.symbol} · ${spec.name}', style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w600)),
              subtitle: Text('Spread ${t.spreadPoints} pts', style: const TextStyle(fontSize: 11, color: Colors.white54)),
              trailing: Column(
                mainAxisAlignment: MainAxisAlignment.center,
                crossAxisAlignment: CrossAxisAlignment.end,
                children: [
                  Text(t.bid.toStringAsFixed(spec.decimals), style: const TextStyle(fontFamily: 'monospace', fontWeight: FontWeight.bold)),
                  Text(
                    '${t.changePct >= 0 ? '+' : ''}${t.changePct.toStringAsFixed(2)}%',
                    style: TextStyle(fontSize: 11, color: t.changePct >= 0 ? const Color(0xFF10B981) : const Color(0xFFEF4444)),
                  ),
                ],
              ),
            ),
          );
        }),

        const SizedBox(height: 18),
        const Text('AI Trading Signals (EMA 9/21/50)', style: TextStyle(fontSize: 15, fontWeight: FontWeight.bold)),
        const SizedBox(height: 8),
        ...signals.map((s) {
          final spec = kSymbolSpecs[s.symbol]!;
          final sigColor = s.signal == 'BUY'
              ? const Color(0xFF10B981)
              : s.signal == 'SELL'
                  ? const Color(0xFFEF4444)
                  : const Color(0xFFF59E0B);
          return Card(
            color: const Color(0xFF0B1120),
            margin: const EdgeInsets.only(bottom: 8),
            child: Padding(
              padding: const EdgeInsets.all(12),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      Text('${s.symbol} · ${s.signal} (${s.confidence}/100)', style: TextStyle(fontWeight: FontWeight.bold, color: sigColor)),
                      Text('RSI ${s.rsi14.toStringAsFixed(1)} · ${s.trend}', style: const TextStyle(fontSize: 11, color: Colors.white60)),
                    ],
                  ),
                  const SizedBox(height: 4),
                  Text(s.reasons.first, style: const TextStyle(fontSize: 11, color: Colors.white70)),
                  const SizedBox(height: 6),
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      Text(
                        'Ent ${s.entryPrice.toStringAsFixed(spec.decimals)} | SL ${s.slPrice.toStringAsFixed(spec.decimals)} | TP ${s.tpPrice.toStringAsFixed(spec.decimals)}',
                        style: const TextStyle(fontSize: 11, fontFamily: 'monospace', color: Colors.white60),
                      ),
                      if (s.signal != 'HOLD')
                        ElevatedButton(
                          style: ElevatedButton.styleFrom(
                            backgroundColor: s.signal == 'BUY' ? const Color(0xFF059669) : const Color(0xFFDC2626),
                            minimumSize: const Size(74, 32),
                            padding: const EdgeInsets.symmetric(horizontal: 10),
                          ),
                          onPressed: () {
                            final err = _ctrl.openTradeSync(s.symbol, s.signal, '15M');
                            if (err != null) {
                              _showMessage(err, isError: true);
                            } else {
                              _showMessage('Executed ${s.signal} ${s.symbol}');
                            }
                          },
                          child: Text(s.signal, style: const TextStyle(fontSize: 11, color: Colors.white, fontWeight: FontWeight.bold)),
                        ),
                    ],
                  ),
                ],
              ),
            ),
          );
        }),
      ],
        ),
      ],
    );
  }

  // ---------------------------------------------------------------------------
  // 2. LIVE CHART SCREEN
  // ---------------------------------------------------------------------------
  Widget _buildChartTab() {
    final candles = _ctrl.getCandles(_chartSymbol, _chartTf);
    final signal = _ctrl.getSignal(_chartSymbol, _chartTf);
    final tick = _ctrl.ticks.firstWhere((t) => t.symbol == _chartSymbol);
    final spec = kSymbolSpecs[_chartSymbol]!;
    final recLot = _ctrl.recommendedLot(_chartSymbol);

    return ListView(
      padding: const EdgeInsets.all(14),
      children: [
        Row(
          children: [
            Expanded(
              child: DropdownButtonFormField<String>(
                value: _chartSymbol,
                dropdownColor: const Color(0xFF0B1120),
                decoration: const InputDecoration(
                  contentPadding: EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                  border: OutlineInputBorder(),
                ),
                items: kSymbolSpecs.keys.map((s) => DropdownMenuItem(value: s, child: Text(s))).toList(),
                onChanged: (v) {
                  if (v == null) return;
                  setState(() => _chartSymbol = v);
                  _ctrl.setActiveChart(v, _chartTf);
                },
              ),
            ),
            const SizedBox(width: 12),
            Column(
              crossAxisAlignment: CrossAxisAlignment.end,
              children: [
                Text(
                  tick.bid.toStringAsFixed(spec.decimals),
                  style: const TextStyle(fontSize: 17, fontWeight: FontWeight.bold, fontFamily: 'monospace', color: Color(0xFFD4AF37)),
                ),
                Text('Spread ${tick.spreadPoints} pts', style: const TextStyle(fontSize: 11, color: Colors.white60)),
              ],
            ),
          ],
        ),
        const SizedBox(height: 10),
        Wrap(
          spacing: 6,
          runSpacing: 6,
          children: kTimeframeSeconds.keys
              .map((tf) => ChoiceChip(
                    label: Text(tf, style: const TextStyle(fontSize: 11)),
                    selected: _chartTf == tf,
                    selectedColor: const Color(0xFFF59E0B),
                    labelStyle: TextStyle(color: _chartTf == tf ? Colors.black : Colors.white),
                    onSelected: (_) {
                      setState(() => _chartTf = tf);
                      _ctrl.setActiveChart(_chartSymbol, tf);
                    },
                  ))
              .toList(),
        ),
        const SizedBox(height: 8),
        SingleChildScrollView(
          scrollDirection: Axis.horizontal,
          child: Row(
            children: [
              _indToggle('EMA 9', _showEma9, () => setState(() => _showEma9 = !_showEma9)),
              _indToggle('EMA 21', _showEma21, () => setState(() => _showEma21 = !_showEma21)),
              _indToggle('EMA 50', _showEma50, () => setState(() => _showEma50 = !_showEma50)),
              _indToggle('S/R', _showSR, () => setState(() => _showSR = !_showSR)),
              _indToggle('RSI 14', _showRsi, () => setState(() => _showRsi = !_showRsi)),
              _indToggle('MACD', _showMacd, () => setState(() => _showMacd = !_showMacd)),
              _indToggle('SL/TP', _showLevels, () => setState(() => _showLevels = !_showLevels)),
            ],
          ),
        ),
        const SizedBox(height: 10),
        FlutterCandlestickChart(
          symbol: _chartSymbol,
          candles: candles,
          signal: signal,
          showEma9: _showEma9,
          showEma21: _showEma21,
          showEma50: _showEma50,
          showSR: _showSR,
          showRsi: _showRsi,
          showMacd: _showMacd,
          showLevels: _showLevels,
        ),
        if (signal != null) ...[
          const SizedBox(height: 10),
          Container(
            padding: const EdgeInsets.all(12),
            decoration: BoxDecoration(
              color: const Color(0xFF0B1120),
              borderRadius: BorderRadius.circular(12),
              border: Border.all(color: Colors.white10),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  'AI Signal: ${signal.signal} (${signal.confidence}/100) · ${signal.trend}',
                  style: TextStyle(
                    fontWeight: FontWeight.bold,
                    color: signal.signal == 'BUY'
                        ? const Color(0xFF10B981)
                        : signal.signal == 'SELL'
                            ? const Color(0xFFEF4444)
                            : const Color(0xFFF59E0B),
                  ),
                ),
                const SizedBox(height: 4),
                Text(
                  'EMA9 ${signal.ema9.toStringAsFixed(spec.decimals)} · EMA21 ${signal.ema21.toStringAsFixed(spec.decimals)} · EMA50 ${signal.ema50.toStringAsFixed(spec.decimals)}',
                  style: const TextStyle(fontSize: 11, fontFamily: 'monospace', color: Color(0xFF93C5FD)),
                ),
                const SizedBox(height: 4),
                Text(
                  'Sup ${signal.nearestSupport.toStringAsFixed(spec.decimals)} · Res ${signal.nearestResistance.toStringAsFixed(spec.decimals)} · RSI ${signal.rsi14.toStringAsFixed(1)}',
                  style: const TextStyle(fontSize: 11, fontFamily: 'monospace', color: Colors.white70),
                ),
                const SizedBox(height: 4),
                Text(signal.reasons.first, style: const TextStyle(fontSize: 11, color: Colors.white60)),
              ],
            ),
          ),
        ],
        const SizedBox(height: 12),
        TextField(
          controller: _lotCtrl,
          keyboardType: const TextInputType.numberWithOptions(decimal: true),
          decoration: InputDecoration(
            labelText: 'Lot Size (Auto Risk ${_ctrl.settings.riskPercent}% = $recLot)',
            border: const OutlineInputBorder(),
          ),
        ),
        const SizedBox(height: 12),
        Row(
          children: [
            Expanded(
              child: ElevatedButton(
                style: ElevatedButton.styleFrom(backgroundColor: const Color(0xFF10B981), minimumSize: const Size.fromHeight(48)),
                onPressed: () {
                  final lot = double.tryParse(_lotCtrl.text.trim());
                  final err = _ctrl.openTradeSync(_chartSymbol, 'BUY', _chartTf, customLot: lot);
                  if (err != null) {
                    _showMessage(err, isError: true);
                  } else {
                    _showMessage('Opened BUY $_chartSymbol ($_chartTf)');
                  }
                },
                child: const Text('BUY', style: TextStyle(fontWeight: FontWeight.bold, color: Colors.white, fontSize: 15)),
              ),
            ),
            const SizedBox(width: 12),
            Expanded(
              child: ElevatedButton(
                style: ElevatedButton.styleFrom(backgroundColor: const Color(0xFFEF4444), minimumSize: const Size.fromHeight(48)),
                onPressed: () {
                  final lot = double.tryParse(_lotCtrl.text.trim());
                  final err = _ctrl.openTradeSync(_chartSymbol, 'SELL', _chartTf, customLot: lot);
                  if (err != null) {
                    _showMessage(err, isError: true);
                  } else {
                    _showMessage('Opened SELL $_chartSymbol ($_chartTf)');
                  }
                },
                child: const Text('SELL', style: TextStyle(fontWeight: FontWeight.bold, color: Colors.white, fontSize: 15)),
              ),
            ),
          ],
        ),
      ],
    );
  }

  Widget _indToggle(String label, bool active, VoidCallback onTap) {
    return Padding(
      padding: const EdgeInsets.only(right: 6),
      child: FilterChip(
        label: Text(label, style: const TextStyle(fontSize: 11)),
        selected: active,
        selectedColor: const Color(0xFF1D4ED8),
        onSelected: (_) => onTap(),
      ),
    );
  }

  // ---------------------------------------------------------------------------
  // 3. TRADING HISTORY SCREEN
  // ---------------------------------------------------------------------------
  Widget _buildHistoryTab() {
    final list = _ctrl.closedPositions.where((t) {
      if (_histSide != 'ALL' && t.side != _histSide) return false;
      if (_histOutcome == 'WIN' && t.profitUsd <= 0) return false;
      if (_histOutcome == 'LOSS' && t.profitUsd > 0) return false;
      if (_histSymbol != 'ALL' && t.symbol != _histSymbol) return false;
      return true;
    }).toList();

    return Column(
      children: [
        Padding(
          padding: const EdgeInsets.all(12),
          child: Column(
            children: [
              Row(
                children: [
                  Expanded(
                    child: DropdownButtonFormField<String>(
                      value: _histSide,
                      dropdownColor: const Color(0xFF0B1120),
                      decoration: const InputDecoration(labelText: 'Side', border: OutlineInputBorder(), contentPadding: EdgeInsets.symmetric(horizontal: 10, vertical: 6)),
                      items: ['ALL', 'BUY', 'SELL'].map((s) => DropdownMenuItem(value: s, child: Text(s))).toList(),
                      onChanged: (v) => setState(() => _histSide = v!),
                    ),
                  ),
                  const SizedBox(width: 8),
                  Expanded(
                    child: DropdownButtonFormField<String>(
                      value: _histOutcome,
                      dropdownColor: const Color(0xFF0B1120),
                      decoration: const InputDecoration(labelText: 'Result', border: OutlineInputBorder(), contentPadding: EdgeInsets.symmetric(horizontal: 10, vertical: 6)),
                      items: ['ALL', 'WIN', 'LOSS'].map((s) => DropdownMenuItem(value: s, child: Text(s))).toList(),
                      onChanged: (v) => setState(() => _histOutcome = v!),
                    ),
                  ),
                  const SizedBox(width: 8),
                  Expanded(
                    child: DropdownButtonFormField<String>(
                      value: _histSymbol,
                      dropdownColor: const Color(0xFF0B1120),
                      decoration: const InputDecoration(labelText: 'Pair', border: OutlineInputBorder(), contentPadding: EdgeInsets.symmetric(horizontal: 10, vertical: 6)),
                      items: ['ALL', ...kSymbolSpecs.keys].map((s) => DropdownMenuItem(value: s, child: Text(s))).toList(),
                      onChanged: (v) => setState(() => _histSymbol = v!),
                    ),
                  ),
                ],
              ),
            ],
          ),
        ),
        Expanded(
          child: list.isEmpty
              ? const Center(child: Text('No closed trades match your filters.', style: TextStyle(color: Colors.white54)))
              : ListView.builder(
                  padding: const EdgeInsets.symmetric(horizontal: 12),
                  itemCount: list.length,
                  itemBuilder: (ctx, i) {
                    final t = list[i];
                    final spec = kSymbolSpecs[t.symbol]!;
                    final win = t.profitUsd > 0;
                    return Card(
                      color: const Color(0xFF0B1120),
                      margin: const EdgeInsets.only(bottom: 8),
                      child: ListTile(
                        title: Text(
                          '${t.symbol} · ${t.side} · ${t.lotSize.toStringAsFixed(2)} lot',
                          style: TextStyle(
                            fontWeight: FontWeight.bold,
                            color: t.side == 'BUY' ? const Color(0xFF10B981) : const Color(0xFFEF4444),
                          ),
                        ),
                        subtitle: Text(
                          '${t.closeReason ?? "CLOSED"} · Ent ${t.entryPrice.toStringAsFixed(spec.decimals)} → Exit ${(t.exitPrice ?? t.currentPrice).toStringAsFixed(spec.decimals)}\nSL ${t.slPrice.toStringAsFixed(spec.decimals)} | TP ${t.tpPrice.toStringAsFixed(spec.decimals)}',
                          style: const TextStyle(fontSize: 11, color: Colors.white60),
                        ),
                        trailing: Text(
                          '${win ? '+' : '-'}\$${t.profitUsd.abs().toStringAsFixed(2)}',
                          style: TextStyle(
                            fontWeight: FontWeight.bold,
                            fontSize: 14,
                            color: win ? const Color(0xFF10B981) : const Color(0xFFEF4444),
                          ),
                        ),
                      ),
                    );
                  },
                ),
        ),
      ],
    );
  }

  // ---------------------------------------------------------------------------
  // 4. ANALYTICS & BACKTESTER SCREEN
  // ---------------------------------------------------------------------------
  Widget _buildAnalyticsTab() {
    final closed = _ctrl.closedPositions;
    final wins = closed.where((t) => t.profitUsd > 0).toList();
    final losses = closed.where((t) => t.profitUsd <= 0).toList();
    final grossWin = wins.fold<double>(0, (a, b) => a + b.profitUsd);
    final grossLoss = losses.fold<double>(0, (a, b) => a + b.profitUsd.abs());
    final pf = grossLoss > 0 ? grossWin / grossLoss : (grossWin > 0 ? 99.0 : 0.0);
    final avgWin = wins.isNotEmpty ? grossWin / wins.length : 0.0;
    final avgLoss = losses.isNotEmpty ? grossLoss / losses.length : 0.0;

    final buys = closed.where((t) => t.side == 'BUY').toList();
    final sells = closed.where((t) => t.side == 'SELL').toList();
    final buyPnl = buys.fold<double>(0, (a, b) => a + b.profitUsd);
    final sellPnl = sells.fold<double>(0, (a, b) => a + b.profitUsd);

    double eq = 10000;
    double peak = 10000;
    double maxDd = 0;
    for (final t in closed.reversed) {
      eq += t.profitUsd;
      if (eq > peak) peak = eq;
      final dd = ((peak - eq) / peak) * 100;
      if (dd > maxDd) maxDd = dd;
    }

    return ListView(
      padding: const EdgeInsets.all(14),
      children: [
        GridView.count(
          crossAxisCount: 2,
          shrinkWrap: true,
          physics: const NeverScrollableScrollPhysics(),
          mainAxisSpacing: 10,
          crossAxisSpacing: 10,
          childAspectRatio: 1.8,
          children: [
            _kpiTile('Win Rate', '${_ctrl.winRate}%', const Color(0xFF3B82F6)),
            _kpiTile('Profit Factor', pf.toStringAsFixed(2), const Color(0xFFD4AF37)),
            _kpiTile('Max Drawdown', '${maxDd.toStringAsFixed(2)}%', const Color(0xFFEF4444)),
            _kpiTile('Avg Win', '+\$${avgWin.toStringAsFixed(2)}', const Color(0xFF10B981)),
            _kpiTile('Avg Loss', '-\$${avgLoss.toStringAsFixed(2)}', const Color(0xFFEF4444)),
            _kpiTile('Closed Trades', '${closed.length}', Colors.white),
          ],
        ),
        const SizedBox(height: 14),
        Card(
          color: const Color(0xFF0B1120),
          child: Padding(
            padding: const EdgeInsets.all(14),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const Text('BUY vs SELL Performance', style: TextStyle(fontWeight: FontWeight.bold)),
                const SizedBox(height: 8),
                Text('BUY (${buys.length} trades): ${buyPnl >= 0 ? '+' : '-'}\$${buyPnl.abs().toStringAsFixed(2)}',
                    style: const TextStyle(color: Color(0xFF10B981), fontFamily: 'monospace')),
                const SizedBox(height: 4),
                Text('SELL (${sells.length} trades): ${sellPnl >= 0 ? '+' : '-'}\$${sellPnl.abs().toStringAsFixed(2)}',
                    style: const TextStyle(color: Color(0xFFEF4444), fontFamily: 'monospace')),
              ],
            ),
          ),
        ),
        const SizedBox(height: 14),
        Card(
          color: const Color(0xFF0B1120),
          child: Padding(
            padding: const EdgeInsets.all(14),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const Text('Historical Strategy Backtester', style: TextStyle(fontWeight: FontWeight.bold, fontSize: 15)),
                const SizedBox(height: 4),
                const Text(
                  'Measures actual historical strategy performance using your active Risk, SL, and TP rules.',
                  style: TextStyle(fontSize: 11, color: Colors.white60),
                ),
                const SizedBox(height: 12),
                Row(
                  children: [
                    Expanded(
                      child: DropdownButtonFormField<String>(
                        value: _btSymbol,
                        dropdownColor: const Color(0xFF060A14),
                        items: kSymbolSpecs.keys.map((s) => DropdownMenuItem(value: s, child: Text(s))).toList(),
                        onChanged: (v) => setState(() => _btSymbol = v!),
                      ),
                    ),
                    const SizedBox(width: 10),
                    Expanded(
                      child: DropdownButtonFormField<String>(
                        value: _btTf,
                        dropdownColor: const Color(0xFF060A14),
                        items: kTimeframeSeconds.keys.map((tf) => DropdownMenuItem(value: tf, child: Text(tf))).toList(),
                        onChanged: (v) => setState(() => _btTf = v!),
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 12),
                ElevatedButton(
                  style: ElevatedButton.styleFrom(backgroundColor: const Color(0xFF2563EB), minimumSize: const Size.fromHeight(44)),
                  onPressed: () {
                    setState(() => _btReport = _ctrl.runBacktest(_btSymbol, _btTf));
                  },
                  child: const Text('Run Historical Backtest', style: TextStyle(color: Colors.white, fontWeight: FontWeight.bold)),
                ),
                if (_btReport != null) ...[
                  const SizedBox(height: 12),
                  Text(
                    'Result (${_btReport!.symbol} ${_btReport!.timeframe}): ${_btReport!.totalTrades} trades | Win Rate ${_btReport!.winRatePct}% | PF ${_btReport!.profitFactor} | Max DD ${_btReport!.maxDrawdownPct}% | Net ${_btReport!.netProfit >= 0 ? '+' : '-'}\$${_btReport!.netProfit.abs().toStringAsFixed(2)}',
                    style: const TextStyle(fontSize: 12, fontFamily: 'monospace', color: Color(0xFFD4AF37)),
                  ),
                ],
              ],
            ),
          ),
        ),
      ],
    );
  }

  // ---------------------------------------------------------------------------
  // 5. SETTINGS & MT5 CONNECTION SCREEN
  // ---------------------------------------------------------------------------
  Widget _buildSettingsTab() {
    final s = _ctrl.settings;
    return ListView(
      padding: const EdgeInsets.all(14),
      children: [
        Card(
          color: const Color(0xFF0B1120),
          child: Padding(
            padding: const EdgeInsets.all(14),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const Text('Account Execution Mode', style: TextStyle(fontWeight: FontWeight.bold, fontSize: 15)),
                const SizedBox(height: 8),
                SegmentedButton<String>(
                  segments: const [
                    ButtonSegment(value: 'DEMO', label: Text('DEMO Mode')),
                    ButtonSegment(value: 'REAL', label: Text('REAL Mode')),
                  ],
                  selected: {s.accountMode},
                  onSelectionChanged: (sel) {
                    s.accountMode = sel.first;
                    if (s.accountMode == 'DEMO') s.realTradingConfirmed = false;
                    _ctrl.saveSettings(s);
                  },
                ),
                if (s.accountMode == 'REAL')
                  CheckboxListTile(
                    contentPadding: EdgeInsets.zero,
                    value: s.realTradingConfirmed,
                    title: const Text('Owner confirmation: enable real-money execution after DEMO testing', style: TextStyle(fontSize: 12, color: Color(0xFFFCD34D))),
                    onChanged: (v) {
                      s.realTradingConfirmed = v ?? false;
                      _ctrl.saveSettings(s);
                    },
                  ),
              ],
            ),
          ),
        ),
        const SizedBox(height: 10),
        Card(
          color: const Color(0xFF0B1120),
          child: Column(
            children: [
              ListTile(
                title: Text('Risk Per Trade: ${s.riskPercent.toStringAsFixed(1)}%'),
                subtitle: Slider(
                  value: s.riskPercent,
                  min: 0.5,
                  max: 5.0,
                  divisions: 9,
                  onChanged: (v) => setState(() => s.riskPercent = v),
                ),
              ),
              ListTile(
                title: Text('Max Open Trades: ${s.maxOpenTrades} (Cap 10)'),
                subtitle: Slider(
                  value: s.maxOpenTrades.toDouble(),
                  min: 1,
                  max: 10,
                  divisions: 9,
                  onChanged: (v) => setState(() => s.maxOpenTrades = v.round()),
                ),
              ),
              ListTile(
                title: Text('Stop Loss: ${s.slPips.toInt()} pips | Take Profit: ${s.tpPips.toInt()} pips'),
                subtitle: Slider(
                  value: s.slPips,
                  min: 10,
                  max: 150,
                  divisions: 14,
                  onChanged: (v) => setState(() => s.slPips = v),
                ),
              ),
              SwitchListTile(
                title: const Text('Automatic Lot Sizing'),
                value: s.autoLotSize,
                onChanged: (v) => setState(() => s.autoLotSize = v),
              ),
              SwitchListTile(
                title: const Text('Automatic Break-Even'),
                value: s.breakEvenEnabled,
                onChanged: (v) => setState(() => s.breakEvenEnabled = v),
              ),
              SwitchListTile(
                title: const Text('Trailing Stop Loss'),
                value: s.trailingStopEnabled,
                onChanged: (v) => setState(() => s.trailingStopEnabled = v),
              ),
              SwitchListTile(
                title: const Text('High-Impact News Filter'),
                value: s.newsFilterEnabled,
                onChanged: (v) => setState(() => s.newsFilterEnabled = v),
              ),
              SwitchListTile(
                title: const Text('Sound Notifications'),
                value: s.soundNotifications,
                onChanged: (v) => setState(() => s.soundNotifications = v),
              ),
              Padding(
                padding: const EdgeInsets.all(14),
                child: DropdownButtonFormField<String>(
                  value: s.language,
                  dropdownColor: const Color(0xFF060A14),
                  decoration: const InputDecoration(labelText: 'Language', border: OutlineInputBorder()),
                  items: const [
                    DropdownMenuItem(value: 'en', child: Text('English')),
                    DropdownMenuItem(value: 'om', child: Text('Afaan Oromoo')),
                    DropdownMenuItem(value: 'ar', child: Text('العربية (Arabic)')),
                  ],
                  onChanged: (v) => setState(() => s.language = v!),
                ),
              ),
            ],
          ),
        ),
        const SizedBox(height: 10),
        Card(
          color: const Color(0xFF0B1120),
          child: Padding(
            padding: const EdgeInsets.all(14),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const Text('Backend & Exness MT5 Bridge', style: TextStyle(fontWeight: FontWeight.bold)),
                const SizedBox(height: 10),
                TextField(
                  controller: _backendUrlCtrl,
                  decoration: const InputDecoration(labelText: 'Backend Server URL (HTTPS)', border: OutlineInputBorder()),
                ),
                const SizedBox(height: 10),
                TextField(
                  controller: _mt5ServerCtrl,
                  decoration: const InputDecoration(labelText: 'Exness MT5 Server', border: OutlineInputBorder()),
                ),
                const SizedBox(height: 10),
                TextField(
                  controller: _mt5AccCtrl,
                  decoration: const InputDecoration(labelText: 'MT5 Account Number', border: OutlineInputBorder()),
                ),
                const SizedBox(height: 12),
                Row(
                  children: [
                    Expanded(
                      child: ElevatedButton(
                        style: ElevatedButton.styleFrom(backgroundColor: const Color(0xFF2563EB), minimumSize: const Size.fromHeight(44)),
                        onPressed: () async {
                          await _ctrl.saveSettings(
                            s,
                            nextBackendUrl: _backendUrlCtrl.text,
                            nextServer: _mt5ServerCtrl.text,
                            nextAccount: _mt5AccCtrl.text,
                          );
                          final ok = await _ctrl.tryConnectBackend();
                          _showMessage(ok ? 'Settings saved & connected to backend.' : 'Settings saved (Standalone DEMO active).');
                        },
                        child: const Text('Save & Connect', style: TextStyle(color: Colors.white, fontWeight: FontWeight.bold)),
                      ),
                    ),
                  ],
                ),
              ],
            ),
          ),
        ),
      ],
    );
  }

  // ---------------------------------------------------------------------------
  // 6. REGISTRATION / LOGIN / FORGOT PASSWORD SCREEN
  // ---------------------------------------------------------------------------
  Widget _buildAccountTab() {
    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        Card(
          color: const Color(0xFF0B1120),
          child: ListTile(
            leading: _robotLogoAvatar(size: 40),
            title: Text(_ctrl.userName, style: const TextStyle(fontWeight: FontWeight.bold)),
            subtitle: Text('${_ctrl.userEmail} · ${_ctrl.settings.accountMode}'),
            trailing: TextButton(
              onPressed: () async {
                await _ctrl.logout();
                if (mounted) {
                  setState(() => _tabIndex = 0);
                  _showMessage('Signed out.');
                }
              },
              child: const Text('Sign Out', style: TextStyle(color: Color(0xFFEF4444), fontSize: 12)),
            ),
          ),
        ),
        const SizedBox(height: 14),
        ..._buildAuthFormWidgets(),
      ],
    );
  }

  List<Widget> _buildAuthFormWidgets() {
    return [
      SegmentedButton<int>(
        segments: const [
          ButtonSegment(value: 0, label: Text('Register')),
          ButtonSegment(value: 1, label: Text('Login')),
          ButtonSegment(value: 2, label: Text('Forgot')),
        ],
        selected: {_authMode},
        onSelectionChanged: (sel) => setState(() {
          _authMode = sel.first;
          _authNotice = null;
        }),
      ),
      const SizedBox(height: 14),
      if (_authNotice != null)
        Padding(
          padding: const EdgeInsets.only(bottom: 12),
          child: Text(_authNotice!, style: const TextStyle(color: Color(0xFFFCD34D), fontSize: 12)),
        ),
      if (_authMode == 0) ...[
        TextField(controller: _nameCtrl, decoration: const InputDecoration(labelText: 'Full Name', border: OutlineInputBorder())),
        const SizedBox(height: 10),
      ],
      TextField(controller: _emailCtrl, decoration: const InputDecoration(labelText: 'Email Address', border: OutlineInputBorder())),
      const SizedBox(height: 10),
      if (_authMode != 2) ...[
        TextField(controller: _passCtrl, obscureText: true, decoration: const InputDecoration(labelText: 'Password (8+ chars)', border: OutlineInputBorder())),
        const SizedBox(height: 10),
      ],
      if (_authMode == 0) ...[
        TextField(controller: _confirmPassCtrl, obscureText: true, decoration: const InputDecoration(labelText: 'Confirm Password', border: OutlineInputBorder())),
        const SizedBox(height: 14),
      ],
      ElevatedButton(
        style: ElevatedButton.styleFrom(backgroundColor: const Color(0xFF2563EB), minimumSize: const Size.fromHeight(46)),
        onPressed: () async {
          if (_authMode == 0) {
            final err = await _ctrl.registerAccount(_nameCtrl.text, _emailCtrl.text, _passCtrl.text, _confirmPassCtrl.text);
            if (err != null) {
              _showMessage(err, isError: true);
            } else {
              _showMessage('Account created in Exness DEMO mode.');
            }
          } else if (_authMode == 1) {
            final err = await _ctrl.loginAccount(_emailCtrl.text, _passCtrl.text);
            if (err != null) {
              _showMessage(err, isError: true);
            } else {
              _showMessage('Signed in successfully.');
            }
          } else {
            if (!_emailCtrl.text.contains('@')) {
              _showMessage('Enter a valid email address.', isError: true);
            } else {
              setState(() => _authNotice = 'Password reset instructions prepared for ${_emailCtrl.text.trim()}.');
            }
          }
        },
        child: Text(
          _authMode == 0 ? 'Create Account' : (_authMode == 1 ? 'Login' : 'Request Password Reset'),
          style: const TextStyle(color: Colors.white, fontWeight: FontWeight.bold),
        ),
      ),
    ];
  }

  Widget _kpiTile(String label, String val, Color valueColor) {
    return Container(
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: const Color(0xD90B1120),
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: Colors.white10),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        mainAxisAlignment: MainAxisAlignment.center,
        children: [
          Text(label, style: const TextStyle(fontSize: 11, color: Colors.white60)),
          const SizedBox(height: 4),
          FittedBox(
            fit: BoxFit.scaleDown,
            child: Text(
              val,
              style: TextStyle(fontSize: 17, fontWeight: FontWeight.bold, fontFamily: 'monospace', color: valueColor),
            ),
          ),
        ],
      ),
    );
  }
}
