import {
  type Candle,
  evaluateAISignal,
  SYMBOL_SPECS,
  TIMEFRAME_SECONDS,
  type Timeframe,
  type TradingSymbol,
} from '../src/lib/indicators.ts';

export interface BacktestParams {
  symbol: TradingSymbol;
  timeframe: Timeframe;
  initialBalance: number;
  riskPercent: number;
  slPips: number;
  tpPips: number;
  breakEvenEnabled: boolean;
  breakEvenTriggerPips: number;
  trailingStopEnabled: boolean;
  trailingStopPips: number;
  bars?: number;
}

export interface BacktestTrade {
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
  trades: BacktestTrade[];
}

export function runHistoricalBacktest(params: BacktestParams): BacktestReport {
  const spec = SYMBOL_SPECS[params.symbol];
  const testBars = Math.max(250, Math.min(800, params.bars ?? 450));
  const warmupBars = 210;
  const totalBars = testBars + warmupBars;
  const stepSec = TIMEFRAME_SECONDS[params.timeframe];
  const nowSec = Math.floor(Date.now() / 1000);

  let seed = params.symbol.charCodeAt(0) * 137 + params.timeframe.length * 53 + testBars;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };

  const candles: Candle[] = [];
  let price = spec.basePrice * 0.96;
  let trendDir = 1;
  const tfScale = Math.sqrt(stepSec / 900);

  for (let i = totalBars; i > 0; i--) {
    if (i % 65 === 0) trendDir = rand() > 0.48 ? 1 : -1;
    const cycle = Math.sin(i * 0.11) * 0.35;
    const drift = (trendDir * 0.42 + cycle) * spec.volatility * tfScale;
    const noise = (rand() - 0.5) * spec.volatility * 1.9 * tfScale;
    const open = price;
    const close = Math.max(spec.pointSize * 10, open * (1 + drift + noise));
    const wickUp = rand() * spec.volatility * 1.15 * tfScale * open;
    const wickDown = rand() * spec.volatility * 1.15 * tfScale * open;
    candles.push({
      time: nowSec - i * stepSec,
      open: Number(open.toFixed(spec.decimals)),
      high: Number((Math.max(open, close) + wickUp).toFixed(spec.decimals)),
      low: Number((Math.min(open, close) - wickDown).toFixed(spec.decimals)),
      close: Number(close.toFixed(spec.decimals)),
      volume: Math.floor(150 + rand() * 900),
    });
    price = close;
  }

  let balance = params.initialBalance;
  let peakEquity = balance;
  let maxDdPct = 0;
  const equityCurve: Array<{ index: number; equity: number }> = [{ index: 0, equity: balance }];
  const trades: BacktestTrade[] = [];

  let openPos: {
    side: 'BUY' | 'SELL';
    entry: number;
    sl: number;
    tp: number;
    lot: number;
    beApplied: boolean;
    highWater: number;
    confidence: number;
    openedAt: number;
    barsHeld: number;
  } | null = null;

  for (let i = warmupBars; i < candles.length; i++) {
    const c = candles[i];

    if (openPos) {
      openPos.barsHeld++;
      let exited = false;
      let exitPrice = c.close;
      let reason = 'SL';

      if (openPos.side === 'BUY') {
        if (c.high > openPos.highWater) openPos.highWater = c.high;
        const pipsGain = (c.high - openPos.entry) / spec.pipSize;
        const posTpPips = Math.abs(openPos.tp - openPos.entry) / spec.pipSize;
        const beTrig = Math.max(4, Math.min(params.breakEvenTriggerPips, posTpPips * 0.38));
        if (params.breakEvenEnabled && !openPos.beApplied && pipsGain >= beTrig) {
          openPos.sl = Math.max(openPos.sl, openPos.entry + spec.pipSize * 2);
          openPos.beApplied = true;
        }
        if (params.trailingStopEnabled && pipsGain > params.trailingStopPips) {
          const trail = openPos.highWater - params.trailingStopPips * spec.pipSize;
          if (trail > openPos.sl) openPos.sl = trail;
        }
        if (c.low <= openPos.sl) {
          exited = true;
          exitPrice = openPos.sl;
          reason = openPos.beApplied && openPos.sl > openPos.entry ? 'TRAILING_STOP' : 'SL';
        } else if (c.high >= openPos.tp) {
          exited = true;
          exitPrice = openPos.tp;
          reason = 'TP';
        }
      } else {
        if (c.low < openPos.highWater) openPos.highWater = c.low;
        const pipsGain = (openPos.entry - c.low) / spec.pipSize;
        const posTpPips = Math.abs(openPos.entry - openPos.tp) / spec.pipSize;
        const beTrig = Math.max(4, Math.min(params.breakEvenTriggerPips, posTpPips * 0.38));
        if (params.breakEvenEnabled && !openPos.beApplied && pipsGain >= beTrig) {
          openPos.sl = Math.min(openPos.sl, openPos.entry - spec.pipSize * 2);
          openPos.beApplied = true;
        }
        if (params.trailingStopEnabled && pipsGain > params.trailingStopPips) {
          const trail = openPos.highWater + params.trailingStopPips * spec.pipSize;
          if (trail < openPos.sl) openPos.sl = trail;
        }
        if (c.high >= openPos.sl) {
          exited = true;
          exitPrice = openPos.sl;
          reason = openPos.beApplied && openPos.sl < openPos.entry ? 'TRAILING_STOP' : 'SL';
        } else if (c.low <= openPos.tp) {
          exited = true;
          exitPrice = openPos.tp;
          reason = 'TP';
        }
      }

      if (!exited && openPos.barsHeld >= 24) {
        exited = true;
        exitPrice = c.close;
        reason = 'MAX_DURATION';
      }

      if (exited) {
        const diff = openPos.side === 'BUY' ? exitPrice - openPos.entry : openPos.entry - exitPrice;
        const pips = diff / spec.pipSize;
        const profitUsd = Number((pips * spec.pipValuePerLot * openPos.lot).toFixed(2));
        balance = Number((balance + profitUsd).toFixed(2));
        if (balance > peakEquity) peakEquity = balance;
        const dd = peakEquity > 0 ? ((peakEquity - balance) / peakEquity) * 100 : 0;
        if (dd > maxDdPct) maxDdPct = dd;

        trades.push({
          id: trades.length + 1,
          side: openPos.side,
          entryPrice: Number(openPos.entry.toFixed(spec.decimals)),
          exitPrice: Number(exitPrice.toFixed(spec.decimals)),
          lotSize: openPos.lot,
          profitUsd,
          reason,
          confidence: openPos.confidence,
          openedAt: openPos.openedAt * 1000,
          closedAt: c.time * 1000,
        });
        equityCurve.push({ index: trades.length, equity: balance });
        openPos = null;
      }
      continue;
    }

    const windowCandles = candles.slice(i - warmupBars, i + 1);
    const snap = evaluateAISignal(params.symbol, params.timeframe, windowCandles, spec.baseSpreadPoints);
    if (snap.signal !== 'HOLD' && snap.confidence >= 85 && !snap.marketDanger) {
      const riskUsd = Math.max(5, balance * (params.riskPercent / 100));
      const lot = Math.max(0.01, Math.min(20, Number((riskUsd / (params.slPips * spec.pipValuePerLot)).toFixed(2))));
      const spreadCost = spec.baseSpreadPoints * spec.pointSize;
      const entry = snap.signal === 'BUY' ? c.close + spreadCost : c.close;
      const slDist = Math.abs(snap.price - snap.slPrice);
      const tpDist = Math.abs(snap.tpPrice - snap.price);
      const sl = snap.signal === 'BUY' ? entry - slDist : entry + slDist;
      const tp = snap.signal === 'BUY' ? entry + tpDist : entry - tpDist;

      openPos = {
        side: snap.signal,
        entry,
        sl,
        tp,
        lot,
        beApplied: false,
        highWater: entry,
        confidence: snap.confidence,
        openedAt: c.time,
        barsHeld: 0,
      };
    }
  }

  const wins = trades.filter((t) => t.profitUsd > 0);
  const losses = trades.filter((t) => t.profitUsd <= 0);
  const grossWin = wins.reduce((a, b) => a + b.profitUsd, 0);
  const grossLoss = Math.abs(losses.reduce((a, b) => a + b.profitUsd, 0));

  const buys = trades.filter((t) => t.side === 'BUY');
  const sells = trades.filter((t) => t.side === 'SELL');

  return {
    symbol: params.symbol,
    timeframe: params.timeframe,
    barsTested: testBars,
    initialBalance: params.initialBalance,
    finalBalance: balance,
    netProfit: Number((balance - params.initialBalance).toFixed(2)),
    totalTrades: trades.length,
    winningTrades: wins.length,
    losingTrades: losses.length,
    winRatePct: trades.length > 0 ? Number(((wins.length / trades.length) * 100).toFixed(1)) : 0,
    profitFactor: grossLoss > 0 ? Number((grossWin / grossLoss).toFixed(2)) : grossWin > 0 ? 99 : 0,
    maxDrawdownPct: Number(maxDdPct.toFixed(2)),
    avgWinUsd: wins.length > 0 ? Number((grossWin / wins.length).toFixed(2)) : 0,
    avgLossUsd: losses.length > 0 ? Number((grossLoss / losses.length).toFixed(2)) : 0,
    buyWins: buys.filter((t) => t.profitUsd > 0).length,
    buyTotal: buys.length,
    sellWins: sells.filter((t) => t.profitUsd > 0).length,
    sellTotal: sells.length,
    equityCurve,
    trades: trades.reverse(),
  };
}
