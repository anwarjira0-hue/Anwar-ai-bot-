import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  type Candle,
  computeEMA,
  computeMACD,
  computeRSI,
  detectSupportResistance,
  type IndicatorSnapshot,
  SYMBOL_SPECS,
  type TradingSymbol,
} from '../lib/indicators';

interface CandlestickChartProps {
  symbol: TradingSymbol;
  candles: Candle[];
  signal: IndicatorSnapshot | null;
  showEma9: boolean;
  showEma21: boolean;
  showEma50: boolean;
  showSupportResistance: boolean;
  showRsi: boolean;
  showMacd: boolean;
  showTradeLevels: boolean;
}

export const CandlestickChart: React.FC<CandlestickChartProps> = ({
  symbol,
  candles,
  signal,
  showEma9,
  showEma21,
  showEma50,
  showSupportResistance,
  showRsi,
  showMacd,
  showTradeLevels,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [visibleCount, setVisibleCount] = useState(85);
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const [size, setSize] = useState({ width: 900, height: 520 });

  const spec = SYMBOL_SPECS[symbol];

  const computed = useMemo(() => {
    const closes = candles.map((c) => c.close);
    return {
      ema9: computeEMA(closes, 9),
      ema21: computeEMA(closes, 21),
      ema50: computeEMA(closes, 50),
      rsi: computeRSI(closes, 14),
      macd: computeMACD(closes, 12, 26, 9),
      sr: detectSupportResistance(candles),
    };
  }, [candles]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const obs = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.max(300, Math.floor(entry.contentRect.width));
        const h = w < 640 ? 410 : 520;
        setSize({ width: w, height: h });
      }
    });
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || candles.length === 0) return;

    const dpr = window.devicePixelRatio || 1;
    canvas.width = size.width * dpr;
    canvas.height = size.height * dpr;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const W = size.width;
    const H = size.height;
    const rightPad = 76;
    const leftPad = 10;
    const topPad = 14;
    const bottomAxisH = 22;

    const rsiHeight = showRsi ? 78 : 0;
    const macdHeight = showMacd ? 78 : 0;
    const mainHeight = H - topPad - bottomAxisH - rsiHeight - macdHeight;

    // Background
    ctx.fillStyle = '#070C17';
    ctx.fillRect(0, 0, W, H);

    const startIdx = Math.max(0, candles.length - visibleCount);
    const slice = candles.slice(startIdx);
    const plotW = W - leftPad - rightPad;
    const stepX = plotW / Math.max(1, slice.length);
    const candleW = Math.max(2, Math.min(12, stepX * 0.66));

    // Price Range
    let minP = Infinity;
    let maxP = -Infinity;
    for (let i = 0; i < slice.length; i++) {
      const c = slice[i];
      if (c.low < minP) minP = c.low;
      if (c.high > maxP) maxP = c.high;
      const gi = startIdx + i;
      if (showEma9 && computed.ema9[gi] !== null) {
        minP = Math.min(minP, computed.ema9[gi]!);
        maxP = Math.max(maxP, computed.ema9[gi]!);
      }
      if (showEma21 && computed.ema21[gi] !== null) {
        minP = Math.min(minP, computed.ema21[gi]!);
        maxP = Math.max(maxP, computed.ema21[gi]!);
      }
      if (showEma50 && computed.ema50[gi] !== null) {
        minP = Math.min(minP, computed.ema50[gi]!);
        maxP = Math.max(maxP, computed.ema50[gi]!);
      }
    }
    if (showTradeLevels && signal && signal.signal !== 'HOLD') {
      minP = Math.min(minP, signal.slPrice, signal.tpPrice);
      maxP = Math.max(maxP, signal.slPrice, signal.tpPrice);
    }

    const padP = (maxP - minP) * 0.08 || spec.pipSize * 10;
    minP -= padP;
    maxP += padP;

    const priceToY = (p: number) =>
      topPad + ((maxP - p) / (maxP - minP)) * (mainHeight - 10);

    // Subtle Grid Lines
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.07)';
    ctx.lineWidth = 1;
    const gridRows = 5;
    ctx.font = '11px "JetBrains Mono", monospace';
    ctx.fillStyle = '#64748B';
    for (let r = 0; r <= gridRows; r++) {
      const y = topPad + (r / gridRows) * (mainHeight - 10);
      ctx.beginPath();
      ctx.moveTo(leftPad, y);
      ctx.lineTo(W - rightPad, y);
      ctx.stroke();
      const val = maxP - (r / gridRows) * (maxP - minP);
      ctx.fillText(val.toFixed(spec.decimals), W - rightPad + 6, y + 4);
    }

    // Support & Resistance Lines
    if (showSupportResistance) {
      for (const sup of computed.sr.supports.slice(0, 2)) {
        if (sup >= minP && sup <= maxP) {
          const y = priceToY(sup);
          ctx.save();
          ctx.strokeStyle = 'rgba(16, 185, 129, 0.45)';
          ctx.setLineDash([4, 4]);
          ctx.beginPath();
          ctx.moveTo(leftPad, y);
          ctx.lineTo(W - rightPad, y);
          ctx.stroke();
          ctx.fillStyle = 'rgba(16, 185, 129, 0.85)';
          ctx.fillText(`SUP ${sup.toFixed(spec.decimals)}`, leftPad + 6, y - 4);
          ctx.restore();
        }
      }
      for (const res of computed.sr.resistances.slice(0, 2)) {
        if (res >= minP && res <= maxP) {
          const y = priceToY(res);
          ctx.save();
          ctx.strokeStyle = 'rgba(239, 68, 68, 0.45)';
          ctx.setLineDash([4, 4]);
          ctx.beginPath();
          ctx.moveTo(leftPad, y);
          ctx.lineTo(W - rightPad, y);
          ctx.stroke();
          ctx.fillStyle = 'rgba(239, 68, 68, 0.85)';
          ctx.fillText(`RES ${res.toFixed(spec.decimals)}`, leftPad + 6, y - 4);
          ctx.restore();
        }
      }
    }

    // Trade Entry / SL / TP Lines
    if (showTradeLevels && signal) {
      const drawLevel = (price: number, label: string, color: string) => {
        if (price < minP || price > maxP) return;
        const y = priceToY(price);
        ctx.save();
        ctx.strokeStyle = color;
        ctx.lineWidth = 1.25;
        ctx.setLineDash([6, 3]);
        ctx.beginPath();
        ctx.moveTo(leftPad, y);
        ctx.lineTo(W - rightPad, y);
        ctx.stroke();
        ctx.fillStyle = color;
        ctx.fillRect(W - rightPad + 2, y - 9, rightPad - 4, 18);
        ctx.fillStyle = '#060A14';
        ctx.font = 'bold 10px "JetBrains Mono", monospace';
        ctx.fillText(label, W - rightPad + 6, y + 3);
        ctx.restore();
      };

      if (signal.signal !== 'HOLD') {
        drawLevel(signal.entryPrice, `ENT ${signal.entryPrice.toFixed(spec.decimals)}`, '#3B82F6');
        drawLevel(signal.slPrice, `SL ${signal.slPrice.toFixed(spec.decimals)}`, '#EF4444');
        drawLevel(signal.tpPrice, `TP ${signal.tpPrice.toFixed(spec.decimals)}`, '#10B981');
      }
    }

    // Candlesticks
    for (let i = 0; i < slice.length; i++) {
      const c = slice[i];
      const cx = leftPad + i * stepX + stepX / 2;
      const isBull = c.close >= c.open;
      const color = isBull ? '#10B981' : '#EF4444';

      const yHigh = priceToY(c.high);
      const yLow = priceToY(c.low);
      const yOpen = priceToY(c.open);
      const yClose = priceToY(c.close);

      ctx.strokeStyle = color;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(cx, yHigh);
      ctx.lineTo(cx, yLow);
      ctx.stroke();

      const bodyTop = Math.min(yOpen, yClose);
      const bodyH = Math.max(1.5, Math.abs(yClose - yOpen));
      ctx.fillStyle = color;
      ctx.fillRect(cx - candleW / 2, bodyTop, candleW, bodyH);

      // Signal crossover arrows where EMA9 crosses EMA21
      const gi = startIdx + i;
      if (gi > 1) {
        const e9 = computed.ema9[gi];
        const e21 = computed.ema21[gi];
        const pe9 = computed.ema9[gi - 1];
        const pe21 = computed.ema21[gi - 1];
        if (e9 && e21 && pe9 && pe21) {
          if (pe9 <= pe21 && e9 > e21) {
            ctx.fillStyle = '#10B981';
            ctx.beginPath();
            ctx.moveTo(cx, yLow + 6);
            ctx.lineTo(cx - 5, yLow + 15);
            ctx.lineTo(cx + 5, yLow + 15);
            ctx.closePath();
            ctx.fill();
          } else if (pe9 >= pe21 && e9 < e21) {
            ctx.fillStyle = '#EF4444';
            ctx.beginPath();
            ctx.moveTo(cx, yHigh - 6);
            ctx.lineTo(cx - 5, yHigh - 15);
            ctx.lineTo(cx + 5, yHigh - 15);
            ctx.closePath();
            ctx.fill();
          }
        }
      }
    }

    // EMA Line Helper
    const drawLineSeries = (series: Array<number | null>, color: string, width = 1.6) => {
      ctx.save();
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.beginPath();
      let started = false;
      for (let i = 0; i < slice.length; i++) {
        const val = series[startIdx + i];
        if (val === null || val === undefined) continue;
        const x = leftPad + i * stepX + stepX / 2;
        const y = priceToY(val);
        if (!started) {
          ctx.moveTo(x, y);
          started = true;
        } else {
          ctx.lineTo(x, y);
        }
      }
      ctx.stroke();
      ctx.restore();
    };

    if (showEma9) drawLineSeries(computed.ema9, '#3B82F6', 1.6);
    if (showEma21) drawLineSeries(computed.ema21, '#F59E0B', 1.6);
    if (showEma50) drawLineSeries(computed.ema50, '#A78BFA', 1.6);

    // RSI Sub-pane
    let currentYOffset = topPad + mainHeight;
    if (showRsi) {
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.16)';
      ctx.beginPath();
      ctx.moveTo(leftPad, currentYOffset);
      ctx.lineTo(W - rightPad, currentYOffset);
      ctx.stroke();

      const rsiTop = currentYOffset + 12;
      const rsiPlotH = rsiHeight - 20;
      const rsiY = (val: number) => rsiTop + ((100 - val) / 100) * rsiPlotH;

      // 70 / 30 lines
      ctx.save();
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.2)';
      ctx.setLineDash([3, 3]);
      [70, 30].forEach((lvl) => {
        ctx.beginPath();
        ctx.moveTo(leftPad, rsiY(lvl));
        ctx.lineTo(W - rightPad, rsiY(lvl));
        ctx.stroke();
      });
      ctx.restore();

      ctx.strokeStyle = '#3B82F6';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      let started = false;
      for (let i = 0; i < slice.length; i++) {
        const val = computed.rsi[startIdx + i];
        if (val === null) continue;
        const x = leftPad + i * stepX + stepX / 2;
        const y = rsiY(val);
        if (!started) {
          ctx.moveTo(x, y);
          started = true;
        } else ctx.lineTo(x, y);
      }
      ctx.stroke();

      const latestRsi = computed.rsi[candles.length - 1];
      ctx.fillStyle = '#94A3B8';
      ctx.font = '10px "JetBrains Mono", monospace';
      ctx.fillText(`RSI(14) ${latestRsi !== null ? latestRsi.toFixed(1) : '--'}`, leftPad + 6, currentYOffset + 12);
      ctx.fillText('70', W - rightPad + 6, rsiY(70) + 3);
      ctx.fillText('30', W - rightPad + 6, rsiY(30) + 3);

      currentYOffset += rsiHeight;
    }

    // MACD Sub-pane
    if (showMacd) {
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.16)';
      ctx.beginPath();
      ctx.moveTo(leftPad, currentYOffset);
      ctx.lineTo(W - rightPad, currentYOffset);
      ctx.stroke();

      const macdTop = currentYOffset + 14;
      const macdPlotH = macdHeight - 20;
      let maxAbs = 0.00001;
      for (let i = 0; i < slice.length; i++) {
        const gi = startIdx + i;
        const m = computed.macd.macdLine[gi];
        const s = computed.macd.signalLine[gi];
        const h = computed.macd.histogram[gi];
        if (m !== null) maxAbs = Math.max(maxAbs, Math.abs(m));
        if (s !== null) maxAbs = Math.max(maxAbs, Math.abs(s));
        if (h !== null) maxAbs = Math.max(maxAbs, Math.abs(h));
      }
      const zeroY = macdTop + macdPlotH / 2;
      const mY = (v: number) => zeroY - (v / maxAbs) * (macdPlotH / 2);

      for (let i = 0; i < slice.length; i++) {
        const h = computed.macd.histogram[startIdx + i];
        if (h === null) continue;
        const x = leftPad + i * stepX + stepX / 2;
        const y = mY(h);
        ctx.fillStyle = h >= 0 ? 'rgba(16, 185, 129, 0.55)' : 'rgba(239, 68, 68, 0.55)';
        ctx.fillRect(x - candleW / 2, Math.min(y, zeroY), candleW, Math.max(1, Math.abs(y - zeroY)));
      }

      const drawMacdLine = (arr: Array<number | null>, color: string) => {
        ctx.strokeStyle = color;
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        let started = false;
        for (let i = 0; i < slice.length; i++) {
          const val = arr[startIdx + i];
          if (val === null) continue;
          const x = leftPad + i * stepX + stepX / 2;
          const y = mY(val);
          if (!started) {
            ctx.moveTo(x, y);
            started = true;
          } else ctx.lineTo(x, y);
        }
        ctx.stroke();
      };
      drawMacdLine(computed.macd.macdLine, '#3B82F6');
      drawMacdLine(computed.macd.signalLine, '#F59E0B');

      ctx.fillStyle = '#94A3B8';
      ctx.font = '10px "JetBrains Mono", monospace';
      ctx.fillText('MACD(12,26,9)', leftPad + 6, currentYOffset + 12);
    }

    // Bottom Time Axis
    ctx.fillStyle = '#64748B';
    ctx.font = '10px "JetBrains Mono", monospace';
    const ticksCount = Math.min(6, slice.length);
    for (let t = 0; t < ticksCount; t++) {
      const idx = Math.floor((t / Math.max(1, ticksCount - 1)) * (slice.length - 1));
      const c = slice[idx];
      if (!c) continue;
      const d = new Date(c.time * 1000);
      const label = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
      const x = leftPad + idx * stepX;
      ctx.fillText(label, Math.min(W - rightPad - 34, x), H - 6);
    }

    // Hover Crosshair
    if (hoverIdx !== null && hoverIdx >= 0 && hoverIdx < slice.length) {
      const cx = leftPad + hoverIdx * stepX + stepX / 2;
      ctx.save();
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(cx, topPad);
      ctx.lineTo(cx, H - bottomAxisH);
      ctx.stroke();
      ctx.restore();
    }
  }, [
    candles,
    computed,
    hoverIdx,
    showEma9,
    showEma21,
    showEma50,
    showMacd,
    showRsi,
    showSupportResistance,
    showTradeLevels,
    signal,
    size,
    spec.decimals,
    spec.pipSize,
    visibleCount,
  ]);

  const activeCandle = useMemo(() => {
    if (candles.length === 0) return null;
    const startIdx = Math.max(0, candles.length - visibleCount);
    if (hoverIdx !== null && candles[startIdx + hoverIdx]) {
      return candles[startIdx + hoverIdx];
    }
    return candles[candles.length - 1];
  }, [candles, hoverIdx, visibleCount]);

  return (
    <div className="relative w-full" ref={containerRef}>
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 border-b border-slate-800/80 bg-[#0B1120]">
        {activeCandle ? (
          <div className="flex flex-wrap items-center gap-4 text-xs font-mono tabular-nums">
            <span className="text-slate-400">
              O <span className="text-slate-100">{activeCandle.open.toFixed(spec.decimals)}</span>
            </span>
            <span className="text-slate-400">
              H <span className="text-emerald-400">{activeCandle.high.toFixed(spec.decimals)}</span>
            </span>
            <span className="text-slate-400">
              L <span className="text-red-400">{activeCandle.low.toFixed(spec.decimals)}</span>
            </span>
            <span className="text-slate-400">
              C <span className="text-slate-100">{activeCandle.close.toFixed(spec.decimals)}</span>
            </span>
          </div>
        ) : (
          <div className="text-xs text-slate-400">Loading market candles...</div>
        )}

        <div className="flex items-center gap-2 text-xs">
          <button
            type="button"
            onClick={() => setVisibleCount((v) => Math.max(35, v - 15))}
            className="px-2.5 py-1 rounded bg-slate-800/80 text-slate-200 hover:bg-slate-700 transition-colors"
          >
            Zoom In
          </button>
          <button
            type="button"
            onClick={() => setVisibleCount((v) => Math.min(240, v + 20))}
            className="px-2.5 py-1 rounded bg-slate-800/80 text-slate-200 hover:bg-slate-700 transition-colors"
          >
            Zoom Out
          </button>
        </div>
      </div>

      <canvas
        ref={canvasRef}
        style={{ width: size.width, height: size.height }}
        className="block cursor-crosshair touch-none"
        onMouseMove={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          const x = e.clientX - rect.left - 10;
          const plotW = size.width - 86;
          const sliceLen = Math.min(candles.length, visibleCount);
          const idx = Math.floor((x / Math.max(1, plotW)) * sliceLen);
          if (idx >= 0 && idx < sliceLen) setHoverIdx(idx);
          else setHoverIdx(null);
        }}
        onMouseLeave={() => setHoverIdx(null)}
        onWheel={(e) => {
          e.preventDefault();
          setVisibleCount((v) =>
            e.deltaY > 0 ? Math.min(240, v + 8) : Math.max(35, v - 8)
          );
        }}
      />
    </div>
  );
};
