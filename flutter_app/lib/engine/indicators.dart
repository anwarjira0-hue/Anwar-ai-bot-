import 'dart:math';
import '../models/trading_models.dart';

List<double?> computeEMA(List<double> values, int period) {
  final result = List<double?>.filled(values.length, null);
  if (values.length < period) return result;
  final k = 2.0 / (period + 1);
  double sum = 0;
  for (int i = 0; i < period; i++) {
    sum += values[i];
  }
  double ema = sum / period;
  result[period - 1] = ema;
  for (int i = period; i < values.length; i++) {
    ema = values[i] * k + ema * (1 - k);
    result[i] = ema;
  }
  return result;
}

List<double?> computeRSI(List<double> closes, [int period = 14]) {
  final result = List<double?>.filled(closes.length, null);
  if (closes.length <= period) return result;
  double gains = 0;
  double losses = 0;
  for (int i = 1; i <= period; i++) {
    final diff = closes[i] - closes[i - 1];
    if (diff >= 0) {
      gains += diff;
    } else {
      losses -= diff;
    }
  }
  double avgGain = gains / period;
  double avgLoss = losses / period;
  result[period] = avgLoss == 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);

  for (int i = period + 1; i < closes.length; i++) {
    final diff = closes[i] - closes[i - 1];
    final gain = diff > 0 ? diff : 0.0;
    final loss = diff < 0 ? -diff : 0.0;
    avgGain = (avgGain * (period - 1) + gain) / period;
    avgLoss = (avgLoss * (period - 1) + loss) / period;
    result[i] = avgLoss == 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);
  }
  return result;
}

class MacdResult {
  final List<double?> macdLine;
  final List<double?> signalLine;
  final List<double?> histogram;
  MacdResult(this.macdLine, this.signalLine, this.histogram);
}

MacdResult computeMACD(List<double> closes) {
  final fast = computeEMA(closes, 12);
  final slow = computeEMA(closes, 26);
  final macdLine = List<double?>.generate(
    closes.length,
    (i) => fast[i] != null && slow[i] != null ? fast[i]! - slow[i]! : null,
  );
  final validVals = <double>[];
  final validIdx = <int>[];
  for (int i = 0; i < macdLine.length; i++) {
    if (macdLine[i] != null) {
      validVals.add(macdLine[i]!);
      validIdx.add(i);
    }
  }
  final sigRaw = computeEMA(validVals, 9);
  final sigLine = List<double?>.filled(closes.length, null);
  final hist = List<double?>.filled(closes.length, null);
  for (int j = 0; j < sigRaw.length; j++) {
    final oi = validIdx[j];
    sigLine[oi] = sigRaw[j];
    if (sigRaw[j] != null && macdLine[oi] != null) {
      hist[oi] = macdLine[oi]! - sigRaw[j]!;
    }
  }
  return MacdResult(macdLine, sigLine, hist);
}

List<double?> computeATR(List<Candle> candles, [int period = 14]) {
  final result = List<double?>.filled(candles.length, null);
  if (candles.length <= period) return result;
  final trs = <double>[candles[0].high - candles[0].low];
  for (int i = 1; i < candles.length; i++) {
    final h = candles[i].high;
    final l = candles[i].low;
    final pc = candles[i - 1].close;
    trs.add(max(h - l, max((h - pc).abs(), (l - pc).abs())));
  }
  double atr = trs.take(period).reduce((a, b) => a + b) / period;
  result[period - 1] = atr;
  for (int i = period; i < candles.length; i++) {
    atr = (atr * (period - 1) + trs[i]) / period;
    result[i] = atr;
  }
  return result;
}

class SupportResistanceLevels {
  final List<double> supports;
  final List<double> resistances;
  double get nearestSupport => supports.first;
  double get nearestResistance => resistances.first;
  SupportResistanceLevels(this.supports, this.resistances);
}

