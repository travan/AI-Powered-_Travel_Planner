import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';

import 'package:travel_planner_flutter/app_language.dart';
import 'package:travel_planner_flutter/api_client.dart';
import 'package:travel_planner_flutter/trips/bills_screen.dart';

void main() {
  testWidgets('bill entry labels are localized in Vietnamese', (tester) async {
    AppLanguage.locale.value = const Locale('vi');
    addTearDown(() => AppLanguage.locale.value = const Locale('en'));
    await tester.pumpWidget(
      MaterialApp(
        locale: const Locale('vi'),
        supportedLocales: const [Locale('en'), Locale('vi')],
        localizationsDelegates: GlobalMaterialLocalizations.delegates,
        home: Scaffold(
          body: TripBillsScreen(tripId: 'trip-test', api: ApiClient.instance),
        ),
      ),
    );
    expect(find.text('Hóa đơn và chia chi phí'), findsOneWidget);
    expect(find.text('Đơn vị bán hàng'), findsOneWidget);
    expect(find.text('Tổng tiền'), findsOneWidget);
    expect(find.text('Nội dung hóa đơn (OCR/nhập thủ công)'), findsOneWidget);
    expect(find.text('Tạo hóa đơn'), findsOneWidget);
  });
}
