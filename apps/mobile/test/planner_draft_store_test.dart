import 'package:flutter_test/flutter_test.dart';
import 'package:travel_planner_flutter/planner/planner_draft_store.dart';

class MemoryStorage implements PlannerDraftStorage {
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
  test('round trips allowlisted fields with versioned timestamp', () async {
    final storage = MemoryStorage();
    final now = DateTime.utc(2026, 12, 22);
    final store = PlannerDraftStore(storage: storage, clock: () => now);
    final fields = <String, dynamic>{
      'origin': 'Hanoi',
      'cities': [
        {'name': 'Da Nang', 'slug': 'da-nang'},
      ],
      'budget': 1200,
      'currency': 'USD',
    };

    await store.save(fields);

    expect(await store.read(), fields);
    expect(
      storage.values[PlannerDraftStore.storageKey],
      contains('"version":3'),
    );
    expect(
      storage.values[PlannerDraftStore.storageKey],
      contains('updated_at'),
    );
  });

  test('rejects unapproved fields, coordinates and oversized values', () async {
    final store = PlannerDraftStore(storage: MemoryStorage());

    await expectLater(
      store.save({'access_token': 'placeholder'}),
      throwsArgumentError,
    );
    await expectLater(
      store.save({
        'origin': {'latitude': 10.0, 'longitude': 106.0},
      }),
      throwsArgumentError,
    );
    await expectLater(
      store.save({
        'cities': [
          {'name': 'Catalog city', 'location_hash': 'private-location-data'},
        ],
      }),
      throwsArgumentError,
    );
    await expectLater(
      store.save({'origin': 'x' * PlannerDraftStore.maxSerializedBytes}),
      throwsArgumentError,
    );
  });

  test('returns null for invalid, expired and future drafts', () async {
    final storage = MemoryStorage();
    final now = DateTime.utc(2026, 12, 22);
    final store = PlannerDraftStore(storage: storage, clock: () => now);
    storage.values[PlannerDraftStore.storageKey] = '{';
    expect(await store.read(), isNull);

    storage.values[PlannerDraftStore.storageKey] = '{"version":3,"updated_at":"2026-11-01T00:00:00Z","fields":{"origin":"Hanoi"}}';
    expect(await store.read(), isNull);

    storage.values[PlannerDraftStore.storageKey] = '{"version":3,"updated_at":"2026-12-23T00:00:00Z","fields":{"origin":"Hanoi"}}';
    expect(await store.read(), isNull);
  });

  test('clear deletes the persisted draft', () async {
    final storage = MemoryStorage();
    final store = PlannerDraftStore(storage: storage);
    await store.save({'origin': 'Hanoi'});
    await store.clear();

    expect(storage.values, isEmpty);
  });
}
