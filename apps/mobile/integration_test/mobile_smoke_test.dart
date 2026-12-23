import 'package:material_ui/material_ui.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:integration_test/integration_test.dart';
import 'package:travel_planner_flutter/main.dart';

void main() {
  IntegrationTestWidgetsFlutterBinding.ensureInitialized();

  testWidgets('launches the Flutter app and loads destinations from E2E API', (
    tester,
  ) async {
    tester.view.physicalSize = const Size(430, 932);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);

    await tester.pumpWidget(const TravelPlannerApp());
    await tester.pumpAndSettle();
    expect(find.text('Plan your trip'), findsOneWidget);

    await tester.tap(find.text('Explore'));
    await tester.pumpAndSettle(const Duration(milliseconds: 250));

    expect(find.text('Explore destinations'), findsOneWidget);
    expect(find.text('Tokyo'), findsOneWidget);
    expect(find.text('Cache City'), findsOneWidget);
  });
}
