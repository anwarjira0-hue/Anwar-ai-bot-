import 'dart:math';
import 'package:flutter/material.dart';
import '../engine/indicators.dart';
import '../models/trading_models.dart';

class FlutterCandlestickChart extends StatelessWidget {
  final String symbol;
  final List<Candle> candles;
  final IndicatorSnapshot? signal;
  final bool showEma9;
  final bool showEma21;
  final bool showEma50;
  final bool showSR;
  final bool showRsi;
  final bool showMacd;
  final bool showLevels;

  const FlutterCandlestickChart({
    super.key,
    required this.symbol,
    required this.candles,
    required this.signal,
    this.showEma9 = true,
    this.showEma21 = true,
    this.showEma50 = true,
    this.showSR = true,
    this.showRsi = true,
    this.showMacd = true,
    this.showLevels = true,
  });

  @override
  Widget build(BuildContext context) {
    if (candles.isEmpty) {
      return const SizedBox(
        height: 320,
        child: Center(child: Text('Loading candles...', style: TextStyle(color: Colors.grey))),
      );
    }

    return Container(
      decoration: BoxDecoration(
        color: const Color(0xFF070C17),
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: Colors.white10),
      ),
      clipBehavior: Clip.antiAlias,
      child: SizedBox(
        width: double.infinity,
        height: 340,
        child: CustomPaint(
          painter: _CandlestickPainter(
            symbol: symbol,
            candles: candles,
            signal: signal,
            showEma9: showEma9,
            showEma21: showEma21,
            showEma50: showEma50,
            showSR: showSR,
            showRsi: showRsi,
            showMacd: showMacd,
            showLevels: showLevels,
          ),
        ),
      ),
    );
  }
}

class _CandlestickPainter extends CustomPainter {
  final String symbol;
  final List<Candle> candles;
  final IndicatorSnapshot? signal;
  final bool showEma9;
  final bool showEma21;
  final bool showEma50;
  final bool showSR;
  final bool showRsi;
  final bool showMacd;
  final bool showLevels;

  _CandlestickPainter({
    required this.symbol,
    required this.candles,
    required this.signal,
    required this.showEma9,
    required this.showEma21,
    required this.showEma50,
    required this.showSR,
    required this.showRsi,
    required this.showMacd,
    required this.showLevels,
  });

