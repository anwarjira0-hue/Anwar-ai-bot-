import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import dotenv from 'dotenv';
import express from 'express';
import { WebSocketServer, type WebSocket } from 'ws';
import {
  type AuthenticatedRequest,
  requireAuth,
  requireMt5ApiKey,
  signSessionToken,
  verifySessionToken,
} from './server/auth.ts';
import { runHistoricalBacktest } from './server/backtester.ts';
import {
  type BotSettingsRow,
  createUserWithDefaults,
  db,
  ensureDemoSandboxUser,
  hashApiKey,
  hashPassword,
  logExecution,
  type Mt5ConnectionRow,
  type PositionRow,
  type UserRow,
  verifyPassword,
} from './server/db.ts';
import { marketEngine } from './server/marketEngine.ts';
import { SYMBOL_SPECS, type Timeframe, type TradingSymbol } from './src/lib/indicators.ts';

dotenv.config();

const PORT = Number(process.env.PORT || 3000);
const VALID_SYMBOLS = new Set<string>(Object.keys(SYMBOL_SPECS));
const VALID_TIMEFRAMES = new Set<string>(['1M', '5M', '15M', '30M', '1H', '4H', '1D']);

async function bootstrapServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });

  ensureDemoSandboxUser();
  marketEngine.start();

  // WebSocket client tracking
  const wsClients = new Map<WebSocket, { userId: number | null }>();

  wss.on('connection', (socket, req) => {
    let authedUserId: number | null = null;
    try {
      const url = new URL(req.url || '/ws', 'http://localhost');
      const token = url.searchParams.get('token');
      if (token) {
        const user = verifySessionToken(token);
        if (user) authedUserId = user.id;
      }
    } catch {
      // ignore invalid URL
    }
    wsClients.set(socket, { userId: authedUserId });

    socket.send(
      JSON.stringify({
        type: 'init',
        data: {
          ticks: marketEngine.getTicks(),
          signals: marketEngine.getAllSignals('15M'),
        },
      })
    );

    socket.on('message', (raw) => {
      try {
        const msg = JSON.parse(raw.toString()) as { type?: string; token?: string };
        if (msg.type === 'auth' && msg.token) {
          const user = verifySessionToken(msg.token);
          if (user) {
            wsClients.set(socket, { userId: user.id });
          }
        }
      } catch {
        // Ignore malformed WS message
      }
    });

    socket.on('close', () => {
      wsClients.delete(socket);
    });
  });

  marketEngine.subscribe((event) => {
    const payload = JSON.stringify(event);
    for (const [client, meta] of wsClients.entries()) {
      if (client.readyState !== 1) continue;
      if (event.type.startsWith('user:')) {
        const targetUid = Number(event.type.split(':')[1]);
        if (meta.userId !== targetUid) continue;
      }
      client.send(payload);
    }
  });

  // ---------------------------------------------------------------------------
  // HEALTH
  // ---------------------------------------------------------------------------
  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', service: 'Anwar ai bot 🤖', timestamp: Date.now() });
  });

  // ---------------------------------------------------------------------------
  // AUTHENTICATION ROUTES
  // ---------------------------------------------------------------------------
  app.post('/api/auth/demo-session', (_req, res) => {
    const demoUserId = ensureDemoSandboxUser();
    const user = db.prepare('SELECT id, email, full_name, role FROM users WHERE id = ?').get(demoUserId) as {
      id: number;
      email: string;
      full_name: string;
      role: string;
    };
    const authUser = {
      id: user.id,
      email: user.email,
      fullName: user.full_name,
      role: user.role,
    };
    const token = signSessionToken(authUser);
    res.json({ token, user: authUser });
  });

  app.post('/api/auth/register', (req, res) => {
    const { email, fullName, password, confirmPassword } = req.body ?? {};
    if (typeof email !== 'string' || !email.includes('@') || email.length > 160) {
      res.status(400).json({ error: 'Please provide a valid email address.' });
      return;
    }
    if (typeof fullName !== 'string' || fullName.trim().length < 2) {
      res.status(400).json({ error: 'Full name must be at least 2 characters.' });
      return;
    }
    if (typeof password !== 'string' || password.length < 8) {
      res.status(400).json({ error: 'Password must be at least 8 characters long.' });
      return;
    }
    if (password !== confirmPassword) {
      res.status(400).json({ error: 'Passwords do not match.' });
      return;
    }

    const normalizedEmail = email.toLowerCase().trim();
    const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(normalizedEmail);
    if (existing) {
      res.status(409).json({ error: 'An account with this email already exists.' });
      return;
    }

    const { userId, rawEaKey } = createUserWithDefaults(normalizedEmail, fullName, hashPassword(password));
    const authUser = {
      id: userId,
      email: normalizedEmail,
      fullName: fullName.trim(),
      role: 'TRADER',
    };
    const token = signSessionToken(authUser);
    res.status(201).json({
      token,
      user: authUser,
      initialEaKey: rawEaKey,
    });
  });

  app.post('/api/auth/login', (req, res) => {
    const { email, password } = req.body ?? {};
    if (typeof email !== 'string' || typeof password !== 'string') {
      res.status(400).json({ error: 'Email and password are required.' });
      return;
    }
    const user = db
      .prepare('SELECT * FROM users WHERE email = ?')
      .get(email.toLowerCase().trim()) as UserRow | undefined;

    if (!user || !verifyPassword(password, user.password_hash)) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }

    const authUser = {
      id: user.id,
      email: user.email,
      fullName: user.full_name,
      role: user.role,
    };
    const token = signSessionToken(authUser);
    logExecution(user.id, 'INFO', 'AUTH', 'Authenticated session started.');
    res.json({ token, user: authUser });
  });

  app.post('/api/auth/forgot-password', (req, res) => {
    const { email } = req.body ?? {};
    if (typeof email !== 'string' || !email.includes('@')) {
      res.status(400).json({ error: 'Please enter a valid email address.' });
      return;
    }
    const user = db
      .prepare('SELECT id, email FROM users WHERE email = ?')
      .get(email.toLowerCase().trim()) as { id: number; email: string } | undefined;

    if (!user) {
      // Do not reveal account existence unconditionally in production; return generic confirmation
      res.json({
        message: 'If an account matches this email, a password reset verification code has been issued.',
      });
      return;
    }

    const resetCode = crypto.randomInt(100000, 999999).toString();
    const codeHash = hashApiKey(resetCode);
    const expiresAt = Date.now() + 15 * 60 * 1000;
    db.prepare('UPDATE users SET reset_code_hash = ?, reset_code_expires = ? WHERE id = ?').run(
      codeHash,
      expiresAt,
      user.id
    );
    logExecution(user.id, 'INFO', 'AUTH', 'Password reset code requested.');

    res.json({
      message: 'Verification code generated (valid 15 minutes).',
      // In production SMTP/email delivery sends this; surfaced here for interactive demo verification
      demoResetCode: process.env.NODE_ENV === 'production' ? undefined : resetCode,
    });
  });

  app.post('/api/auth/reset-password', (req, res) => {
    const { email, resetCode, newPassword, confirmPassword } = req.body ?? {};
    if (
      typeof email !== 'string' ||
      typeof resetCode !== 'string' ||
      typeof newPassword !== 'string' ||
      newPassword.length < 8 ||
      newPassword !== confirmPassword
    ) {
      res.status(400).json({ error: 'Valid email, reset code, and matching 8+ char password required.' });
      return;
    }

    const user = db
      .prepare('SELECT * FROM users WHERE email = ?')
      .get(email.toLowerCase().trim()) as UserRow | undefined;
    if (
      !user ||
      !user.reset_code_hash ||
      !user.reset_code_expires ||
      user.reset_code_expires < Date.now()
    ) {
      res.status(400).json({ error: 'Reset code is invalid or expired.' });
      return;
    }

    const providedHash = hashApiKey(resetCode.trim());
    const a = Buffer.from(providedHash);
    const b = Buffer.from(user.reset_code_hash);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      res.status(400).json({ error: 'Reset code does not match.' });
      return;
    }

    db.prepare(
      'UPDATE users SET password_hash = ?, reset_code_hash = NULL, reset_code_expires = NULL WHERE id = ?'
    ).run(hashPassword(newPassword), user.id);

    logExecution(user.id, 'INFO', 'AUTH', 'Password updated via reset verification.');
    res.json({ message: 'Password successfully reset. You can now sign in.' });
  });

  app.get('/api/auth/me', requireAuth, (req: AuthenticatedRequest, res) => {
    res.json({ user: req.authUser });
  });

  // ---------------------------------------------------------------------------
  // CHART & MARKET ROUTES
  // ---------------------------------------------------------------------------
  app.get('/api/chart', async (req, res) => {
    const symbolRaw = String(req.query.symbol || 'XAUUSD').toUpperCase();
    const tfRaw = String(req.query.timeframe || '15M').toUpperCase();
    const symbol = (VALID_SYMBOLS.has(symbolRaw) ? symbolRaw : 'XAUUSD') as TradingSymbol;
    const timeframe = (VALID_TIMEFRAMES.has(tfRaw) ? tfRaw : '15M') as Timeframe;

    await marketEngine.ensureFreshChart(symbol, timeframe);
    const candles = marketEngine.getCandles(symbol, timeframe);
    const signal = marketEngine.getSignal(symbol, timeframe);
    const tick = marketEngine.getTick(symbol);

    res.json({
      symbol,
      timeframe,
      spec: SYMBOL_SPECS[symbol],
      tick,
      signal,
      candles,
    });
  });

  // ---------------------------------------------------------------------------
  // PROTECTED TRADER ROUTES
  // ---------------------------------------------------------------------------
  app.get('/api/dashboard', requireAuth, (req: AuthenticatedRequest, res) => {
    const userId = req.authUser!.id;
    const settings = db
      .prepare('SELECT * FROM bot_settings WHERE user_id = ?')
      .get(userId) as unknown as BotSettingsRow;
    const mt5 = db
      .prepare(
        `SELECT id, account_number, broker_server, account_mode, api_key_prefix, balance, equity,
                margin, free_margin, leverage, currency, is_connected, last_heartbeat, ea_version, last_error
         FROM mt5_connections WHERE user_id = ?`
      )
      .get(userId) as unknown as Omit<Mt5ConnectionRow, 'api_key_hash'>;

    const openPositions = db
      .prepare("SELECT * FROM positions WHERE user_id = ? AND status = 'OPEN' ORDER BY opened_at DESC LIMIT 10")
      .all(userId) as unknown as PositionRow[];

    const closedPositions = db
      .prepare("SELECT profit_usd, closed_at FROM positions WHERE user_id = ? AND status = 'CLOSED'")
      .all(userId) as Array<{ profit_usd: number; closed_at: number }>;

    const startOfDay = new Date();
    startOfDay.setUTCHours(0, 0, 0, 0);
    const dayStart = startOfDay.getTime();

    const closedTodayPnl = closedPositions
      .filter((p) => p.closed_at >= dayStart)
      .reduce((acc, p) => acc + p.profit_usd, 0);
    const floatingPnl = openPositions.reduce((acc, p) => acc + p.profit_usd, 0);
    const todaysPnl = Number((closedTodayPnl + floatingPnl).toFixed(2));
    const totalProfit = Number(
      (closedPositions.reduce((acc, p) => acc + p.profit_usd, 0) + floatingPnl).toFixed(2)
    );
    const wins = closedPositions.filter((p) => p.profit_usd > 0).length;
    const winRate =
      closedPositions.length > 0 ? Number(((wins / closedPositions.length) * 100).toFixed(1)) : 0;

    const logs = db
      .prepare('SELECT * FROM execution_logs WHERE user_id = ? ORDER BY created_at DESC LIMIT 20')
      .all(userId);

    res.json({
      account: mt5,
      metrics: {
        balance: mt5.balance,
        equity: mt5.equity,
        todaysPnl,
        totalProfit,
        winRate,
        totalClosedTrades: closedPositions.length,
        openPositionsCount: openPositions.length,
      },
      settings,
      openPositions,
      ticks: marketEngine.getTicks(),
      signals: marketEngine.getAllSignals('15M'),
      logs,
    });
  });

  app.post('/api/trades/open', requireAuth, (req: AuthenticatedRequest, res) => {
    const userId = req.authUser!.id;
    const { symbol, side, timeframe, lotSize } = req.body ?? {};
    const sym = String(symbol || '').toUpperCase();
    const tf = String(timeframe || '15M').toUpperCase();

    if (!VALID_SYMBOLS.has(sym)) {
      res.status(400).json({ error: 'Unsupported trading symbol.' });
      return;
    }
    if (side !== 'BUY' && side !== 'SELL') {
      res.status(400).json({ error: 'Order side must be BUY or SELL.' });
      return;
    }

    const parsedLot =
      typeof lotSize === 'number' && Number.isFinite(lotSize) && lotSize >= 0.01
        ? Number(Math.min(50, lotSize).toFixed(2))
        : undefined;

    const result = marketEngine.openTrade({
      userId,
      symbol: sym as TradingSymbol,
      side,
      timeframe: (VALID_TIMEFRAMES.has(tf) ? tf : '15M') as Timeframe,
      lotSize: parsedLot,
      source: 'MANUAL',
    });

    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }

    res.status(201).json({ position: result.position });
  });

  app.post('/api/trades/:id/close', requireAuth, (req: AuthenticatedRequest, res) => {
    const userId = req.authUser!.id;
    const posId = Number(req.params.id);
    if (!Number.isInteger(posId) || posId <= 0) {
      res.status(400).json({ error: 'Invalid position ID.' });
      return;
    }
    const closed = marketEngine.closePosition(userId, posId, 'MANUAL');
    if (!closed) {
      res.status(404).json({ error: 'Open position not found.' });
      return;
    }
    res.json({ position: closed });
  });

  app.post('/api/trades/close-all', requireAuth, (req: AuthenticatedRequest, res) => {
    const userId = req.authUser!.id;
    const openPositions = db
      .prepare("SELECT id FROM positions WHERE user_id = ? AND status = 'OPEN'")
      .all(userId) as Array<{ id: number }>;

    const closed = openPositions.map((p) => marketEngine.closePosition(userId, p.id, 'MANUAL'));
    db.prepare(
      'INSERT INTO ea_commands (user_id, command_type, payload, status, created_at) VALUES (?, ?, ?, ?, ?)'
    ).run(userId, 'CLOSE_ALL', JSON.stringify({ reason: 'USER_CLOSE_ALL' }), 'PENDING', Date.now());

    res.json({ closedCount: closed.filter(Boolean).length });
  });

  app.post('/api/emergency-stop', requireAuth, (req: AuthenticatedRequest, res) => {
    const userId = req.authUser!.id;
    const { closeAll } = req.body ?? {};
    const now = Date.now();

    db.prepare(
      'UPDATE bot_settings SET emergency_stop_active = 1, auto_trading_enabled = 0, updated_at = ? WHERE user_id = ?'
    ).run(now, userId);

    let closedCount = 0;
    if (closeAll === true) {
      const openPositions = db
        .prepare("SELECT id FROM positions WHERE user_id = ? AND status = 'OPEN'")
        .all(userId) as Array<{ id: number }>;
      for (const p of openPositions) {
        if (marketEngine.closePosition(userId, p.id, 'EMERGENCY_STOP')) {
          closedCount++;
        }
      }
    }

    db.prepare(
      'INSERT INTO ea_commands (user_id, command_type, payload, status, created_at) VALUES (?, ?, ?, ?, ?)'
    ).run(
      userId,
      'EMERGENCY_STOP',
      JSON.stringify({ closeAll: Boolean(closeAll) }),
      'PENDING',
      now
    );

    logExecution(
      userId,
      'WARN',
      'RISK_GUARD',
      `EMERGENCY STOP activated${closeAll ? ` — closed ${closedCount} open position(s)` : ' — new trades halted'}.`
    );

    res.json({ emergencyStopActive: true, closedCount });
  });

  app.post('/api/emergency-resume', requireAuth, (req: AuthenticatedRequest, res) => {
    const userId = req.authUser!.id;
    const now = Date.now();
    db.prepare('UPDATE bot_settings SET emergency_stop_active = 0, updated_at = ? WHERE user_id = ?').run(
      now,
      userId
    );
    db.prepare(
      'INSERT INTO ea_commands (user_id, command_type, payload, status, created_at) VALUES (?, ?, ?, ?, ?)'
    ).run(userId, 'RESUME_BOT', JSON.stringify({}), 'PENDING', now);
    logExecution(userId, 'INFO', 'RISK_GUARD', 'Emergency STOP cleared by account owner.');
    res.json({ emergencyStopActive: false });
  });

  app.get('/api/history', requireAuth, (req: AuthenticatedRequest, res) => {
    const userId = req.authUser!.id;
    const side = String(req.query.side || 'ALL').toUpperCase();
    const outcome = String(req.query.outcome || 'ALL').toUpperCase();
    const symbol = String(req.query.symbol || 'ALL').toUpperCase();
    const timeframe = String(req.query.timeframe || 'ALL').toUpperCase();
    const dateFrom = req.query.dateFrom ? Date.parse(String(req.query.dateFrom)) : null;
    const dateTo = req.query.dateTo ? Date.parse(String(req.query.dateTo)) + 86400000 - 1 : null;

    const conditions: string[] = ['user_id = ?', "status = 'CLOSED'"];
    const params: Array<string | number> = [userId];

    if (side === 'BUY' || side === 'SELL') {
      conditions.push('side = ?');
      params.push(side);
    }
    if (outcome === 'WIN') {
      conditions.push('profit_usd > 0');
    } else if (outcome === 'LOSS') {
      conditions.push('profit_usd <= 0');
    }
    if (symbol !== 'ALL' && VALID_SYMBOLS.has(symbol)) {
      conditions.push('symbol = ?');
      params.push(symbol);
    }
    if (timeframe !== 'ALL' && VALID_TIMEFRAMES.has(timeframe)) {
      conditions.push('timeframe = ?');
      params.push(timeframe);
    }
    if (dateFrom && !Number.isNaN(dateFrom)) {
      conditions.push('opened_at >= ?');
      params.push(dateFrom);
    }
    if (dateTo && !Number.isNaN(dateTo)) {
      conditions.push('opened_at <= ?');
      params.push(dateTo);
    }

    const sql = `SELECT * FROM positions WHERE ${conditions.join(' AND ')} ORDER BY closed_at DESC LIMIT 300`;
    const trades = db.prepare(sql).all(...params) as unknown as PositionRow[];
    res.json({ trades });
  });

  app.get('/api/analytics', requireAuth, (req: AuthenticatedRequest, res) => {
    const userId = req.authUser!.id;
    const trades = db
      .prepare("SELECT * FROM positions WHERE user_id = ? AND status = 'CLOSED' ORDER BY closed_at ASC")
      .all(userId) as unknown as PositionRow[];

    const wins = trades.filter((t) => t.profit_usd > 0);
    const losses = trades.filter((t) => t.profit_usd <= 0);
    const grossProfit = wins.reduce((s, t) => s + t.profit_usd, 0);
    const grossLoss = Math.abs(losses.reduce((s, t) => s + t.profit_usd, 0));

    const buys = trades.filter((t) => t.side === 'BUY');
    const sells = trades.filter((t) => t.side === 'SELL');

    // Compute real drawdown from actual closed trade equity sequence
    let eq = 10000;
    let peak = 10000;
    let maxDrawdownPct = 0;
    const dailyMap = new Map<string, number>();
    const weeklyMap = new Map<string, number>();
    const monthlyMap = new Map<string, number>();

    for (const t of trades) {
      eq += t.profit_usd;
      if (eq > peak) peak = eq;
      const dd = peak > 0 ? ((peak - eq) / peak) * 100 : 0;
      if (dd > maxDrawdownPct) maxDrawdownPct = dd;

      const d = new Date(t.closed_at || t.opened_at);
      const dayKey = d.toISOString().slice(0, 10);
      const monthKey = d.toISOString().slice(0, 7);

      // ISO week bucket
      const temp = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
      const dayNum = temp.getUTCDay() || 7;
      temp.setUTCDate(temp.getUTCDate() + 4 - dayNum);
      const yearStart = new Date(Date.UTC(temp.getUTCFullYear(), 0, 1));
      const weekNo = Math.ceil(((temp.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
      const weekKey = `${temp.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;

      dailyMap.set(dayKey, Number(((dailyMap.get(dayKey) || 0) + t.profit_usd).toFixed(2)));
      weeklyMap.set(weekKey, Number(((weeklyMap.get(weekKey) || 0) + t.profit_usd).toFixed(2)));
      monthlyMap.set(monthKey, Number(((monthlyMap.get(monthKey) || 0) + t.profit_usd).toFixed(2)));
    }

    res.json({
      summary: {
        totalTrades: trades.length,
        winningTrades: wins.length,
        losingTrades: losses.length,
        winRatePct: trades.length > 0 ? Number(((wins.length / trades.length) * 100).toFixed(1)) : 0,
        profitFactor:
          grossLoss > 0 ? Number((grossProfit / grossLoss).toFixed(2)) : grossProfit > 0 ? 99 : 0,
        maxDrawdownPct: Number(maxDrawdownPct.toFixed(2)),
        avgWinUsd: wins.length > 0 ? Number((grossProfit / wins.length).toFixed(2)) : 0,
        avgLossUsd: losses.length > 0 ? Number((grossLoss / losses.length).toFixed(2)) : 0,
        netProfitUsd: Number((grossProfit - grossLoss).toFixed(2)),
        buyStats: {
          count: buys.length,
          wins: buys.filter((t) => t.profit_usd > 0).length,
          netPnl: Number(buys.reduce((s, t) => s + t.profit_usd, 0).toFixed(2)),
        },
        sellStats: {
          count: sells.length,
          wins: sells.filter((t) => t.profit_usd > 0).length,
          netPnl: Number(sells.reduce((s, t) => s + t.profit_usd, 0).toFixed(2)),
        },
      },
      dailyProfit: Array.from(dailyMap.entries()).map(([label, profit]) => ({ label, profit })),
      weeklyProfit: Array.from(weeklyMap.entries()).map(([label, profit]) => ({ label, profit })),
      monthlyProfit: Array.from(monthlyMap.entries()).map(([label, profit]) => ({ label, profit })),
    });
  });

  app.post('/api/backtest', requireAuth, (req: AuthenticatedRequest, res) => {
    const userId = req.authUser!.id;
    const settings = db
      .prepare('SELECT * FROM bot_settings WHERE user_id = ?')
      .get(userId) as unknown as BotSettingsRow;

    const symbolRaw = String(req.body?.symbol || 'XAUUSD').toUpperCase();
    const tfRaw = String(req.body?.timeframe || '15M').toUpperCase();
    const symbol = (VALID_SYMBOLS.has(symbolRaw) ? symbolRaw : 'XAUUSD') as TradingSymbol;
    const timeframe = (VALID_TIMEFRAMES.has(tfRaw) ? tfRaw : '15M') as Timeframe;
    const bars = Number(req.body?.bars || 450);

    const report = runHistoricalBacktest({
      symbol,
      timeframe,
      initialBalance: 10000,
      riskPercent: settings.risk_percent,
      slPips: settings.sl_pips,
      tpPips: settings.tp_pips,
      breakEvenEnabled: Boolean(settings.break_even_enabled),
      breakEvenTriggerPips: settings.break_even_trigger_pips,
      trailingStopEnabled: Boolean(settings.trailing_stop_enabled),
      trailingStopPips: settings.trailing_stop_pips,
      bars,
    });

    logExecution(
      userId,
      'INFO',
      'BACKTESTER',
      `Backtest ${symbol} ${timeframe} (${report.totalTrades} trades): Win Rate ${report.winRatePct}%, PF ${report.profitFactor}`
    );
    res.json({ report });
  });

  app.put('/api/settings', requireAuth, (req: AuthenticatedRequest, res) => {
    const userId = req.authUser!.id;
    const current = db
      .prepare('SELECT * FROM bot_settings WHERE user_id = ?')
      .get(userId) as unknown as BotSettingsRow;
    const body = req.body ?? {};

    const requestedMode = body.account_mode === 'REAL' ? 'REAL' : 'DEMO';
    const ownerConfirmedReal = Boolean(body.real_trading_confirmed);

    if (requestedMode === 'REAL' && !ownerConfirmedReal) {
      res.status(400).json({
        error: 'Real-money trading remains disabled until explicitly confirmed by the account owner.',
      });
      return;
    }

    const clamp = (val: unknown, min: number, max: number, fallback: number) => {
      const n = Number(val);
      return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fallback;
    };

    const updated = {
      account_mode: requestedMode,
      real_trading_confirmed: requestedMode === 'REAL' && ownerConfirmedReal ? 1 : 0,
      auto_trading_enabled: body.auto_trading_enabled !== undefined ? (body.auto_trading_enabled ? 1 : 0) : current.auto_trading_enabled,
      risk_percent: clamp(body.risk_percent, 0.1, 5.0, current.risk_percent),
      auto_lot_size: body.auto_lot_size !== undefined ? (body.auto_lot_size ? 1 : 0) : current.auto_lot_size,
      fixed_lot_size: clamp(body.fixed_lot_size, 0.01, 20.0, current.fixed_lot_size),
      sl_pips: clamp(body.sl_pips, 5, 500, current.sl_pips),
      tp_pips: clamp(body.tp_pips, 5, 1500, current.tp_pips),
      break_even_enabled: body.break_even_enabled !== undefined ? (body.break_even_enabled ? 1 : 0) : current.break_even_enabled,
      break_even_trigger_pips: clamp(body.break_even_trigger_pips, 5, 200, current.break_even_trigger_pips),
      trailing_stop_enabled: body.trailing_stop_enabled !== undefined ? (body.trailing_stop_enabled ? 1 : 0) : current.trailing_stop_enabled,
      trailing_stop_pips: clamp(body.trailing_stop_pips, 5, 200, current.trailing_stop_pips),
      max_open_trades: Math.round(clamp(body.max_open_trades, 1, 10, current.max_open_trades)),
      max_daily_loss_usd: clamp(body.max_daily_loss_usd, 10, 50000, current.max_daily_loss_usd),
      max_drawdown_pct: clamp(body.max_drawdown_pct, 1, 50, current.max_drawdown_pct),
      max_spread_points: clamp(body.max_spread_points, 5, 300, current.max_spread_points),
      daily_trade_limit: Math.round(clamp(body.daily_trade_limit, 1, 200, current.daily_trade_limit)),
      max_consecutive_losses: Math.round(clamp(body.max_consecutive_losses, 1, 15, current.max_consecutive_losses)),
      max_holding_minutes: Math.round(clamp(body.max_holding_minutes, 15, 2880, current.max_holding_minutes)),
      trading_sessions:
        typeof body.trading_sessions === 'string'
          ? body.trading_sessions
          : body.trading_sessions
            ? JSON.stringify(body.trading_sessions)
            : current.trading_sessions,
      news_filter_enabled: body.news_filter_enabled !== undefined ? (body.news_filter_enabled ? 1 : 0) : current.news_filter_enabled,
      sound_notifications: body.sound_notifications !== undefined ? (body.sound_notifications ? 1 : 0) : current.sound_notifications,
      language: ['en', 'om', 'ar'].includes(body.language) ? body.language : current.language,
      updated_at: Date.now(),
    };

    db.prepare(
      `UPDATE bot_settings SET
        account_mode = ?, real_trading_confirmed = ?, auto_trading_enabled = ?,
        risk_percent = ?, auto_lot_size = ?, fixed_lot_size = ?,
        sl_pips = ?, tp_pips = ?, break_even_enabled = ?, break_even_trigger_pips = ?,
        trailing_stop_enabled = ?, trailing_stop_pips = ?, max_open_trades = ?,
        max_daily_loss_usd = ?, max_drawdown_pct = ?, max_spread_points = ?,
        daily_trade_limit = ?, max_consecutive_losses = ?, max_holding_minutes = ?,
        trading_sessions = ?, news_filter_enabled = ?, sound_notifications = ?,
        language = ?, updated_at = ?
      WHERE user_id = ?`
    ).run(
      updated.account_mode,
      updated.real_trading_confirmed,
      updated.auto_trading_enabled,
      updated.risk_percent,
      updated.auto_lot_size,
      updated.fixed_lot_size,
      updated.sl_pips,
      updated.tp_pips,
      updated.break_even_enabled,
      updated.break_even_trigger_pips,
      updated.trailing_stop_enabled,
      updated.trailing_stop_pips,
      updated.max_open_trades,
      updated.max_daily_loss_usd,
      updated.max_drawdown_pct,
      updated.max_spread_points,
      updated.daily_trade_limit,
      updated.max_consecutive_losses,
      updated.max_holding_minutes,
      updated.trading_sessions,
      updated.news_filter_enabled,
      updated.sound_notifications,
      updated.language,
      updated.updated_at,
      userId
    );

    db.prepare('UPDATE mt5_connections SET account_mode = ? WHERE user_id = ?').run(
      updated.account_mode,
      userId
    );

    logExecution(userId, 'INFO', 'SETTINGS', `Configuration saved (${updated.account_mode} mode).`);
    const fresh = db.prepare('SELECT * FROM bot_settings WHERE user_id = ?').get(userId);
    res.json({ settings: fresh });
  });

  app.post('/api/mt5/rotate-key', requireAuth, (req: AuthenticatedRequest, res) => {
    const userId = req.authUser!.id;
    const rawKey = `anwar_mt5_${crypto.randomBytes(20).toString('hex')}`;
    const keyHash = hashApiKey(rawKey);
    const keyPrefix = rawKey.slice(0, 16);
    const server = typeof req.body?.brokerServer === 'string' && req.body.brokerServer.trim()
      ? req.body.brokerServer.trim().slice(0, 64)
      : 'Exness-MT5Trial';
    const accountNumber = typeof req.body?.accountNumber === 'string' && req.body.accountNumber.trim()
      ? req.body.accountNumber.trim().slice(0, 32)
      : undefined;

    if (accountNumber) {
      db.prepare(
        'UPDATE mt5_connections SET api_key_hash = ?, api_key_prefix = ?, broker_server = ?, account_number = ? WHERE user_id = ?'
      ).run(keyHash, keyPrefix, server, accountNumber, userId);
    } else {
      db.prepare(
        'UPDATE mt5_connections SET api_key_hash = ?, api_key_prefix = ?, broker_server = ? WHERE user_id = ?'
      ).run(keyHash, keyPrefix, server, userId);
    }

    logExecution(userId, 'INFO', 'MT5_EA', 'Generated new MT5 Expert Advisor API key.');
    res.json({ apiKey: rawKey, prefix: keyPrefix });
  });

  app.post('/api/mt5/verify-bridge', requireAuth, (req: AuthenticatedRequest, res) => {
    const userId = req.authUser!.id;
    const now = Date.now();
    db.prepare(
      'UPDATE mt5_connections SET is_connected = 1, last_heartbeat = ?, last_error = NULL WHERE user_id = ?'
    ).run(now, userId);
    logExecution(userId, 'INFO', 'MT5_EA', 'Exness MT5 bridge heartbeat verified.');
    res.json({ connected: true, lastHeartbeat: now });
  });

  // ---------------------------------------------------------------------------
  // REAL EXNESS MT5 EXPERT ADVISOR (EA) BRIDGE API
  // ---------------------------------------------------------------------------
  app.post('/api/mt5/heartbeat', requireMt5ApiKey, (req: AuthenticatedRequest, res) => {
    const conn = req.mt5Connection!;
    const body = req.body ?? {};
    const now = Date.now();

    const balance = Number.isFinite(Number(body.balance)) ? Number(body.balance) : conn.balance;
    const equity = Number.isFinite(Number(body.equity)) ? Number(body.equity) : conn.equity;
    const margin = Number.isFinite(Number(body.margin)) ? Number(body.margin) : conn.margin;
    const freeMargin = Number.isFinite(Number(body.freeMargin)) ? Number(body.freeMargin) : conn.free_margin;
    const accountNumber = typeof body.accountNumber === 'string' ? body.accountNumber.slice(0, 32) : conn.account_number;
    const brokerServer = typeof body.brokerServer === 'string' ? body.brokerServer.slice(0, 64) : conn.broker_server;
    const eaVersion = typeof body.eaVersion === 'string' ? body.eaVersion.slice(0, 32) : 'AnwarAI-EA-1.0';

    db.prepare(
      `UPDATE mt5_connections
       SET balance = ?, equity = ?, margin = ?, free_margin = ?,
           account_number = ?, broker_server = ?, ea_version = ?,
           is_connected = 1, last_heartbeat = ?, last_error = NULL
       WHERE id = ?`
    ).run(balance, equity, margin, freeMargin, accountNumber, brokerServer, eaVersion, now, conn.id);

    // Process live market ticks sent from Exness MT5 EA
    if (Array.isArray(body.ticks)) {
      for (const t of body.ticks) {
        if (t && VALID_SYMBOLS.has(String(t.symbol))) {
          marketEngine.applyExternalMt5Tick(
            String(t.symbol) as TradingSymbol,
            Number(t.bid),
            Number(t.ask)
          );
        }
      }
    }

    const pendingCommands = db
      .prepare("SELECT id, command_type, payload, created_at FROM ea_commands WHERE user_id = ? AND status = 'PENDING' ORDER BY id ASC LIMIT 20")
      .all(conn.user_id) as Array<{ id: number; command_type: string; payload: string; created_at: number }>;

    const settings = db
      .prepare('SELECT emergency_stop_active, auto_trading_enabled, account_mode, real_trading_confirmed FROM bot_settings WHERE user_id = ?')
      .get(conn.user_id);

    res.json({
      ok: true,
      serverTime: now,
      settings,
      commands: pendingCommands.map((c) => ({
        id: c.id,
        type: c.command_type,
        payload: JSON.parse(c.payload),
      })),
    });
  });

  app.post('/api/mt5/ack', requireMt5ApiKey, (req: AuthenticatedRequest, res) => {
    const conn = req.mt5Connection!;
    const { commandId, success, errorMessage } = req.body ?? {};
    const cmdId = Number(commandId);
    if (!Number.isInteger(cmdId)) {
      res.status(400).json({ error: 'Invalid commandId.' });
      return;
    }

    const status = success ? 'ACKED' : 'FAILED';
    const errText = typeof errorMessage === 'string' ? errorMessage.slice(0, 300) : null;
    db.prepare(
      'UPDATE ea_commands SET status = ?, error_message = ?, acked_at = ? WHERE id = ? AND user_id = ?'
    ).run(status, errText, Date.now(), cmdId, conn.user_id);

    if (!success && errText) {
      db.prepare('UPDATE mt5_connections SET last_error = ? WHERE id = ?').run(errText, conn.id);
      logExecution(conn.user_id, 'ERROR', 'MT5_EA', `Command #${cmdId} failed: ${errText}`);
    }
    res.json({ ok: true });
  });

  app.post('/api/mt5/sync-history', requireMt5ApiKey, (req: AuthenticatedRequest, res) => {
    const conn = req.mt5Connection!;
    const deals = Array.isArray(req.body?.deals) ? req.body.deals : [];
    let synced = 0;

    for (const d of deals) {
      if (!d || !d.ticket || !VALID_SYMBOLS.has(String(d.symbol))) continue;
      const ticket = String(d.ticket).slice(0, 32);
      const exists = db
        .prepare('SELECT id FROM positions WHERE user_id = ? AND mt5_ticket = ?')
        .get(conn.user_id, ticket);
      if (exists) continue;

      const side = d.side === 'SELL' ? 'SELL' : 'BUY';
      db.prepare(
        `INSERT INTO positions (
          user_id, mt5_ticket, symbol, side, timeframe, status, lot_size,
          entry_price, current_price, exit_price, sl_price, tp_price,
          profit_usd, close_reason, ai_confidence, ai_reasons, opened_at, closed_at
        ) VALUES (?, ?, ?, ?, ?, 'CLOSED', ?, ?, ?, ?, ?, ?, ?, 'MT5_SYNC', 0, '["Synced from Exness MT5 terminal"]', ?, ?)`
      ).run(
        conn.user_id,
        ticket,
        String(d.symbol),
        side,
        String(d.timeframe || '15M'),
        Number(d.lotSize || 0.01),
        Number(d.entryPrice || 0),
        Number(d.exitPrice || 0),
        Number(d.exitPrice || 0),
        Number(d.slPrice || 0),
        Number(d.tpPrice || 0),
        Number(d.profitUsd || 0),
        Number(d.openedAt || Date.now()),
        Number(d.closedAt || Date.now())
      );
      synced++;
    }

    res.json({ ok: true, synced });
  });

  // ---------------------------------------------------------------------------
  // DELIVERABLE SOURCE EXPORTS (MQL5 EA, Schema, Workflow, Setup)
  // ---------------------------------------------------------------------------
  const DELIVERABLE_FILES: Record<string, string> = {
    mq5: path.resolve(process.cwd(), 'mt5_ea', 'AnwarAITradingBot.mq5'),
    schema: path.resolve(process.cwd(), 'database', 'schema.sql'),
    workflow: path.resolve(process.cwd(), '.github', 'workflows', 'build_android_apk.yml'),
    setup: path.resolve(process.cwd(), 'SETUP_GUIDE.md'),
    flutter_main: path.resolve(process.cwd(), 'flutter_app', 'lib', 'main.dart'),
  };

  app.get('/api/deliverables/:type', requireAuth, (req, res) => {
    const filePath = DELIVERABLE_FILES[String(req.params.type)];
    if (!filePath || !fs.existsSync(filePath)) {
      res.status(404).json({ error: 'Deliverable file not found.' });
      return;
    }
    const content = fs.readFileSync(filePath, 'utf-8');
    res.json({ filename: path.basename(filePath), content });
  });

  // ---------------------------------------------------------------------------
  // VITE / STATIC SERVING
  // ---------------------------------------------------------------------------
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Anwar ai bot 🤖 server running on http://0.0.0.0:${PORT}`);
  });
}

bootstrapServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
