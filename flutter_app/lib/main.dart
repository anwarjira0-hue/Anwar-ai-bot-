import 'dart:async';
import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:http/http.dart' as http;
import 'package:web_socket_channel/web_socket_channel.dart';

void main() {
  runApp(const AnwarAiTradingApp());
}

const String kApiBaseUrl = String.fromEnvironment(
  'API_BASE_URL',
  defaultValue: 'https://ais-pre-thcq77jquebg72mpjqoo2l-906582458571.europe-west2.run.app',
);

class AnwarAiTradingApp extends StatelessWidget {
  const AnwarAiTradingApp({super.key});

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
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

class ApiClient {
  static String? bearerToken;

  static Map<String, String> _headers() => {
        'Content-Type': 'application/json',
        if (bearerToken != null) 'Authorization': 'Bearer $bearerToken',
      };

  static Future<Map<String, dynamic>> post(String path, [Map<String, dynamic>? body]) async {
    final res = await http.post(
      Uri.parse('$kApiBaseUrl$path'),
      headers: _headers(),
      body: body != null ? jsonEncode(body) : null,
    );
    final data = jsonDecode(res.body) as Map<String, dynamic>;
    if (res.statusCode >= 400) {
      throw Exception(data['error'] ?? 'Request failed');
    }
    return data;
  }

  static Future<Map<String, dynamic>> get(String path) async {
    final res = await http.get(Uri.parse('$kApiBaseUrl$path'), headers: _headers());
    final data = jsonDecode(res.body) as Map<String, dynamic>;
    if (res.statusCode >= 400) {
      throw Exception(data['error'] ?? 'Request failed');
    }
    return data;
  }

  static Future<Map<String, dynamic>> put(String path, Map<String, dynamic> body) async {
    final res = await http.put(
      Uri.parse('$kApiBaseUrl$path'),
      headers: _headers(),
      body: jsonEncode(body),
    );
    final data = jsonDecode(res.body) as Map<String, dynamic>;
    if (res.statusCode >= 400) {
      throw Exception(data['error'] ?? 'Request failed');
    }
    return data;
  }
}

class MainTerminalShell extends StatefulWidget {
  const MainTerminalShell({super.key});

  @override
  State<MainTerminalShell> createState() => _MainTerminalShellState();
}

class _MainTerminalShellState extends State<MainTerminalShell> {
  int _tabIndex = 0;
  Map<String, dynamic>? _dashboard;
  List<dynamic> _history = [];
  Map<String, dynamic>? _analytics;
  WebSocketChannel? _ws;
  Timer? _pollTimer;
  String _selectedSymbol = 'XAUUSD';
  String _selectedTf = '15M';
  bool _loading = true;
  final TextEditingController _emailCtrl = TextEditingController();
  final TextEditingController _passCtrl = TextEditingController();

  @override
  void initState() {
    super.initState();
    _initSession();
  }

