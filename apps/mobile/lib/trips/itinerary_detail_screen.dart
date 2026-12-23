import 'package:material_ui/material_ui.dart';
import 'package:url_launcher/url_launcher.dart';

import '../api_client.dart';
import '../app_language.dart';

/// Rich, read-only rendering of the itinerary payload returned by the API.
/// All displayed claims come from [data]; estimates are labelled as such.
class ItineraryDetailScreen extends StatelessWidget {
  const ItineraryDetailScreen({
    super.key,
    required this.data,
    this.feedbackSourceId,
    this.feedbackIsTrip = false,
    this.api,
  });

  final Map<String, dynamic> data;
  final String? feedbackSourceId;
  final bool feedbackIsTrip;
  final ApiClient? api;

  String _text(Object? value, [String fallback = '']) =>
      value is String && value.trim().isNotEmpty ? value.trim() : fallback;
  List<Map<String, dynamic>> _maps(Object? value) => value is List
      ? value.whereType<Map>().map((e) => Map<String, dynamic>.from(e)).toList()
      : const [];
  Map<String, dynamic> _map(Object? value) =>
      value is Map ? Map<String, dynamic>.from(value) : const {};
  String _money(Object? value, String currency) =>
      value is num ? '$currency ${value.toStringAsFixed(0)}' : '—';

