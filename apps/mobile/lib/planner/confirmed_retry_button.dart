import 'package:material_ui/material_ui.dart';

import '../app_language.dart';

/// Requires an explicit confirmation before retrying a planning job.
class ConfirmedRetryButton extends StatelessWidget {
  const ConfirmedRetryButton({
    super.key,
    required this.onRetry,
    this.busy = false,
  });

  final Future<void> Function() onRetry;
  final bool busy;

  @override
  Widget build(BuildContext context) => OutlinedButton(
    onPressed: busy ? null : () => _confirm(context),
    child: Text(
      busy
          ? AppLanguage.text(context, 'Retrying…', 'Đang thử lại…')
          : AppLanguage.text(context, 'Retry generation', 'Thử tạo lại'),
    ),
  );

  Future<void> _confirm(BuildContext context) async {
    final retry = await showDialog<bool>(
      context: context,
      builder: (dialogContext) => AlertDialog(
        title: Text(
          AppLanguage.text(
            context,
            'Retry itinerary generation?',
            'Thử tạo lại lịch trình?',
          ),
        ),
        content: Text(
          AppLanguage.text(
            context,
            'The server will retry this saved planning request.',
            'Máy chủ sẽ thử lại yêu cầu lập kế hoạch đã lưu này.',
          ),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(dialogContext, false),
            child: Text(AppLanguage.text(context, 'Cancel', 'Hủy')),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(dialogContext, true),
            child: Text(AppLanguage.text(context, 'Retry', 'Thử lại')),
          ),
        ],
      ),
    );
    if (retry == true) await onRetry();
  }
}
