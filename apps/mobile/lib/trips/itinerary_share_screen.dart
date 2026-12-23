import 'package:material_ui/material_ui.dart';

import '../api_client.dart';
import '../app_language.dart';
import 'shared_itinerary_link.dart';
import 'itinerary_detail_screen.dart';

/// Controls sharing for an owned itinerary and opens public links by token.
/// Share tokens remain in memory and are never written to local storage.
class ItineraryShareScreen extends StatefulWidget {
  const ItineraryShareScreen({
    super.key,
    this.itineraryId,
    this.initialToken,
    required this.api,
  });

  final String? itineraryId;
  final String? initialToken;
  final ApiClient api;

  @override
  State<ItineraryShareScreen> createState() => _ItineraryShareScreenState();
}

class _ItineraryShareScreenState extends State<ItineraryShareScreen> {
  final _token = TextEditingController();
  bool _busy = false;
  bool _isPublic = false;
  String? _shareToken;
  Map<String, dynamic>? _shared;
  String? _error;

  @override
  void initState() {
    super.initState();
    final token = widget.initialToken;
    if (token != null) {
      _token.text = token;
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted) _openShared(token);
      });
    }
  }

  @override
  void dispose() {
    _token.dispose();
    super.dispose();
  }

  Future<void> _setSharing(bool enabled) async {
    final id = widget.itineraryId;
    if (id == null) return;
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      final response = await widget.api.patch(
        '/api/itinerary/${Uri.encodeComponent(id)}/share',
        authenticated: true,
        body: {'is_public': enabled},
      );
      if (!mounted) return;
      final responseToken = response['share_token'];
      final token = responseToken is String
          ? extractPublicShareToken(responseToken)
          : null;
      setState(() {
        _isPublic = response['is_public'] == true;
        _shareToken = _isPublic ? token : null;
      });
    } catch (_) {
      if (mounted) {
        setState(
          () => _error = AppLanguage.text(
            context,
            'Could not update itinerary sharing. Check ownership and try again.',
            'Không thể cập nhật chia sẻ lịch trình. Kiểm tra quyền sở hữu rồi thử lại.',
          ),
        );
      }
    } finally {
      if (mounted) {
        setState(() => _busy = false);
      }
    }
  }

  Future<void> _openShared([String? suppliedToken]) async {
    final token = extractPublicShareToken(suppliedToken ?? _token.text);
    if (token == null) {
      setState(
        () => _error = AppLanguage.text(
          context,
          'Enter a valid public itinerary link or share token.',
          'Nhập liên kết lịch trình công khai hoặc mã chia sẻ hợp lệ.',
        ),
      );
      return;
    }
    setState(() {
      _busy = true;
      _error = null;
      _shared = null;
    });
    try {
      final result = await widget.api.get(
        '/api/itinerary/shared/${Uri.encodeComponent(token)}',
      );
      if (mounted) {
        setState(() => _shared = result);
      }
    } catch (_) {
      if (mounted) {
        setState(
          () => _error = AppLanguage.text(
            context,
            'This shared itinerary is unavailable. Check the link or ask the owner for a new one.',
            'Lịch trình chia sẻ không khả dụng. Kiểm tra liên kết hoặc xin chủ sở hữu liên kết mới.',
          ),
        );
      }
    } finally {
      if (mounted) {
        setState(() => _busy = false);
      }
    }
  }

  String _title(BuildContext context, Map<String, dynamic> itinerary) {
    final overview = itinerary['overview'];
    if (overview is Map && overview['title'] is String) {
      return overview['title'] as String;
    }
    return itinerary['title'] is String
        ? itinerary['title'] as String
        : AppLanguage.text(
            context,
            'Shared itinerary',
            'Lịch trình được chia sẻ',
          );
  }

  @override
  Widget build(BuildContext context) => ListView(
    padding: const EdgeInsets.all(16),
    children: [
      if (widget.itineraryId != null) ...[
        Text(
          AppLanguage.text(context, 'Share itinerary', 'Chia sẻ lịch trình'),
          style: Theme.of(context).textTheme.headlineSmall,
        ),
        SwitchListTile(
          title: Text(
            AppLanguage.text(context, 'Public link', 'Liên kết công khai'),
          ),
          subtitle: Text(
            AppLanguage.text(
              context,
              'Anyone with the token can view this itinerary.',
              'Bất kỳ ai có mã đều có thể xem lịch trình này.',
            ),
          ),
          value: _isPublic,
          onChanged: _busy ? null : _setSharing,
        ),
        if (_shareToken != null) ...[
          Text(
            AppLanguage.text(
              context,
              'Mobile share link',
              'Liên kết chia sẻ trên mobile',
            ),
          ),
          SelectableText('travelplanner://shared/$_shareToken'),
          Text(AppLanguage.text(context, 'Share token', 'Mã chia sẻ')),
          SelectableText(_shareToken!),
        ],
        const Divider(height: 32),
      ],
      Text(
        AppLanguage.text(
          context,
          'Open a public itinerary',
          'Mở lịch trình công khai',
        ),
        style: Theme.of(context).textTheme.titleLarge,
      ),
      TextField(
        controller: _token,
        maxLength: 128,
        autocorrect: false,
        enableSuggestions: false,
        decoration: InputDecoration(
          labelText: AppLanguage.text(
            context,
            'Share link or token',
            'Liên kết hoặc mã chia sẻ',
          ),
        ),
      ),
      FilledButton(
        onPressed: _busy ? null : _openShared,
        child: Text(
          AppLanguage.text(context, 'Open itinerary', 'Mở lịch trình'),
        ),
      ),
      if (_busy) const LinearProgressIndicator(),
      if (_error != null)
        Text(
          _error!,
          style: TextStyle(color: Theme.of(context).colorScheme.error),
        ),
      if (_shared != null) ...[
        const SizedBox(height: 16),
        Text(
          _title(context, _shared!),
          style: Theme.of(context).textTheme.headlineSmall,
        ),
        if (_shared!['itineraries'] is List)
          ...(_shared!['itineraries'] as List).whereType<Map>().map((row) {
            final data = Map<String, dynamic>.from(row);
            final days = data['days'];
            return Card(
              child: ListTile(
                title: Text(_title(context, data)),
                subtitle: Text(
                  AppLanguage.text(
                    context,
                    '${data['num_days'] ?? (days is List ? days.length : 0)} days',
                    '${data['num_days'] ?? (days is List ? days.length : 0)} ngày',
                  ),
                ),
                trailing: const Icon(Icons.open_in_new),
                onTap: () => Navigator.of(context).push(
                  MaterialPageRoute<void>(
                    builder: (_) => Scaffold(
                      appBar: AppBar(title: Text(_title(context, data))),
                      body: ItineraryDetailScreen(data: data),
                    ),
                  ),
                ),
              ),
            );
          }),
      ],
    ],
  );
}
