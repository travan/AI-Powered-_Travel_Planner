import 'package:material_ui/material_ui.dart';
import 'package:flutter/foundation.dart';
import 'package:image_picker/image_picker.dart';
import 'package:flutter/services.dart';

import '../app_language.dart';
import '../api_client.dart';

/// Manual OCR entry and review for bills attached to a trip.
/// The text is sent directly to the authenticated API and is not persisted locally.
class TripBillsScreen extends StatefulWidget {
  const TripBillsScreen({super.key, required this.tripId, required this.api});
  final String tripId;
  final ApiClient api;

  @override
  State<TripBillsScreen> createState() => _TripBillsScreenState();
}

class _TripBillsScreenState extends State<TripBillsScreen> {
  static const _ocrChannel = MethodChannel('travel_planner/bill_ocr');
  String _t(String en, String vi) => AppLanguage.text(context, en, vi);
  final _ocr = TextEditingController();
  final _merchant = TextEditingController();
  final _amount = TextEditingController();
  final _currency = TextEditingController(text: 'VND');
  final _imagePicker = ImagePicker();
  bool _busy = false;
  Map<String, dynamic>? _bill;
  String? _error;

  bool get _supportsDeviceOcr =>
      !kIsWeb &&
      (defaultTargetPlatform == TargetPlatform.android ||
          defaultTargetPlatform == TargetPlatform.iOS);

  String _statusLabel(Object? status) {
    switch (status) {
      case 'pending':
        return _t('Pending', 'Đang chờ');
      case 'processing':
        return _t('Processing', 'Đang xử lý');
      case 'analyzed':
        return _t('Analyzed', 'Đã phân tích');
      case 'failed':
        return _t('Failed', 'Thất bại');
      default:
        return status is String && status.isNotEmpty
            ? status
            : _t('Pending', 'Đang chờ');
    }
  }

  @override
  void dispose() {
    _ocr.dispose();
    _merchant.dispose();
    _amount.dispose();
    _currency.dispose();
    super.dispose();
  }

  Future<void> _create() async {
    final text = _ocr.text.trim();
    final value = double.tryParse(_amount.text.trim());
    if (text.length < 5 || text.length > 20000) {
      _show(
        _t(
          'Enter bill text between 5 and 20,000 characters.',
          'Nhập nội dung hóa đơn từ 5 đến 20.000 ký tự.',
        ),
      );
      return;
    }
    if (_amount.text.trim().isNotEmpty && (value == null || value <= 0)) {
      _show(_t('Amount must be greater than zero.', 'Số tiền phải lớn hơn 0.'));
      return;
    }
    final currency = _currency.text.trim().toUpperCase();
    if (!RegExp(r'^[A-Z]{3}$').hasMatch(currency)) {
      _show(
        _t(
          'Enter a three-letter currency code.',
          'Nhập mã tiền tệ gồm ba chữ cái.',
        ),
      );
      return;
    }
    await _run(() async {
      final result = await widget.api.post(
        '/api/trips/${widget.tripId}/bills',
        authenticated: true,
        body: {
          // Server CreateBillDto accepts `raw_text`; `raw_ocr_text` belongs to
          // a separate API schema and would be rejected by the server pipe.
          'raw_text': text,
          'place_name': _merchant.text.trim(),
          'total_amount': value,
          'currency': currency,
          'create_expense': true,
        },
      );
      if (!mounted) return;
      setState(() => _bill = result);
      _ocr.clear();
      _show(
        _t(
          'Bill submitted. Review extracted information before relying on it.',
          'Đã gửi hóa đơn. Hãy kiểm tra thông tin trích xuất trước khi sử dụng.',
        ),
      );
    });
  }

