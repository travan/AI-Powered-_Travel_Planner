import 'dart:async';

import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:travel_planner_flutter/planner/recent_planning_requests.dart';

void main() {
  testWidgets('loads authenticated requests and opens a selected result', (
    tester,
  ) async {
    final paths = <String>[];
    Map<String, dynamic>? opened;
    Future<Map<String, dynamic>> get(String path) async {
      paths.add(path);
      if (path == '/api/planning/requests') {
        return {
          'items': List.generate(
            4,
            (i) => {
              'id': 'job-$i',
              'status': i == 0 ? 'complete' : 'failed',
              'itinerary_id': i == 0 ? 'trip-0' : null,
              'city_names': ['City $i'],
              'num_days': 4,
            },
          ),
        };
      }
      fail('Unexpected request: $path');
    }

    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: RecentPlanningRequests(
            authenticated: true,
            active: true,
            get: get,
            onOpenRequest: (request) => opened = request,
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();

    expect(paths, ['/api/planning/requests']);
    expect(find.text('Recent planning requests'), findsOneWidget);
    expect(find.text('City 0'), findsOneWidget);
    expect(find.text('City 3'), findsNothing);
    await tester.tap(find.byTooltip('Next page'));
    await tester.pumpAndSettle();
    expect(find.text('City 3'), findsOneWidget);
    await tester.tap(find.text('City 3'));
    expect(opened?['id'], 'job-3');
  });

  testWidgets('does not fetch when signed out or inactive', (tester) async {
    var calls = 0;
    Future<Map<String, dynamic>> get(String path) async {
      calls++;
      return {'items': []};
    }

    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: RecentPlanningRequests(
            authenticated: false,
            active: true,
            get: get,
            onOpenRequest: (_) {},
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();
    expect(calls, 0);

    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: RecentPlanningRequests(
            authenticated: true,
            active: false,
            get: get,
            onOpenRequest: (_) {},
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();
    expect(calls, 0);
  });

  testWidgets('polls active rows in bounded batches', (tester) async {
    final statusPaths = <String>[];
    Future<Map<String, dynamic>> get(String path) async {
      if (path == '/api/planning/requests') {
        return {
          'items': List.generate(
            21,
            (i) => {'id': 'job-$i', 'status': 'processing'},
          ),
        };
      }
      statusPaths.add(path);
      final ids = Uri.parse('https://example.test$path').queryParameters['ids']!
          .split(',');
      return {
        'items': ids
            .map(
              (id) => {
                'id': id,
                'status': 'complete',
                'itinerary_id': 'trip-$id',
              },
            )
            .toList(),
      };
    }

    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: RecentPlanningRequests(
            authenticated: true,
            active: true,
            get: get,
            onOpenRequest: (_) {},
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();
    expect(statusPaths, hasLength(3));
    expect(
      statusPaths.map(
        (p) =>
            Uri.parse('https://example.test$p').queryParameters['ids']!
                .split(',')
                .length,
      ),
      [10, 10, 1],
    );
  });

  testWidgets('refreshes after a quick inactive-to-active transition', (
    tester,
  ) async {
    final first = Completer<Map<String, dynamic>>();
    final second = Completer<Map<String, dynamic>>();
    var calls = 0;
    Future<Map<String, dynamic>> get(String path) {
      calls++;
      return calls == 1 ? first.future : second.future;
    }

    Widget subject({required bool active}) => MaterialApp(
      home: Scaffold(
        body: RecentPlanningRequests(
          authenticated: true,
          active: active,
          get: get,
          onOpenRequest: (_) {},
        ),
      ),
    );

    await tester.pumpWidget(subject(active: true));
    await tester.pump();
    await tester.pumpWidget(subject(active: false));
    await tester.pump();
    await tester.pumpWidget(subject(active: true));
    await tester.pump();
    expect(calls, 2);

    second.complete({
      'items': [
        {
          'id': 'new',
          'status': 'complete',
          'city_names': ['Fresh result'],
        },
      ],
    });
    await tester.pumpAndSettle();
    first.complete({
      'items': [
        {
          'id': 'old',
          'status': 'complete',
          'city_names': ['Stale result'],
        },
      ],
    });
    await tester.pumpAndSettle();

    expect(find.text('Fresh result'), findsOneWidget);
    expect(find.text('Stale result'), findsNothing);
  });
}