  @override
  Widget build(BuildContext context) {
    String t(String en, String vi) => AppLanguage.text(context, en, vi);
    final days = _maps(data['days']);
    final overview = data['overview'];
    final title = overview is Map
        ? _text(
            overview['title'],
            _text(data['title'], t('Travel itinerary', 'Lịch trình du lịch')),
          )
        : _text(data['title'], t('Travel itinerary', 'Lịch trình du lịch'));
    final currency = _text(data['currency'], '');
    final budget = _map(data['budget_breakdown']);
    final weather = _maps(data['weather']);
    final seasonal = _map(data['seasonal_notes']);
    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        _section(context, title, [
          Text(
            '${data['num_days'] ?? days.length} days · ${data['num_travelers'] ?? '—'} travelers',
          ),
          if (overview is String && overview.trim().isNotEmpty) ...[
            const SizedBox(height: 10),
            Text(overview),
          ] else if (overview is Map &&
              _text(overview['description']).isNotEmpty) ...[
            const SizedBox(height: 10),
            Text(_text(overview['description'])),
          ],
          if (_text(data['destination']).isNotEmpty)
            Text(_text(data['destination'])),
        ]),
        if (weather.isNotEmpty)
          _section(context, t('Weather', 'Thời tiết'), [
            for (final forecast in weather)
              Text(
                [
                      forecast['city_slug'],
                      forecast['date'],
                      forecast['status'],
                      if (forecast['temperature_min'] is num &&
                          forecast['temperature_max'] is num)
                        '${forecast['temperature_min']}–${forecast['temperature_max']} °C',
                      forecast['symbol'],
                      forecast['source'],
                    ]
                    .where(
                      (value) => value != null && '$value'.trim().isNotEmpty,
                    )
                    .join(' · '),
              ),
            Text(
              t(
                'Weather details are informational; check a current forecast before travel.',
                'Thông tin thời tiết chỉ mang tính tham khảo; hãy kiểm tra dự báo mới trước chuyến đi.',
              ),
              style: TextStyle(fontSize: 12),
            ),
          ]),
        if (seasonal.isNotEmpty)
          _section(context, t('Seasonal notes', 'Ghi chú theo mùa'), [
            if (_text(seasonal['weather_note']).isNotEmpty)
              Text(_text(seasonal['weather_note'])),
            for (final note
                in (seasonal['highlights'] is List
                    ? seasonal['highlights'] as List
                    : const []))
              Text('• $note'),
          ]),
        if (_maps(data['transport_summary']).isNotEmpty)
          _section(context, t('Transport', 'Di chuyển'), [
            for (final row in _maps(data['transport_summary'])) _record(row),
          ]),
        for (var i = 0; i < days.length; i++)
          _section(
            context,
            _text(days[i]['title'], 'Day ${days[i]['day_number'] ?? i + 1}'),
            [
              if (_text(days[i]['date']).isNotEmpty)
                Text(_text(days[i]['date'])),
              if (_text(days[i]['summary']).isNotEmpty)
                Text(_text(days[i]['summary'])),
              for (final activity in _maps(
                days[i]['activities'] ?? days[i]['items'],
              ))
                _record(activity),
              if (days[i]['daily_budget'] is num)
                Text(
                  '${t('Estimated daily budget', 'Ngân sách ngày dự kiến')}: ${_money(days[i]['daily_budget'], currency)}',
                ),
            ],
          ),
        for (final key in ['hotels', 'restaurants'])
          if (_maps(data[key]).isNotEmpty)
            _section(
              context,
              key == 'hotels'
                  ? t('Accommodation', 'Lưu trú')
                  : t('Dining', 'Ăn uống'),
              [for (final place in _maps(data[key])) _record(place)],
            ),
        if (budget.isNotEmpty)
          _section(context, t('Budget estimate', 'Ước tính ngân sách'), [
            if (budget['complete'] == false)
              Text(
                t(
                  'Only priced items are included; this is not the full trip cost.',
                  'Chỉ các khoản có giá được tính; đây chưa phải tổng chi phí chuyến đi.',
                ),
              ),
            Text(
              t(
                'AI-generated prices are estimates and have not been independently verified.',
                'Giá do AI tạo chỉ là ước tính và chưa được xác minh độc lập.',
              ),
            ),
            for (final entry in budget.entries)
              if (entry.value is num)
                Text(
                  '${entry.key.replaceAll('_', ' ')}: ${_money(entry.value, _text(budget['currency'], currency))}',
                ),
            for (final item in _maps(budget['items']))
              Text(
                '${_text(item['label'], _text(item['category'], 'Item'))}: ${item['amount'] is num ? _money(item['amount'], _text(budget['currency'], currency)) : 'Not estimated'}${_text(item['assumption']).isEmpty ? '' : ' · ${item['assumption']}'}',
              ),
            for (final missing
                in budget['missing_items'] is List
                    ? budget['missing_items'] as List
                    : const [])
              Text('Not estimated: $missing'),
            if (budget['per_person'] is num)
              Text(
                '${t('Per person', 'Mỗi người')}: ${_money(budget['per_person'], _text(budget['currency'], currency))}',
              ),
            if (budget['per_day'] is num)
              Text(
                '${t('Per day', 'Mỗi ngày')}: ${_money(budget['per_day'], _text(budget['currency'], currency))}',
              ),
          ]),
        if (feedbackSourceId != null && api != null)
          _FeedbackPanel(
            sourceId: feedbackSourceId!,
            isTrip: feedbackIsTrip,
            api: api!,
          ),
      ],
    );
  }

  Widget _section(BuildContext context, String title, List<Widget> children) =>
      Card(
        margin: const EdgeInsets.only(bottom: 12),
        child: Padding(
          padding: const EdgeInsets.all(16),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(title, style: Theme.of(context).textTheme.titleLarge),
              const SizedBox(height: 8),
              ...children,
            ],
          ),
        ),
      );

  Widget _record(Map<String, dynamic> row) {
    final heading = _text(
      row['name'],
      _text(row['title'], _text(row['activity'], '')),
    );
    final description = _text(row['description'], _text(row['notes']));
    final price = _map(row['price']);
    final url = _safeUrl(row['booking_url'] ?? row['url']);
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 6),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          if (heading.isNotEmpty)
            Text(heading, style: const TextStyle(fontWeight: FontWeight.w600)),
          for (final key in [
            'time',
            'location',
            'address',
            'duration',
            'price',
            'estimated_cost',
          ])
            if (row[key] != null && '${row[key]}'.trim().isNotEmpty)
              Text('${key.replaceAll('_', ' ')}: ${row[key]}'),
          if (price['amount'] is num)
            Text(
              'Estimated price: ${_money(price['amount'], _text(price['currency']))}${_text(price['assumption']).isEmpty ? '' : ' · ${price['assumption']}'}',
            ),
          if (description.isNotEmpty) Text(description),
          if (url != null)
            TextButton.icon(
              onPressed: () =>
                  launchUrl(url, mode: LaunchMode.externalApplication),
              icon: const Icon(Icons.open_in_new),
              label: const Text('Open link'),
            ),
          for (final link in _maps(row['booking_links']))
            if (_safeUrl(link['url']) case final linkUri?)
              TextButton.icon(
                onPressed: () =>
                    launchUrl(linkUri, mode: LaunchMode.externalApplication),
                icon: const Icon(Icons.open_in_new),
                label: Text(_text(link['platform'], 'Booking option')),
              ),
        ],
      ),
    );
  }

  Uri? _safeUrl(Object? value) {
    final uri = Uri.tryParse(_text(value));
    return uri != null &&
            uri.scheme == 'https' &&
            uri.host.isNotEmpty &&
            uri.userInfo.isEmpty
        ? uri
        : null;
  }
}

