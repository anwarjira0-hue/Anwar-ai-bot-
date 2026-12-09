import React, { useCallback, useEffect, useState } from 'react';
import { BarChart3, Play } from 'lucide-react';
import { SYMBOL_SPECS, type Timeframe, type TradingSymbol } from '../lib/indicators';
import { apiRequest } from '../services/api';
import type { AnalyticsPayload, BacktestReport } from '../types/trading';

const SYMBOLS = Object.keys(SYMBOL_SPECS) as TradingSymbol[];
const TIMEFRAMES: Timeframe[] = ['5M', '15M', '30M', '1H', '4H', '1D'];

const ProfitBarChart: React.FC<{
  title: string;
  items: Array<{ label: string; profit: number }>;
}> = ({ title, items }) => {
  const maxAbs = Math.max(10, ...items.map((i) => Math.abs(i.profit)));

  return (
    <div className="p-5 rounded-xl bg-[#0B1120] border border-slate-800/80 space-y-4">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold text-slate-100">{title}</h3>
        <span className="text-xs text-slate-500 font-mono">{items.length} period(s)</span>
      </div>

      {items.length === 0 ? (
        <div className="h-44 flex items-center justify-center text-xs text-slate-500">
          No closed trade periods recorded yet.
        </div>
      ) : (
        <div className="space-y-2.5 max-h-56 overflow-y-auto pr-1">
          {items.map((item) => {
            const widthPct = Math.max(4, (Math.abs(item.profit) / maxAbs) * 100);
            const positive = item.profit >= 0;
            return (
              <div key={item.label} className="space-y-1">
                <div className="flex items-center justify-between text-xs font-mono tabular-nums">
                  <span className="text-slate-400">{item.label}</span>
                  <span className={positive ? 'text-emerald-400 font-medium' : 'text-red-400 font-medium'}>
                    {positive ? '+' : '-'}${Math.abs(item.profit).toFixed(2)}
                  </span>
                </div>
                <div className="w-full h-2.5 rounded bg-slate-900 overflow-hidden">
                  <div
                    className={`h-full rounded ${positive ? 'bg-emerald-500' : 'bg-red-500'}`}
                    style={{ width: `${widthPct}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

export const AnalyticsView: React.FC = () => {
  const [analytics, setAnalytics] = useState<AnalyticsPayload | null>(null);
  const [loading, setLoading] = useState(true);

  const [btSymbol, setBtSymbol] = useState<TradingSymbol>('XAUUSD');
  const [btTf, setBtTf] = useState<Timeframe>('15M');
  const [btBars, setBtBars] = useState(450);
  const [btLoading, setBtLoading] = useState(false);
  const [btReport, setBtReport] = useState<BacktestReport | null>(null);

  const loadAnalytics = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<AnalyticsPayload>('/api/analytics');
      setAnalytics(res);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAnalytics();
  }, [loadAnalytics]);

  const runBacktest = async () => {
    setBtLoading(true);
    try {
      const res = await apiRequest<{ report: BacktestReport }>('/api/backtest', {
        method: 'POST',
        body: JSON.stringify({ symbol: btSymbol, timeframe: btTf, bars: btBars }),
      });
      setBtReport(res.report);
    } finally {
      setBtLoading(false);
    }
  };

  if (loading || !analytics) {
    return (
      <div className="p-10 rounded-xl bg-[#0B1120] border border-slate-800/80 text-center text-xs text-slate-400">
        Calculating performance metrics from actual trading records...
      </div>
    );
  }

  const { summary } = analytics;
  const buyWinRate = summary.buyStats.count > 0 ? (summary.buyStats.wins / summary.buyStats.count) * 100 : 0;
  const sellWinRate = summary.sellStats.count > 0 ? (summary.sellStats.wins / summary.sellStats.count) * 100 : 0;

  return (
    <div className="space-y-6">
      {/* Core Measured KPI Grid */}
      <section className="grid grid-cols-2 md:grid-cols-4 xl:grid-cols-6 gap-4">
        <div className="p-4 rounded-xl bg-[#0B1120] border border-slate-800/80">
          <p className="text-xs text-slate-400">Win Rate</p>
          <p className="mt-1.5 text-xl font-semibold font-mono tabular-nums text-blue-400">
            {summary.winRatePct.toFixed(1)}%
          </p>
          <p className="mt-1 text-xs text-slate-500 font-mono">
            {summary.winningTrades}W / {summary.losingTrades}L
          </p>
        </div>

        <div className="p-4 rounded-xl bg-[#0B1120] border border-slate-800/80">
          <p className="text-xs text-slate-400">Profit Factor</p>
          <p className="mt-1.5 text-xl font-semibold font-mono tabular-nums text-amber-300">
            {summary.profitFactor.toFixed(2)}
          </p>
          <p className="mt-1 text-xs text-slate-500">Gross Win / Loss</p>
        </div>

        <div className="p-4 rounded-xl bg-[#0B1120] border border-slate-800/80">
          <p className="text-xs text-slate-400">Max Drawdown</p>
          <p className="mt-1.5 text-xl font-semibold font-mono tabular-nums text-red-400">
            {summary.maxDrawdownPct.toFixed(2)}%
          </p>
          <p className="mt-1 text-xs text-slate-500">Peak-to-trough</p>
        </div>

        <div className="p-4 rounded-xl bg-[#0B1120] border border-slate-800/80">
          <p className="text-xs text-slate-400">Avg Winning Trade</p>
          <p className="mt-1.5 text-xl font-semibold font-mono tabular-nums text-emerald-400">
            +${summary.avgWinUsd.toFixed(2)}
          </p>
          <p className="mt-1 text-xs text-slate-500">Realized average</p>
        </div>

        <div className="p-4 rounded-xl bg-[#0B1120] border border-slate-800/80">
          <p className="text-xs text-slate-400">Avg Losing Trade</p>
          <p className="mt-1.5 text-xl font-semibold font-mono tabular-nums text-red-400">
            -${summary.avgLossUsd.toFixed(2)}
          </p>
          <p className="mt-1 text-xs text-slate-500">Realized average</p>
        </div>

        <div className="p-4 rounded-xl bg-[#0B1120] border border-slate-800/80">
          <p className="text-xs text-slate-400">Net Realized Profit</p>
          <p
            className={`mt-1.5 text-xl font-semibold font-mono tabular-nums ${
              summary.netProfitUsd >= 0 ? 'text-emerald-400' : 'text-red-400'
            }`}
          >
            {summary.netProfitUsd >= 0 ? '+' : '-'}${Math.abs(summary.netProfitUsd).toFixed(2)}
          </p>
          <p className="mt-1 text-xs text-slate-500">{summary.totalTrades} total trades</p>
        </div>
      </section>

      {/* BUY vs SELL Directional Breakdown */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        <div className="p-5 rounded-xl bg-[#0B1120] border border-slate-800/80 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-emerald-400">BUY Performance</h3>
            <span className="text-xs font-mono text-slate-400">
              {summary.buyStats.wins}/{summary.buyStats.count} wins ({buyWinRate.toFixed(1)}%)
            </span>
          </div>
          <div className="w-full h-2.5 rounded bg-slate-900 overflow-hidden">
            <div className="h-full bg-emerald-500" style={{ width: `${buyWinRate}%` }} />
          </div>
          <p className="text-xs font-mono tabular-nums text-slate-300">
            BUY Net P&amp;L:{' '}
            <span className={summary.buyStats.netPnl >= 0 ? 'text-emerald-400' : 'text-red-400'}>
              {summary.buyStats.netPnl >= 0 ? '+' : '-'}${Math.abs(summary.buyStats.netPnl).toFixed(2)}
            </span>
          </p>
        </div>

        <div className="p-5 rounded-xl bg-[#0B1120] border border-slate-800/80 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-red-400">SELL Performance</h3>
            <span className="text-xs font-mono text-slate-400">
              {summary.sellStats.wins}/{summary.sellStats.count} wins ({sellWinRate.toFixed(1)}%)
            </span>
          </div>
          <div className="w-full h-2.5 rounded bg-slate-900 overflow-hidden">
            <div className="h-full bg-red-500" style={{ width: `${sellWinRate}%` }} />
          </div>
          <p className="text-xs font-mono tabular-nums text-slate-300">
            SELL Net P&amp;L:{' '}
            <span className={summary.sellStats.netPnl >= 0 ? 'text-emerald-400' : 'text-red-400'}>
              {summary.sellStats.netPnl >= 0 ? '+' : '-'}${Math.abs(summary.sellStats.netPnl).toFixed(2)}
            </span>
          </p>
        </div>
      </div>

      {/* Daily, Weekly, Monthly Profit Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <ProfitBarChart title="Daily Profit Chart" items={analytics.dailyProfit} />
        <ProfitBarChart title="Weekly Profit Chart" items={analytics.weeklyProfit} />
        <ProfitBarChart title="Monthly Profit Chart" items={analytics.monthlyProfit} />
      </div>

      {/* Historical Backtesting Engine */}
      <section className="p-5 rounded-xl bg-[#0B1120] border border-slate-800/80 space-y-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-800/80 pb-4">
          <div className="flex items-start gap-3">
            <BarChart3 className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
            <div>
              <h3 className="text-base font-semibold text-slate-100">
                Historical Strategy Backtester
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Tests the exact multi-indicator AI engine and current Risk / SL / TP / Break-even / Trailing settings on historical bars. Measures actual outcomes without synthetic win-rate guarantees.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <select
              value={btSymbol}
              onChange={(e) => setBtSymbol(e.target.value as TradingSymbol)}
              className="min-h-[40px] px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-xs text-slate-100"
            >
              {SYMBOLS.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>

            <select
              value={btTf}
              onChange={(e) => setBtTf(e.target.value as Timeframe)}
              className="min-h-[40px] px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-xs text-slate-100"
            >
              {TIMEFRAMES.map((tf) => (
                <option key={tf} value={tf}>
                  {tf}
                </option>
              ))}
            </select>

            <select
              value={btBars}
              onChange={(e) => setBtBars(Number(e.target.value))}
              className="min-h-[40px] px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-xs text-slate-100"
            >
              <option value={350}>350 Bars</option>
              <option value={450}>450 Bars</option>
              <option value={650}>650 Bars</option>
            </select>

            <button
              type="button"
              disabled={btLoading}
              onClick={runBacktest}
              className="min-h-[40px] px-4 py-2 rounded-lg text-xs font-semibold bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white inline-flex items-center gap-2 transition-colors"
            >
              <Play className="w-3.5 h-3.5" />
              {btLoading ? 'Running...' : 'Run Backtest'}
            </button>
          </div>
        </div>

        {btReport && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 text-xs font-mono tabular-nums">
              <div className="p-3 rounded-lg bg-slate-900 border border-slate-800">
                <div className="text-slate-400">Measured Win Rate</div>
                <div className="text-base font-semibold text-blue-400 mt-1">{btReport.winRatePct}%</div>
              </div>
              <div className="p-3 rounded-lg bg-slate-900 border border-slate-800">
                <div className="text-slate-400">Final Balance</div>
                <div className="text-base font-semibold text-slate-100 mt-1">${btReport.finalBalance}</div>
              </div>
              <div className="p-3 rounded-lg bg-slate-900 border border-slate-800">
                <div className="text-slate-400">Net Profit</div>
                <div
                  className={`text-base font-semibold mt-1 ${
                    btReport.netProfit >= 0 ? 'text-emerald-400' : 'text-red-400'
                  }`}
                >
                  {btReport.netProfit >= 0 ? '+' : '-'}${Math.abs(btReport.netProfit).toFixed(2)}
                </div>
              </div>
              <div className="p-3 rounded-lg bg-slate-900 border border-slate-800">
                <div className="text-slate-400">Profit Factor</div>
                <div className="text-base font-semibold text-amber-300 mt-1">{btReport.profitFactor}</div>
              </div>
              <div className="p-3 rounded-lg bg-slate-900 border border-slate-800">
                <div className="text-slate-400">Max Drawdown</div>
                <div className="text-base font-semibold text-red-400 mt-1">{btReport.maxDrawdownPct}%</div>
              </div>
              <div className="p-3 rounded-lg bg-slate-900 border border-slate-800">
                <div className="text-slate-400">Trades Executed</div>
                <div className="text-base font-semibold text-slate-200 mt-1">{btReport.totalTrades}</div>
              </div>
            </div>

            {btReport.trades.length > 0 && (
              <div className="overflow-x-auto max-h-64 border border-slate-800 rounded-lg">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-900 text-slate-400">
                    <tr>
                      <th className="py-2.5 px-3">#</th>
                      <th className="py-2.5 px-3">Side</th>
                      <th className="py-2.5 px-3 text-right">Lot</th>
                      <th className="py-2.5 px-3 text-right">Entry</th>
                      <th className="py-2.5 px-3 text-right">Exit</th>
                      <th className="py-2.5 px-3">Reason</th>
                      <th className="py-2.5 px-3 text-right">P&amp;L</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60 font-mono tabular-nums">
                    {btReport.trades.slice(0, 25).map((t) => (
                      <tr key={t.id}>
                        <td className="py-2 px-3 text-slate-400">{t.id}</td>
                        <td className={`py-2 px-3 font-semibold ${t.side === 'BUY' ? 'text-emerald-400' : 'text-red-400'}`}>
                          {t.side}
                        </td>
                        <td className="py-2 px-3 text-right text-slate-200">{t.lotSize.toFixed(2)}</td>
                        <td className="py-2 px-3 text-right text-slate-200">{t.entryPrice}</td>
                        <td className="py-2 px-3 text-right text-slate-200">{t.exitPrice}</td>
                        <td className="py-2 px-3 text-slate-400">{t.reason}</td>
                        <td
                          className={`py-2 px-3 text-right font-semibold ${
                            t.profitUsd >= 0 ? 'text-emerald-400' : 'text-red-400'
                          }`}
                        >
                          {t.profitUsd >= 0 ? '+' : '-'}${Math.abs(t.profitUsd).toFixed(2)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
};
