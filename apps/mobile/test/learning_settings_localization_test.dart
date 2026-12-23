import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:travel_planner_flutter/api_client.dart';
import 'package:travel_planner_flutter/app_language.dart';
import 'package:travel_planner_flutter/trips/learning_settings_screen.dart';

class _SettingsApi implements ApiClient {
  @override
  void setAccessToken(String? value) {}
  @override
  void setTokenRefresher(AccessTokenRefresher? value) {}
  @override
  Future<Map<String, dynamic>> get(
    String path, {
    bool authenticated = false,
  }) async => {'memory_enabled': true, 'training_consent': false};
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
  }) async => {
    'memory_enabled': body?['memory_enabled'] ?? true,
    'training_consent': body?['training_consent'] ?? false,
  };
  @override
  Future<Map<String, dynamic>> delete(
    String path, {
    bool authenticated = false,
  }) async => {};
}

void main() {
  testWidgets('learning settings and feedback labels are Vietnamese', (
    tester,
  ) async {
    tester.view.physicalSize = const Size(1200, 2200);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);
    AppLanguage.locale.value = const Locale('vi');
    addTearDown(() => AppLanguage.locale.value = const Locale('en'));
    await tester.pumpWidget(
      MaterialApp(
        locale: const Locale('vi'),
        supportedLocales: const [Locale('en'), Locale('vi')],
        localizationsDelegates: GlobalMaterialLocalizations.delegates,
        home: Scaffold(body: LearningSettingsScreen(api: _SettingsApi())),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('Quyền riêng tư và cá nhân hóa'), findsOneWidget);
    expect(
      find.text('Dùng lịch sử riêng tư để cải thiện gợi ý'),
      findsOneWidget,
    );
    expect(
      find.text('Cho phép dùng mẫu đã lọc để chuẩn bị dữ liệu huấn luyện'),
      findsOneWidget,
    );
    expect(find.text('Xuất mẫu huấn luyện đã lọc'), findsNothing);
    expect(find.text('Đánh giá kế hoạch'), findsOneWidget);
    expect(find.text('Mã lịch trình'), findsOneWidget);
    expect(find.text('Ghi chú phản hồi (không bắt buộc)'), findsOneWidget);
    expect(find.text('Gửi phản hồi'), findsOneWidget);
  });
}