SupportResistanceLevels detectSupportResistance(List<Candle> candles) {
  final start = max(0, candles.length - 90);
  final slice = candles.sublist(start);
  if (slice.length < 10) {
    final c = candles.isNotEmpty ? candles.last.close : 1.0;
    return SupportResistanceLevels([c * 0.995], [c * 1.005]);
  }
  final highs = <double>[];
  final lows = <double>[];
  for (int i = 3; i < slice.length - 3; i++) {
    final h = slice[i].high;
    final l = slice[i].low;
    if (h >= slice[i - 1].high && h >= slice[i - 2].high && h >= slice[i + 1].high && h >= slice[i + 2].high) {
      highs.add(h);
    }
    if (l <= slice[i - 1].low && l <= slice[i - 2].low && l <= slice[i + 1].low && l <= slice[i + 2].low) {
      lows.add(l);
    }
  }
  final last = slice.last.close;
  final res = highs.where((v) => v > last).toList()..sort();
  final sup = lows.where((v) => v < last).toList()..sort((a, b) => b.compareTo(a));
  if (res.isEmpty) res.add(slice.map((c) => c.high).reduce(max));
  if (sup.isEmpty) sup.add(slice.map((c) => c.low).reduce(min));
  return SupportResistanceLevels(sup.take(2).toList(), res.take(2).toList());
}

