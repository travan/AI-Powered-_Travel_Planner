import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:travel_planner_flutter/planner/confirmed_retry_button.dart';

void main() {
  testWidgets('retry requires confirmation and respects cancellation', (
    tester,
  ) async {
    var retries = 0;
    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: ConfirmedRetryButton(
            onRetry: () async {
              retries++;
            },
          ),
        ),
      ),
    );

    await tester.tap(find.text('Retry generation'));
    await tester.pumpAndSettle();
    expect(retries, 0);
    expect(find.text('Retry itinerary generation?'), findsOneWidget);
    await tester.tap(find.text('Cancel'));
    await tester.pumpAndSettle();
    expect(retries, 0);

    await tester.tap(find.text('Retry generation'));
    await tester.pumpAndSettle();
    await tester.tap(find.widgetWithText(FilledButton, 'Retry'));
    await tester.pumpAndSettle();
    expect(retries, 1);
  });
}