  Future<void> _recognizeBill(ImageSource source) async {
    if (!_supportsDeviceOcr || _busy) return;
    XFile? pickedImage;
    try {
      pickedImage = await _imagePicker.pickImage(
        source: source,
        requestFullMetadata: false,
        imageQuality: 90,
      );
      if (pickedImage == null || !mounted) return;
      setState(() {
        _busy = true;
        _error = null;
      });
      final text = (await _ocrChannel.invokeMethod<String>(
        'recognizeBillImage',
        {'imagePath': pickedImage.path},
      ))?.trim();
      if (!mounted) return;
      if (text == null || text.isEmpty) {
        _show(
          _t(
            'No text was recognized. Try another image or enter the text manually.',
            'Không nhận dạng được chữ. Hãy thử ảnh khác hoặc nhập thủ công.',
          ),
        );
      } else {
        _ocr.text = text.length > 20000 ? text.substring(0, 20000) : text;
        _show(
          _t(
            'Text recognized on this device. Review it before sending.',
            'Đã nhận dạng chữ trên thiết bị. Hãy kiểm tra trước khi gửi.',
          ),
        );
      }
    } catch (_) {
      if (mounted) {
        _show(
          _t(
            'On-device OCR is unavailable or still preparing. Enter the bill text manually, or try again after Google Play services is ready.',
            'OCR trên thiết bị chưa sẵn sàng. Hãy nhập nội dung hóa đơn thủ công hoặc thử lại khi Google Play services đã sẵn sàng.',
          ),
        );
      }
    } finally {
      if (pickedImage != null) {
        try {
          await _ocrChannel.invokeMethod<bool>('deleteBillImage', {
            'imagePath': pickedImage.path,
          });
        } catch (_) {
          // Native OCR also deletes the cache file after normal completion.
        }
      }
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _analyze() async {
    final id = _bill?['id'];
    if (id is! String) return;
    await _run(() async {
      final result = await widget.api.post(
        '/api/bills/$id/analyze',
        authenticated: true,
      );
      if (mounted) setState(() => _bill = result);
    });
  }

  Future<void> _save() async {
    final id = _bill?['id'];
    if (id is! String) return;
    final amount = double.tryParse(_amount.text.trim());
    if (amount == null || amount <= 0) {
      _show(
        _t('Enter an amount greater than zero.', 'Số tiền phải lớn hơn 0.'),
      );
      return;
    }
    final currency = _currency.text.trim().toUpperCase();
    if (!RegExp(r'^[A-Z]{3}$').hasMatch(currency)) {
      _show(
        _t(
          'Enter a three-letter currency code.',
          'Nhập mã tiền tệ gồm ba chữ cái.',
        ),
      );
      return;
    }
    await _run(() async {
      final result = await widget.api.patch(
        '/api/bills/$id',
        authenticated: true,
        body: {
          'merchant_name': _merchant.text.trim(),
          'total_amount': amount,
          'currency': currency,
          'raw_text': _ocr.text.trim(),
        },
      );
      if (mounted) setState(() => _bill = result);
    });
  }

  Future<void> _run(Future<void> Function() action) async {
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await action();
    } catch (_) {
      if (mounted) {
        setState(
          () => _error = _t(
            'Could not process this bill. Check your access and try again.',
            'Không thể xử lý hóa đơn. Kiểm tra quyền truy cập rồi thử lại.',
          ),
        );
      }
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  void _show(String message) =>
      ScaffoldMessenger.of(context)
          .showSnackBar(SnackBar(content: Text(message)));

  @override
  Widget build(BuildContext context) => ListView(
    padding: const EdgeInsets.all(16),
    children: [
      Text(
        _t('Bills and split', 'Hóa đơn và chia chi phí'),
        style: Theme.of(context).textTheme.headlineSmall,
      ),
      const SizedBox(height: 8),
      Text(
        _t(
          'Use on-device text recognition on Android and iOS, or enter text manually. Only recognized text is sent to the trip API; the image stays on your device.',
          'Dùng nhận dạng chữ trên thiết bị Android/iOS hoặc nhập thủ công. Chỉ nội dung nhận dạng được gửi đến API chuyến đi; ảnh vẫn trên thiết bị.',
        ),
      ),
      if (_supportsDeviceOcr) ...[
        Wrap(
          spacing: 8,
          children: [
            OutlinedButton.icon(
              onPressed: _busy
                  ? null
                  : () => _recognizeBill(ImageSource.camera),
              icon: const Icon(Icons.camera_alt_outlined),
              label: Text(_t('Take bill photo', 'Chụp ảnh hóa đơn')),
            ),
            OutlinedButton.icon(
              onPressed: _busy
                  ? null
                  : () => _recognizeBill(ImageSource.gallery),
              icon: const Icon(Icons.photo_library_outlined),
              label: Text(_t('Choose image', 'Chọn ảnh')),
            ),
          ],
        ),
      ] else
        Text(
          _t(
            'Device OCR is unavailable here. You can still enter bill text manually.',
            'Không hỗ trợ OCR trên thiết bị này. Bạn vẫn có thể nhập nội dung hóa đơn thủ công.',
          ),
        ),
      TextField(
        controller: _merchant,
        decoration: InputDecoration(
          labelText: _t('Merchant', 'Đơn vị bán hàng'),
        ),
      ),
      TextField(
        controller: _amount,
        keyboardType: const TextInputType.numberWithOptions(decimal: true),
        decoration: InputDecoration(labelText: _t('Total amount', 'Tổng tiền')),
      ),
      TextField(
        controller: _currency,
        textCapitalization: TextCapitalization.characters,
        maxLength: 3,
        decoration: InputDecoration(labelText: _t('Currency', 'Tiền tệ')),
      ),
      TextField(
        controller: _ocr,
        minLines: 4,
        maxLines: 8,
        maxLength: 20000,
        decoration: InputDecoration(
          labelText: _t(
            'Bill text (OCR/manual)',
            'Nội dung hóa đơn (OCR/nhập thủ công)',
          ),
          alignLabelWithHint: true,
        ),
      ),
      Align(
        alignment: Alignment.centerRight,
        child: TextButton.icon(
          onPressed: _ocr.clear,
          icon: const Icon(Icons.delete_outline),
          label: Text(_t('Clear bill text', 'Xóa nội dung hóa đơn')),
        ),
      ),
      FilledButton(
        onPressed: _busy ? null : _create,
        child: Text(_t('Create bill', 'Tạo hóa đơn')),
      ),
      if (_bill != null) ...[
        const Divider(height: 32),
        Text(
          '${_t('Bill', 'Hóa đơn')} ${_bill!['id'] ?? ''}',
          style: Theme.of(context).textTheme.titleMedium,
        ),
        Text(
          '${_t('Status', 'Trạng thái')}: ${_statusLabel(_bill!['status'])}',
        ),
        OutlinedButton(
          onPressed: _busy ? null : _analyze,
          child: Text(_t('Analyze bill', 'Phân tích hóa đơn')),
        ),
        OutlinedButton(
          onPressed: _busy ? null : _save,
          child: Text(_t('Save reviewed details', 'Lưu thông tin đã kiểm tra')),
        ),
      ],
      if (_busy)
        const Center(
          child: Padding(
            padding: EdgeInsets.all(12),
            child: CircularProgressIndicator(),
          ),
        ),
      if (_error != null)
        Text(
          _error!,
          style: TextStyle(color: Theme.of(context).colorScheme.error),
        ),
    ],
  );
}
