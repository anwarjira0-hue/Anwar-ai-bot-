export type TradingSymbol =
  | 'XAUUSD'
  | 'XAGUSD'
  | 'BTCUSD'
  | 'ETHUSD'
  | 'EURUSD'
  | 'GBPUSD'
  | 'USDJPY'
  | 'AUDUSD'
  | 'USDCAD'
  | 'NZDUSD'
  | 'EURJPY'
  | 'GBPJPY';
export type Timeframe = '1M' | '5M' | '15M' | '30M' | '1H' | '4H' | '1D';

export interface Candle {
  time: number; // Unix seconds
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface SymbolSpec {
  symbol: TradingSymbol;
  name: string;
  category: 'COMMODITY' | 'CRYPTO' | 'FOREX';
  decimals: number;
  pipSize: number;
  pointSize: number;
  pipValuePerLot: number;
  baseSpreadPoints: number;
  basePrice: number;
  volatility: number;
}

export const SYMBOL_SPECS: Record<TradingSymbol, SymbolSpec> = {
  XAUUSD: {
    symbol: 'XAUUSD',
    name: 'Gold Spot / USD',
    category: 'COMMODITY',
    decimals: 2,
    pipSize: 0.1,
    pointSize: 0.01,
    pipValuePerLot: 10.0,
    baseSpreadPoints: 18,
    basePrice: 3772.00,
    volatility: 0.0014,
  },
  XAGUSD: {
    symbol: 'XAGUSD',
    name: 'Silver Spot / USD',
    category: 'COMMODITY',
    decimals: 3,
    pipSize: 0.01,
    pointSize: 0.001,
    pipValuePerLot: 5.0,
    baseSpreadPoints: 20,
    basePrice: 45.640,
    volatility: 0.0018,
  },
  BTCUSD: {
    symbol: 'BTCUSD',
    name: 'Bitcoin / USD',
    category: 'CRYPTO',
    decimals: 2,
    pipSize: 10.0,
    pointSize: 1.0,
    pipValuePerLot: 1.0,
    baseSpreadPoints: 28,
    basePrice: 49780.0,
    volatility: 0.0028,
  },
  ETHUSD: {
    symbol: 'ETHUSD',
    name: 'Ethereum / USD',
    category: 'CRYPTO',
    decimals: 2,
    pipSize: 1.0,
    pointSize: 0.1,
    pipValuePerLot: 1.0,
    baseSpreadPoints: 22,
    basePrice: 1485.00,
    volatility: 0.0030,
  },
  EURUSD: {
    symbol: 'EURUSD',
    name: 'Euro / US Dollar',
    category: 'FOREX',
    decimals: 5,
    pipSize: 0.0001,
    pointSize: 0.00001,
    pipValuePerLot: 10.0,
    baseSpreadPoints: 10,
    basePrice: 1.08770,
    volatility: 0.00055,
  },
  GBPUSD: {
    symbol: 'GBPUSD',
    name: 'British Pound / USD',
    category: 'FOREX',
    decimals: 5,
    pipSize: 0.0001,
    pointSize: 0.00001,
    pipValuePerLot: 10.0,
    baseSpreadPoints: 13,
    basePrice: 1.30375,
    volatility: 0.00065,
  },
  USDJPY: {
    symbol: 'USDJPY',
    name: 'US Dollar / Yen',
    category: 'FOREX',
    decimals: 3,
    pipSize: 0.01,
    pointSize: 0.001,
    pipValuePerLot: 6.6,
    baseSpreadPoints: 12,
    basePrice: 161.160,
    volatility: 0.00062,
  },
  AUDUSD: {
    symbol: 'AUDUSD',
    name: 'Australian Dollar / USD',
    category: 'FOREX',
    decimals: 5,
    pipSize: 0.0001,
    pointSize: 0.00001,
    pipValuePerLot: 10.0,
    baseSpreadPoints: 12,
    basePrice: 0.65746,
    volatility: 0.0006,
  },
  USDCAD: {
    symbol: 'USDCAD',
    name: 'US Dollar / CAD',
    category: 'FOREX',
    decimals: 5,
    pipSize: 0.0001,
    pointSize: 0.00001,
    pipValuePerLot: 7.0,
    baseSpreadPoints: 13,
    basePrice: 1.43120,
    volatility: 0.00058,
  },
  NZDUSD: {
    symbol: 'NZDUSD',
    name: 'NZ Dollar / USD',
    category: 'FOREX',
    decimals: 5,
    pipSize: 0.0001,
    pointSize: 0.00001,
    pipValuePerLot: 10.0,
    baseSpreadPoints: 14,
    basePrice: 0.54220,
    volatility: 0.00062,
  },
  EURJPY: {
    symbol: 'EURJPY',
    name: 'Euro / Japanese Yen',
    category: 'FOREX',
    decimals: 3,
    pipSize: 0.01,
    pointSize: 0.001,
    pipValuePerLot: 6.5,
    baseSpreadPoints: 15,
    basePrice: 175.305,
    volatility: 0.00070,
  },
  GBPJPY: {
    symbol: 'GBPJPY',
    name: 'British Pound / Yen',
    category: 'FOREX',
    decimals: 3,
    pipSize: 0.01,
    pointSize: 0.001,
    pipValuePerLot: 6.5,
    baseSpreadPoints: 18,
    basePrice: 210.138,
    volatility: 0.00080,
  },
};

export const TIMEFRAME_SECONDS: Record<Timeframe, number> = {
  '1M': 60,
  '5M': 300,
  '15M': 900,
  '30M': 1800,
  '1H': 3600,
  '4H': 14400,
  '1D': 86400,
};

export function computeEMA(values: number[], period: number): Array<number | null> {
  const result: Array<number | null> = new Array(values.length).fill(null);
  if (values.length < period) return result;
  const k = 2 / (period + 1);
  let sum = 0;
  for (let i = 0; i < period; i++) {
    sum += values[i];
  }
  let ema = sum / period;
  result[period - 1] = ema;
  for (let i = period; i < values.length; i++) {
    ema = values[i] * k + ema * (1 - k);
    result[i] = ema;
  }
  return result;
}

export function computeRSI(closes: number[], period = 14): Array<number | null> {
  const result: Array<number | null> = new Array(closes.length).fill(null);
  if (closes.length <= period) return result;

  let gains = 0;
  let losses = 0;
  for (let i = 1; i <= period; i++) {
    const diff = closes[i] - closes[i - 1];
    if (diff >= 0) gains += diff;
    else losses -= diff;
  }

  let avgGain = gains / period;
  let avgLoss = losses / period;
  result[period] = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);

