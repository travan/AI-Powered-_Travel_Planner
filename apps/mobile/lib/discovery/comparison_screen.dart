import 'package:material_ui/material_ui.dart';

import '../api_client.dart';
import '../app_language.dart';

/// Compares itineraries selected by the caller. Details are fetched through
/// the public itinerary endpoint, which enforces visibility on the server.
class ItineraryComparisonScreen extends StatefulWidget {
  const ItineraryComparisonScreen({super.key, required this.itineraryIds});
  final List<String> itineraryIds;

  @override
  State<ItineraryComparisonScreen> createState() =>
      _ItineraryComparisonScreenState();
}

class _ItineraryComparisonScreenState extends State<ItineraryComparisonScreen> {
  bool _loading = true;
  String? _error;
  List<Map<String, dynamic>> _itineraries = [];

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void didUpdateWidget(covariant ItineraryComparisonScreen oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.itineraryIds.join(',') != widget.itineraryIds.join(',')) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted) _load();
      });
    }
  }

  Future<void> _load() async {
    if (widget.itineraryIds.length < 2 || widget.itineraryIds.length > 4) {
      setState(() {
        _error = AppLanguage.locale.value.languageCode == 'vi'
            ? 'Chọn từ hai đến bốn lịch trình để so sánh.'
            : 'Choose between two and four itineraries to compare.';
        _loading = false;
      });
      return;
    }
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final loaded = <Map<String, dynamic>>[];
      for (final id in widget.itineraryIds) {
        Map<String, dynamic>? item;
        try {
          final response = await ApiClient.instance.get(
            '/api/itinerary/trips/${Uri.encodeComponent(id)}',
            authenticated: true,
          );
          if (response['itinerary'] is Map<String, dynamic>) {
            item = Map<String, dynamic>.from(
              response['itinerary'] as Map<String, dynamic>,
            );
          }
        } catch (_) {
          /* It may be an itinerary id instead of a trip id. */
        }
        if (item == null) {
          final response = await ApiClient.instance.get(
            '/api/itinerary/${Uri.encodeComponent(id)}',
            authenticated: true,
          );
          final rows = response['itineraries'];
          if (rows is List &&
              rows.isNotEmpty &&
              rows.first is Map<String, dynamic>) {
            item = Map<String, dynamic>.from(
              rows.first as Map<String, dynamic>,
            );
          }
        }
        if (item != null) loaded.add(item);
      }
      if (loaded.length != widget.itineraryIds.length) {
        throw const ApiException(
          404,
          'One or more itineraries could not be loaded.',
        );
      }
      if (mounted) {
        setState(() {
          _itineraries = loaded;
          _loading = false;
        });
      }
    } catch (_) {
      if (mounted) {
        setState(() {
          _error = AppLanguage.locale.value.languageCode == 'vi'
              ? 'Không thể so sánh các lịch trình này. Có thể lịch trình không khả dụng hoặc tài khoản này không có quyền xem.'
              : 'Could not compare these itineraries. They may be unavailable or not visible to this account.';
          _loading = false;
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    String t(String en, String vi) => AppLanguage.text(context, en, vi);
    if (_loading) return const Center(child: CircularProgressIndicator());
    if (_error != null) {
      return Center(
        child: Padding(
          padding: const EdgeInsets.all(24),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Text(_error!, textAlign: TextAlign.center),
              const SizedBox(height: 12),
              OutlinedButton(
                onPressed: _load,
                child: Text(t('Retry', 'Thử lại')),
              ),
            ],
          ),
        ),
      );
    }
    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        Text(
          t('Compare itineraries', 'So sánh lịch trình'),
          style: Theme.of(context).textTheme.headlineSmall,
        ),
        const SizedBox(height: 12),
        SingleChildScrollView(
          scrollDirection: Axis.horizontal,
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: _itineraries.map((itinerary) {
              return SizedBox(
                width: 280,
                child: Card(
                  child: Padding(
                    padding: const EdgeInsets.all(16),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          '${itinerary['title'] ?? t('Itinerary', 'Lịch trình')}',
                          style: Theme.of(context).textTheme.titleLarge,
                        ),
                        const SizedBox(height: 10),
                        _row(t('Days', 'Số ngày'), itinerary['num_days']),
                        _row(
                          t('Travelers', 'Số khách'),
                          itinerary['num_travelers'],
                        ),
                        _row(t('Style', 'Phong cách'), itinerary['trip_style']),
                        _row(
                          t('Total estimate', 'Tổng ước tính'),
                          _total(itinerary),
                        ),
                        const Divider(),
                        Text('${itinerary['overview'] ?? ''}'),
                        const SizedBox(height: 8),
                        Text(
                          '${t('Activities', 'Hoạt động')}: ${_activityCount(itinerary)}',
                        ),
                      ],
                    ),
                  ),
                ),
              );
            }).toList(),
          ),
        ),
      ],
    );
  }

  Widget _row(String label, dynamic value) => Padding(
    padding: const EdgeInsets.only(bottom: 6),
    child: Row(
      children: [
        Expanded(
          child: Text(label, style: const TextStyle(color: Colors.blueGrey)),
        ),
        Text(
          value == null ? '—' : '$value',
          style: const TextStyle(fontWeight: FontWeight.w600),
        ),
      ],
    ),
  );
  dynamic _total(Map<String, dynamic> itinerary) {
    final budget = itinerary['budget_breakdown'];
    return budget is Map ? budget['total'] : null;
  }

  int _activityCount(Map<String, dynamic> itinerary) {
    final days = itinerary['days'];
    if (days is! List) return 0;
    return days.fold<int>(
      0,
      (total, day) =>
          total +
          (day is Map && day['activities'] is List
              ? (day['activities'] as List).length
              : 0),
    );
  }
}
