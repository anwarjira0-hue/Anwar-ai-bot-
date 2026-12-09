import type { IndicatorSnapshot, Timeframe, TradingSymbol } from '../lib/indicators';

export type NavTab = 'dashboard' | 'chart' | 'history' | 'analytics' | 'settings' | 'account';

export interface AuthUser {
  id: number;
  email: string;
  fullName: string;
  role: string;
}

export interface MarketTick {
  symbol: TradingSymbol;
  bid: number;
  ask: number;
  spreadPoints: number;
  changePct: number;
  timestamp: number;
}

export interface BotSettings {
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
  language: 'en' | 'om' | 'ar';
  emergency_stop_active: number;
}

export interface Mt5Account {
  id: number;
  account_number: string;
  broker_server: string;
  account_mode: 'DEMO' | 'REAL';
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

export interface Position {
  id: number;
  mt5_ticket: string;
  symbol: TradingSymbol;
  side: 'BUY' | 'SELL';
  timeframe: Timeframe;
  status: 'OPEN' | 'CLOSED';
  lot_size: number;
  entry_price: number;
  current_price: number;
  exit_price: number | null;
  sl_price: number;
  tp_price: number;
  break_even_applied: number;
  profit_usd: number;
  close_reason: string | null;
  ai_confidence: number;
  ai_reasons: string;
  opened_at: number;
  closed_at: number | null;
}

export interface ExecutionLog {
  id: number;
  level: 'INFO' | 'WARN' | 'ERROR' | 'TRADE';
  source: string;
  message: string;
  created_at: number;
}

export interface DashboardPayload {
  account: Mt5Account;
  metrics: {
    balance: number;
    equity: number;
    todaysPnl: number;
    totalProfit: number;
    winRate: number;
    totalClosedTrades: number;
    openPositionsCount: number;
  };
  settings: BotSettings;
  openPositions: Position[];
  ticks: MarketTick[];
  signals: IndicatorSnapshot[];
  logs: ExecutionLog[];
}

export interface AnalyticsPayload {
  summary: {
    totalTrades: number;
    winningTrades: number;
    losingTrades: number;
    winRatePct: number;
    profitFactor: number;
    maxDrawdownPct: number;
    avgWinUsd: number;
    avgLossUsd: number;
    netProfitUsd: number;
    buyStats: { count: number; wins: number; netPnl: number };
    sellStats: { count: number; wins: number; netPnl: number };
  };
  dailyProfit: Array<{ label: string; profit: number }>;
  weeklyProfit: Array<{ label: string; profit: number }>;
  monthlyProfit: Array<{ label: string; profit: number }>;
}

export interface BacktestReport {
  symbol: TradingSymbol;
  timeframe: Timeframe;
  barsTested: number;
  initialBalance: number;
  finalBalance: number;
  netProfit: number;
  totalTrades: number;
  winningTrades: number;
  losingTrades: number;
  winRatePct: number;
  profitFactor: number;
  maxDrawdownPct: number;
  avgWinUsd: number;
  avgLossUsd: number;
  buyWins: number;
  buyTotal: number;
  sellWins: number;
  sellTotal: number;
  equityCurve: Array<{ index: number; equity: number }>;
  trades: Array<{
    id: number;
    side: 'BUY' | 'SELL';
    entryPrice: number;
    exitPrice: number;
    lotSize: number;
    profitUsd: number;
    reason: string;
    confidence: number;
    openedAt: number;
    closedAt: number;
  }>;
}
