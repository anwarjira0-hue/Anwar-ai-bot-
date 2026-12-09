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
  final price = closes[idx];
  final prevPrice = closes[max(0, idx - 1)];
  final ema9 = ema9Arr[idx] ?? price;
  final ema21 = ema21Arr[idx] ?? price;
  final ema50 = ema50Arr[idx] ?? price;
  final prevEma9 = ema9Arr[max(0, idx - 1)] ?? ema9;
  final prevEma21 = ema21Arr[max(0, idx - 1)] ?? ema21;
  final rsi14 = rsiArr[idx] ?? 50.0;
  final macdLine = macd.macdLine[idx] ?? 0.0;
  final macdSignal = macd.signalLine[idx] ?? 0.0;
  final macdHist = macd.histogram[idx] ?? 0.0;
  final prevMacdHist = macd.histogram[max(0, idx - 1)] ?? 0.0;
  final atr14 = atrArr[idx] ?? price * spec.volatility;

  int buyScore = 0;
  int sellScore = 0;
  final buyReasons = <String>[];
  final sellReasons = <String>[];

  if (ema9 > ema21 && ema21 > ema50) {
    buyScore += 30;
    buyReasons.add('EMA 9 > EMA 21 > EMA 50 bullish trend alignment');
  } else if (ema9 < ema21 && ema21 < ema50) {
    sellScore += 30;
    sellReasons.add('EMA 9 < EMA 21 < EMA 50 bearish trend alignment');
  } else if (ema9 > ema21) {
    buyScore += 18;
    buyReasons.add('EMA 9 crossed above EMA 21');
  } else if (ema9 < ema21) {
    sellScore += 18;
    sellReasons.add('EMA 9 crossed below EMA 21');
  }

  if (prevEma9 <= prevEma21 && ema9 > ema21) {
    buyScore += 22;
    buyReasons.add('Fresh EMA 9 / EMA 21 bullish crossover');
  } else if (prevEma9 >= prevEma21 && ema9 < ema21) {
    sellScore += 22;
    sellReasons.add('Fresh EMA 9 / EMA 21 bearish crossover');
  } else if (price > ema9 && prevPrice <= ema9) {
    buyScore += 16;
    buyReasons.add('Price reclaimed EMA 9 support');
  } else if (price < ema9 && prevPrice >= ema9) {
    sellScore += 16;
    sellReasons.add('Price broke beneath EMA 9 resistance');
  } else if (price > ema9) {
    buyScore += 10;
  } else {
    sellScore += 10;
  }

  if (rsi14 >= 50 && rsi14 <= 70) {
    buyScore += 20;
    buyReasons.add('RSI(14) at ${rsi14.toStringAsFixed(1)} bullish momentum');
  } else if (rsi14 <= 34) {
    buyScore += 16;
    buyReasons.add('RSI(14) oversold bounce zone (${rsi14.toStringAsFixed(1)})');
  }

  if (rsi14 < 50 && rsi14 >= 30) {
    sellScore += 20;
    sellReasons.add('RSI(14) at ${rsi14.toStringAsFixed(1)} bearish continuation');
  } else if (rsi14 >= 68) {
    sellScore += 16;
    sellReasons.add('RSI(14) overbought rejection zone (${rsi14.toStringAsFixed(1)})');
  }

  if (macdLine > macdSignal && macdHist >= prevMacdHist) {
    buyScore += 22;
    buyReasons.add('MACD bullish momentum rising');
  } else if (macdLine > macdSignal || macdHist > prevMacdHist) {
    buyScore += 14;
    buyReasons.add('MACD bullish bias');
  }

  if (macdLine < macdSignal && macdHist <= prevMacdHist) {
    sellScore += 22;
    sellReasons.add('MACD bearish momentum falling');
  } else if (macdLine < macdSignal || macdHist < prevMacdHist) {
    sellScore += 14;
    sellReasons.add('MACD bearish bias');
  }

  final distToRes = (sr.nearestResistance - price).abs();
  final distToSup = (price - sr.nearestSupport).abs();
  if (distToSup < atr14 * 1.5 && distToRes > atr14 * 1.4) {
    buyScore += 10;
    buyReasons.add('Clean upside room to resistance');
  }
  if (distToRes < atr14 * 1.5 && distToSup > atr14 * 1.4) {
    sellScore += 10;
    sellReasons.add('Clean downside room to support');
  }

  final spreadDanger = spreadPoints > maxSpreadPoints;
  String signal = 'HOLD';
  int confidence = max(buyScore, sellScore);
  List<String> reasons = ['Waiting for EMA 9/21/50 + RSI + MACD confluence (>= 60)'];

  if (spreadDanger) {
    signal = 'HOLD';
    reasons = ['Spread filter active ($spreadPoints pts > ${maxSpreadPoints.toInt()} max)'];
  } else if (buyScore >= 60 && buyScore >= sellScore + 12) {
    signal = 'BUY';
    confidence = min(96, buyScore);
    reasons = buyReasons.isNotEmpty ? buyReasons : ['EMA 9/21/50 bullish setup'];
  } else if (sellScore >= 60 && sellScore >= buyScore + 12) {
    signal = 'SELL';
    confidence = min(96, sellScore);
    reasons = sellReasons.isNotEmpty ? sellReasons : ['EMA 9/21/50 bearish setup'];
  }

  final slDist = max(atr14 * 1.5, spec.pipSize * 16);
  final tpDist = slDist * 2.0;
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
