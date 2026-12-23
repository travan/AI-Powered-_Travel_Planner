import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:travel_planner_flutter/app_language.dart';
import 'package:travel_planner_flutter/planner/planning_budget_estimate.dart';

void main() {
  testWidgets('shows only finite server estimates with an unverified label', (
    tester,
  ) async {
    AppLanguage.locale.value = const Locale('en');
    addTearDown(() => AppLanguage.locale.value = const Locale('en'));

    await tester.pumpWidget(
      const MaterialApp(
        home: Scaffold(
          body: PlanningBudgetEstimate(
            params: {
              'currency': 'USD',
              'accommodation': 720,
              'food': 300,
              'activities': 120,
              'transport': double.infinity,
              'estimated_total': 1300,
              'budget_total': 1000,
            },
          ),
        ),
      ),
    );

    expect(
      find.text('These are estimates; AI-suggested prices are unverified.'),
      findsOneWidget,
    );
    expect(find.text('USD 720'), findsOneWidget);
    expect(find.text('USD 1,300'), findsOneWidget);
    expect(find.text('USD 120'), findsOneWidget);
    expect(
      find.text('USD 300'),
      findsNWidgets(2),
    ); // Food and over-budget delta.
    expect(find.text('Transport'), findsNothing);
    expect(find.text('Over budget'), findsOneWidget);
  });

  testWidgets('hides the card when the total is missing or malformed', (
    tester,
  ) async {
    await tester.pumpWidget(
      const MaterialApp(
        home: Scaffold(
          body: PlanningBudgetEstimate(params: {'estimated_total': 'unknown'}),
        ),
      ),
    );

    expect(find.text('Estimated budget breakdown'), findsNothing);
  });
}