  @override
  void paint(Canvas canvas, Size size) {
    final spec = kSymbolSpecs[symbol]!;
    final closes = candles.map((c) => c.close).toList();
    final ema9 = computeEMA(closes, 9);
    final ema21 = computeEMA(closes, 21);
    final ema50 = computeEMA(closes, 50);
    final rsi = computeRSI(closes, 14);
    final macd = computeMACD(closes);
    final sr = detectSupportResistance(candles);

    const int visibleCount = 62;
    final int startIdx = max(0, candles.length - visibleCount);
    final slice = candles.sublist(startIdx);

    const double leftPad = 6;
    const double rightPad = 62;
    const double topPad = 10;
    const double bottomPad = 14;

    final double rsiH = showRsi ? 54 : 0;
    final double macdH = showMacd ? 54 : 0;
    final double mainH = size.height - topPad - bottomPad - rsiH - macdH;
    final double plotW = size.width - leftPad - rightPad;
    final double stepX = plotW / max(1, slice.length);
    final double candleW = max(2.0, min(9.0, stepX * 0.65));

    double minP = double.infinity;
    double maxP = double.negativeInfinity;
    for (int i = 0; i < slice.length; i++) {
      final c = slice[i];
      minP = min(minP, c.low);
      maxP = max(maxP, c.high);
      final gi = startIdx + i;
      if (showEma9 && ema9[gi] != null) {
        minP = min(minP, ema9[gi]!);
        maxP = max(maxP, ema9[gi]!);
      }
      if (showEma21 && ema21[gi] != null) {
        minP = min(minP, ema21[gi]!);
        maxP = max(maxP, ema21[gi]!);
      }
      if (showEma50 && ema50[gi] != null) {
        minP = min(minP, ema50[gi]!);
        maxP = max(maxP, ema50[gi]!);
      }
    }
    if (showLevels && signal != null && signal!.signal != 'HOLD') {
      minP = min(minP, min(signal!.slPrice, signal!.tpPrice));
      maxP = max(maxP, max(signal!.slPrice, signal!.tpPrice));
    }

    final padP = (maxP - minP) * 0.08;
    minP -= padP == 0 ? spec.pipSize * 10 : padP;
    maxP += padP == 0 ? spec.pipSize * 10 : padP;

    double pToY(double p) => topPad + ((maxP - p) / (maxP - minP)) * (mainH - 6);

    // Subtle Grid + Right Axis Labels
    final gridPaint = Paint()
      ..color = const Color(0x1494A3B8)
      ..strokeWidth = 1;
    for (int r = 0; r <= 4; r++) {
      final y = topPad + (r / 4) * (mainH - 6);
      canvas.drawLine(Offset(leftPad, y), Offset(size.width - rightPad, y), gridPaint);
      final val = maxP - (r / 4) * (maxP - minP);
      _drawText(canvas, val.toStringAsFixed(spec.decimals), Offset(size.width - rightPad + 4, y - 6), const Color(0xFF64748B), 9);
    }

    // Support / Resistance Lines
    if (showSR) {
      for (final s in sr.supports) {
        if (s >= minP && s <= maxP) {
          final y = pToY(s);
          canvas.drawLine(Offset(leftPad, y), Offset(size.width - rightPad, y),
              Paint()..color = const Color(0x6610B981)..strokeWidth = 1);
          _drawText(canvas, 'SUP', Offset(leftPad + 4, y - 11), const Color(0xFF10B981), 8);
        }
      }
      for (final r in sr.resistances) {
        if (r >= minP && r <= maxP) {
          final y = pToY(r);
          canvas.drawLine(Offset(leftPad, y), Offset(size.width - rightPad, y),
              Paint()..color = const Color(0x66EF4444)..strokeWidth = 1);
          _drawText(canvas, 'RES', Offset(leftPad + 4, y - 11), const Color(0xFFEF4444), 8);
        }
      }
    }

    // Entry / SL / TP Lines
    if (showLevels && signal != null && signal!.signal != 'HOLD') {
      for (final entry in [
        MapEntry(signal!.entryPrice, const Color(0xFF3B82F6)),
        MapEntry(signal!.slPrice, const Color(0xFFEF4444)),
        MapEntry(signal!.tpPrice, const Color(0xFF10B981)),
      ]) {
        if (entry.key >= minP && entry.key <= maxP) {
          final y = pToY(entry.key);
          canvas.drawLine(
            Offset(leftPad, y),
            Offset(size.width - rightPad, y),
            Paint()..color = entry.value..strokeWidth = 1.2,
          );
        }
      }
    }

    // Candlesticks
    for (int i = 0; i < slice.length; i++) {
      final c = slice[i];
      final cx = leftPad + i * stepX + stepX / 2;
      final isBull = c.close >= c.open;
      final color = isBull ? const Color(0xFF10B981) : const Color(0xFFEF4444);
      final paint = Paint()
        ..color = color
        ..strokeWidth = 1.1;

      final yH = pToY(c.high);
      final yL = pToY(c.low);
      final yO = pToY(c.open);
      final yC = pToY(c.close);

      canvas.drawLine(Offset(cx, yH), Offset(cx, yL), paint);
      final top = min(yO, yC);
      final bodyH = max(1.5, (yC - yO).abs());
      canvas.drawRect(Rect.fromLTWH(cx - candleW / 2, top, candleW, bodyH), paint);
    }

    // EMA curves
    void drawSeries(List<double?> arr, Color color) {
      final path = Path();
      bool started = false;
      for (int i = 0; i < slice.length; i++) {
        final v = arr[startIdx + i];
        if (v == null) continue;
        final x = leftPad + i * stepX + stepX / 2;
        final y = pToY(v);
        if (!started) {
          path.moveTo(x, y);
          started = true;
        } else {
          path.lineTo(x, y);
        }
      }
      canvas.drawPath(
        path,
        Paint()
          ..color = color
          ..style = PaintingStyle.stroke
          ..strokeWidth = 1.4,
      );
    }

    if (showEma9) drawSeries(ema9, const Color(0xFF3B82F6));
    if (showEma21) drawSeries(ema21, const Color(0xFFF59E0B));
    if (showEma50) drawSeries(ema50, const Color(0xFFA78BFA));

    // EMA 9/21 BUY & SELL crossover markers
    for (int i = 1; i < slice.length; i++) {
      final gi = startIdx + i;
      final c9 = ema9[gi];
      final p9 = ema9[gi - 1];
      final c21 = ema21[gi];
      final p21 = ema21[gi - 1];
      if (c9 == null || p9 == null || c21 == null || p21 == null) continue;
      final cx = leftPad + i * stepX + stepX / 2;
      if (p9 <= p21 && c9 > c21) {
        _drawText(canvas, '▲', Offset(cx - 4, pToY(slice[i].low) + 2), const Color(0xFF10B981), 9);
      } else if (p9 >= p21 && c9 < c21) {
        _drawText(canvas, '▼', Offset(cx - 4, pToY(slice[i].high) - 11), const Color(0xFFEF4444), 9);
      }
    }

    double curY = topPad + mainH;

    // RSI(14) sub-pane
    if (showRsi) {
      canvas.drawLine(Offset(leftPad, curY), Offset(size.width - rightPad, curY), gridPaint);
      final rTop = curY + 10;
      final rH = rsiH - 14;
      double rY(double v) => rTop + ((100 - v) / 100) * rH;
      final path = Path();
      bool started = false;
      for (int i = 0; i < slice.length; i++) {
        final v = rsi[startIdx + i];
        if (v == null) continue;
        final x = leftPad + i * stepX + stepX / 2;
        if (!started) {
          path.moveTo(x, rY(v));
          started = true;
        } else {
          path.lineTo(x, rY(v));
        }
      }
      canvas.drawPath(path, Paint()..color = const Color(0xFF3B82F6)..style = PaintingStyle.stroke..strokeWidth = 1.2);
      final latestRsi = rsi.last;
      _drawText(canvas, 'RSI(14) ${latestRsi != null ? latestRsi.toStringAsFixed(1) : '--'}', Offset(leftPad + 4, curY + 2), const Color(0xFF94A3B8), 8);
      curY += rsiH;
    }

    // MACD(12,26,9) sub-pane
    if (showMacd) {
      canvas.drawLine(Offset(leftPad, curY), Offset(size.width - rightPad, curY), gridPaint);
      final mTop = curY + 10;
      final mPlotH = macdH - 14;
      double maxAbs = 0.00001;
      for (int i = 0; i < slice.length; i++) {
        final gi = startIdx + i;
        if (macd.histogram[gi] != null) maxAbs = max(maxAbs, macd.histogram[gi]!.abs());
        if (macd.macdLine[gi] != null) maxAbs = max(maxAbs, macd.macdLine[gi]!.abs());
      }
      final zeroY = mTop + mPlotH / 2;
      double mY(double v) => zeroY - (v / maxAbs) * (mPlotH / 2);
      for (int i = 0; i < slice.length; i++) {
        final h = macd.histogram[startIdx + i];
        if (h == null) continue;
        final x = leftPad + i * stepX + stepX / 2;
        final y = mY(h);
        canvas.drawRect(
          Rect.fromLTWH(x - candleW / 2, min(y, zeroY), candleW, max(1.0, (y - zeroY).abs())),
          Paint()..color = h >= 0 ? const Color(0x9910B981) : const Color(0x99EF4444),
        );
      }
      _drawText(canvas, 'MACD(12,26,9)', Offset(leftPad + 4, curY + 2), const Color(0xFF94A3B8), 8);
    }
  }

  void _drawText(Canvas canvas, String text, Offset offset, Color color, double size) {
    final tp = TextPainter(
      text: TextSpan(text: text, style: TextStyle(color: color, fontSize: size, fontFamily: 'monospace')),
      textDirection: TextDirection.ltr,
    )..layout();
    tp.paint(canvas, offset);
  }

  @override
  bool shouldRepaint(covariant _CandlestickPainter oldDelegate) => true;
}
