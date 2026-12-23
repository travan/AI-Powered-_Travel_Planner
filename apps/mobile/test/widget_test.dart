// This is a basic Flutter widget test.
//
// To perform an interaction with a widget in your test, use the WidgetTester
// utility in the flutter_test package. For example, you can send tap and scroll
// gestures. You can also use WidgetTester to find child widgets in the widget
// tree, read text, and verify that the values of widget properties are correct.

import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';

import 'package:travel_planner_flutter/main.dart';
import 'package:travel_planner_flutter/app_language.dart';
import 'package:travel_planner_flutter/auth/auth_service.dart';
import 'package:travel_planner_flutter/auth/password_reset_screen.dart';
import 'package:travel_planner_flutter/planner/planner_draft_store.dart';
import 'package:travel_planner_flutter/planner/planner_screen.dart';

class _MemoryPlannerDraftStorage implements PlannerDraftStorage {
  final values = <String, String>{};

  @override
  Future<void> write({required String key, required String value}) async {
    values[key] = value;
  }

  @override
  Future<String?> read({required String key}) async => values[key];

  @override
  Future<void> delete({required String key}) async {
    values.remove(key);
  }
}

void main() {
  testWidgets('Travel Planner opens directly to the trip planner', (
    WidgetTester tester,
  ) async {
    AppLanguage.locale.value = const Locale('en');
    await tester.pumpWidget(const TravelPlannerApp());
    await tester.pump();
    expect(find.text('Plan your trip'), findsOneWidget);
    expect(find.text('Where from?'), findsOneWidget);
    expect(find.text('Where to?'), findsOneWidget);
    expect(find.text('Trip options'), findsOneWidget);
    await tester.tap(find.text('Trip options'));
    await tester.pumpAndSettle();
    expect(find.text('When'), findsOneWidget);
  });

  testWidgets('Vietnamese planner and navigation labels are available', (
    WidgetTester tester,
  ) async {
    AppLanguage.locale.value = const Locale('vi');
    addTearDown(() => AppLanguage.locale.value = const Locale('en'));

    await tester.pumpWidget(const TravelPlannerApp());
    await tester.pump();

    expect(find.text('Lên kế hoạch chuyến đi'), findsOneWidget);
    expect(find.text('Lập kế hoạch'), findsOneWidget);
    expect(find.text('Khám phá'), findsOneWidget);
  });

  testWidgets('Guides and public itinerary entry are reachable', (
    WidgetTester tester,
  ) async {
    tester.view.physicalSize = const Size(1200, 1800);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);

    await tester.pumpWidget(const TravelPlannerApp());
    await tester.pump();
    await tester.tap(find.byTooltip('Travel guides'));
    await tester.pumpAndSettle();
    expect(
      find.text('Curated destination guides are coming soon.'),
      findsOneWidget,
    );

    await tester.tap(find.text('Open a public itinerary'));
    await tester.pumpAndSettle();
    expect(find.text('Share link or token'), findsOneWidget);
    expect(find.text('Open itinerary'), findsOneWidget);
  });

  testWidgets('Vietnamese planner options and choices are localized', (
    WidgetTester tester,
  ) async {
    tester.view.physicalSize = const Size(1200, 2200);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);
    AppLanguage.locale.value = const Locale('vi');
    addTearDown(() => AppLanguage.locale.value = const Locale('en'));

    await tester.pumpWidget(const TravelPlannerApp());
    await tester.pump();
    await tester.tap(find.text('Tùy chọn chuyến đi'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Tùy chọn nâng cao'));
    await tester.pumpAndSettle();

    expect(find.text('Phương tiện ưu tiên'), findsOneWidget);
    expect(find.text('Nơi lưu trú'), findsOneWidget);
    expect(find.text('Nhịp độ chuyến đi'), findsOneWidget);
    expect(find.text('Nhu cầu hỗ trợ tiếp cận hoặc đặc biệt'), findsOneWidget);

    await tester.tap(find.text('Gợi ý').last);
    await tester.pumpAndSettle();
    expect(find.text('Khách sạn'), findsOneWidget);
    expect(find.text('Căn hộ'), findsOneWidget);
    expect(find.text('Nhà nghỉ'), findsOneWidget);
  });

  testWidgets(
    'Exact dates use native pickers and require return after departure',
    (WidgetTester tester) async {
      tester.view.physicalSize = const Size(1200, 2200);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.resetPhysicalSize);
      addTearDown(tester.view.resetDevicePixelRatio);
      AppLanguage.locale.value = const Locale('en');
      await tester.pumpWidget(const TravelPlannerApp());
      await tester.pump();
      await tester.tap(find.text('Trip options'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('When'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Exact dates').last);
      await tester.pumpAndSettle();

      final departure = find.byKey(const Key('planner-departure-date'));
      final returnDate = find.byKey(const Key('planner-return-date'));
      final departurePicker = find.byTooltip('Choose departure date');
      final returnPicker = find.byTooltip('Choose return date');
      expect(tester.widget<TextField>(returnDate).enabled, isFalse);

      await tester.ensureVisible(departurePicker);
      await tester.tap(departurePicker);
      await tester.pumpAndSettle();
      expect(find.byType(DatePickerDialog), findsOneWidget);
      await tester.tap(find.text('OK'));
      await tester.pumpAndSettle();
      expect(tester.widget<TextField>(returnDate).enabled, isTrue);

      await tester.ensureVisible(returnPicker);
      await tester.tap(returnPicker);
      await tester.pumpAndSettle();
      expect(find.byType(DatePickerDialog), findsOneWidget);
      await tester.tap(find.text('OK'));
      await tester.pumpAndSettle();

      final now = DateTime.now();
      final today = DateTime(now.year, now.month, now.day);
      final tomorrow = today.add(const Duration(days: 1));
      String iso(DateTime date) =>
          '${date.year.toString().padLeft(4, '0')}-'
          '${date.month.toString().padLeft(2, '0')}-'
          '${date.day.toString().padLeft(2, '0')}';
      expect(tester.widget<TextField>(departure).controller?.text, iso(today));
      expect(
        tester.widget<TextField>(returnDate).controller?.text,
        iso(tomorrow),
      );
    },
  );

  testWidgets('Planner restores and saves an allowlisted secure draft', (
    WidgetTester tester,
  ) async {
    AppLanguage.locale.value = const Locale('en');
    final storage = _MemoryPlannerDraftStorage();
    final store = PlannerDraftStore(storage: storage);
    await store.save({
      'origin': 'Hanoi',
      'cities': [
        {'name': 'Da Nang', 'slug': 'da-nang'},
      ],
      'days': '7',
    });

    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: PlannerScreen(draftStore: store, onGenerate: (_) async {}),
        ),
      ),
    );
    await tester.pumpAndSettle();

    final origin = find.byKey(const Key('planner-origin'));
    expect(tester.widget<TextField>(origin).controller?.text, 'Hanoi');
    expect(find.text('Da Nang'), findsOneWidget);
    expect(
      tester
          .widget<TextField>(find.byKey(const Key('planner-city-search')))
          .controller
          ?.text,
      isEmpty,
    );

    await tester.enterText(origin, 'Hue');
    await tester.pump(const Duration(milliseconds: 550));
    await tester.pumpAndSettle();
    expect((await store.read())?['origin'], 'Hue');
  });

  testWidgets('Planner clears its draft only after generation succeeds', (
    WidgetTester tester,
  ) async {
    AppLanguage.locale.value = const Locale('en');
    final storage = _MemoryPlannerDraftStorage();
    final store = PlannerDraftStore(storage: storage);
    await store.save({
      'origin': 'Hanoi',
      'cities': [
        {'name': 'Da Nang', 'slug': 'da-nang'},
      ],
    });
    var generated = false;

    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: PlannerScreen(
            draftStore: store,
            onGenerate: (_) async => generated = true,
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('planner-generate-button')));
    await tester.pumpAndSettle();

    expect(generated, isTrue);
    expect(await store.read(), isNull);
  });

  testWidgets('Country suggestions create a typed country destination ref', (
    WidgetTester tester,
  ) async {
    AppLanguage.locale.value = const Locale('en');
    final storage = _MemoryPlannerDraftStorage();
    final store = PlannerDraftStore(storage: storage);
    Map<String, dynamic>? generated;
    Future<Map<String, dynamic>> searchGet(String path) async {
      if (path.startsWith('/api/cities/search?')) return {'items': []};
      if (path.startsWith('/api/cities/country-suggestions?')) {
        return {
          'suggestion': {
            'country': 'FR',
            'names': {'en': 'France', 'vi': 'Pháp'},
            'cities': [],
          },
        };
      }
      throw StateError('Unexpected search path: $path');
    }

    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: PlannerScreen(
            draftStore: store,
            searchGet: searchGet,
            onGenerate: (request) async => generated = request,
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();
    final query = find.byKey(const Key('planner-city-search'));
    await tester.enterText(query, 'France');
    await tester.pump(const Duration(milliseconds: 301));
    await tester.pumpAndSettle();
    expect(find.text('France'), findsNWidgets(2));

    await tester.tap(find.text('France').last);
    await tester.pumpAndSettle();
    expect(find.text('France'), findsOneWidget);
    final generate = find.byKey(const Key('planner-generate-button'));
    await tester.ensureVisible(generate);
    await tester.tap(generate);
    await tester.pumpAndSettle();

    final reference =
        (generated?['destination_refs'] as List?)?.single
            as Map<String, dynamic>?;
    expect(reference?['id'], 'country-fr');
    expect(reference?['kind'], 'country');
    expect(reference?['country'], 'FR');
  });

  testWidgets('Manual destinations are resolved before generation', (
    WidgetTester tester,
  ) async {
    AppLanguage.locale.value = const Locale('en');
    final storage = _MemoryPlannerDraftStorage();
    final store = PlannerDraftStore(storage: storage);
    String? rememberedName;
    Map<String, dynamic>? generated;
    Future<Map<String, dynamic>> searchGet(String path) async =>
        path.startsWith('/api/cities/search?')
        ? {'items': []}
        : {'suggestion': null};

    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: PlannerScreen(
            draftStore: store,
            searchGet: searchGet,
            rememberCity: (name) async {
              rememberedName = name;
              return {
                'slug': 'catalog-reykjavik',
                'name': {'en': 'Reykjavik', 'vi': 'Reykjavik'},
              };
            },
            onGenerate: (request) async => generated = request,
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();
    await tester.enterText(
      find.byKey(const Key('planner-city-search')),
      'Reykjavik',
    );
    await tester.pump(const Duration(milliseconds: 301));
    await tester.pumpAndSettle();
    await tester.tap(find.byTooltip('Add city'));
    await tester.pumpAndSettle();

    expect(rememberedName, 'Reykjavik');
    expect(find.text('Reykjavik'), findsOneWidget);
    final generate = find.byKey(const Key('planner-generate-button'));
    await tester.ensureVisible(generate);
    await tester.tap(generate);
    await tester.pumpAndSettle();
    expect(generated?['cities'], ['catalog-reykjavik']);
  });

  testWidgets('Password reset pre-fills only a valid recovery token', (
    WidgetTester tester,
  ) async {
    final service = AuthService((path, {body}) async => <String, dynamic>{});
    final validToken = List.filled(32, 'a1').join();

    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: Material(
            child: PasswordResetScreen(
              service: service,
              onUpdated: (_, __) {},
              initialRecoveryToken: validToken,
            ),
          ),
        ),
      ),
    );
    expect(
      tester.widget<TextField>(find.byType(TextField).first).controller?.text,
      validToken,
    );

    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: Material(
            child: PasswordResetScreen(
              key: const ValueKey('invalid-recovery-token'),
              service: service,
              onUpdated: (_, __) {},
              initialRecoveryToken: List.filled(32, 'g1').join(),
            ),
          ),
        ),
      ),
    );
    expect(
      tester.widget<TextField>(find.byType(TextField).first).controller?.text,
      isEmpty,
    );
  });
}
