-- ANWAR AI TRADING BOT — Relational Database Schema (SQLite / PostgreSQL Compatible)

CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'TRADER',
  reset_code_hash TEXT,
  reset_code_expires INTEGER,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS bot_settings (
  user_id INTEGER PRIMARY KEY,
  account_mode TEXT NOT NULL DEFAULT 'DEMO' CHECK (account_mode IN ('DEMO', 'REAL')),
  real_trading_confirmed INTEGER NOT NULL DEFAULT 0,
  auto_trading_enabled INTEGER NOT NULL DEFAULT 1,
  risk_percent REAL NOT NULL DEFAULT 1.0,
  auto_lot_size INTEGER NOT NULL DEFAULT 1,
  fixed_lot_size REAL NOT NULL DEFAULT 0.05,
  sl_pips REAL NOT NULL DEFAULT 35.0,
  tp_pips REAL NOT NULL DEFAULT 75.0,
  break_even_enabled INTEGER NOT NULL DEFAULT 1,
  break_even_trigger_pips REAL NOT NULL DEFAULT 20.0,
  trailing_stop_enabled INTEGER NOT NULL DEFAULT 1,
  trailing_stop_pips REAL NOT NULL DEFAULT 18.0,
  max_open_trades INTEGER NOT NULL DEFAULT 5 CHECK (max_open_trades >= 1 AND max_open_trades <= 10),
  max_daily_loss_usd REAL NOT NULL DEFAULT 300.0,
  max_drawdown_pct REAL NOT NULL DEFAULT 8.0,
  max_spread_points REAL NOT NULL DEFAULT 45.0,
  daily_trade_limit INTEGER NOT NULL DEFAULT 25,
  max_consecutive_losses INTEGER NOT NULL DEFAULT 3,
  max_holding_minutes INTEGER NOT NULL DEFAULT 240,
  trading_sessions TEXT NOT NULL DEFAULT '{"tokyo":true,"london":true,"newYork":true}',
  news_filter_enabled INTEGER NOT NULL DEFAULT 1,
  sound_notifications INTEGER NOT NULL DEFAULT 1,
  language TEXT NOT NULL DEFAULT 'en',
  emergency_stop_active INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS mt5_connections (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL UNIQUE,
  account_number TEXT NOT NULL DEFAULT 'EX-DEMO-884120',
  broker_server TEXT NOT NULL DEFAULT 'Exness-MT5Trial',
  account_mode TEXT NOT NULL DEFAULT 'DEMO',
  api_key_hash TEXT NOT NULL,
  api_key_prefix TEXT NOT NULL,
  balance REAL NOT NULL DEFAULT 10000.00,
  equity REAL NOT NULL DEFAULT 10000.00,
  margin REAL NOT NULL DEFAULT 0.00,
  free_margin REAL NOT NULL DEFAULT 10000.00,
  leverage INTEGER NOT NULL DEFAULT 500,
  currency TEXT NOT NULL DEFAULT 'USD',
  is_connected INTEGER NOT NULL DEFAULT 0,
  last_heartbeat INTEGER,
  ea_version TEXT DEFAULT 'AnwarAI-EA-1.0',
  last_error TEXT,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS positions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  mt5_ticket TEXT NOT NULL,
  symbol TEXT NOT NULL,
  side TEXT NOT NULL CHECK (side IN ('BUY', 'SELL')),
  timeframe TEXT NOT NULL DEFAULT '15M',
  status TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'CLOSED')),
  lot_size REAL NOT NULL,
  entry_price REAL NOT NULL,
  current_price REAL NOT NULL,
  exit_price REAL,
  sl_price REAL NOT NULL,
  tp_price REAL NOT NULL,
  break_even_applied INTEGER NOT NULL DEFAULT 0,
  trailing_high_water REAL NOT NULL DEFAULT 0,
  profit_usd REAL NOT NULL DEFAULT 0,
  commission_usd REAL NOT NULL DEFAULT 0,
  swap_usd REAL NOT NULL DEFAULT 0,
  close_reason TEXT,
  ai_confidence REAL NOT NULL DEFAULT 0,
  ai_reasons TEXT NOT NULL DEFAULT '[]',
  opened_at INTEGER NOT NULL,
  closed_at INTEGER,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS ea_commands (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  command_type TEXT NOT NULL,
  payload TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'ACKED', 'FAILED')),
  error_message TEXT,
  created_at INTEGER NOT NULL,
  acked_at INTEGER,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS execution_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  level TEXT NOT NULL CHECK (level IN ('INFO', 'WARN', 'ERROR', 'TRADE')),
  source TEXT NOT NULL,
  message TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_positions_user_status ON positions(user_id, status);
CREATE INDEX IF NOT EXISTS idx_positions_opened ON positions(opened_at DESC);
CREATE INDEX IF NOT EXISTS idx_ea_commands_user_status ON ea_commands(user_id, status);
CREATE INDEX IF NOT EXISTS idx_logs_user_time ON execution_logs(user_id, created_at DESC);
