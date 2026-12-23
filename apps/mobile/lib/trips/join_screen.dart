import 'package:material_ui/material_ui.dart';

import '../api_client.dart';

class JoinTripScreen extends StatefulWidget {
  const JoinTripScreen({super.key, required this.api, required this.onJoined});
  final ApiClient api;
  final VoidCallback onJoined;

  @override
  State<JoinTripScreen> createState() => _JoinTripScreenState();
}

class _JoinTripScreenState extends State<JoinTripScreen> {
  final _token = TextEditingController();
  bool _busy = false;
  String? _error;
  String _kind = 'invite';

  @override
  void dispose() {
    _token.dispose();
    super.dispose();
  }

  Future<void> _join() async {
    final token = _token.text.trim();
    if (token.length < 12) {
      setState(() => _error = 'Enter a valid invite or share code.');
      return;
    }
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await widget.api.post(
        _kind == 'invite'
            ? '/api/trips/join/invite'
            : '/api/trips/join/share-link',
        body: {'token': token},
        authenticated: true,
      );
      if (mounted) widget.onJoined();
    } catch (_) {
      if (mounted) {
        setState(
          () => _error =
              'This code is invalid, expired, or unavailable to your account.',
        );
      }
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) => Center(
    child: SingleChildScrollView(
      padding: const EdgeInsets.all(24),
      child: ConstrainedBox(
        constraints: const BoxConstraints(maxWidth: 480),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text(
              'Join a trip',
              style: Theme.of(context).textTheme.headlineMedium,
            ),
            const SizedBox(height: 8),
            const Text('Use the private code shared by a trip member.'),
            const SizedBox(height: 20),
            SegmentedButton<String>(
              segments: const [
                ButtonSegment(value: 'invite', label: Text('Invite code')),
                ButtonSegment(value: 'share', label: Text('Share code')),
              ],
              selected: {_kind},
              onSelectionChanged: (value) => setState(() {
                _kind = value.first;
                _error = null;
              }),
            ),
            const SizedBox(height: 16),
            TextField(
              controller: _token,
              autocorrect: false,
              enableSuggestions: false,
              decoration: const InputDecoration(
                labelText: 'Code',
                border: OutlineInputBorder(),
              ),
            ),
            if (_error != null)
              Padding(
                padding: const EdgeInsets.only(top: 12),
                child: Text(
                  _error!,
                  style: TextStyle(color: Theme.of(context).colorScheme.error),
                ),
              ),
            const SizedBox(height: 18),
            FilledButton(
              onPressed: _busy ? null : _join,
              child: _busy
                  ? const CircularProgressIndicator()
                  : const Text('Join trip'),
            ),
          ],
        ),
      ),
    ),
  );
}
