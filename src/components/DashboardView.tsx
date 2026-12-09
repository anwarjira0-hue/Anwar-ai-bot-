import React from 'react';
import { ArrowDownRight, ArrowUpRight, ShieldAlert, TrendingUp } from 'lucide-react';
import { SYMBOL_SPECS, type TradingSymbol } from '../lib/indicators';
import type { DashboardPayload, NavTab } from '../types/trading';

interface DashboardViewProps {
  data: DashboardPayload;
  onSelectSymbolChart: (symbol: TradingSymbol) => void;
  onNavigate: (tab: NavTab) => void;
  onExecuteSignal: (symbol: TradingSymbol, side: 'BUY' | 'SELL') => Promise<void>;
  onClosePosition: (id: number) => Promise<void>;
  onCloseAllPositions: () => Promise<void>;
  onToggleAutoTrading: () => Promise<void>;
  busyAction: string | null;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  data,
  onSelectSymbolChart,
  onNavigate,
  onExecuteSignal,
  onClosePosition,
  onCloseAllPositions,
  onToggleAutoTrading,
  busyAction,
}) => {
  const { account, metrics, settings, openPositions, ticks, signals, logs } = data;
  const isEmergency = Boolean(settings.emergency_stop_active);
  const isAutoOn = Boolean(settings.auto_trading_enabled) && !isEmergency;

  return (
    <div className="relative space-y-6">
      {/* Robot Background Watermark */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 lg:left-60 z-0 overflow-hidden flex items-center justify-center"
      >
        <img
          src="/src/assets/images/anwar_robot_bg_1796838701703.jpg"
          alt=""
          referrerPolicy="no-referrer"
          className="w-full h-full object-cover opacity-25"
        />
        <div className="absolute inset-0 bg-gradient-to-b from-[#060A14]/70 via-[#060A14]/45 to-[#060A14]/85" />
      </div>

      <div className="relative z-10 space-y-6">
      {/* Emergency Banner if Stopped */}
      {isEmergency && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 rounded-xl bg-red-950/50 border border-red-500/40">
          <div className="flex items-start gap-3">
            <ShieldAlert className="w-5 h-5 text-red-400 shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-semibold text-red-200">
                Emergency STOP Active — Automated & Manual Entries Halted
              </p>
              <p className="text-xs text-red-300/80 mt-0.5">
                Stop command dispatched to Exness MT5 Expert Advisor ({account.account_number}). Clear Emergency STOP in header or Settings to resume.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Primary KPI Strip (Balance, Equity, Today P&L, Total Profit, Win Rate, Bot Status) */}
      <section className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-4">
        <div className="p-4 rounded-xl bg-[#0B1120]/85 backdrop-blur-sm border border-slate-800/80">
          <p className="text-xs text-slate-400">Account Balance</p>
          <p className="mt-1.5 text-xl font-semibold font-mono tabular-nums text-slate-50">
            ${metrics.balance.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </p>
          <p className="mt-1 text-xs text-slate-500 truncate">
            {account.broker_server} · {settings.account_mode}
          </p>
        </div>

        <div className="p-4 rounded-xl bg-[#0B1120]/85 backdrop-blur-sm border border-slate-800/80">
          <p className="text-xs text-slate-400">Account Equity</p>
          <p className="mt-1.5 text-xl font-semibold font-mono tabular-nums text-amber-300">
            ${metrics.equity.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </p>
          <p className="mt-1 text-xs text-slate-500 font-mono tabular-nums">
            Free: ${account.free_margin.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </p>
        </div>

        <div className="p-4 rounded-xl bg-[#0B1120]/85 backdrop-blur-sm border border-slate-800/80">
          <p className="text-xs text-slate-400">Today&apos;s Profit / Loss</p>
          <p
            className={`mt-1.5 text-xl font-semibold font-mono tabular-nums ${
              metrics.todaysPnl >= 0 ? 'text-emerald-400' : 'text-red-400'
            }`}
          >
            {metrics.todaysPnl >= 0 ? '+' : '-'}${Math.abs(metrics.todaysPnl).toFixed(2)}
          </p>
          <p className="mt-1 text-xs text-slate-500">Realized + Floating</p>
        </div>

        <div className="p-4 rounded-xl bg-[#0B1120]/85 backdrop-blur-sm border border-slate-800/80">
          <p className="text-xs text-slate-400">Total Profit</p>
          <p
            className={`mt-1.5 text-xl font-semibold font-mono tabular-nums ${
              metrics.totalProfit >= 0 ? 'text-emerald-400' : 'text-red-400'
            }`}
          >
            {metrics.totalProfit >= 0 ? '+' : '-'}${Math.abs(metrics.totalProfit).toFixed(2)}
          </p>
          <p className="mt-1 text-xs text-slate-500 font-mono tabular-nums">
            {metrics.totalClosedTrades} closed trades
          </p>
        </div>

        <div className="p-4 rounded-xl bg-[#0B1120]/85 backdrop-blur-sm border border-slate-800/80">
          <p className="text-xs text-slate-400">Measured Win Rate</p>
          <p className="mt-1.5 text-xl font-semibold font-mono tabular-nums text-blue-400">
            {metrics.winRate.toFixed(1)}%
          </p>
          <p className="mt-1 text-xs text-slate-500">From recorded trades</p>
        </div>

        <div className="p-4 rounded-xl bg-[#0B1120]/85 backdrop-blur-sm border border-slate-800/80 flex flex-col justify-between">
          <div>
            <p className="text-xs text-slate-400">Active Trading Status</p>
            <p
              className={`mt-1.5 text-sm font-semibold ${
                isEmergency
                  ? 'text-red-400'
                  : isAutoOn
                    ? 'text-emerald-400'
                    : 'text-amber-400'
              }`}
            >
              {isEmergency ? 'EMERGENCY STOPPED' : isAutoOn ? 'AI AUTO-TRADING ON' : 'MANUAL / PAUSED'}
            </p>
          </div>
          <button
            type="button"
            disabled={isEmergency || busyAction === 'toggle-auto'}
            onClick={onToggleAutoTrading}
            className={`mt-2 w-full min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
              isAutoOn
                ? 'bg-slate-800 text-slate-200 hover:bg-slate-700'
                : 'bg-blue-600 text-white hover:bg-blue-500 disabled:opacity-40'
            }`}
          >
            {isAutoOn ? 'Pause AI Engine' : 'Enable AI Auto-Bot'}
          </button>
        </div>
      </section>

      {/* Main 2-Column Workspace: Open Positions + Live Market Prices & Spreads */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-stretch">
        {/* Left: Open Positions (Max 10) */}
        <div className="xl:col-span-7 rounded-xl bg-[#0B1120]/85 backdrop-blur-sm border border-slate-800/80 flex flex-col">
          <div className="flex items-center justify-between px-5 py-4 border-b border-slate-800/80">
            <div>
              <h2 className="text-base font-semibold text-slate-100">
                Open Positions ({openPositions.length} / {Math.min(10, settings.max_open_trades)})
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Break-even, trailing stop loss, and max duration guarded automatically
              </p>
            </div>
            {openPositions.length > 0 && (
              <button
                type="button"
                disabled={busyAction === 'close-all'}
                onClick={onCloseAllPositions}
                className="min-h-[40px] px-3.5 py-2 rounded-lg text-xs font-medium bg-red-600/15 text-red-300 border border-red-500/30 hover:bg-red-600/25 transition-colors whitespace-nowrap shrink-0"
              >
                Close All
              </button>
            )}
          </div>

          {openPositions.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center p-10 text-center">
              <TrendingUp className="w-8 h-8 text-slate-600 mb-3" />
              <p className="text-sm font-medium text-slate-300">No Open Positions</p>
              <p className="text-xs text-slate-500 mt-1 max-w-sm">
                The AI engine is monitoring multi-indicator setups across XAUUSD, BTCUSD, and major Forex pairs. You can also open a trade manually from the Live Chart.
              </p>
              <button
                type="button"
                onClick={() => onNavigate('chart')}
                className="mt-4 min-h-[40px] px-4 py-2 rounded-lg text-xs font-medium bg-blue-600 text-white hover:bg-blue-500 transition-colors"
              >
                Open Live Chart
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-800/80 text-xs text-slate-400">
                    <th className="py-3 px-4 font-medium">Pair / Ticket</th>
                    <th className="py-3 px-3 font-medium">Side</th>
                    <th className="py-3 px-3 font-medium text-right">Lot</th>
                    <th className="py-3 px-3 font-medium text-right">Entry</th>
                    <th className="py-3 px-3 font-medium text-right">SL / TP</th>
                    <th className="py-3 px-3 font-medium text-right">P&amp;L</th>
                    <th className="py-3 px-4 font-medium text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60 text-xs">
                  {openPositions.map((pos) => {
                    const spec = SYMBOL_SPECS[pos.symbol];
                    return (
                      <tr key={pos.id} className="hover:bg-slate-800/30 transition-colors">
                        <td className="py-3 px-4">
                          <button
                            type="button"
                            onClick={() => onSelectSymbolChart(pos.symbol)}
                            className="font-semibold text-slate-100 hover:text-blue-400 transition-colors text-left"
                          >
                            {pos.symbol}
                          </button>
                          <div className="text-[11px] text-slate-500 font-mono">
                            {pos.mt5_ticket} · {pos.timeframe}
                            {pos.break_even_applied ? ' · BE' : ''}
                          </div>
                        </td>
                        <td className="py-3 px-3">
                          <span
                            className={`inline-flex items-center gap-1 font-semibold ${
                              pos.side === 'BUY' ? 'text-emerald-400' : 'text-red-400'
                            }`}
                          >
                            {pos.side === 'BUY' ? (
                              <ArrowUpRight className="w-3.5 h-3.5" />
                            ) : (
                              <ArrowDownRight className="w-3.5 h-3.5" />
                            )}
                            {pos.side}
                          </span>
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-200">
                          {pos.lot_size.toFixed(2)}
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-200">
                          <div>{pos.entry_price.toFixed(spec.decimals)}</div>
                          <div className="text-[11px] text-slate-500">
                            Now {pos.current_price.toFixed(spec.decimals)}
                          </div>
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums text-[11px]">
                          <div className="text-red-400">SL {pos.sl_price.toFixed(spec.decimals)}</div>
                          <div className="text-emerald-400">TP {pos.tp_price.toFixed(spec.decimals)}</div>
                        </td>
                        <td
                          className={`py-3 px-3 text-right font-mono tabular-nums font-semibold ${
                            pos.profit_usd >= 0 ? 'text-emerald-400' : 'text-red-400'
                          }`}
                        >
                          {pos.profit_usd >= 0 ? '+' : '-'}${Math.abs(pos.profit_usd).toFixed(2)}
                        </td>
                        <td className="py-3 px-4 text-right">
                          <button
                            type="button"
                            disabled={busyAction === `close-${pos.id}`}
                            onClick={() => onClosePosition(pos.id)}
                            className="px-2.5 py-1.5 rounded bg-slate-800 hover:bg-red-600/20 hover:text-red-300 text-slate-200 transition-colors"
                          >
                            Close
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Right: Current Market Prices & Spreads */}
        <div className="xl:col-span-5 rounded-xl bg-[#0B1120]/85 backdrop-blur-sm border border-slate-800/80 flex flex-col">
          <div className="flex items-center justify-between px-5 py-4 border-b border-slate-800/80">
            <div>
              <h2 className="text-base font-semibold text-slate-100">Live Market Watch</h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Current Market Price · Current Spread (max {settings.max_spread_points} pts)
              </p>
            </div>
          </div>

          <div className="divide-y divide-slate-800/60">
            {ticks.map((tick) => {
              const spec = SYMBOL_SPECS[tick.symbol];
              const spreadDanger = tick.spreadPoints > settings.max_spread_points;
              return (
                <div
                  key={tick.symbol}
                  onClick={() => onSelectSymbolChart(tick.symbol)}
                  className="flex items-center justify-between px-5 py-3.5 hover:bg-slate-800/30 cursor-pointer transition-colors"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold text-slate-100">{tick.symbol}</span>
                      <span className="text-xs text-slate-500">{spec.name}</span>
                    </div>
                    <div className="text-xs text-slate-400 mt-0.5 font-mono tabular-nums">
                      Spread:{' '}
                      <span className={spreadDanger ? 'text-red-400 font-semibold' : 'text-slate-300'}>
                        {tick.spreadPoints} pts
                      </span>
                      {spreadDanger ? ' (Filtered)' : ''}
                    </div>
                  </div>
                  <div className="text-right font-mono tabular-nums">
                    <div className="text-sm font-semibold text-slate-100">
                      {tick.bid.toFixed(spec.decimals)}
                    </div>
                    <div
                      className={`text-xs ${
                        tick.changePct >= 0 ? 'text-emerald-400' : 'text-red-400'
                      }`}
                    >
                      {tick.changePct >= 0 ? '+' : ''}
                      {tick.changePct.toFixed(2)}%
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Bottom 2-Column Section: AI Trading Signals + Live Execution Log */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        <div className="xl:col-span-8 rounded-xl bg-[#0B1120]/85 backdrop-blur-sm border border-slate-800/80">
          <div className="flex items-center justify-between px-5 py-4 border-b border-slate-800/80">
            <div>
              <h2 className="text-base font-semibold text-slate-100">AI Trading Signals (15M Multi-Confirmation)</h2>
              <p className="text-xs text-slate-400 mt-0.5">
                EMA 9/21/50 · RSI(14) · MACD · ATR Volatility &amp; Support/Resistance confluence
              </p>
            </div>
          </div>

          <div className="divide-y divide-slate-800/60">
            {signals.map((sig) => {
              const spec = SYMBOL_SPECS[sig.symbol];
              return (
                <div
                  key={sig.symbol}
                  className="p-4 flex flex-col md:flex-row md:items-center justify-between gap-4 hover:bg-slate-800/20 transition-colors"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2.5 text-sm">
                      <span className="font-semibold text-slate-100">{sig.symbol}</span>
                      <span className="text-slate-500">·</span>
                      <span
                        className={`font-semibold ${
                          sig.signal === 'BUY'
                            ? 'text-emerald-400'
                            : sig.signal === 'SELL'
                              ? 'text-red-400'
                              : 'text-amber-400'
                        }`}
                      >
                        {sig.signal}
                      </span>
                      <span className="text-slate-500">·</span>
                      <span className="text-xs font-mono tabular-nums text-slate-300">
                        Score {sig.confidence}/100
                      </span>
                      <span className="text-slate-500">·</span>
                      <span className="text-xs text-slate-400">{sig.trend}</span>
                    </div>
                    <p className="text-xs text-slate-400">
                      {sig.reasons[0]}
                    </p>
                    <div className="flex flex-wrap items-center gap-4 text-[11px] font-mono tabular-nums text-slate-400 pt-0.5">
                      <span>Entry {sig.entryPrice.toFixed(spec.decimals)}</span>
                      <span className="text-red-400">SL {sig.slPrice.toFixed(spec.decimals)}</span>
                      <span className="text-emerald-400">TP {sig.tpPrice.toFixed(spec.decimals)}</span>
                      <span>RSI {sig.rsi14.toFixed(1)}</span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => onSelectSymbolChart(sig.symbol)}
                      className="min-h-[40px] px-3 py-2 rounded-lg text-xs font-medium bg-slate-800 text-slate-200 hover:bg-slate-700 transition-colors"
                    >
                      View Chart
                    </button>
                    {sig.signal !== 'HOLD' && (
                      <button
                        type="button"
                        disabled={isEmergency || busyAction === `sig-${sig.symbol}`}
                        onClick={() => onExecuteSignal(sig.symbol, sig.signal as 'BUY' | 'SELL')}
                        className={`min-h-[40px] px-4 py-2 rounded-lg text-xs font-semibold text-white transition-colors disabled:opacity-40 ${
                          sig.signal === 'BUY'
                            ? 'bg-emerald-600 hover:bg-emerald-500'
                            : 'bg-red-600 hover:bg-red-500'
                        }`}
                      >
                        Execute {sig.signal}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="xl:col-span-4 rounded-xl bg-[#0B1120]/85 backdrop-blur-sm border border-slate-800/80 flex flex-col">
          <div className="px-5 py-4 border-b border-slate-800/80">
            <h2 className="text-base font-semibold text-slate-100">Execution &amp; Risk Log</h2>
            <p className="text-xs text-slate-400 mt-0.5">Recent EA, AI engine, and risk guard events</p>
          </div>
          <div className="divide-y divide-slate-800/60 max-h-[420px] overflow-y-auto">
            {logs.length === 0 ? (
              <p className="p-5 text-xs text-slate-500">No events recorded yet.</p>
            ) : (
              logs.map((log) => (
                <div key={log.id} className="px-4 py-3 text-xs">
                  <div className="flex items-center justify-between text-[11px] text-slate-500 font-mono">
                    <span
                      className={
                        log.level === 'ERROR'
                          ? 'text-red-400'
                          : log.level === 'WARN'
                            ? 'text-amber-400'
                            : log.level === 'TRADE'
                              ? 'text-emerald-400'
                              : 'text-blue-400'
                      }
                    >
                      {log.source}
                    </span>
                    <span>{new Date(log.created_at).toLocaleTimeString()}</span>
                  </div>
                  <p className="text-slate-300 mt-1 leading-relaxed">{log.message}</p>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
      </div>
    </div>
  );
};
