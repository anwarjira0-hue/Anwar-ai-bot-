import 'package:flutter_test/flutter_test.dart';
import 'package:anwar_ai_trading_bot/main.dart';

void main() {
  testWidgets('Anwar ai bot app renders cleanly', (WidgetTester tester) async {
    await tester.pumpWidget(const AnwarAiTradingApp());
    expect(find.text('Anwar ai bot 🤖'), findsOneWidget);
  });
}
