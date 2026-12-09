import React, { useCallback, useEffect, useState } from 'react';
import {
  type Candle,
  type IndicatorSnapshot,
  SYMBOL_SPECS,
  type Timeframe,
  type TradingSymbol,
} from '../lib/indicators';
import { apiRequest } from '../services/api';
import type { BotSettings, MarketTick } from '../types/trading';
import { CandlestickChart } from './CandlestickChart';

interface ChartViewProps {
  selectedSymbol: TradingSymbol;
  onSymbolChange: (symbol: TradingSymbol) => void;
  ticks: MarketTick[];
  settings: BotSettings;
  equity: number;
  onExecuteOrder: (symbol: TradingSymbol, side: 'BUY' | 'SELL', timeframe: Timeframe, lotSize?: number) => Promise<void>;
  busyAction: string | null;
}

const SYMBOLS = Object.keys(SYMBOL_SPECS) as TradingSymbol[];
const TIMEFRAMES: Timeframe[] = ['1M', '5M', '15M', '30M', '1H', '4H', '1D'];

export const ChartView: React.FC<ChartViewProps> = ({
  selectedSymbol,
  onSymbolChange,
  ticks,
  settings,
  equity,
  onExecuteOrder,
  busyAction,
}) => {
  const [timeframe, setTimeframe] = useState<Timeframe>('15M');
  const [candles, setCandles] = useState<Candle[]>([]);
  const [signal, setSignal] = useState<IndicatorSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [customLot, setCustomLot] = useState<string>('');

  const [showEma20, setShowEma20] = useState(true);
  const [showEma50, setShowEma50] = useState(true);
  const [showEma200, setShowEma200] = useState(true);
  const [showSR, setShowSR] = useState(true);
  const [showRsi, setShowRsi] = useState(true);
  const [showMacd, setShowMacd] = useState(true);
  const [showLevels, setShowLevels] = useState(true);

  const loadChart = useCallback(async () => {
    try {
      const res = await apiRequest<{
        candles: Candle[];
        signal: IndicatorSnapshot;
      }>(`/api/chart?symbol=${selectedSymbol}&timeframe=${timeframe}`);
      setCandles(res.candles);
      setSignal(res.signal);
    } catch {
      // Keep previous candles on transient refresh error
    } finally {
      setLoading(false);
    }
  }, [selectedSymbol, timeframe]);

  useEffect(() => {
    setLoading(true);
    loadChart();
    const timer = setInterval(loadChart, 2500);
    return () => clearInterval(timer);
  }, [loadChart]);

  const spec = SYMBOL_SPECS[selectedSymbol];
  const liveTick = ticks.find((t) => t.symbol === selectedSymbol);
  const isEmergency = Boolean(settings.emergency_stop_active);

  const recommendedLot = settings.auto_lot_size
    ? Math.max(
        0.01,
        Math.min(
          20,
          Number(((equity * (settings.risk_percent / 100)) / (settings.sl_pips * spec.pipValuePerLot)).toFixed(2))
        )
      )
    : settings.fixed_lot_size;

  const activeLot = customLot && Number(customLot) >= 0.01 ? Number(customLot) : recommendedLot;

  return (
    <div className="space-y-4">
      {/* Toolbar: Symbol Selector + Timeframes + Indicator Toggles */}
      <div className="p-4 rounded-xl bg-[#0B1120] border border-slate-800/80 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-2">
          {SYMBOLS.map((sym) => (
            <button
              key={sym}
              type="button"
              onClick={() => onSymbolChange(sym)}
              className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                selectedSymbol === sym
                  ? 'bg-blue-600 text-white'
                  : 'bg-slate-800/70 text-slate-300 hover:bg-slate-800'
              }`}
            >
              {sym}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-1.5 p-1 rounded-lg bg-slate-900 border border-slate-800">
          {TIMEFRAMES.map((tf) => (
            <button
              key={tf}
              type="button"
              onClick={() => setTimeframe(tf)}
              className={`min-h-[34px] px-2.5 py-1 rounded text-xs font-mono font-medium transition-colors whitespace-nowrap ${
                timeframe === tf
                  ? 'bg-amber-500 text-slate-950 font-semibold'
                  : 'text-slate-400 hover:text-slate-100'
              }`}
            >
              {tf}
            </button>
          ))}
        </div>
      </div>

      {/* Main Chart + Order Ticket Grid */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        <div className="xl:col-span-9 rounded-xl bg-[#0B1120] border border-slate-800/80 overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-b border-slate-800/80">
            <div className="flex flex-wrap items-center gap-3">
              <span className="text-base font-bold text-slate-100">{selectedSymbol}</span>
              <span className="text-xs text-slate-400">{spec.name}</span>
              {liveTick && (
                <span className="text-sm font-mono tabular-nums font-semibold text-amber-300">
                  Bid {liveTick.bid.toFixed(spec.decimals)} / Ask {liveTick.ask.toFixed(spec.decimals)}
                </span>
              )}
              {liveTick && (
                <span className="text-xs font-mono text-slate-400">
                  Spread {liveTick.spreadPoints} pts
                </span>
              )}
            </div>

            {/* Indicator Toggles */}
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              {[
                { label: 'EMA 20', active: showEma20, toggle: () => setShowEma20((v) => !v), color: 'text-blue-400' },
                { label: 'EMA 50', active: showEma50, toggle: () => setShowEma50((v) => !v), color: 'text-amber-400' },
                { label: 'EMA 200', active: showEma200, toggle: () => setShowEma200((v) => !v), color: 'text-slate-300' },
                { label: 'S/R', active: showSR, toggle: () => setShowSR((v) => !v), color: 'text-emerald-400' },
                { label: 'RSI 14', active: showRsi, toggle: () => setShowRsi((v) => !v), color: 'text-blue-300' },
                { label: 'MACD', active: showMacd, toggle: () => setShowMacd((v) => !v), color: 'text-amber-300' },
                { label: 'Entry/SL/TP', active: showLevels, toggle: () => setShowLevels((v) => !v), color: 'text-slate-200' },
              ].map((item) => (
                <button
                  key={item.label}
                  type="button"
                  onClick={item.toggle}
                  className={`px-2.5 py-1 rounded border text-[11px] font-medium transition-colors whitespace-nowrap ${
                    item.active
                      ? `bg-slate-800 border-slate-600 ${item.color}`
                      : 'bg-transparent border-slate-800 text-slate-500 hover:text-slate-300'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          {loading && candles.length === 0 ? (
            <div className="h-[520px] flex items-center justify-center text-sm text-slate-400">
              Loading {selectedSymbol} {timeframe} market feed...
            </div>
          ) : (
            <CandlestickChart
              symbol={selectedSymbol}
              candles={candles}
              signal={signal}
              showEma20={showEma20}
              showEma50={showEma50}
              showEma200={showEma200}
              showSupportResistance={showSR}
              showRsi={showRsi}
              showMacd={showMacd}
              showTradeLevels={showLevels}
            />
          )}
        </div>

        {/* Right Panel: AI Technical Analysis + BUY / SELL Execution */}
        <div className="xl:col-span-3 space-y-4">
          <div className="p-4 rounded-xl bg-[#0B1120] border border-slate-800/80 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-100">Order &amp; Signal Ticket</h3>
              <span className="text-xs font-mono text-slate-400">{timeframe}</span>
            </div>

            {signal && (
              <div className="space-y-2.5 text-xs">
                <div className="flex items-center justify-between py-2 border-y border-slate-800/80">
                  <span className="text-slate-400">AI Signal</span>
                  <span
                    className={`font-bold ${
                      signal.signal === 'BUY'
                        ? 'text-emerald-400'
                        : signal.signal === 'SELL'
                          ? 'text-red-400'
                          : 'text-amber-400'
                    }`}
                  >
                    {signal.signal} · {signal.confidence}/100
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2 font-mono tabular-nums text-[11px]">
                  <div className="p-2 rounded bg-slate-900/70 border border-slate-800/70">
                    <div className="text-slate-500">EMA 20</div>
                    <div className="text-blue-400 mt-0.5">{signal.ema20.toFixed(spec.decimals)}</div>
                  </div>
                  <div className="p-2 rounded bg-slate-900/70 border border-slate-800/70">
                    <div className="text-slate-500">EMA 50</div>
                    <div className="text-amber-400 mt-0.5">{signal.ema50.toFixed(spec.decimals)}</div>
                  </div>
                  <div className="p-2 rounded bg-slate-900/70 border border-slate-800/70">
                    <div className="text-slate-500">RSI (14)</div>
                    <div className="text-slate-200 mt-0.5">{signal.rsi14.toFixed(1)}</div>
                  </div>
                  <div className="p-2 rounded bg-slate-900/70 border border-slate-800/70">
                    <div className="text-slate-500">MACD Hist</div>
                    <div className={signal.macdHistogram >= 0 ? 'text-emerald-400 mt-0.5' : 'text-red-400 mt-0.5'}>
                      {signal.macdHistogram.toFixed(spec.decimals)}
                    </div>
                  </div>
                  <div className="p-2 rounded bg-slate-900/70 border border-slate-800/70">
                    <div className="text-slate-500">Support</div>
                    <div className="text-emerald-400 mt-0.5">{signal.nearestSupport.toFixed(spec.decimals)}</div>
                  </div>
                  <div className="p-2 rounded bg-slate-900/70 border border-slate-800/70">
                    <div className="text-slate-500">Resistance</div>
                    <div className="text-red-400 mt-0.5">{signal.nearestResistance.toFixed(spec.decimals)}</div>
                  </div>
                </div>

                <div className="space-y-1 pt-1">
                  <div className="text-slate-400 font-medium">Signal Analysis</div>
                  {signal.reasons.slice(0, 3).map((r, i) => (
                    <p key={i} className="text-[11px] text-slate-400 leading-relaxed">
                      • {r}
                    </p>
                  ))}
                </div>
              </div>
            )}

            <div className="pt-2 border-t border-slate-800/80 space-y-3">
              <div>
                <label className="block text-xs text-slate-400 mb-1.5">
                  Lot Size (Auto Risk {settings.risk_percent}% = {recommendedLot})
                </label>
                <input
                  type="number"
                  min={0.01}
                  max={20}
                  step={0.01}
                  value={customLot}
                  onChange={(e) => setCustomLot(e.target.value)}
                  placeholder={`Auto (${recommendedLot.toFixed(2)})`}
                  className="w-full min-h-[42px] px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-sm font-mono text-slate-100 focus:outline-none focus:border-blue-500"
                />
              </div>

              {signal && (
                <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-400">
                  <span>SL {settings.sl_pips} pips</span>
                  <span>TP {settings.tp_pips} pips</span>
                </div>
              )}

              <div className="grid grid-cols-2 gap-3 pt-1">
                <button
                  type="button"
                  disabled={isEmergency || busyAction === 'open-order'}
                  onClick={() => onExecuteOrder(selectedSymbol, 'BUY', timeframe, activeLot)}
                  className="min-h-[46px] rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white font-semibold text-sm transition-colors"
                >
                  BUY
                </button>
                <button
                  type="button"
                  disabled={isEmergency || busyAction === 'open-order'}
                  onClick={() => onExecuteOrder(selectedSymbol, 'SELL', timeframe, activeLot)}
                  className="min-h-[46px] rounded-xl bg-red-600 hover:bg-red-500 disabled:opacity-40 text-white font-semibold text-sm transition-colors"
                >
                  SELL
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
