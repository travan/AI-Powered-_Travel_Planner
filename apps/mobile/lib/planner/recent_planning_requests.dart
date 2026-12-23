import 'dart:async';

import 'package:material_ui/material_ui.dart';

import '../api_client.dart';
import '../app_language.dart';

typedef PlanningRequestGet = Future<Map<String, dynamic>> Function(String path);

/// Shows the signed-in user's recent planning jobs and refreshes active jobs.
class RecentPlanningRequests extends StatefulWidget {
  const RecentPlanningRequests({
    super.key,
    required this.authenticated,
    required this.active,
    required this.onOpenRequest,
    this.get,
    this.pollInterval = const Duration(seconds: 8),
  });

  final bool authenticated;
  final bool active;

  /// Receives a sanitized job summary. `id`, `status`, and `itinerary_id` are
  /// forwarded so the app shell can open either the result or the job status.
  final ValueChanged<Map<String, dynamic>> onOpenRequest;
  final PlanningRequestGet? get;
  final Duration pollInterval;

  @override
  State<RecentPlanningRequests> createState() => _RecentPlanningRequestsState();
}

class _RecentPlanningRequestsState extends State<RecentPlanningRequests> {
  static const _pageSize = 3;
  static const _maxJobs = 30;
  static const _statusBatchSize = 10;
  final _api = ApiClient.instance;
  List<Map<String, dynamic>> _requests = [];
  int _page = 0;
  bool _loading = false;
  bool _error = false;
  Timer? _timer;
  int _revision = 0;

  String _text(String en, String vi) =>
      AppLanguage.locale.value.languageCode == 'vi' ? vi : en;
  Future<Map<String, dynamic>> _get(String path) =>
      (widget.get ?? ((path) => _api.get(path, authenticated: true)))(path);

  @override
  void initState() {
    super.initState();
    _syncActivity();
  }

  @override
  void didUpdateWidget(covariant RecentPlanningRequests oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.active != widget.active ||
        oldWidget.authenticated != widget.authenticated) {
      _syncActivity();
    }
  }

  void _syncActivity() {
    _timer?.cancel();
    final revision = ++_revision;
    if (!widget.active || !widget.authenticated) return;
    unawaited(_refresh(revision, includeList: true));
  }

  Future<void> _refresh(int revision, {bool includeList = false}) async {
    if (!widget.active || !widget.authenticated || revision != _revision) {
      return;
    }
    _loading = true;
    try {
      if (includeList || _requests.isEmpty) {
        final result = await _get('/api/planning/requests');
        if (!mounted || revision != _revision) return;
        final raw = result['items'] ?? result['requests'] ?? result['jobs'];
        if (raw is List) {
          _requests = raw
              .whereType<Map>()
              .take(_maxJobs)
              .map((row) => Map<String, dynamic>.from(row))
              .toList();
          _page = _page.clamp(
            0,
            (_requests.length - 1).clamp(0, 999) ~/ _pageSize,
          );
        }
      }
      final active = _requests
          .where(
            (row) => row['status'] == 'queued' || row['status'] == 'processing',
          )
          .toList();
      final batches = <List<Map<String, dynamic>>>[];
      for (var i = 0; i < active.length; i += _statusBatchSize) {
        batches.add(active.skip(i).take(_statusBatchSize).toList());
      }
      for (final batch in batches) {
        final ids = batch.map((row) => row['id']).whereType<String>().toList();
        if (ids.isEmpty) continue;
        final result = await _get(
          '/api/planning/statuses?ids=${ids.map(Uri.encodeQueryComponent).join(',')}',
        );
        if (!mounted || revision != _revision) return;
        final raw = result['items'] ?? result['statuses'] ?? result['jobs'];
        if (raw is List) {
          final byId = {
            for (final row in raw.whereType<Map>())
              '${row['id']}': Map<String, dynamic>.from(row),
          };
          _requests = _requests
              .map((row) => {...row, ...?byId['${row['id']}']})
              .toList();
        }
      }
      if (mounted && revision == _revision) setState(() => _error = false);
    } catch (_) {
      if (mounted && revision == _revision) setState(() => _error = true);
    } finally {
      if (revision == _revision) {
        _loading = false;
        if (mounted &&
            widget.active &&
            widget.authenticated &&
            _requests.any(
              (row) =>
                  row['status'] == 'queued' || row['status'] == 'processing',
            )) {
          _timer?.cancel();
          _timer = Timer(widget.pollInterval, () => _refresh(revision));
        }
      }
    }
  }

  @override
  void dispose() {
    _revision++;
    _timer?.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    if (!widget.authenticated || (!_loading && _requests.isEmpty && !_error)) {
      return const SizedBox.shrink();
    }
    final visible = _requests.skip(_page * _pageSize).take(_pageSize).toList();
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              _text('Recent planning requests', 'Yêu cầu lập kế hoạch gần đây'),
              style: Theme.of(context).textTheme.titleMedium,
            ),
            if (_error) ...[
              const SizedBox(height: 8),
              Text(
                _text('Could not load requests.', 'Không thể tải các yêu cầu.'),
              ),
              TextButton(
                onPressed: () => _refresh(_revision, includeList: true),
                child: Text(_text('Retry', 'Thử lại')),
              ),
            ],
            for (final row in visible)
              ListTile(
                contentPadding: EdgeInsets.zero,
                title: Text(_routeTitle(row)),
                subtitle: Text(
                  '${_statusLabel('${row['status'] ?? 'queued'}')} · ${row['num_days'] ?? row['days'] ?? '?'} ${_text('days', 'ngày')}',
                ),
                trailing: const Icon(Icons.arrow_forward),
                onTap: () =>
                    widget.onOpenRequest(Map<String, dynamic>.from(row)),
              ),
            if (_requests.length > _pageSize)
              Row(
                mainAxisAlignment: MainAxisAlignment.end,
                children: [
                  IconButton(
                    tooltip: _text('Previous page', 'Trang trước'),
                    onPressed: _page > 0 ? () => setState(() => _page--) : null,
                    icon: const Icon(Icons.chevron_left),
                  ),
                  Text(
                    '${_page + 1}/${(_requests.length + _pageSize - 1) ~/ _pageSize}',
                  ),
                  IconButton(
                    tooltip: _text('Next page', 'Trang sau'),
                    onPressed: (_page + 1) * _pageSize < _requests.length
                        ? () => setState(() => _page++)
                        : null,
                    icon: const Icon(Icons.chevron_right),
                  ),
                ],
              ),
          ],
        ),
      ),
    );
  }

  String _routeTitle(Map<String, dynamic> row) {
    final route = row['route'];
    if (route is List) {
      final names = route
          .map((item) => item is Map ? item['name'] ?? item['city'] : item)
          .whereType<String>()
          .toList();
      if (names.isNotEmpty) {
        return names.join(' → ');
      }
    }
    final names = row['city_names'];
    if (names is List && names.whereType<String>().isNotEmpty) {
      return names.whereType<String>().join(' → ');
    }
    return row['title'] is String
        ? row['title'] as String
        : _text('Trip request', 'Yêu cầu chuyến đi');
  }

  String _statusLabel(String status) => switch (status) {
    'complete' => _text('Complete', 'Hoàn tất'),
    'failed' => _text('Failed', 'Thất bại'),
    'processing' => _text('Processing', 'Đang xử lý'),
    _ => _text('Queued', 'Đang chờ'),
  };
}
