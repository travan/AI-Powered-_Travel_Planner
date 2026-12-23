import 'package:material_ui/material_ui.dart';

import '../api_client.dart';

/// Authenticated history and generation of itinerary revisions for one trip.
class RevisionsScreen extends StatefulWidget {
  const RevisionsScreen({super.key, required this.tripId, required this.api});
  final String tripId;
  final ApiClient api;

  @override
  State<RevisionsScreen> createState() => _RevisionsScreenState();
}

class _RevisionsScreenState extends State<RevisionsScreen> {
  bool loading = true;
  String? error;
  int version = 1;
  List<dynamic> revisions = [];
  List<Map<String, dynamic>> days = [];
  Set<String> lockedIds = {};
  String? targetId;

  @override
  void initState() {
    super.initState();
    load();
  }

  Future<void> load() async {
    setState(() {
      loading = true;
      error = null;
    });
    try {
      final results = await Future.wait([
        widget.api.get(
          '/api/trips/${widget.tripId}/itinerary-revisions',
          authenticated: true,
        ),
        widget.api.get(
          '/api/trips/${widget.tripId}/planning',
          authenticated: true,
        ),
      ]);
      if (!mounted) return;
      final payload = results[0];
      final plan = results[1];
      setState(() {
        final rows = payload['items'] ?? payload['revisions'];
        revisions = rows is List ? rows : [];
        final value = plan['version'] ?? plan['expected_version'];
        version = value is int && value > 0 ? value : 1;
        final planDays = plan['days'];
        days = planDays is List
            ? planDays
                  .whereType<Map>()
                  .map(Map<String, dynamic>.from)
                  .where((day) => day['id'] is String)
                  .toList()
            : [];
        if (!days.any((day) => day['id'] == targetId)) {
          targetId = days.isEmpty ? null : days.first['id'] as String;
        }
        final rawLocked = plan['locked_ids'];
        lockedIds = rawLocked is List
            ? rawLocked.whereType<String>().toSet()
            : <String>{};
        loading = false;
      });
    } catch (_) {
      if (mounted) {
        setState(() {
          error =
              'Could not load revision history. Check access and try again.';
          loading = false;
        });
      }
    }
  }

  Future<void> create() async {
    final instruction = TextEditingController();
    if (targetId == null) {
      _message('No editable itinerary days were found.');
      return;
    }
    final key = GlobalKey<FormState>();
    final accepted = await showDialog<bool>(
      context: context,
      builder: (context) => StatefulBuilder(
        builder: (context, refresh) => AlertDialog(
          title: const Text('Request itinerary change'),
          content: Form(
            key: key,
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                DropdownButtonFormField<String>(
                  initialValue: targetId,
                  items: days.map((day) {
                    final id = day['id'] as String;
                    return DropdownMenuItem(
                      value: id,
                      child: Text('Day ${day['day_number'] ?? ''}'),
                    );
                  }).toList(),
                  onChanged: (value) => refresh(() => targetId = value),
                  decoration: const InputDecoration(labelText: 'Day to revise'),
                ),
                TextFormField(
                  controller: instruction,
                  maxLength: 2000,
                  maxLines: 4,
                  decoration: const InputDecoration(labelText: 'Instructions'),
                  validator: (v) => v == null || v.trim().isEmpty
                      ? 'Describe the change'
                      : null,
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
                if (key.currentState!.validate()) {
                  Navigator.pop(context, true);
                }
              },
              child: const Text('Submit'),
            ),
          ],
        ),
      ),
    );
    if (accepted != true) return;
    try {
      final queued = await widget.api.post(
        '/api/trips/${widget.tripId}/itinerary-revisions',
        body: {
          'scope': 'day',
          'target_id': targetId,
          'instruction': instruction.text.trim(),
          'expected_version': version,
        },
        authenticated: true,
      );
      final jobId = queued['job_id'];
      if (jobId is String) {
        _message('Revision queued. Waiting for the preview…');
        await _waitForJob(jobId);
      } else {
        await load();
      }
    } catch (_) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(
            content: Text(
              'Could not submit the revision. Check access and try again.',
            ),
          ),
        );
      }
    }
  }

  Future<void> _waitForJob(String jobId) async {
    for (var attempt = 0; attempt < 60 && mounted; attempt++) {
      await Future<void>.delayed(const Duration(seconds: 2));
      if (!mounted) return;
      try {
        final job = await widget.api.get(
          '/api/itinerary/jobs/$jobId',
          authenticated: true,
        );
        final status = job['status'];
        if (status == 'complete') {
          await load();
          return;
        }
        if (status == 'failed') {
          _message(
            'Revision could not be generated. Review the request and retry.',
          );
          await load();
          return;
        }
      } catch (_) {
        _message(
          'Could not check revision status. Refresh the history to retry.',
        );
        return;
      }
    }
    if (mounted) {
      _message('Revision is still processing. Refresh history later.');
    }
  }

  void _message(String text) {
    if (mounted) {
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(text)));
    }
  }

  Future<void> apply(Map<String, dynamic> revision) async {
    final id = revision['id'];
    if (id is! String) return;
    try {
      await widget.api.post(
        '/api/trips/${widget.tripId}/itinerary-revisions/$id/apply',
        body: {'expected_version': version},
        authenticated: true,
      );
      await load();
    } catch (_) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(
            content: Text(
              'Could not apply this revision. The trip may have changed; refresh and retry.',
            ),
          ),
        );
      }
    }
  }

  Future<void> _setDayLock(String id, bool locked) async {
    final next = Set<String>.from(lockedIds);
    if (locked) {
      next.add(id);
    } else {
      next.remove(id);
    }
    try {
      await widget.api.patch(
        '/api/trips/${widget.tripId}/planning',
        body: {
          'expected_version': version,
          'locked_ids': next.toList(),
          'checklist_updates': <Map<String, String>>[],
        },
        authenticated: true,
      );
      await load();
    } catch (_) {
      _message('Could not update the day lock. Refresh the plan and retry.');
    }
  }

  @override
  Widget build(BuildContext context) {
    if (loading) return const Center(child: CircularProgressIndicator());
    return RefreshIndicator(
      onRefresh: load,
      child: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          Text(
            'Revision history',
            style: Theme.of(context).textTheme.headlineSmall,
          ),
          if (error != null) Text(error!),
          FilledButton.icon(
            onPressed: create,
            icon: const Icon(Icons.edit_note),
            label: const Text('Request change'),
          ),
          if (days.isNotEmpty) ...[
            const SizedBox(height: 16),
            Text(
              'Protect confirmed days',
              style: Theme.of(context).textTheme.titleMedium,
            ),
            ...days.map((day) {
              final id = day['id'] as String;
              return CheckboxListTile(
                value: lockedIds.contains(id),
                title: Text('Day ${day['day_number'] ?? ''}'),
                subtitle: const Text(
                  'Locked days are preserved from revisions.',
                ),
                onChanged: (value) => _setDayLock(id, value ?? false),
              );
            }),
          ],
          const SizedBox(height: 16),
          if (revisions.isEmpty)
            const ListTile(title: Text('No revisions yet')),
          ...revisions.whereType<Map>().map((row) {
            final item = Map<String, dynamic>.from(row);
            return Card(
              child: ListTile(
                title: Text('${item['scope'] ?? 'Revision'}'),
                subtitle: Text(
                  'Version ${item['base_version'] ?? '—'} · ${item['status'] ?? 'unknown'}',
                ),
                trailing: item['status'] == 'preview'
                    ? TextButton(
                        onPressed: () => apply(item),
                        child: const Text('Apply'),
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