class _FeedbackPanel extends StatefulWidget {
  const _FeedbackPanel({
    required this.sourceId,
    required this.isTrip,
    required this.api,
  });
  final String sourceId;
  final bool isTrip;
  final ApiClient api;

  @override
  State<_FeedbackPanel> createState() => _FeedbackPanelState();
}

class _FeedbackPanelState extends State<_FeedbackPanel> {
  final _note = TextEditingController();
  int _rating = 5;
  bool _busy = false;
  String? _message;

  @override
  void dispose() {
    _note.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    setState(() {
      _busy = true;
      _message = null;
    });
    final id = Uri.encodeComponent(widget.sourceId);
    final path = widget.isTrip
        ? '/api/trips/$id/learning-feedback'
        : '/api/itinerary/$id/feedback';
    try {
      await widget.api.post(
        path,
        authenticated: true,
        body: {
          'rating': _rating,
          if (_note.text.trim().isNotEmpty) 'note': _note.text.trim(),
        },
      );
      if (mounted) {
        setState(
          () => _message = AppLanguage.text(
            context,
            'Feedback received.',
            'Đã nhận phản hồi.',
          ),
        );
        _note.clear();
      }
    } catch (_) {
      if (mounted) {
        setState(
          () => _message = AppLanguage.text(
            context,
            'Could not send feedback. Please try again.',
            'Không thể gửi phản hồi. Hãy thử lại.',
          ),
        );
      }
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    String t(String en, String vi) => AppLanguage.text(context, en, vi);
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              t('Itinerary feedback', 'Phản hồi lịch trình'),
              style: Theme.of(context).textTheme.titleLarge,
            ),
            Text(
              t(
                'Your rating and note are sent to the team. Avoid personal or booking details.',
                'Đánh giá và ghi chú sẽ được gửi đến nhóm. Tránh nhập thông tin cá nhân hoặc đặt chỗ.',
              ),
            ),
            DropdownButtonFormField<int>(
              initialValue: _rating,
              decoration: InputDecoration(labelText: t('Rating', 'Đánh giá')),
              items: [1, 2, 3, 4, 5]
                  .map(
                    (value) => DropdownMenuItem(
                      value: value,
                      child: Text('$value / 5'),
                    ),
                  )
                  .toList(),
              onChanged: _busy
                  ? null
                  : (value) {
                      if (value != null) setState(() => _rating = value);
                    },
            ),
            TextField(
              controller: _note,
              maxLength: 2000,
              maxLines: 3,
              decoration: InputDecoration(
                labelText: t('Optional feedback', 'Phản hồi (không bắt buộc)'),
                hintText: t(
                  'What should improve next time?',
                  'Điều gì nên cải thiện lần sau?',
                ),
              ),
            ),
            FilledButton(
              onPressed: _busy ? null : _submit,
              child: Text(t('Send feedback', 'Gửi phản hồi')),
            ),
            if (_busy) const LinearProgressIndicator(),
            if (_message != null) Text(_message!),
          ],
        ),
      ),
    );
  }
}