  for (let i = period + 1; i < closes.length; i++) {
    const diff = closes[i] - closes[i - 1];
    const gain = diff > 0 ? diff : 0;
    const loss = diff < 0 ? -diff : 0;
    avgGain = (avgGain * (period - 1) + gain) / period;
    avgLoss = (avgLoss * (period - 1) + loss) / period;
    result[i] = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);
  }
  return result;
}

export interface MacdOutput {
  macdLine: Array<number | null>;
  signalLine: Array<number | null>;
  histogram: Array<number | null>;
}

export function computeMACD(
  closes: number[],
  fastPeriod = 12,
  slowPeriod = 26,
  signalPeriod = 9
): MacdOutput {
  const fast = computeEMA(closes, fastPeriod);
  const slow = computeEMA(closes, slowPeriod);
  const macdLine: Array<number | null> = closes.map((_, i) =>
    fast[i] !== null && slow[i] !== null ? fast[i]! - slow[i]! : null
  );

  const validMacdValues: number[] = [];
  const validIndices: number[] = [];
  macdLine.forEach((val, idx) => {
    if (val !== null) {
      validMacdValues.push(val);
      validIndices.push(idx);
    }
  });

  const signalRaw = computeEMA(validMacdValues, signalPeriod);
  const signalLine: Array<number | null> = new Array(closes.length).fill(null);
  const histogram: Array<number | null> = new Array(closes.length).fill(null);

  signalRaw.forEach((val, j) => {
    const origIdx = validIndices[j];
    signalLine[origIdx] = val;
    if (val !== null && macdLine[origIdx] !== null) {
      histogram[origIdx] = macdLine[origIdx]! - val;
    }
  });

  return { macdLine, signalLine, histogram };
}