IndicatorSnapshot evaluateAISignal(
  String symbol,
  String timeframe,
  List<Candle> candles,
  int spreadPoints, {
  double maxSpreadPoints = 45,
}) {
  final spec = kSymbolSpecs[symbol]!;
  final closes = candles.map((c) => c.close).toList();
  final ema9Arr = computeEMA(closes, 9);
  final ema21Arr = computeEMA(closes, 21);
  final ema50Arr = computeEMA(closes, 50);
  final rsiArr = computeRSI(closes, 14);
  final macd = computeMACD(closes);
  final atrArr = computeATR(candles, 14);
  final sr = detectSupportResistance(candles);

  final idx = candles.length - 1;
  final c = candles[idx];
  final prevC = candles[max(0, idx - 1)];
  final price = closes[idx];
  final ema9 = ema9Arr[idx] ?? price;
  final ema21 = ema21Arr[idx] ?? price;
  final ema50 = ema50Arr[idx] ?? price;
  final prevEma9 = ema9Arr[max(0, idx - 1)] ?? ema9;
  final prevEma21 = ema21Arr[max(0, idx - 3)] ?? ema21;
  final prevEma50 = ema50Arr[max(0, idx - 5)] ?? ema50;
  final rsi14 = rsiArr[idx] ?? 50.0;
  final macdLine = macd.macdLine[idx] ?? 0.0;
  final macdSignal = macd.signalLine[idx] ?? 0.0;
  final macdHist = macd.histogram[idx] ?? 0.0;
  final prevMacdHist = macd.histogram[max(0, idx - 1)] ?? 0.0;
  final atr14 = atrArr[idx] ?? price * spec.volatility;

  final slDist = max(atr14 * 2.8, spec.pipSize * 30);
  final tpDist = max(atr14 * 1.05, spec.pipSize * 12);

  final emaSpreadOk =
      (ema9 - ema21).abs() > atr14 * 0.14 && (ema21 - ema50).abs() > atr14 * 0.15;
  final bodySize = (c.close - c.open).abs();
  final notExhausted = bodySize <= atr14 * 1.45;

  int buyScore = 0;
  int sellScore = 0;
  final buyReasons = <String>[];
  final sellReasons = <String>[];

  if (ema9 > ema21 &&
      ema21 > ema50 &&
      ema50 >= prevEma50 &&
      ema21 > prevEma21 &&
      ema9 > prevEma9 &&
      emaSpreadOk &&
      notExhausted) {
    buyScore += 35;
    buyReasons.add('EMA 9 > EMA 21 > EMA 50 clean bullish slope alignment');
    if (price > ema9 && c.close > c.open && c.close >= prevC.close) {
      buyScore += 18;
      buyReasons.add('Confirmed bullish continuation candle above EMA 9');
    }
    if (price - ema21 <= atr14 * 1.65) {
      buyScore += 12;
      buyReasons.add('Healthy non-overextended entry zone near EMA 21');
    }
    if (rsi14 >= 51 && rsi14 <= 65) {
      buyScore += 18;
      buyReasons.add('RSI(14) at ${rsi14.toStringAsFixed(1)} in bullish sweet spot (51-65)');
    }
    if (macdLine > macdSignal && macdHist >= prevMacdHist) {
      buyScore += 14;
      buyReasons.add('MACD bullish momentum rising');
    }
    if (sr.nearestResistance - price > tpDist * 0.5) {
      buyScore += 8;
      buyReasons.add('Clear upside room before resistance');
    }
  } else if (ema9 > ema21 && ema21 > ema50) {
    buyScore += 45;
  }

  if (ema9 < ema21 &&
      ema21 < ema50 &&
      ema50 <= prevEma50 &&
      ema21 < prevEma21 &&
      ema9 < prevEma9 &&
      emaSpreadOk &&
      notExhausted) {
    sellScore += 35;
    sellReasons.add('EMA 9 < EMA 21 < EMA 50 clean bearish slope alignment');
    if (price < ema9 && c.close < c.open && c.close <= prevC.close) {
      sellScore += 18;
      sellReasons.add('Confirmed bearish continuation candle below EMA 9');
    }
    if (ema21 - price <= atr14 * 1.65) {
      sellScore += 12;
      sellReasons.add('Healthy non-overextended entry zone near EMA 21');
    }
    if (rsi14 >= 35 && rsi14 <= 49) {
      sellScore += 18;
      sellReasons.add('RSI(14) at ${rsi14.toStringAsFixed(1)} in bearish sweet spot (35-49)');
    }
    if (macdLine < macdSignal && macdHist <= prevMacdHist) {
      sellScore += 14;
      sellReasons.add('MACD bearish momentum falling');
    }
    if (price - sr.nearestSupport > tpDist * 0.5) {
      sellScore += 8;
      sellReasons.add('Clear downside room before support');
    }
  } else if (ema9 < ema21 && ema21 < ema50) {
    sellScore += 45;
  }

  final spreadDanger = spreadPoints > maxSpreadPoints;
  String signal = 'HOLD';
  int confidence = min(98, max(buyScore, sellScore));
  List<String> reasons = const [
    'High-Win-Rate Filter: Waiting for A+ EMA 9/21/50 + RSI + MACD alignment (>= 85)',
  ];

  if (spreadDanger) {
    signal = 'HOLD';
    reasons = ['Spread filter active ($spreadPoints pts > ${maxSpreadPoints.toInt()} max)'];
  } else if (buyScore >= 85 && buyScore >= sellScore + 15) {
    signal = 'BUY';
    confidence = min(98, buyScore);
    reasons = buyReasons.isNotEmpty ? buyReasons : const ['EMA 9/21/50 A+ bullish setup'];
  } else if (sellScore >= 85 && sellScore >= buyScore + 15) {
    signal = 'SELL';
    confidence = min(98, sellScore);
    reasons = sellReasons.isNotEmpty ? sellReasons : const ['EMA 9/21/50 A+ bearish setup'];
  }

  final trend = (ema9 > ema21 && ema21 > ema50)
      ? 'BULLISH'
      : (ema9 < ema21 && ema21 < ema50)
          ? 'BEARISH'
          : 'RANGING';

  return IndicatorSnapshot(
    symbol: symbol,
    timeframe: timeframe,
    price: double.parse(price.toStringAsFixed(spec.decimals)),
    ema9: double.parse(ema9.toStringAsFixed(spec.decimals)),
    ema21: double.parse(ema21.toStringAsFixed(spec.decimals)),
    ema50: double.parse(ema50.toStringAsFixed(spec.decimals)),
    rsi14: double.parse(rsi14.toStringAsFixed(2)),
    macdLine: macdLine,
    macdSignal: macdSignal,
    macdHistogram: macdHist,
    nearestSupport: double.parse(sr.nearestSupport.toStringAsFixed(spec.decimals)),
    nearestResistance: double.parse(sr.nearestResistance.toStringAsFixed(spec.decimals)),
    trend: trend,
    signal: signal,
    confidence: confidence,
    entryPrice: double.parse(price.toStringAsFixed(spec.decimals)),
    slPrice: double.parse((signal == 'SELL' ? price + slDist : price - slDist).toStringAsFixed(spec.decimals)),
    tpPrice: double.parse((signal == 'SELL' ? price - tpDist : price + tpDist).toStringAsFixed(spec.decimals)),
    spreadPoints: spreadPoints,
    marketDanger: spreadDanger,
    reasons: reasons,
  );
}
