import 'package:material_ui/material_ui.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';

/// App-wide English/Vietnamese preference and lightweight string selection.
class AppLanguage {
  AppLanguage._();

  static const _storage = FlutterSecureStorage();
  static const _key = 'travel_planner.app_locale';
  static final locale = ValueNotifier<Locale>(const Locale('en'));

  static Future<void> restore() async {
    try {
      final saved = await _storage.read(key: _key);
      if (saved == 'vi' || saved == 'en') locale.value = Locale(saved!);
    } catch (_) {
      // Keep the English default when platform storage is unavailable.
    }
  }

  static Future<void> set(String languageCode) async {
    if (languageCode != 'en' && languageCode != 'vi') return;
    locale.value = Locale(languageCode);
    try {
      await _storage.write(key: _key, value: languageCode);
    } catch (_) {
      // The in-memory preference still applies for this app session.
    }
  }

  static String text(BuildContext context, String english, String vietnamese) {
    return Localizations.localeOf(context).languageCode == 'vi'
        ? vietnamese
        : english;
  }
}
