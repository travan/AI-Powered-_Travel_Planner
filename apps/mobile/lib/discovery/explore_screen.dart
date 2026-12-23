import 'package:material_ui/material_ui.dart';

import '../api_client.dart';
import '../app_language.dart';

class ExploreScreen extends StatefulWidget {
  const ExploreScreen({super.key, this.onCitySelected});
  final ValueChanged<Map<String, dynamic>>? onCitySelected;

  @override
  State<ExploreScreen> createState() => _ExploreScreenState();
}

class _ExploreScreenState extends State<ExploreScreen> {
  bool _loading = true;
  String? _error;
  List<Map<String, dynamic>> _cities = [];

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final result = await ApiClient.instance.get('/api/cities/popular');
      final rows = result['items'];
      if (!mounted) return;
      setState(() {
        _cities = rows is List
            ? rows.whereType<Map<String, dynamic>>().toList()
            : [];
        _loading = false;
      });
    } catch (_) {
      if (mounted) {
        setState(() {
          _error = AppLanguage.locale.value.languageCode == 'vi'
              ? 'Không thể tải điểm đến. Hãy kiểm tra kết nối rồi thử lại.'
              : 'Could not load destinations. Check your connection and try again.';
          _loading = false;
        });
      }
    }
  }

  String _cityName(Map<String, dynamic> city) {
    final names = city['name'];
    if (names is Map) {
      final english = names['en'];
      if (english is String) return english;
      if (names.values.isNotEmpty && names.values.first is String) {
        return names.values.first as String;
      }
    }
    return city['name'] is String
        ? city['name'] as String
        : (city['slug'] as String? ??
              AppLanguage.text(context, 'Destination', 'Điểm đến'));
  }

  @override
  Widget build(BuildContext context) {
    String t(String en, String vi) => AppLanguage.text(context, en, vi);
    if (_loading) return const Center(child: CircularProgressIndicator());
    if (_error != null) {
      return Center(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Text(_error!, textAlign: TextAlign.center),
            const SizedBox(height: 12),
            FilledButton(onPressed: _load, child: Text(t('Retry', 'Thử lại'))),
          ],
        ),
      );
    }
    if (_cities.isEmpty) {
      return RefreshIndicator(
        onRefresh: _load,
        child: ListView(
          children: [
            SizedBox(height: 140),
            Center(
              child: Text(
                t(
                  'No destinations are available right now.',
                  'Hiện chưa có điểm đến nào.',
                ),
              ),
            ),
          ],
        ),
      );
    }
    return RefreshIndicator(
      onRefresh: _load,
      child: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          Text(
            t('Explore destinations', 'Khám phá điểm đến'),
            style: Theme.of(context).textTheme.headlineSmall,
          ),
          const SizedBox(height: 12),
          ..._cities.map(
            (city) => Card(
              child: ListTile(
                leading: const Icon(Icons.location_city_outlined),
                title: Text(_cityName(city)),
                subtitle: city['country'] is String
                    ? Text(city['country'] as String)
                    : null,
                trailing: widget.onCitySelected == null
                    ? null
                    : const Icon(Icons.chevron_right),
                onTap: widget.onCitySelected == null
                    ? null
                    : () => widget.onCitySelected!(city),
              ),
            ),
          ),
        ],
      ),
    );
  }
}