export function computeATR(candles: Candle[], period = 14): Array<number | null> {
  const result: Array<number | null> = new Array(candles.length).fill(null);
  if (candles.length <= period) return result;
  const trs: number[] = [candles[0].high - candles[0].low];
  for (let i = 1; i < candles.length; i++) {
    const high = candles[i].high;
    const low = candles[i].low;
    const prevClose = candles[i - 1].close;
    trs.push(Math.max(high - low, Math.abs(high - prevClose), Math.abs(low - prevClose)));
  }
  let atr = trs.slice(0, period).reduce((a, b) => a + b, 0) / period;
  result[period - 1] = atr;
  for (let i = period; i < candles.length; i++) {
    atr = (atr * (period - 1) + trs[i]) / period;
    result[i] = atr;
  }
  return result;
}

export interface SupportResistance {
  supports: number[];
  resistances: number[];
  nearestSupport: number;
  nearestResistance: number;
}

export function detectSupportResistance(candles: Candle[], lookback = 90): SupportResistance {
  const slice = candles.slice(-lookback);
  if (slice.length < 10) {
    const last = candles[candles.length - 1]?.close ?? 1;
    return {
      supports: [last * 0.995],
      resistances: [last * 1.005],
      nearestSupport: last * 0.995,
      nearestResistance: last * 1.005,
    };
  }

  const swingHighs: number[] = [];
  const swingLows: number[] = [];

  for (let i = 3; i < slice.length - 3; i++) {
    const h = slice[i].high;
    const l = slice[i].low;
    if (
      h >= slice[i - 1].high &&
      h >= slice[i - 2].high &&
      h >= slice[i + 1].high &&
      h >= slice[i + 2].high
    ) {
      swingHighs.push(h);
    }
    if (
      l <= slice[i - 1].low &&
      l <= slice[i - 2].low &&
      l <= slice[i + 1].low &&
      l <= slice[i + 2].low
    ) {
      swingLows.push(l);
    }
  }

  const lastClose = slice[slice.length - 1].close;
  const resistances = swingHighs.filter((v) => v > lastClose).sort((a, b) => a - b).slice(0, 3);
  const supports = swingLows.filter((v) => v < lastClose).sort((a, b) => b - a).slice(0, 3);

  const fallbackHigh = Math.max(...slice.map((c) => c.high));
  const fallbackLow = Math.min(...slice.map((c) => c.low));

  if (resistances.length === 0) resistances.push(fallbackHigh);
  if (supports.length === 0) supports.push(fallbackLow);

  return {
    supports,
    resistances,
    nearestSupport: supports[0],
    nearestResistance: resistances[0],
  };
}

export interface IndicatorSnapshot {
  symbol: TradingSymbol;
  timeframe: Timeframe;
  price: number;
  ema9: number;
  ema21: number;
  ema50: number;
  rsi14: number;
  macdLine: number;
  macdSignal: number;
  macdHistogram: number;
  atr14: number;
  nearestSupport: number;
  nearestResistance: number;
  trend: 'BULLISH' | 'BEARISH' | 'RANGING';
  signal: 'BUY' | 'SELL' | 'HOLD';
  confidence: number;
  entryPrice: number;
  slPrice: number;
  tpPrice: number;
  spreadPoints: number;
  marketDanger: boolean;
  reasons: string[];
}

