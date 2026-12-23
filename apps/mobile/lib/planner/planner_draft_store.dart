import 'dart:convert';

import 'package:flutter_secure_storage/flutter_secure_storage.dart';

/// Persists only the allowlisted planner form fields; auth credentials belong
/// in the auth store. In particular, location objects and coordinates are not
/// valid draft values.
class PlannerDraftStore {
  PlannerDraftStore({PlannerDraftStorage? storage, DateTime Function()? clock})
    : _storage = storage ?? FlutterSecureDraftStorage(),
      _clock = clock ?? DateTime.now;

  static const storageKey = 'travel_planner.planner.draft.v3';
  static const schemaVersion = 3;
  static const maxSerializedBytes = 64 * 1024;
  static const maxAge = Duration(days: 30);

  static const allowedFields = <String>{
    'origin',
    'cities',
    'days',
    'budget',
    'travelers',
    'date_mode',
    'start_date',
    'end_date',
    'flexible_month',
    'currency',
    'return_to_origin',
    'child_ages',
    'interests',
    'endpoint',
    'rooms',
    'nightly_budget',
    'stay_type',
    'stay_requirements',
    'booked_name',
    'booking_reference',
    'check_in',
    'check_out',
    'transport',
    'transport_confirmed',
    'airport_buffer',
    'arrival_at',
    'departure_at',
    'meal_budget',
    'allergies',
    'cafe',
    'independent_only',
    'dining_requirements',
    'pace',
    'experience_requirements',
    'style',
  };

  static const _locationKeys = <String>{
    'lat',
    'latitude',
    'lng',
    'lon',
    'longitude',
    'coordinate',
    'coordinates',
    'geopoint',
    'geojson',
    'geohash',
    'location',
    'position',
  };

  final PlannerDraftStorage _storage;
  final DateTime Function() _clock;

  Future<void> save(Map<String, dynamic> fields) async {
    if (fields.keys.any((key) => !allowedFields.contains(key))) {
      throw ArgumentError('Planner draft contains an unsupported field.');
    }
    _validateJson(fields);
    final document = jsonEncode({
      'version': schemaVersion,
      'updated_at': _clock().toUtc().toIso8601String(),
      'fields': fields,
    });
    if (utf8.encode(document).length > maxSerializedBytes) {
      throw ArgumentError('Planner draft is too large.');
    }
    await _storage.write(key: storageKey, value: document);
  }

  Future<Map<String, dynamic>?> read() async {
    final document = await _storage.read(key: storageKey);
    if (document == null || utf8.encode(document).length > maxSerializedBytes) {
      return null;
    }
    try {
      final decoded = jsonDecode(document);
      if (decoded is! Map<String, dynamic> ||
          decoded['version'] != schemaVersion ||
          decoded['updated_at'] is! String ||
          decoded['fields'] is! Map<String, dynamic>) {
        return null;
      }
      final updated = DateTime.tryParse(decoded['updated_at'] as String);
      final age = updated == null
          ? null
          : _clock().toUtc().difference(updated.toUtc());
      final fields = decoded['fields'] as Map<String, dynamic>;
      if (age == null ||
          age.isNegative ||
          age > maxAge ||
          fields.keys.any((key) => !allowedFields.contains(key))) {
        return null;
      }
      _validateJson(fields);
      return fields;
    } on FormatException {
      return null;
    } on ArgumentError {
      return null;
    }
  }

  Future<void> clear() => _storage.delete(key: storageKey);

  static void _validateJson(Object? value) {
    if (value is Map) {
      for (final entry in value.entries) {
        if (entry.key is! String) {
          throw ArgumentError('Planner draft keys must be strings.');
        }
        final normalizedKey = (entry.key as String).toLowerCase().replaceAll(
          RegExp(r'[^a-z]'),
          '',
        );
        final hasLocationMarker =
            normalizedKey.contains('location') ||
            normalizedKey.contains('coordinate') ||
            normalizedKey.contains('geopoint') ||
            normalizedKey.contains('geojson') ||
            RegExp(r'^(lat|latitude|lng|lon|longitude)(e\d+|\d+|degrees?)?$')
                .hasMatch(normalizedKey);
        if (_locationKeys.contains(normalizedKey) || hasLocationMarker) {
          throw ArgumentError('Planner drafts cannot contain location data.');
        }
        _validateJson(entry.value);
      }
      return;
    }
    if (value is List) {
      for (final item in value) {
        _validateJson(item);
      }
      return;
    }
    if (value == null || value is String || value is bool) return;
    if (value is num && value.isFinite) return;
    throw ArgumentError('Planner draft contains an invalid value.');
  }
}

abstract interface class PlannerDraftStorage {
  Future<void> write({required String key, required String value});
  Future<String?> read({required String key});
  Future<void> delete({required String key});
}

class FlutterSecureDraftStorage implements PlannerDraftStorage {
  FlutterSecureDraftStorage({FlutterSecureStorage? storage})
    : _storage = storage ?? const FlutterSecureStorage();

  final FlutterSecureStorage _storage;

  @override
  Future<void> write({required String key, required String value}) =>
      _storage.write(key: key, value: value);

  @override
  Future<String?> read({required String key}) => _storage.read(key: key);

  @override
  Future<void> delete({required String key}) => _storage.delete(key: key);
}
