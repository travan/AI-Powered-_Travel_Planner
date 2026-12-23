import 'package:flutter_test/flutter_test.dart';
import 'package:travel_planner_flutter/api_client.dart';

void main() {
  test('rejects malformed idempotency keys before sending a request', () async {
    await expectLater(
      ApiClient.instance.post(
        '/api/itinerary/jobs/job-id/retry',
        authenticated: true,
        idempotencyKey: 'contains spaces',
      ),
      throwsA(isA<ApiException>()),
    );
  });
}
