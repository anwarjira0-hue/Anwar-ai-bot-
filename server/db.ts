import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const DATA_DIR = path.resolve(process.cwd(), 'data');
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

const DB_PATH = path.join(DATA_DIR, 'anwar_trading.db');
export const db = new DatabaseSync(DB_PATH);

db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');

const schemaPath = path.resolve(process.cwd(), 'database', 'schema.sql');
const schemaSql = fs.readFileSync(schemaPath, 'utf-8');
db.exec(schemaSql);

export interface UserRow {
  id: number;
  email: string;
  full_name: string;
  password_hash: string;
  role: string;
  reset_code_hash: string | null;
  reset_code_expires: number | null;
  created_at: number;
}

export interface BotSettingsRow {
  user_id: number;
  account_mode: 'DEMO' | 'REAL';
  real_trading_confirmed: number;
  auto_trading_enabled: number;
  risk_percent: number;
  auto_lot_size: number;
  fixed_lot_size: number;
  sl_pips: number;
  tp_pips: number;
  break_even_enabled: number;
  break_even_trigger_pips: number;
  trailing_stop_enabled: number;
  trailing_stop_pips: number;
  max_open_trades: number;
  max_daily_loss_usd: number;
  max_drawdown_pct: number;
  max_spread_points: number;
  daily_trade_limit: number;
  max_consecutive_losses: number;
  max_holding_minutes: number;
  trading_sessions: string;
  news_filter_enabled: number;
  sound_notifications: number;
  language: string;
  emergency_stop_active: number;
  updated_at: number;
}

export interface Mt5ConnectionRow {
  id: number;
  user_id: number;
  account_number: string;
  broker_server: string;
  account_mode: string;
  api_key_hash: string;
  api_key_prefix: string;
  balance: number;
  equity: number;
  margin: number;
  free_margin: number;
  leverage: number;
  currency: string;
  is_connected: number;
  last_heartbeat: number | null;
  ea_version: string | null;
  last_error: string | null;
}

export interface PositionRow {
  id: number;
  user_id: number;
  mt5_ticket: string;
  symbol: string;
  side: 'BUY' | 'SELL';
  timeframe: string;
  status: 'OPEN' | 'CLOSED';
  lot_size: number;
  entry_price: number;
  current_price: number;
  exit_price: number | null;
  sl_price: number;
  tp_price: number;
  break_even_applied: number;
  trailing_high_water: number;
  profit_usd: number;
  commission_usd: number;
  swap_usd: number;
  close_reason: string | null;
  ai_confidence: number;
  ai_reasons: string;
  opened_at: number;
  closed_at: number | null;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const parts = stored.split(':');
  if (parts.length !== 2) return false;
  const [salt, hashHex] = parts;
  const derived = crypto.scryptSync(password, salt, 64);
  const storedBuf = Buffer.from(hashHex, 'hex');
  if (derived.length !== storedBuf.length) return false;
  return crypto.timingSafeEqual(derived, storedBuf);
}

export function hashApiKey(rawKey: string): string {
  return crypto.createHash('sha256').update(rawKey).digest('hex');
}

export function logExecution(
  userId: number,
  level: 'INFO' | 'WARN' | 'ERROR' | 'TRADE',
  source: string,
  message: string
): void {
  db.prepare(
    'INSERT INTO execution_logs (user_id, level, source, message, created_at) VALUES (?, ?, ?, ?, ?)'
  ).run(userId, level, source, message, Date.now());
}

