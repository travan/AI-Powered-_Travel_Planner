import 'package:material_ui/material_ui.dart';

import '../api_client.dart';

class DataQualityScreen extends StatefulWidget {
  const DataQualityScreen({super.key, required this.tripId, required this.api});
  final String tripId;
  final ApiClient api;

  @override
  State<DataQualityScreen> createState() => _DataQualityScreenState();
}

class _DataQualityScreenState extends State<DataQualityScreen> {
  bool _loading = true;
  String? _error;
  String _filter = 'open';
  List<Map<String, dynamic>> _signals = [];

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
      final response = await widget.api.get(
        '/api/trips/${Uri.encodeComponent(widget.tripId)}/data-quality-signals',
        authenticated: true,
      );
      final rows = response['items'] ?? response['signals'] ?? response['data'];
      if (mounted) {
        setState(() {
          _signals = rows is List
              ? rows.whereType<Map<String, dynamic>>().toList()
              : [];
          _loading = false;
        });
      }
    } catch (_) {
      if (mounted) {
        setState(() {
          _error = 'Could not load data quality signals.';
          _loading = false;
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    if (_loading) return const Center(child: CircularProgressIndicator());
    if (_error != null) {
      return Center(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Text(_error!),
            const SizedBox(height: 12),
            OutlinedButton(onPressed: _load, child: const Text('Retry')),
          ],
        ),
      );
    }
    final visible = _signals.where((s) => '${s['status']}' == _filter).toList();
    return RefreshIndicator(
      onRefresh: _load,
      child: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          Text(
            'Data quality signals',
            style: Theme.of(context).textTheme.headlineSmall,
          ),
          const SizedBox(height: 12),
          SegmentedButton<String>(
            segments: const [
              ButtonSegment(value: 'open', label: Text('Open')),
              ButtonSegment(value: 'reviewed', label: Text('Reviewed')),
            ],
            selected: {_filter},
            onSelectionChanged: (v) => setState(() => _filter = v.first),
          ),
          const SizedBox(height: 12),
          if (visible.isEmpty)
            Padding(
              padding: const EdgeInsets.all(20),
              child: Center(
                child: Text(
                  _filter == 'open'
                      ? 'No open quality signals.'
                      : 'No reviewed quality signals.',
                ),
              ),
            ),
          ...visible.map(
            (signal) => Card(
              child: Padding(
                padding: const EdgeInsets.all(14),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      '${signal['signalType'] ?? 'quality signal'} · ${signal['severity'] ?? 'unknown'}'
                          .replaceAll('_', ' ')
                          .toUpperCase(),
                      style: Theme.of(context).textTheme.labelMedium,
                    ),
                    const SizedBox(height: 6),
                    Text(
                      '${signal['title'] ?? ''}',
                      style: Theme.of(context).textTheme.titleMedium,
                    ),
                    const SizedBox(height: 4),
                    Text('${signal['detail'] ?? ''}'),
                    const SizedBox(height: 8),
                    Text(
                      '${signal['entityType'] ?? 'entity'} · ${signal['entityId'] ?? 'ID unavailable'} · ${signal['status'] ?? ''}',
                      style: Theme.of(context).textTheme.bodySmall,
                    ),
                  ],
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }
}
