import 'package:flutter_test/flutter_test.dart';
import 'package:travel_planner_flutter/trips/shared_itinerary_link.dart';

void main() {
  const token = 'abcDEF0123456789_abcDEF0123456789';

  test('accepts a raw share token and supported public links', () {
    expect(extractPublicShareToken(token), token);
    expect(extractPublicShareToken('travelplanner://shared/$token'), token);
    expect(extractPublicShareToken('/shared/$token'), token);
    expect(
      extractPublicShareToken('https://travel.example/shared/$token'),
      token,
    );
  });

  test('rejects malformed tokens and ambiguous link data', () {
    expect(extractPublicShareToken('short'), isNull);
    expect(
      extractPublicShareToken('https://travel.example/shared/$token?next=/'),
      isNull,
    );
    expect(
      extractPublicShareToken('https://user@travel.example/shared/$token'),
      isNull,
    );
    expect(
      extractPublicShareToken('travelplanner://shared/$token/extra'),
      isNull,
    );
  });
}