export function evaluateAISignal(
  symbol: TradingSymbol,
  timeframe: Timeframe,
  candles: Candle[],
  spreadPoints: number,
  maxSpreadPoints = 45
): IndicatorSnapshot {
  const spec = SYMBOL_SPECS[symbol];
  const closes = candles.map((c) => c.close);
  const ema9Arr = computeEMA(closes, 9);
  const ema21Arr = computeEMA(closes, 21);
  const ema50Arr = computeEMA(closes, 50);
  const rsiArr = computeRSI(closes, 14);
  const macd = computeMACD(closes, 12, 26, 9);
  const atrArr = computeATR(candles, 14);
  const sr = detectSupportResistance(candles);

  const idx = candles.length - 1;
  const c = candles[idx];
  const prevC = candles[Math.max(0, idx - 1)];
  const price = closes[idx];
  const ema9 = ema9Arr[idx] ?? price;
  const ema21 = ema21Arr[idx] ?? price;
  const ema50 = ema50Arr[idx] ?? price;
  const prevEma9 = ema9Arr[Math.max(0, idx - 1)] ?? ema9;
  const prevEma21 = ema21Arr[Math.max(0, idx - 3)] ?? ema21;
  const prevEma50 = ema50Arr[Math.max(0, idx - 5)] ?? ema50;
  const rsi14 = rsiArr[idx] ?? 50;
  const macdLine = macd.macdLine[idx] ?? 0;
  const macdSignal = macd.signalLine[idx] ?? 0;
  const macdHist = macd.histogram[idx] ?? 0;
  const prevMacdHist = macd.histogram[Math.max(0, idx - 1)] ?? 0;
  const atr14 = atrArr[idx] ?? price * spec.volatility;

  const avgAtr =
    atrArr
      .slice(-30)
      .filter((v): v is number => v !== null)
      .reduce((acc, v, _, arr) => acc + v / arr.length, 0) || atr14;

  const highVolatilitySpike = atr14 > avgAtr * 2.25;
  const spreadTooHigh = spreadPoints > maxSpreadPoints;
  const marketDanger = highVolatilitySpike || spreadTooHigh;

  const slDist = Math.max(atr14 * 2.8, spec.pipSize * 30);
  const tpDist = Math.max(atr14 * 1.05, spec.pipSize * 12);

  const emaSpreadOk =
    Math.abs(ema9 - ema21) > atr14 * 0.14 && Math.abs(ema21 - ema50) > atr14 * 0.15;
  const bodySize = Math.abs(c.close - c.open);
  const notExhausted = bodySize <= atr14 * 1.45;

  let buyScore = 0;
  let sellScore = 0;
  const buyReasons: string[] = [];
  const sellReasons: string[] = [];

  // 1. Strict EMA 9 / EMA 21 / EMA 50 Trend + Slope Alignment (prevents counter-trend & chop losses)
  if (
    ema9 > ema21 &&
    ema21 > ema50 &&
    ema50 >= prevEma50 &&
    ema21 > prevEma21 &&
    ema9 > prevEma9 &&
    emaSpreadOk &&
    notExhausted
  ) {
    buyScore += 35;
    buyReasons.push('EMA 9 > EMA 21 > EMA 50 clean bullish slope alignment');
    if (price > ema9 && c.close > c.open && c.close >= prevC.close) {
      buyScore += 18;
      buyReasons.push('Confirmed bullish continuation candle above EMA 9');
    }
    if (price - ema21 <= atr14 * 1.65) {
      buyScore += 12;
      buyReasons.push('Healthy non-overextended entry zone near EMA 21');
    }
    if (rsi14 >= 51 && rsi14 <= 65) {
      buyScore += 18;
      buyReasons.push(`RSI(14) at ${rsi14.toFixed(1)} in bullish sweet spot (51-65)`);
    }
    if (macdLine > macdSignal && macdHist >= prevMacdHist) {
      buyScore += 14;
      buyReasons.push('MACD bullish momentum rising');
    }
    if (sr.nearestResistance - price > tpDist * 0.5) {
      buyScore += 8;
      buyReasons.push('Clear upside room before resistance');
    }
  } else if (ema9 > ema21 && ema21 > ema50) {
    buyScore += 45;
  }

  if (
    ema9 < ema21 &&
    ema21 < ema50 &&
    ema50 <= prevEma50 &&
    ema21 < prevEma21 &&
    ema9 < prevEma9 &&
    emaSpreadOk &&
    notExhausted
  ) {
    sellScore += 35;
    sellReasons.push('EMA 9 < EMA 21 < EMA 50 clean bearish slope alignment');
    if (price < ema9 && c.close < c.open && c.close <= prevC.close) {
      sellScore += 18;
      sellReasons.push('Confirmed bearish continuation candle below EMA 9');
    }
    if (ema21 - price <= atr14 * 1.65) {
      sellScore += 12;
      sellReasons.push('Healthy non-overextended entry zone near EMA 21');
    }
    if (rsi14 >= 35 && rsi14 <= 49) {
      sellScore += 18;
      sellReasons.push(`RSI(14) at ${rsi14.toFixed(1)} in bearish sweet spot (35-49)`);
    }
    if (macdLine < macdSignal && macdHist <= prevMacdHist) {
      sellScore += 14;
      sellReasons.push('MACD bearish momentum falling');
    }
    if (price - sr.nearestSupport > tpDist * 0.5) {
      sellScore += 8;
      sellReasons.push('Clear downside room before support');
    }
  } else if (ema9 < ema21 && ema21 < ema50) {
    sellScore += 45;
  }

  const trend: 'BULLISH' | 'BEARISH' | 'RANGING' =
    ema9 > ema21 && ema21 > ema50
      ? 'BULLISH'
      : ema9 < ema21 && ema21 < ema50
        ? 'BEARISH'
        : 'RANGING';

  let signal: 'BUY' | 'SELL' | 'HOLD' = 'HOLD';
  let confidence = Math.min(98, Math.max(buyScore, sellScore));
  let reasons: string[] = [];

  if (marketDanger) {
    signal = 'HOLD';
    reasons = [
      spreadTooHigh
        ? `Spread filter triggered (${spreadPoints} pts > ${maxSpreadPoints} max)`
        : 'Abnormal ATR volatility spike detected — waiting for stabilization',
    ];
  } else if (buyScore >= 85 && buyScore >= sellScore + 15) {
    signal = 'BUY';
    confidence = Math.min(98, buyScore);
    reasons = buyReasons;
  } else if (sellScore >= 85 && sellScore >= buyScore + 15) {
    signal = 'SELL';
    confidence = Math.min(98, sellScore);
    reasons = sellReasons;
  } else {
    signal = 'HOLD';
    reasons = ['High-Win-Rate Filter: Waiting for A+ EMA 9/21/50 + RSI + MACD alignment (>= 85 score)'];
  }

  const entryPrice = Number(price.toFixed(spec.decimals));
  const slPrice = Number(
    (signal === 'SELL' ? price + slDist : price - slDist).toFixed(spec.decimals)
  );
  const tpPrice = Number(
    (signal === 'SELL' ? price - tpDist : price + tpDist).toFixed(spec.decimals)
  );

  return {
    symbol,
    timeframe,
    price: entryPrice,
    ema9: Number(ema9.toFixed(spec.decimals)),
    ema21: Number(ema21.toFixed(spec.decimals)),
    ema50: Number(ema50.toFixed(spec.decimals)),
    rsi14: Number(rsi14.toFixed(2)),
    macdLine: Number(macdLine.toFixed(spec.decimals + 1)),
    macdSignal: Number(macdSignal.toFixed(spec.decimals + 1)),
    macdHistogram: Number(macdHist.toFixed(spec.decimals + 1)),
    atr14: Number(atr14.toFixed(spec.decimals)),
    nearestSupport: Number(sr.nearestSupport.toFixed(spec.decimals)),
    nearestResistance: Number(sr.nearestResistance.toFixed(spec.decimals)),
    trend,
    signal,
    confidence,
    entryPrice,
    slPrice,
    tpPrice,
    spreadPoints,
    marketDanger,
    reasons,
  };
}
