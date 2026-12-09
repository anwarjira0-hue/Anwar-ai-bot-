import React, { useCallback, useEffect, useState } from 'react';
import { Download, Search } from 'lucide-react';
import { SYMBOL_SPECS, type Timeframe, type TradingSymbol } from '../lib/indicators';
import { apiRequest } from '../services/api';
import type { Position } from '../types/trading';

const SYMBOLS: Array<'ALL' | TradingSymbol> = ['ALL', 'XAUUSD', 'BTCUSD', 'EURUSD', 'GBPUSD', 'USDJPY', 'AUDUSD'];
const TIMEFRAMES: Array<'ALL' | Timeframe> = ['ALL', '1M', '5M', '15M', '30M', '1H', '4H', '1D'];

export const HistoryView: React.FC = () => {
  const [trades, setTrades] = useState<Position[]>([]);
  const [loading, setLoading] = useState(true);
  const [side, setSide] = useState<'ALL' | 'BUY' | 'SELL'>('ALL');
  const [outcome, setOutcome] = useState<'ALL' | 'WIN' | 'LOSS'>('ALL');
  const [symbol, setSymbol] = useState<'ALL' | TradingSymbol>('ALL');
  const [timeframe, setTimeframe] = useState<'ALL' | Timeframe>('ALL');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  const fetchHistory = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ side, outcome, symbol, timeframe });
      if (dateFrom) params.set('dateFrom', dateFrom);
      if (dateTo) params.set('dateTo', dateTo);
      const res = await apiRequest<{ trades: Position[] }>(`/api/history?${params.toString()}`);
      setTrades(res.trades);
    } finally {
      setLoading(false);
    }
  }, [side, outcome, symbol, timeframe, dateFrom, dateTo]);

  useEffect(() => {
    fetchHistory();
  }, [fetchHistory]);

  const exportCsv = () => {
    const header = [
      'Ticket',
      'Symbol',
      'Side',
      'Timeframe',
      'LotSize',
      'EntryPrice',
      'ExitPrice',
      'SL',
      'TP',
      'ProfitUSD',
      'CloseReason',
      'OpenedAt',
      'ClosedAt',
    ];
    const rows = trades.map((t) => [
      t.mt5_ticket,
      t.symbol,
      t.side,
      t.timeframe,
      t.lot_size.toFixed(2),
      t.entry_price,
      t.exit_price ?? '',
      t.sl_price,
      t.tp_price,
      t.profit_usd.toFixed(2),
      t.close_reason ?? '',
      new Date(t.opened_at).toISOString(),
      t.closed_at ? new Date(t.closed_at).toISOString() : '',
    ]);
    const csv = [header.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `anwar-ai-trading-history-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const netSum = trades.reduce((acc, t) => acc + t.profit_usd, 0);
  const winsCount = trades.filter((t) => t.profit_usd > 0).length;

  return (
    <div className="space-y-5">
      {/* Filter Controls */}
      <div className="p-4 rounded-xl bg-[#0B1120] border border-slate-800/80 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center p-1 rounded-lg bg-slate-900 border border-slate-800">
              {(['ALL', 'BUY', 'SELL'] as const).map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setSide(s)}
                  className={`min-h-[34px] px-3 py-1 rounded text-xs font-medium transition-colors ${
                    side === s ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {s === 'ALL' ? 'All Trades' : `${s} Trades`}
                </button>
              ))}
            </div>

            <div className="flex items-center p-1 rounded-lg bg-slate-900 border border-slate-800">
              {(['ALL', 'WIN', 'LOSS'] as const).map((o) => (
                <button
                  key={o}
                  type="button"
                  onClick={() => setOutcome(o)}
                  className={`min-h-[34px] px-3 py-1 rounded text-xs font-medium transition-colors ${
                    outcome === o ? 'bg-slate-700 text-white' : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {o === 'ALL' ? 'All Outcomes' : o === 'WIN' ? 'Winning' : 'Losing'}
                </button>
              ))}
            </div>
          </div>

          <button
            type="button"
            onClick={exportCsv}
            disabled={trades.length === 0}
            className="min-h-[40px] px-4 py-2 rounded-lg text-xs font-medium bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-slate-100 inline-flex items-center gap-2 transition-colors"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div>
            <label className="block text-[11px] text-slate-400 mb-1">Symbol</label>
            <select
              value={symbol}
              onChange={(e) => setSymbol(e.target.value as 'ALL' | TradingSymbol)}
              className="w-full min-h-[40px] px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-xs text-slate-100"
            >
              {SYMBOLS.map((sym) => (
                <option key={sym} value={sym}>
                  {sym === 'ALL' ? 'All Symbols' : sym}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] text-slate-400 mb-1">Timeframe</label>
            <select
              value={timeframe}
              onChange={(e) => setTimeframe(e.target.value as 'ALL' | Timeframe)}
              className="w-full min-h-[40px] px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-xs text-slate-100"
            >
              {TIMEFRAMES.map((tf) => (
                <option key={tf} value={tf}>
                  {tf === 'ALL' ? 'All Timeframes' : tf}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] text-slate-400 mb-1">From Date</label>
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className="w-full min-h-[40px] px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-xs text-slate-100"
            />
          </div>

          <div>
            <label className="block text-[11px] text-slate-400 mb-1">To Date</label>
            <input
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              className="w-full min-h-[40px] px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-xs text-slate-100"
            />
          </div>
        </div>
      </div>

      {/* Summary Strip */}
      <div className="flex flex-wrap items-center justify-between gap-4 px-5 py-3 rounded-xl bg-[#0B1120] border border-slate-800/80 text-xs">
        <div className="flex flex-wrap items-center gap-4 text-slate-300">
          <span>
            Showing <strong className="font-mono tabular-nums">{trades.length}</strong> closed trades
          </span>
          <span className="text-slate-600">·</span>
          <span>
            Wins: <strong className="font-mono tabular-nums text-emerald-400">{winsCount}</strong>
          </span>
          <span className="text-slate-600">·</span>
          <span>
            Losses: <strong className="font-mono tabular-nums text-red-400">{trades.length - winsCount}</strong>
          </span>
        </div>
        <div className="font-mono tabular-nums font-semibold">
          Net P&amp;L:{' '}
          <span className={netSum >= 0 ? 'text-emerald-400' : 'text-red-400'}>
            {netSum >= 0 ? '+' : '-'}${Math.abs(netSum).toFixed(2)}
          </span>
        </div>
      </div>

      {/* Trading History Table */}
      <div className="rounded-xl bg-[#0B1120] border border-slate-800/80 overflow-hidden">
        {loading ? (
          <div className="p-10 text-center text-xs text-slate-400">Loading trading history...</div>
        ) : trades.length === 0 ? (
          <div className="p-10 text-center">
            <Search className="w-7 h-7 text-slate-600 mx-auto mb-2" />
            <p className="text-sm font-medium text-slate-300">No Matching Closed Trades</p>
            <p className="text-xs text-slate-500 mt-1">Adjust symbol, side, timeframe, or date filters to view records.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-800/80 text-xs text-slate-400">
                  <th className="py-3 px-4 font-medium">Symbol / Ticket</th>
                  <th className="py-3 px-3 font-medium">Side</th>
                  <th className="py-3 px-3 font-medium text-right">Lot</th>
                  <th className="py-3 px-3 font-medium text-right">Entry Price</th>
                  <th className="py-3 px-3 font-medium text-right">Exit Price</th>
                  <th className="py-3 px-3 font-medium text-right">SL / TP</th>
                  <th className="py-3 px-3 font-medium">Result</th>
                  <th className="py-3 px-3 font-medium text-right">Profit / Loss</th>
                  <th className="py-3 px-4 font-medium text-right">Opened / Closed</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60 text-xs">
                {trades.map((t) => {
                  const spec = SYMBOL_SPECS[t.symbol];
                  const isWin = t.profit_usd > 0;
                  return (
                    <tr key={t.id} className="hover:bg-slate-800/25 transition-colors">
                      <td className="py-3 px-4">
                        <div className="font-semibold text-slate-100">{t.symbol}</div>
                        <div className="text-[11px] text-slate-500 font-mono">
                          {t.mt5_ticket} · {t.timeframe}
                        </div>
                      </td>
                      <td className="py-3 px-3 font-semibold">
                        <span className={t.side === 'BUY' ? 'text-emerald-400' : 'text-red-400'}>
                          {t.side}
                        </span>
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-200">
                        {t.lot_size.toFixed(2)}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-200">
                        {t.entry_price.toFixed(spec.decimals)}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-200">
                        {(t.exit_price ?? t.current_price).toFixed(spec.decimals)}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-[11px]">
                        <div className="text-red-400">SL {t.sl_price.toFixed(spec.decimals)}</div>
                        <div className="text-emerald-400">TP {t.tp_price.toFixed(spec.decimals)}</div>
                      </td>
                      <td className="py-3 px-3 text-slate-300 font-mono text-[11px]">
                        {t.close_reason || 'CLOSED'}
                      </td>
                      <td
                        className={`py-3 px-3 text-right font-mono tabular-nums font-semibold ${
                          isWin ? 'text-emerald-400' : 'text-red-400'
                        }`}
                      >
                        {t.profit_usd >= 0 ? '+' : '-'}${Math.abs(t.profit_usd).toFixed(2)}
                      </td>
                      <td className="py-3 px-4 text-right text-[11px] font-mono text-slate-400">
                        <div>{new Date(t.opened_at).toLocaleString()}</div>
                        <div>{t.closed_at ? new Date(t.closed_at).toLocaleString() : '--'}</div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
