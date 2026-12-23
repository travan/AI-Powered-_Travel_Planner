import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:travel_planner_flutter/api_client.dart';
import 'package:travel_planner_flutter/app_language.dart';
import 'package:travel_planner_flutter/trips/finance_screen.dart';

class _FinanceApi implements ApiClient {
  @override
  void setAccessToken(String? value) {}

  @override
  void setTokenRefresher(AccessTokenRefresher? value) {}

  @override
  Future<Map<String, dynamic>> get(
    String path, {
    bool authenticated = false,
  }) async => path.endsWith('/expenses')
      ? {
          'items': [
            {
              'id': 'expense-1',
              'title': 'Dinner',
              'expenseType': 'food',
              'status': 'pending_review',
              'currency': 'USD',
              'amount': 20,
              'splits': [
                {'status': 'owed', 'userId': 'viewer', 'amount': 20},
              ],
            },
          ],
        }
      : {
          'permissions': {'contribute': false, 'reviewSubmissions': false},
          'membership': {'userId': 'viewer'},
          'members': [],
        };

  @override
  Future<String> getText(String path, {bool authenticated = false}) async => '';

  @override
  Future<Map<String, dynamic>> post(
    String path, {
    Map<String, dynamic>? body,
    bool authenticated = false,
    String? idempotencyKey,
  }) async => {};

  @override
  Future<Map<String, dynamic>> patch(
    String path, {
    Map<String, dynamic>? body,
    bool authenticated = false,
  }) async => {};

  @override
  Future<Map<String, dynamic>> delete(
    String path, {
    bool authenticated = false,
  }) async => {};
}

void main() {
  testWidgets('finance category and review labels are Vietnamese', (
    tester,
  ) async {
    AppLanguage.locale.value = const Locale('vi');
    addTearDown(() => AppLanguage.locale.value = const Locale('en'));
    await tester.pumpWidget(
      MaterialApp(
        locale: const Locale('vi'),
        supportedLocales: const [Locale('en'), Locale('vi')],
        localizationsDelegates: GlobalMaterialLocalizations.delegates,
        home: Scaffold(
          body: TripFinanceScreen(tripId: 'trip-1', api: _FinanceApi()),
        ),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('Khoản chi'), findsOneWidget);
    expect(find.textContaining('Ăn uống'), findsOneWidget);
    expect(find.text('Chờ duyệt'), findsOneWidget);
    expect(find.textContaining('phần của bạn'), findsOneWidget);
    expect(find.byTooltip('Đánh dấu đã thanh toán'), findsOneWidget);
  });
}
