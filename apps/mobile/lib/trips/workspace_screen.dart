import 'package:material_ui/material_ui.dart';

import '../app_language.dart';
import '../api_client.dart';

/// Authenticated trip workspace for member, checklist and accommodation tasks.
class WorkspaceScreen extends StatefulWidget {
  const WorkspaceScreen({super.key, required this.tripId, required this.api});
  final String tripId;
  final ApiClient api;

  @override
  State<WorkspaceScreen> createState() => _WorkspaceScreenState();
}

class _WorkspaceScreenState extends State<WorkspaceScreen> {
  String _t(String en, String vi) => AppLanguage.text(context, en, vi);
  bool _loading = true;
  String? _error;
  Map<String, dynamic> _workspace = {};
  List<dynamic> _checklist = [];
  List<dynamic> _stays = [];
  String? _shareToken;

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
      final values = await Future.wait([
        widget.api.get(
          '/api/trips/${widget.tripId}/workspace',
          authenticated: true,
        ),
        widget.api.get(
          '/api/itinerary/trips/${widget.tripId}/planning-checklist',
          authenticated: true,
        ),
        widget.api.get(
          '/api/itinerary/trips/${widget.tripId}/accommodations',
          authenticated: true,
        ),
      ]);
      if (!mounted) return;
      setState(() {
        _workspace = values[0];
        _checklist = _list(values[1]);
        _stays = _list(values[2]);
        _loading = false;
      });
    } catch (_) {
      if (mounted) {
        setState(() {
          _error = _t(
            'Could not load the trip workspace.',
            'Không thể tải không gian chuyến đi.',
          );
          _loading = false;
        });
      }
    }
  }

  List<dynamic> _list(Map<String, dynamic> payload) => payload['items'] is List
      ? payload['items'] as List
      : payload['checklist'] is List
      ? payload['checklist'] as List
      : payload['accommodations'] is List
      ? payload['accommodations'] as List
      : [];

  Future<void> _updateCheck(Map<String, dynamic> item, bool done) async {
    final id = item['id'];
    if (id is! String) return;
    final status = done ? 'done' : 'todo';
    try {
      await widget.api.patch(
        '/api/itinerary/trips/${widget.tripId}/planning-checklist/$id',
        body: {'status': status},
        authenticated: true,
      );
    } catch (_) {
      _message(
        _t(
          'Could not update the checklist.',
          'Không thể cập nhật danh sách chuẩn bị.',
        ),
      );
    }
    await _load();
  }

  Future<void> _editStay([Map<String, dynamic>? stay]) async {
    final name = TextEditingController(text: '${stay?['name'] ?? ''}');
    final address = TextEditingController(text: '${stay?['city'] ?? ''}');
    final form = GlobalKey<FormState>();
    final submit = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: Text(stay == null ? 'Add accommodation' : 'Edit accommodation'),
        content: Form(
          key: form,
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              TextFormField(
                controller: name,
                decoration: const InputDecoration(labelText: 'Name'),
                validator: (value) => value == null || value.trim().isEmpty
                    ? 'Enter a name'
                    : null,
              ),
              TextFormField(
                controller: address,
                decoration: const InputDecoration(labelText: 'City'),
              ),
            ],
          ),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context, false),
            child: const Text('Cancel'),
          ),
          FilledButton(
            onPressed: () {
              if (form.currentState!.validate()) {
                Navigator.pop(context, true);
              }
            },
            child: const Text('Save'),
          ),
        ],
      ),
    );
    if (submit != true) return;
    final body = {
      'name': name.text.trim(),
      'city': address.text.trim(),
      'rooms': stay?['rooms'] ?? 1,
      'guests': stay?['guests'] ?? 2,
      'currency': stay?['currency'] ?? 'USD',
      'booking_status': stay?['booking_status'] ?? 'planned',
    };
    try {
      if (stay?['id'] is String) {
        await widget.api.patch(
          '/api/itinerary/trips/${widget.tripId}/accommodations/${stay!['id']}',
          body: body,
          authenticated: true,
        );
      } else {
        await widget.api.post(
          '/api/itinerary/trips/${widget.tripId}/accommodations',
          body: body,
          authenticated: true,
        );
      }
      await _load();
    } catch (_) {
      _message(_t('Could not save accommodation.', 'Không thể lưu chỗ ở.'));
    }
  }

  Future<void> _invite() async {
    final email = TextEditingController();
    final form = GlobalKey<FormState>();
    final submit = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: const Text('Invite a traveler'),
        content: Form(
          key: form,
          child: TextFormField(
            controller: email,
            keyboardType: TextInputType.emailAddress,
            decoration: const InputDecoration(labelText: 'Email'),
            validator: (value) =>
                RegExp(r'^[^\s@]+@[^\s@]+\.[^\s@]+$')
                    .hasMatch((value ?? '').trim())
                ? null
                : 'Enter a valid email',
          ),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context, false),
            child: const Text('Cancel'),
          ),
          FilledButton(
            onPressed: () {
              if (form.currentState!.validate()) {
                Navigator.pop(context, true);
              }
            },
            child: const Text('Send invite'),
          ),
        ],
      ),
    );
    if (submit != true) return;
    try {
      final invite = await widget.api.post(
        '/api/trips/${widget.tripId}/invites',
        body: {'email': email.text.trim().toLowerCase(), 'role': 'contributor'},
        authenticated: true,
      );
      final inviteId = invite['id'];
      var delivery =
          invite['emailStatus'] ?? invite['email_status'] ?? 'unknown';
      if (inviteId is String) {
        try {
          final status = await widget.api.get(
            '/api/trips/${widget.tripId}/invites/${Uri.encodeComponent(inviteId)}/delivery',
            authenticated: true,
          );
          delivery =
              status['emailStatus'] ?? status['email_status'] ?? delivery;
        } catch (_) {
          // The created invite and token remain available even if status lookup fails.
        }
      }
      if (mounted) {
        var revealToken = false;
        await showDialog<void>(
          context: context,
          builder: (dialogContext) => StatefulBuilder(
            builder: (context, refresh) => AlertDialog(
              title: const Text('Invitation created'),
              content: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text('Delivery status: $delivery'),
                  if (invite['token'] is String) ...[
                    const SizedBox(height: 12),
                    const Text('Invite code'),
                    Row(
                      children: [
                        Expanded(
                          child: SelectableText(
                            revealToken
                                ? invite['token'] as String
                                : '••••••••••••••••••••••••',
                          ),
                        ),
                        IconButton(
                          tooltip: revealToken ? 'Hide token' : 'Reveal token',
                          onPressed: () =>
                              refresh(() => revealToken = !revealToken),
                          icon: Icon(
                            revealToken
                                ? Icons.visibility_off
                                : Icons.visibility,
                          ),
                        ),
                      ],
                    ),
                  ],
                ],
              ),
              actions: [
                if (inviteId is String &&
                    (delivery == 'failed' || delivery == 'sent'))
                  TextButton(
                    onPressed: () async {
                      try {
                        final status = await widget.api.post(
                          '/api/trips/${widget.tripId}/invites/${Uri.encodeComponent(inviteId)}/resend',
                          authenticated: true,
                        );
                        delivery =
                            status['emailStatus'] ??
                            status['email_status'] ??
                            'queued';
                        refresh(() {});
                      } catch (_) {
                        delivery = 'resend failed';
                        refresh(() {});
                      }
                    },
                    child: const Text('Resend email'),
                  ),
                TextButton(
                  onPressed: () => Navigator.pop(dialogContext),
                  child: const Text('Done'),
                ),
              ],
            ),
          ),
        );
      }
      await _load();
    } catch (_) {
      _message(_t('Could not send the invite.', 'Không thể gửi lời mời.'));
    }
  }

  Future<void> _enableShareLink() async {
    try {
      final result = await widget.api.patch(
        '/api/trips/${widget.tripId}/share-link',
        body: {'enabled': true, 'role': 'viewer'},
        authenticated: true,
      );
      final token = result['shareToken'] ?? result['share_token'];
      if (token is String && mounted) {
        setState(() => _shareToken = token);
        await showDialog<void>(
          context: context,
          builder: (context) => AlertDialog(
            title: const Text('Trip share link'),
            content: SelectableText(token),
            actions: [
              TextButton(
                onPressed: () => Navigator.pop(context),
                child: const Text('Done'),
              ),
            ],
          ),
        );
      } else {
        _message(
          'Share link enabled. Refresh the workspace to inspect status.',
        );
      }
    } catch (_) {
      _message('Could not enable the share link. Check your trip role.');
    }
  }

  Future<void> _disableShareLink() async {
    try {
      await widget.api.patch(
        '/api/trips/${widget.tripId}/share-link',
        body: {'enabled': false, 'role': 'viewer'},
        authenticated: true,
      );
      if (mounted) setState(() => _shareToken = null);
      _message('Share link disabled.');
    } catch (_) {
      _message('Could not disable the share link. Check your trip role.');
    }
  }

  Future<void> _updateMember(Map member, String userId, String value) async {
    final body = value == 'removed' ? {'status': 'removed'} : {'role': value};
    try {
      await widget.api.patch(
        '/api/trips/${widget.tripId}/members/${Uri.encodeComponent(userId)}',
        body: body,
        authenticated: true,
      );
      await _load();
    } catch (_) {
      _message('Could not update this member. Check your role and try again.');
    }
  }

  Future<void> _showAuditLog() async {
    try {
      final result = await widget.api.get(
        '/api/trips/${widget.tripId}/audit-logs?limit=25',
        authenticated: true,
      );
      final rows = result['items'] ?? result['logs'] ?? result['data'];
      final entries = rows is List ? rows.whereType<Map>().toList() : <Map>[];
      if (!mounted) return;
      await showDialog<void>(
        context: context,
        builder: (context) => AlertDialog(
          title: const Text('Recent trip activity'),
          content: SizedBox(
            width: 420,
            height: 360,
            child: entries.isEmpty
                ? const Center(child: Text('No audit entries available.'))
                : ListView.builder(
                    itemCount: entries.length,
                    itemBuilder: (context, index) {
                      final item = entries[index];
                      return ListTile(
                        dense: true,
                        title: Text('${item['action'] ?? 'Trip updated'}'),
                        subtitle: Text(
                          '${item['entityType'] ?? item['entity_type'] ?? 'Trip'} · ${item['createdAt'] ?? item['created_at'] ?? ''}',
                        ),
                      );
                    },
                  ),
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(context),
              child: const Text('Close'),
            ),
          ],
        ),
      );
    } catch (_) {
      _message('Could not load the activity log. Check your trip role.');
    }
  }

  void _message(String text) {
    if (mounted) {
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(text)));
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
              FilledButton(onPressed: _load, child: const Text('Retry')),
            ],
          ),
        ),
      );
    }
    final members = _workspace['members'] is List
        ? _workspace['members'] as List
        : [];
    final permissions = _workspace['permissions'] is Map
        ? _workspace['permissions'] as Map
        : const {};
    final canManageMembers = permissions['manageMembers'] == true;
    final canViewAudit = permissions['viewAudit'] == true;
    return RefreshIndicator(
      onRefresh: _load,
      child: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          Card(
            child: ListTile(
              title: Text('${_workspace['title'] ?? 'Trip workspace'}'),
              subtitle: Text(
                'Role: ${(_workspace['membership'] as Map?)?['role'] ?? 'member'}',
              ),
              trailing: canManageMembers
                  ? IconButton(
                      tooltip: 'Invite',
                      onPressed: _invite,
                      icon: const Icon(Icons.person_add_alt_1),
                    )
                  : null,
            ),
          ),
          if (canManageMembers)
            Card(
              child: ListTile(
                leading: const Icon(Icons.link_outlined),
                title: const Text('Share trip'),
                subtitle: Text(
                  _shareToken == null
                      ? 'Create a viewer link for this trip'
                      : 'Share link is enabled',
                ),
                trailing: _shareToken == null
                    ? IconButton(
                        tooltip: 'Enable share link',
                        onPressed: _enableShareLink,
                        icon: const Icon(Icons.add_link),
                      )
                    : IconButton(
                        tooltip: 'Disable share link',
                        onPressed: _disableShareLink,
                        icon: const Icon(Icons.link_off),
                      ),
              ),
            ),
          if (canViewAudit)
            ListTile(
              leading: const Icon(Icons.history),
              title: Text(
                _t('Trip activity log', 'Nhật ký hoạt động chuyến đi'),
              ),
              trailing: const Icon(Icons.chevron_right),
              onTap: _showAuditLog,
            ),
          Text(
            _t('Members', 'Thành viên'),
            style: Theme.of(context).textTheme.titleLarge,
          ),
          ...members.map((member) {
            final m = member is Map ? member : {};
            return ListTile(
              leading: const Icon(Icons.person_outline),
              title: Text(
                '${m['display_name'] ?? m['displayName'] ?? m['email'] ?? 'Traveler'}',
              ),
              subtitle: Text('${m['role'] ?? ''}'),
              trailing: canManageMembers && m['userId'] is String
                  ? PopupMenuButton<String>(
                      tooltip: _t('Manage member', 'Quản lý thành viên'),
                      onSelected: (value) =>
                          _updateMember(m, m['userId'] as String, value),
                      itemBuilder: (context) => [
                        PopupMenuItem(
                          value: 'co_host',
                          child: Text(
                            _t('Make co-host', 'Đặt làm đồng chủ trì'),
                          ),
                        ),
                        PopupMenuItem(
                          value: 'contributor',
                          child: Text(
                            _t('Make contributor', 'Đặt làm cộng tác viên'),
                          ),
                        ),
                        PopupMenuItem(
                          value: 'viewer',
                          child: Text(_t('Make viewer', 'Đặt làm người xem')),
                        ),
                        PopupMenuItem(
                          value: 'removed',
                          child: Text(_t('Remove member', 'Xóa thành viên')),
                        ),
                      ],
                    )
                  : null,
            );
          }),
          const SizedBox(height: 12),
          Text(
            _t('Planning checklist', 'Danh sách chuẩn bị'),
            style: Theme.of(context).textTheme.titleLarge,
          ),
          ..._checklist.map((item) {
            final row = item is Map<String, dynamic>
                ? item
                : <String, dynamic>{};
            final complete =
                row['status'] == 'done' || row['completed'] == true;
            return CheckboxListTile(
              value: complete,
              title: Text(
                '${row['title'] ?? row['label'] ?? 'Checklist item'}',
              ),
              onChanged: (value) => _updateCheck(row, value ?? false),
            );
          }),
          const SizedBox(height: 12),
          Row(
            children: [
              Expanded(
                child: Text(
                  _t('Accommodation', 'Chỗ ở'),
                  style: Theme.of(context).textTheme.titleLarge,
                ),
              ),
              IconButton(
                tooltip: _t('Add accommodation', 'Thêm chỗ ở'),
                onPressed: () => _editStay(),
                icon: const Icon(Icons.add),
              ),
            ],
          ),
          ..._stays.map((item) {
            final stay = item is Map<String, dynamic>
                ? item
                : <String, dynamic>{};
            return Card(
              child: ListTile(
                title: Text('${stay['name'] ?? _t('Accommodation', 'Chỗ ở')}'),
                subtitle: Text('${stay['city'] ?? ''}'),
                trailing: IconButton(
                  tooltip: _t('Edit accommodation', 'Sửa chỗ ở'),
                  onPressed: () => _editStay(stay),
                  icon: const Icon(Icons.edit_outlined),
                ),
              ),
            );
          }),
        ],
      ),
    );
  }
}