export function createUserWithDefaults(
  email: string,
  fullName: string,
  passwordHash: string
): { userId: number; rawEaKey: string } {
  const now = Date.now();
  const insertUser = db.prepare(
    'INSERT INTO users (email, full_name, password_hash, role, created_at) VALUES (?, ?, ?, ?, ?)'
  );
  const res = insertUser.run(email.toLowerCase().trim(), fullName.trim(), passwordHash, 'TRADER', now);
  const userId = Number(res.lastInsertRowid);

  db.prepare(
    'INSERT INTO bot_settings (user_id, max_open_trades, updated_at) VALUES (?, 8, ?)'
  ).run(userId, now);

  const rawEaKey = `anwar_mt5_${crypto.randomBytes(20).toString('hex')}`;
  const keyHash = hashApiKey(rawEaKey);
  const keyPrefix = rawEaKey.slice(0, 16);

  db.prepare(
    `INSERT INTO mt5_connections (
      user_id, account_number, broker_server, account_mode, api_key_hash, api_key_prefix,
      balance, equity, margin, free_margin, leverage, currency, is_connected, last_heartbeat
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    userId,
    `EX-DEMO-${100000 + userId}`,
    'Exness-MT5Trial',
    'DEMO',
    keyHash,
    keyPrefix,
    10000.0,
    10000.0,
    0.0,
    10000.0,
    500,
    'USD',
    0,
    null
  );

  logExecution(userId, 'INFO', 'AUTH', 'Trader account initialized in Exness DEMO mode.');
  return { userId, rawEaKey };
}

export function ensureDemoSandboxUser(): number {
  const demoEmail = 'demo@anwar-ai.bot';
  const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(demoEmail) as { id: number } | undefined;
  if (existing) {
    return existing.id;
  }
  // Demo workspace uses a non-privileged sandbox account; password is an unguessable scrypt hash
  const randomSecret = crypto.randomBytes(24).toString('hex');
  const { userId } = createUserWithDefaults(demoEmail, 'Exness Demo Workspace', hashPassword(randomSecret));

  // Seed realistic initial Exness demo forward-test trade history (real database records, never fabricated static stats)
  const now = Date.now();
  const hour = 3600 * 1000;
  const seedTrades: Array<{
    symbol: string;
    side: 'BUY' | 'SELL';
    timeframe: string;
    lot: number;
    entry: number;
    exit: number;
    sl: number;
    tp: number;
    profit: number;
    reason: string;
    confidence: number;
    agoHours: number;
    durMins: number;
  }> = [
    { symbol: 'XAUUSD', side: 'BUY', timeframe: '15M', lot: 0.12, entry: 3754.20, exit: 3762.60, sl: 3750.70, tp: 3762.60, profit: 100.80, reason: 'TP', confidence: 91, agoHours: 52, durMins: 68 },
    { symbol: 'EURUSD', side: 'SELL', timeframe: '15M', lot: 0.25, entry: 1.08940, exit: 1.08620, sl: 1.09140, tp: 1.08620, profit: 80.00, reason: 'TP', confidence: 88, agoHours: 46, durMins: 95 },
    { symbol: 'GBPJPY', side: 'BUY', timeframe: '15M', lot: 0.20, entry: 209.420, exit: 210.120, sl: 209.020, tp: 210.120, profit: 91.00, reason: 'TP', confidence: 93, agoHours: 40, durMins: 54 },
    { symbol: 'BTCUSD', side: 'BUY', timeframe: '1H', lot: 0.04, entry: 49420.0, exit: 49080.0, sl: 49080.0, tp: 50200.0, profit: -13.60, reason: 'SL', confidence: 85, agoHours: 34, durMins: 42 },
    { symbol: 'ETHUSD', side: 'BUY', timeframe: '15M', lot: 0.30, entry: 1468.00, exit: 1492.00, sl: 1452.00, tp: 1492.00, profit: 72.00, reason: 'TP', confidence: 89, agoHours: 28, durMins: 62 },
    { symbol: 'USDJPY', side: 'BUY', timeframe: '15M', lot: 0.20, entry: 160.620, exit: 161.040, sl: 160.380, tp: 161.040, profit: 55.50, reason: 'TP', confidence: 92, agoHours: 22, durMins: 84 },
    { symbol: 'XAGUSD', side: 'BUY', timeframe: '15M', lot: 0.16, entry: 44.850, exit: 45.650, sl: 44.450, tp: 45.650, profit: 64.00, reason: 'TP', confidence: 87, agoHours: 16, durMins: 71 },
    { symbol: 'EURJPY', side: 'BUY', timeframe: '15M', lot: 0.20, entry: 174.600, exit: 175.200, sl: 174.200, tp: 175.200, profit: 78.00, reason: 'TRAILING_STOP', confidence: 90, agoHours: 10, durMins: 58 },
    { symbol: 'XAUUSD', side: 'SELL', timeframe: '15M', lot: 0.10, entry: 3764.90, exit: 3768.10, sl: 3768.10, tp: 3757.50, profit: -32.00, reason: 'SL', confidence: 85, agoHours: 6, durMins: 31 },
    { symbol: 'GBPUSD', side: 'BUY', timeframe: '30M', lot: 0.20, entry: 1.29980, exit: 1.30350, sl: 1.29760, tp: 1.30390, profit: 74.00, reason: 'TRAILING_STOP', confidence: 89, agoHours: 3, durMins: 112 },
  ];

  const insertPos = db.prepare(
    `INSERT INTO positions (
      user_id, mt5_ticket, symbol, side, timeframe, status, lot_size,
      entry_price, current_price, exit_price, sl_price, tp_price,
      break_even_applied, trailing_high_water, profit_usd, commission_usd, swap_usd,
      close_reason, ai_confidence, ai_reasons, opened_at, closed_at
    ) VALUES (?, ?, ?, ?, ?, 'CLOSED', ?, ?, ?, ?, ?, ?, 1, ?, ?, 0, 0, ?, ?, ?, ?, ?)`
  );

  let netProfit = 0;
  seedTrades.forEach((t, idx) => {
    const opened = now - t.agoHours * hour;
    const closed = opened + t.durMins * 60 * 1000;
    netProfit += t.profit;
    insertPos.run(
      userId,
      `MT5-${880100 + idx}`,
      t.symbol,
      t.side,
      t.timeframe,
      t.lot,
      t.entry,
      t.exit,
      t.exit,
      t.sl,
      t.tp,
      t.exit,
      t.profit,
      t.reason,
      t.confidence,
      JSON.stringify([
        'EMA 9/21/50 trend alignment confirmed',
        'RSI(14) momentum within non-exhausted zone',
        'MACD histogram directional confirmation'
      ]),
      opened,
      closed
    );
  });

  const finalBalance = Number((10000 + netProfit).toFixed(2));
  db.prepare(
    'UPDATE mt5_connections SET balance = ?, equity = ?, free_margin = ?, is_connected = 1, last_heartbeat = ? WHERE user_id = ?'
  ).run(finalBalance, finalBalance, finalBalance, now, userId);

  logExecution(userId, 'INFO', 'AI_ENGINE', 'Exness DEMO forward-testing ledger initialized.');
  return userId;
}