  Future<void> _initSession() async {
    try {
      final res = await ApiClient.post('/api/auth/demo-session');
      ApiClient.bearerToken = res['token'] as String?;
      await _refreshAll();
      _connectWebSocket();
      _pollTimer = Timer.periodic(const Duration(seconds: 3), (_) => _refreshAll());
    } catch (e) {
      debugPrint('Init error: $e');
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  void _connectWebSocket() {
    final token = ApiClient.bearerToken;
    if (token == null) return;
    final wsUri = Uri.parse(kApiBaseUrl.replaceFirst('https://', 'wss://').replaceFirst('http://', 'ws://'))
        .replace(path: '/ws', queryParameters: {'token': token});
    _ws = WebSocketChannel.connect(wsUri);
    _ws!.stream.listen((raw) {
      final msg = jsonDecode(raw as String) as Map<String, dynamic>;
      if (msg['type'] == 'market:ticks' && _dashboard != null && mounted) {
        setState(() {
          _dashboard!['ticks'] = msg['data']['ticks'];
          _dashboard!['signals'] = msg['data']['signals'];
        });
      }
    });
  }

  Future<void> _refreshAll() async {
    if (ApiClient.bearerToken == null) return;
    final dash = await ApiClient.get('/api/dashboard');
    final hist = await ApiClient.get('/api/history');
    final anal = await ApiClient.get('/api/analytics');
    if (mounted) {
      setState(() {
        _dashboard = dash;
        _history = hist['trades'] as List<dynamic>;
        _analytics = anal;
      });
    }
  }

  Future<void> _triggerEmergencyStop() async {
    final closeAll = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        backgroundColor: const Color(0xFF0B1120),
        title: const Text('EMERGENCY STOP', style: TextStyle(color: Color(0xFFEF4444), fontWeight: FontWeight.bold)),
        content: const Text('Halt all new trades and send stop command to Exness MT5 EA. Close open positions too?'),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, null), child: const Text('Cancel')),
          OutlinedButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Stop New Only')),
          ElevatedButton(
            style: ElevatedButton.styleFrom(backgroundColor: const Color(0xFFEF4444)),
            onPressed: () => Navigator.pop(ctx, true),
            child: const Text('Stop & Close All'),
          ),
        ],
      ),
    );
    if (closeAll == null) return;
    await ApiClient.post('/api/emergency-stop', {'closeAll': closeAll});
    await _refreshAll();
  }

  @override
  void dispose() {
    _pollTimer?.cancel();
    _ws?.sink.close();
    _emailCtrl.dispose();
    _passCtrl.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final pages = [
      _buildDashboardTab(),
      _buildChartTab(),
      _buildHistoryTab(),
      _buildAnalyticsTab(),
      _buildSettingsTab(),
      _buildAuthTab(),
    ];

    return Scaffold(
      appBar: AppBar(
        title: const Row(
          children: [
            Icon(Icons.workspace_premium, color: Color(0xFFD4AF37)),
            SizedBox(width: 8),
            Text('Anwar ai bot 🤖', style: TextStyle(fontSize: 16, fontWeight: FontWeight.bold)),
          ],
        ),
        actions: [
          Padding(
            padding: const EdgeInsets.only(right: 12),
            child: ElevatedButton.icon(
              style: ElevatedButton.styleFrom(backgroundColor: const Color(0xFFDC2626)),
              onPressed: _triggerEmergencyStop,
              icon: const Icon(Icons.stop_circle, size: 18, color: Colors.white),
              label: const Text('STOP', style: TextStyle(color: Colors.white, fontWeight: FontWeight.bold)),
            ),
          ),
        ],
      ),
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : SafeArea(child: pages[_tabIndex]),
      bottomNavigationBar: BottomNavigationBar(
        currentIndex: _tabIndex,
        type: BottomNavigationBarType.fixed,
        backgroundColor: const Color(0xFF080D1A),
        selectedItemColor: const Color(0xFF3B82F6),
        unselectedItemColor: Colors.grey,
        onTap: (idx) => setState(() => _tabIndex = idx),
        items: const [
          BottomNavigationBarItem(icon: Icon(Icons.dashboard), label: 'Dashboard'),
          BottomNavigationBarItem(icon: Icon(Icons.candlestick_chart), label: 'Chart'),
          BottomNavigationBarItem(icon: Icon(Icons.history), label: 'History'),
          BottomNavigationBarItem(icon: Icon(Icons.analytics), label: 'Analytics'),
          BottomNavigationBarItem(icon: Icon(Icons.settings), label: 'Settings'),
          BottomNavigationBarItem(icon: Icon(Icons.person), label: 'Account'),
        ],
      ),
    );
  }

  Widget _buildDashboardTab() {
    if (_dashboard == null) return const Center(child: Text('Loading metrics...'));
    final metrics = _dashboard!['metrics'] as Map<String, dynamic>;
    final positions = _dashboard!['openPositions'] as List<dynamic>;
    final signals = _dashboard!['signals'] as List<dynamic>;

    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        Wrap(
          spacing: 12,
          runSpacing: 12,
          children: [
            _kpiCard('Balance', '\$${metrics['balance']}'),
            _kpiCard('Equity', '\$${metrics['equity']}', valueColor: const Color(0xFFD4AF37)),
            _kpiCard("Today's P&L", '\$${metrics['todaysPnl']}'),
            _kpiCard('Win Rate', '${metrics['winRate']}%', valueColor: const Color(0xFF3B82F6)),
          ],
        ),
        const SizedBox(height: 20),
        Text('Open Positions (${positions.length}/10)', style: const TextStyle(fontSize: 16, fontWeight: FontWeight.bold)),
        const SizedBox(height: 8),
        ...positions.map((p) => Card(
              color: const Color(0xFF0B1120),
              child: ListTile(
                title: Text('${p['symbol']} · ${p['side']} (${p['lot_size']} lot)'),
                subtitle: Text('Entry ${p['entry_price']} | SL ${p['sl_price']} | TP ${p['tp_price']}'),
                trailing: Text('\$${p['profit_usd']}',
                    style: TextStyle(
                      fontWeight: FontWeight.bold,
                      color: (p['profit_usd'] as num) >= 0 ? const Color(0xFF10B981) : const Color(0xFFEF4444),
                    )),
              ),
            )),
        const SizedBox(height: 20),
        const Text('AI Trading Signals', style: TextStyle(fontSize: 16, fontWeight: FontWeight.bold)),
        const SizedBox(height: 8),
        ...signals.map((s) => Card(
              color: const Color(0xFF0B1120),
              child: ListTile(
                title: Text('${s['symbol']} · ${s['signal']} (${s['confidence']}/100)'),
                subtitle: Text('RSI ${s['rsi14']} · Entry ${s['entryPrice']}'),
              ),
            )),
      ],
    );
  }

  Widget _buildChartTab() {
    return Padding(
      padding: const EdgeInsets.all(16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          DropdownButtonFormField<String>(
            value: _selectedSymbol,
            dropdownColor: const Color(0xFF0B1120),
            items: ['XAUUSD', 'BTCUSD', 'EURUSD', 'GBPUSD', 'USDJPY', 'AUDUSD']
                .map((s) => DropdownMenuItem(value: s, child: Text(s)))
                .toList(),
            onChanged: (v) => setState(() => _selectedSymbol = v!),
          ),
          const SizedBox(height: 12),
          Wrap(
            spacing: 8,
            children: ['1M', '5M', '15M', '30M', '1H', '4H', '1D']
                .map((tf) => ChoiceChip(
                      label: Text(tf),
                      selected: _selectedTf == tf,
                      onSelected: (_) => setState(() => _selectedTf = tf),
                    ))
                .toList(),
          ),
          const Spacer(),
          Row(
            children: [
              Expanded(
                child: ElevatedButton(
                  style: ElevatedButton.styleFrom(backgroundColor: const Color(0xFF10B981), minimumSize: const Size.fromHeight(48)),
                  onPressed: () async {
                    await ApiClient.post('/api/trades/open', {'symbol': _selectedSymbol, 'side': 'BUY', 'timeframe': _selectedTf});
                    await _refreshAll();
                  },
                  child: const Text('BUY', style: TextStyle(fontWeight: FontWeight.bold, color: Colors.white)),
                ),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: ElevatedButton(
                  style: ElevatedButton.styleFrom(backgroundColor: const Color(0xFFEF4444), minimumSize: const Size.fromHeight(48)),
                  onPressed: () async {
                    await ApiClient.post('/api/trades/open', {'symbol': _selectedSymbol, 'side': 'SELL', 'timeframe': _selectedTf});
                    await _refreshAll();
                  },
                  child: const Text('SELL', style: TextStyle(fontWeight: FontWeight.bold, color: Colors.white)),
                ),
              ),
            ],
          )
        ],
      ),
    );
  }

  Widget _buildHistoryTab() {
    return ListView.builder(
      padding: const EdgeInsets.all(16),
      itemCount: _history.length,
      itemBuilder: (ctx, i) {
        final t = _history[i] as Map<String, dynamic>;
        final pnl = (t['profit_usd'] as num).toDouble();
        return Card(
          color: const Color(0xFF0B1120),
          child: ListTile(
            title: Text('${t['symbol']} ${t['side']} (${t['lot_size']} lot)'),
            subtitle: Text('${t['close_reason']} · Entry ${t['entry_price']} -> Exit ${t['exit_price']}'),
            trailing: Text('${pnl >= 0 ? '+' : ''}\$${pnl.toStringAsFixed(2)}',
                style: TextStyle(color: pnl >= 0 ? const Color(0xFF10B981) : const Color(0xFFEF4444), fontWeight: FontWeight.bold)),
          ),
        );
      },
    );
  }

  Widget _buildAnalyticsTab() {
    if (_analytics == null) return const Center(child: Text('Loading analytics...'));
    final s = _analytics!['summary'] as Map<String, dynamic>;
    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        _kpiCard('Measured Win Rate', '${s['winRatePct']}%'),
        const SizedBox(height: 12),
        _kpiCard('Profit Factor', '${s['profitFactor']}'),
        const SizedBox(height: 12),
        _kpiCard('Max Drawdown', '${s['maxDrawdownPct']}%', valueColor: const Color(0xFFEF4444)),
        const SizedBox(height: 12),
        _kpiCard('Net Realized Profit', '\$${s['netProfitUsd']}'),
      ],
    );
  }

  Widget _buildSettingsTab() {
    if (_dashboard == null) return const SizedBox();
    final settings = _dashboard!['settings'] as Map<String, dynamic>;
    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        ListTile(
          title: const Text('Account Mode'),
          subtitle: Text('${settings['account_mode']} (Real trading disabled until owner confirmed)'),
        ),
        ListTile(
          title: const Text('Risk Percentage'),
          subtitle: Text('${settings['risk_percent']}% per trade · Max Open Trades: ${settings['max_open_trades']}'),
        ),
        ElevatedButton(
          onPressed: () async {
            await ApiClient.put('/api/settings', {'account_mode': 'DEMO', 'auto_trading_enabled': true});
            await _refreshAll();
          },
          child: const Text('Sync & Save Settings'),
        ),
      ],
    );
  }

  Widget _buildAuthTab() {
    return Padding(
      padding: const EdgeInsets.all(16),
      child: Column(
        children: [
          TextField(controller: _emailCtrl, decoration: const InputDecoration(labelText: 'Email Address')),
          const SizedBox(height: 12),
          TextField(controller: _passCtrl, obscureText: true, decoration: const InputDecoration(labelText: 'Password')),
          const SizedBox(height: 20),
          ElevatedButton(
            onPressed: () async {
              final res = await ApiClient.post('/api/auth/login', {'email': _emailCtrl.text, 'password': _passCtrl.text});
              ApiClient.bearerToken = res['token'] as String?;
              await _refreshAll();
            },
            child: const Text('Login'),
          ),
        ],
      ),
    );
  }

  Widget _kpiCard(String label, String val, {Color valueColor = Colors.white}) {
    return Container(
      width: 165,
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: const Color(0xFF0B1120),
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: Colors.white10),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(label, style: const TextStyle(fontSize: 12, color: Colors.grey)),
          const SizedBox(height: 6),
          Text(val, style: TextStyle(fontSize: 18, fontWeight: FontWeight.bold, color: valueColor)),
        ],
      ),
    );
  }
}
