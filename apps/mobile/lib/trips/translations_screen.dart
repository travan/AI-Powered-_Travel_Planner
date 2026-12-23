import 'package:material_ui/material_ui.dart';

import '../app_language.dart';
import '../api_client.dart';

/// Requests server-managed itinerary translations for a source version.
class TranslationsScreen extends StatefulWidget {
  const TranslationsScreen({
    super.key,
    required this.sourceId,
    this.isTrip = false,
    required this.api,
  });
  final String sourceId;
  final bool isTrip;
  final ApiClient api;

  @override
  State<TranslationsScreen> createState() => _TranslationsScreenState();
}

class _TranslationsScreenState extends State<TranslationsScreen> {
  String _t(String en, String vi) => AppLanguage.text(context, en, vi);
  bool _loading = true;
  bool _submitting = false;
  String? _error;
  List<dynamic> _translations = [];
  String _locale = 'vi';
  final _version = TextEditingController();

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void dispose() {
    _version.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final data = await widget.api.get(
        '$_path/translations',
        authenticated: true,
      );
      final rows = data['translations'] ?? data['items'];
      if (!mounted) return;
      setState(() {
        _translations = rows is List ? rows : [];
        final sourceVersion = data['source_version'];
        if (sourceVersion is String &&
            RegExp(r'^[a-f0-9]{64}$').hasMatch(sourceVersion)) {
          _version.text = sourceVersion;
        }
        _loading = false;
      });
    } catch (_) {
      if (mounted) {
        setState(() {
          _error = _t(
            'Could not load translations.',
            'Không thể tải bản dịch.',
          );
          _loading = false;
        });
      }
    }
  }

  Future<void> _request() async {
    final version = _version.text.trim();
    if (!RegExp(r'^[a-f0-9]{64}$').hasMatch(version)) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text(
            'Enter the 64-character source version from the itinerary.',
          ),
        ),
      );
      return;
    }
    setState(() => _submitting = true);
    try {
      final result = await widget.api.post(
        '$_path/translations',
        authenticated: true,
        body: {'target_locale': _locale, 'source_version': version},
      );
      final jobId = result['job_id'];
      if (jobId is String) {
        if (mounted) {
          ScaffoldMessenger.of(context).showSnackBar(
            const SnackBar(content: Text('Translation request queued.')),
          );
        }
        await _waitForJob(jobId);
      } else {
        await _load();
      }
    } catch (_) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text(
              _t(
                'Could not request translation.',
                'Không thể yêu cầu bản dịch.',
              ),
            ),
          ),
        );
      }
    } finally {
      if (mounted) setState(() => _submitting = false);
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
          await _load();
          return;
        }
        if (status == 'failed') {
          if (mounted) {
            ScaffoldMessenger.of(context).showSnackBar(
              const SnackBar(
                content: Text('Translation failed. Please try again later.'),
              ),
            );
          }
          await _load();
          return;
        }
      } catch (_) {
        if (mounted) {
          ScaffoldMessenger.of(context).showSnackBar(
            const SnackBar(
              content: Text('Could not check translation status.'),
            ),
          );
        }
        return;
      }
    }
    if (mounted) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('Translation is still processing. Refresh later.'),
        ),
      );
    }
  }

  String get _path => widget.isTrip
      ? '/api/trips/${Uri.encodeComponent(widget.sourceId)}/planning'
      : '/api/itinerary/${Uri.encodeComponent(widget.sourceId)}';

  @override
  Widget build(BuildContext context) {
    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        Text('Translations', style: Theme.of(context).textTheme.headlineSmall),
        const SizedBox(height: 8),
        DropdownButtonFormField<String>(
          initialValue: _locale,
          decoration: const InputDecoration(labelText: 'Target language'),
          items: const [
            DropdownMenuItem(value: 'vi', child: Text('Vietnamese')),
            DropdownMenuItem(value: 'en', child: Text('English')),
          ],
          onChanged: (value) {
            if (value != null) setState(() => _locale = value);
          },
        ),
        TextField(
          controller: _version,
          readOnly: true,
          decoration: const InputDecoration(
            labelText: 'Source version (SHA-256)',
          ),
        ),
        const SizedBox(height: 8),
        FilledButton.icon(
          onPressed: _submitting ? null : _request,
          icon: _submitting
              ? const SizedBox(
                  width: 16,
                  height: 16,
                  child: CircularProgressIndicator(strokeWidth: 2),
                )
              : const Icon(Icons.translate),
          label: const Text('Request translation'),
        ),
        const SizedBox(height: 16),
        if (_loading) const Center(child: CircularProgressIndicator()),
        if (_error != null)
          Text(
            _error!,
            style: TextStyle(color: Theme.of(context).colorScheme.error),
          ),
        ..._translations.map((entry) {
          final row = entry is Map ? entry : const {};
          return Card(
            child: ListTile(
              title: Text(
                '${row['target_locale'] ?? row['locale'] ?? 'Translation'}',
              ),
              subtitle: Text('${row['status'] ?? row['state'] ?? 'Available'}'),
            ),
          );
        }),
        if (!_loading && _translations.isEmpty && _error == null)
          const Text('No translations are available yet.'),
      ],
    );
  }
}
