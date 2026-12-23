import 'package:material_ui/material_ui.dart';

import 'api_client.dart';
import 'app_language.dart';

class NotificationsScreen extends StatefulWidget {
  const NotificationsScreen({super.key, required this.api});
  final ApiClient api;
  @override
  State<NotificationsScreen> createState() => _NotificationsScreenState();
}

class _NotificationsScreenState extends State<NotificationsScreen> {
  bool _loading = true;
  bool _marking = false;
  String? _error;
  List<Map<String, dynamic>> _items = [];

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
      final payload = await widget.api.get(
        '/api/notifications',
        authenticated: true,
      );
      final rows = payload['items'];
      if (mounted) {
        setState(() {
          _items = rows is List
              ? rows.whereType<Map<String, dynamic>>().toList()
              : [];
          _loading = false;
        });
      }
    } catch (_) {
      if (mounted) {
        setState(() {
          _error = AppLanguage.locale.value.languageCode == 'vi'
              ? 'Không thể tải thông báo.'
              : 'Could not load notifications.';
          _loading = false;
        });
      }
    }
  }

  Future<void> _markRead(String id) async {
    try {
      await widget.api.patch(
        '/api/notifications/$id/read',
        authenticated: true,
      );
      await _load();
    } catch (_) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text(
              AppLanguage.text(
                context,
                'Could not update this notification.',
                'Không thể cập nhật thông báo này.',
              ),
            ),
          ),
        );
      }
    }
  }

  Future<void> _markAll() async {
    setState(() => _marking = true);
    try {
      await widget.api.patch(
        '/api/notifications/read-all',
        authenticated: true,
      );
      await _load();
    } catch (_) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text(
              AppLanguage.text(
                context,
                'Could not update notifications.',
                'Không thể cập nhật thông báo.',
              ),
            ),
          ),
        );
      }
    } finally {
      if (mounted) setState(() => _marking = false);
    }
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
            Text(_error!),
            const SizedBox(height: 12),
            OutlinedButton(
              onPressed: _load,
              child: Text(t('Retry', 'Thử lại')),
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
          Row(
            children: [
              Expanded(
                child: Text(
                  t('Notifications', 'Thông báo'),
                  style: Theme.of(context).textTheme.headlineSmall,
                ),
              ),
              TextButton(
                onPressed: _marking ? null : _markAll,
                child: Text(t('Mark all read', 'Đánh dấu tất cả đã đọc')),
              ),
            ],
          ),
          if (_items.isEmpty)
            Padding(
              padding: EdgeInsets.symmetric(vertical: 40),
              child: Center(
                child: Text(
                  t('You are all caught up.', 'Bạn đã xem hết thông báo.'),
                ),
              ),
            ),
          ..._items.map((item) {
            final id = item['id'];
            final unread = item['read_at'] == null;
            return Card(
              child: ListTile(
                leading: Icon(
                  unread
                      ? Icons.notifications_active_outlined
                      : Icons.notifications_none,
                ),
                title: Text(
                  '${item['subject_label'] ?? item['event'] ?? t('Trip update', 'Cập nhật chuyến đi')}',
                ),
                subtitle: Text(
                  '${item['trip_title'] ?? item['category'] ?? ''} · ${item['created_at'] ?? ''}',
                ),
                trailing: unread && id is String
                    ? IconButton(
                        tooltip: t('Mark read', 'Đánh dấu đã đọc'),
                        onPressed: () => _markRead(id),
                        icon: const Icon(Icons.done),
                      )
                    : null,
              ),
            );
          }),
        ],
      ),
    );
  }
}
