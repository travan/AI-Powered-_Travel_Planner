import 'dart:convert';
import 'dart:typed_data';

import 'package:material_ui/material_ui.dart';
import 'package:flutter/services.dart' show Clipboard, ClipboardData;
import 'package:share_plus/share_plus.dart';

import '../app_language.dart';
import '../api_client.dart';

/// Account-scoped planner memory, training consent, and itinerary feedback.
/// Dataset export remains gated by account consent and a per-export warning.
class LearningSettingsScreen extends StatefulWidget {
  const LearningSettingsScreen({
    super.key,
    required this.api,
    this.sourceId,
    this.isTrip = false,
    this.showFeedback = true,
  });
  final ApiClient api;
  final String? sourceId;
  final bool isTrip;
  final bool showFeedback;

  @override
  State<LearningSettingsScreen> createState() => _LearningSettingsScreenState();
}

class _LearningSettingsScreenState extends State<LearningSettingsScreen> {
  String _t(String en, String vi) => AppLanguage.text(context, en, vi);
  bool _loading = true;
  bool _busy = false;
  bool _memory = true;
  bool _consent = false;
  String? _message;
  int _rating = 5;
  final _note = TextEditingController();
  final _sourceId = TextEditingController();

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void dispose() {
    _note.dispose();
    _sourceId.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _message = null;
    });
    try {
      final result = await widget.api.get(
        '/api/learning/settings',
        authenticated: true,
      );
      if (!mounted) return;
      setState(() {
        _memory = result['memory_enabled'] == true;
        _consent = result['training_consent'] == true;
        _loading = false;
      });
    } catch (_) {
      if (mounted) {
        setState(() {
          _loading = false;
          _message = _t(
            'Could not load personalization settings.',
            'Không thể tải cài đặt cá nhân hóa.',
          );
        });
      }
    }
  }

  Future<void> _update({bool? memory, bool? consent}) async {
    setState(() {
      _busy = true;
      _message = null;
    });
    try {
      final next = await widget.api.patch(
        '/api/learning/settings',
        authenticated: true,
        body: {
          if (memory != null) 'memory_enabled': memory,
          if (consent != null) 'training_consent': consent,
        },
      );
      if (mounted) {
        setState(() {
          _memory = next['memory_enabled'] == true;
          _consent = next['training_consent'] == true;
        });
      }
    } catch (_) {
      if (mounted) {
        setState(
          () => _message = _t(
            'Could not save this setting.',
            'Không thể lưu cài đặt này.',
          ),
        );
      }
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _sendFeedback() async {
    final id = widget.sourceId ?? _sourceId.text.trim();
    if (!RegExp(r'^[0-9a-fA-F-]{36}$').hasMatch(id)) {
      setState(
        () => _message = _t(
          'Enter a valid itinerary or trip UUID first.',
          'Trước tiên hãy nhập UUID lịch trình hoặc chuyến đi hợp lệ.',
        ),
      );
      return;
    }
    setState(() {
      _busy = true;
      _message = null;
    });
    try {
      final path = widget.isTrip
          ? '/api/trips/${Uri.encodeComponent(id)}/learning-feedback'
          : '/api/itinerary/${Uri.encodeComponent(id)}/feedback';
      await widget.api.post(
        path,
        authenticated: true,
        body: {
          'rating': _rating,
          if (_note.text.trim().isNotEmpty) 'note': _note.text.trim(),
        },
      );
      if (mounted) {
        setState(() {
          _message = _t('Feedback submitted.', 'Đã gửi phản hồi.');
          _note.clear();
        });
      }
    } catch (_) {
      if (mounted) {
        setState(
          () => _message = _t(
            'Could not submit feedback. Verify the itinerary ID and access.',
            'Không thể gửi phản hồi. Hãy kiểm tra mã lịch trình và quyền truy cập.',
          ),
        );
      }
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _exportDataset() async {
    if (!_consent || _busy) return;
    final choice = await showDialog<bool>(
      context: context,
      builder: (dialogContext) => AlertDialog(
        title: Text(_t('Export filtered dataset?', 'Xuất tập dữ liệu đã lọc?')),
        content: Text(
          _t(
            'The server returns account-scoped, filtered JSONL. Saving or sharing places a file in the destination you choose. Copying places the content on this device’s clipboard, which other apps may read.',
            'Máy chủ trả về JSONL đã lọc theo tài khoản. Lưu hoặc chia sẻ sẽ tạo tệp tại nơi bạn chọn. Sao chép sẽ đưa nội dung vào bộ nhớ tạm của thiết bị, nơi ứng dụng khác có thể đọc.',
          ),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(dialogContext),
            child: Text(_t('Cancel', 'Hủy')),
          ),
          TextButton(
            onPressed: () => Navigator.pop(dialogContext, false),
            child: Text(_t('Copy', 'Sao chép')),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(dialogContext, true),
            child: Text(_t('Save/share file', 'Lưu/chia sẻ tệp')),
          ),
        ],
      ),
    );
    if (choice == null) return;
    setState(() {
      _busy = true;
      _message = null;
    });
    try {
      final content = await widget.api.getText(
        '/api/learning/dataset',
        authenticated: true,
      );
      if (content.trim().isEmpty) {
        if (mounted) {
          setState(
            () => _message = _t(
              'No eligible samples yet. Rate a complete itinerary 4–5 stars first.',
              'Chưa có mẫu phù hợp. Hãy đánh giá lịch trình hoàn chỉnh từ 4–5 sao trước.',
            ),
          );
        }
        return;
      }
      if (!mounted) return;
      if (choice) {
        final box = context.findRenderObject() as RenderBox?;
        await SharePlus.instance.share(
          ShareParams(
            files: [
              XFile.fromData(
                Uint8List.fromList(utf8.encode(content)),
                mimeType: 'application/x-ndjson',
                name: 'travel-planner-training-samples.jsonl',
              ),
            ],
            fileNameOverrides: const ['travel-planner-training-samples.jsonl'],
            title: _t(
              'Filtered planning dataset',
              'Tập dữ liệu lập kế hoạch đã lọc',
            ),
            subject: _t(
              'Travel Planner JSONL export',
              'Xuất JSONL Travel Planner',
            ),
            sharePositionOrigin: box == null
                ? null
                : box.localToGlobal(Offset.zero) & box.size,
          ),
        );
        if (mounted) {
          setState(
            () => _message = _t(
              'The system share sheet opened. Confirm the save destination to finish the export.',
              'Bảng chia sẻ của hệ thống đã mở. Xác nhận nơi lưu để hoàn tất xuất dữ liệu.',
            ),
          );
        }
      } else {
        await Clipboard.setData(ClipboardData(text: content));
        if (mounted) {
          final count = '\n'.allMatches(content).length;
          setState(
            () => _message = AppLanguage.locale.value.languageCode == 'vi'
                ? 'Đã sao chép $count mẫu JSONL đã lọc.'
                : 'Copied $count filtered JSONL samples.',
          );
        }
      }
    } catch (_) {
      if (mounted) {
        setState(
          () => _message = _t(
            'Could not export dataset. Check consent and try again.',
            'Không thể xuất dữ liệu. Kiểm tra sự đồng ý rồi thử lại.',
          ),
        );
      }
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    if (_loading) return const Center(child: CircularProgressIndicator());
    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        Text(
          _t('Privacy and personalization', 'Quyền riêng tư và cá nhân hóa'),
          style: Theme.of(context).textTheme.headlineSmall,
        ),
        const SizedBox(height: 12),
        SwitchListTile(
          title: Text(
            _t(
              'Use my private history for better suggestions',
              'Dùng lịch sử riêng tư để cải thiện gợi ý',
            ),
          ),
          subtitle: Text(
            _t(
              'Turning this off prevents past plans and feedback from informing your future planning context.',
              'Tắt tùy chọn này sẽ ngăn kế hoạch và phản hồi trước đây ảnh hưởng đến ngữ cảnh lập kế hoạch sau này.',
            ),
          ),
          value: _memory,
          onChanged: _busy ? null : (value) => _update(memory: value),
        ),
        SwitchListTile(
          title: Text(
            _t(
              'Allow filtered training samples',
              'Cho phép dùng mẫu đã lọc để chuẩn bị dữ liệu huấn luyện',
            ),
          ),
          subtitle: Text(
            _t(
              'This controls eligibility for filtered dataset preparation. It does not automatically send data for model training.',
              'Tùy chọn này quyết định mẫu có đủ điều kiện đưa vào tập dữ liệu đã lọc hay không. Dữ liệu không tự động được gửi đi huấn luyện mô hình.',
            ),
          ),
          value: _consent,
          onChanged: _busy ? null : (value) => _update(consent: value),
        ),
        Card(
          child: Padding(
            padding: EdgeInsets.all(12),
            child: Text(
              _t(
                'The server scopes learning data to your account and applies its filtering rules. Feedback notes may contain sensitive personal information; share only what is needed.',
                'Máy chủ giới hạn dữ liệu học tập theo tài khoản và áp dụng quy tắc lọc. Ghi chú phản hồi có thể chứa thông tin cá nhân nhạy cảm; chỉ chia sẻ nội dung cần thiết.',
              ),
            ),
          ),
        ),
        if (_consent)
          Align(
            alignment: Alignment.centerLeft,
            child: OutlinedButton.icon(
              onPressed: _busy ? null : _exportDataset,
              icon: const Icon(Icons.content_copy_outlined),
              label: Text(
                _t(
                  'Export filtered training samples',
                  'Xuất mẫu huấn luyện đã lọc',
                ),
              ),
            ),
          ),
        if (widget.showFeedback) ...[
          const Divider(height: 32),
          Text(
            _t('Rate a plan', 'Đánh giá kế hoạch'),
            style: Theme.of(context).textTheme.titleLarge,
          ),
          if (widget.sourceId == null || widget.sourceId!.isEmpty)
            TextField(
              controller: _sourceId,
              decoration: InputDecoration(
                labelText: _t('Itinerary ID', 'Mã lịch trình'),
                hintText: 'UUID',
              ),
            ),
          const SizedBox(height: 8),
          DropdownButtonFormField<int>(
            initialValue: _rating,
            decoration: InputDecoration(labelText: _t('Rating', 'Đánh giá')),
            items: [1, 2, 3, 4, 5]
                .map((v) => DropdownMenuItem(value: v, child: Text('$v / 5')))
                .toList(),
            onChanged: _busy
                ? null
                : (v) {
                    if (v != null) setState(() => _rating = v);
                  },
          ),
          TextField(
            controller: _note,
            maxLength: 2000,
            maxLines: 3,
            decoration: InputDecoration(
              labelText: _t(
                'Optional feedback note',
                'Ghi chú phản hồi (không bắt buộc)',
              ),
            ),
          ),
          Align(
            alignment: Alignment.centerLeft,
            child: FilledButton(
              onPressed: _busy ? null : _sendFeedback,
              child: Text(_t('Submit feedback', 'Gửi phản hồi')),
            ),
          ),
        ],
        if (_busy) const LinearProgressIndicator(),
        if (_message != null) Text(_message!),
      ],
    );
  }
}
