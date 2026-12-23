import 'package:flutter_test/flutter_test.dart';
import 'package:travel_planner_flutter/auth/app_deep_link.dart';

void main() {
  test(
    'routes a valid local recovery token without exposing invalid tokens',
    () {
      final token = 'a' * 64;
      final route = 'travelplanner://auth-reset?recovery_token=$token';

      expect(initialAppRoute(platformRoute: route), '/password-reset');
      expect(recoveryTokenForRoute(route), token);
      expect(
        recoveryTokenForRoute('travelplanner://auth-reset?recovery_token=bad'),
        isNull,
      );
    },
  );

  test('routes Supabase recovery fragments but does not treat access token as reset token', () {
    const route =
        'travelplanner://auth-reset#access_token=ignored&refresh_token=ignored&type=recovery';

    expect(initialAppRoute(platformRoute: route), '/password-reset');
    expect(recoveryTokenForRoute(route), isNull);
  });

  test('keeps shared itinerary links on their public route', () {
    const route = 'travelplanner://shared/abcdefghijklmnopqrstuvwxyz123456';

    expect(
      initialAppRoute(platformRoute: route),
      '/shared/abcdefghijklmnopqrstuvwxyz123456',
    );
  });
}
