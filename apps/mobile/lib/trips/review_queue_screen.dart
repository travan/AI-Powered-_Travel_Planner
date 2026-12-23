import 'package:material_ui/material_ui.dart';

import '../api_client.dart';

/// Host/co-host review queue. The API enforces role permissions on every call.
class ReviewQueueScreen extends StatefulWidget {
  const ReviewQueueScreen({super.key, required this.tripId, required this.api});
  final String tripId;
  final ApiClient api;

  @override
  State<ReviewQueueScreen> createState() => _ReviewQueueScreenState();
}

class _ReviewQueueScreenState extends State<ReviewQueueScreen> {
  bool _loading = true;
  String? _error;
  List<Map<String, dynamic>> _items = [];
  String? _pendingId;

  @override
  void initState() {
    super.initState();
    _load();
  }

  List<Map<String, dynamic>> _rows(Map<String, dynamic> payload) {
    final rows = payload['items'] ?? payload['data'] ?? payload['queue'];
    return rows is List ? rows.whereType<Map<String, dynamic>>().toList() : [];
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final result = await widget.api.get(
        '/api/trips/${Uri.encodeComponent(widget.tripId)}/review-queue',
        authenticated: true,
      );
      if (!mounted) return;
      setState(() {
        _items = _rows(result);
        _loading = false;
      });
    } on ApiException catch (error) {
      if (!mounted) return;
      setState(() {
        _error = error.statusCode == 403
            ? 'Only trip hosts and co-hosts can review submissions.'
            : error.statusCode == 404
            ? 'Trip not found or you are no longer an active member.'
            : error.message;
        _loading = false;
      });
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _error = 'Could not load review submissions. Please try again.';
        _loading = false;
      });
    }
  }

  Future<void> _decide(Map<String, dynamic> item, String decision) async {
    final entityType = item['entity_type'] ?? item['entityType'];
    final entityId = item['entity_id'] ?? item['entityId'] ?? item['id'];
    if (entityType is! String || entityId is! String) {
      _message('This submission has incomplete review information.');
      return;
    }
    final key = '$entityType:$entityId';
    setState(() => _pendingId = key);
    try {
      final result = await widget.api.patch(
        '/api/trips/${Uri.encodeComponent(widget.tripId)}/review-submissions',
        authenticated: true,
        body: {
          'entity_type': entityType,
          'entity_id': entityId,
          'decision': decision,
        },
      );
      if (!mounted) return;
      setState(() => _items = _rows(result));
    } on ApiException catch (error) {
      _message(
        error.statusCode == 403
            ? 'Your trip role cannot review submissions.'
            : error.statusCode == 404
            ? 'This submission is no longer available.'
            : error.message,
      );
    } catch (_) {
      _message('Could not submit the review decision. Please try again.');
    } finally {
      if (mounted) setState(() => _pendingId = null);
    }
  }

  void _message(String value) {
    if (mounted) {
      ScaffoldMessenger.of(context)
          .showSnackBar(SnackBar(content: Text(value)));
    }
  }

  @override
  Widget build(BuildContext context) {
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
              OutlinedButton(onPressed: _load, child: const Text('Retry')),
            ],
          ),
        ),
      );
    }
    return RefreshIndicator(
      onRefresh: _load,
      child: _items.isEmpty
          ? ListView(
              children: const [
                SizedBox(height: 140),
                Center(child: Text('No submissions need review.')),
              ],
            )
          : ListView(
              padding: const EdgeInsets.all(16),
              children: [
                Text(
                  'Review submissions',
                  style: Theme.of(context).textTheme.headlineSmall,
                ),
                const SizedBox(height: 8),
                ..._items.map((item) {
                  final type =
                      '${item['entity_type'] ?? item['entityType'] ?? 'submission'}';
                  final title = '${item['title'] ?? item['name'] ?? type}';
                  final details =
                      item['description'] ??
                      item['subtitle'] ??
                      item['summary'] ??
                      item['submittedByUserId'];
                  final id =
                      item['entity_id'] ?? item['entityId'] ?? item['id'];
                  final busy = id is String && _pendingId == '$type:$id';
                  return Card(
                    child: Padding(
                      padding: const EdgeInsets.all(12),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            title,
                            style: Theme.of(context).textTheme.titleMedium,
                          ),
                          if (details != null) ...[
                            const SizedBox(height: 4),
                            Text('$details'),
                          ],
                          if (item['amount'] is num) ...[
                            const SizedBox(height: 4),
                            Text('${item['currency'] ?? ''} ${item['amount']}'),
                          ],
                          const SizedBox(height: 8),
                          if (busy) const LinearProgressIndicator(),
                          Wrap(
                            spacing: 8,
                            children: [
                              OutlinedButton(
                                onPressed: _pendingId == null
                                    ? () => _decide(item, 'rejected')
                                    : null,
                                child: const Text('Reject'),
                              ),
                              FilledButton(
                                onPressed: _pendingId == null
                                    ? () => _decide(item, 'approved')
                                    : null,
                                child: const Text('Approve'),
                              ),
                            ],
                          ),
                        ],
                      ),
                    ),
                  );
                }),
              ],
            ),
    );
  }
}
