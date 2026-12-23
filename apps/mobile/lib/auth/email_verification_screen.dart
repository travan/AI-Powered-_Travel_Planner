import 'package:material_ui/material_ui.dart';

import '../app_language.dart';
import 'auth_service.dart';

class EmailVerificationScreen extends StatefulWidget {
  const EmailVerificationScreen({
    super.key,
    required this.email,
    required this.service,
    required this.onBackToSignIn,
  });

  final String email;
  final AuthService service;
  final VoidCallback onBackToSignIn;

  @override
  State<EmailVerificationScreen> createState() =>
      _EmailVerificationScreenState();
}

class _EmailVerificationScreenState extends State<EmailVerificationScreen> {
  bool _busy = false;
  String? _feedback;

  String t(String en, String vi) => AppLanguage.text(context, en, vi);

  Future<void> _resend() async {
    setState(() {
      _busy = true;
      _feedback = null;
    });
    try {
      await widget.service.resendEmailConfirmation(widget.email);
      if (mounted) {
        setState(
          () => _feedback = t(
            'If this account needs confirmation, an email has been sent.',
            'Nếu tài khoản cần xác nhận, email hướng dẫn đã được gửi.',
          ),
        );
      }
    } catch (_) {
      if (mounted) {
        setState(
          () => _feedback = t(
            'Could not resend the email. Please try again later.',
            'Không thể gửi lại email. Vui lòng thử lại sau.',
          ),
        );
      }
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: Text(t('Confirm your email', 'Xác nhận email'))),
    body: Center(
      child: SingleChildScrollView(
        padding: const EdgeInsets.all(24),
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 440),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              const Icon(Icons.mark_email_read_outlined, size: 52),
              const SizedBox(height: 20),
              Text(
                t('Check your inbox', 'Kiểm tra hộp thư'),
                style: Theme.of(context).textTheme.headlineMedium,
              ),
              const SizedBox(height: 12),
              Text(
                t(
                  'We sent a confirmation link to:',
                  'Chúng tôi đã gửi liên kết xác nhận đến:',
                ),
              ),
              const SizedBox(height: 6),
              SelectableText(
                widget.email,
                style: Theme.of(context).textTheme.titleMedium,
              ),
              const SizedBox(height: 12),
              Text(
                t(
                  'Open the email and follow its link to confirm your account. Check your spam folder if it does not arrive.',
                  'Mở email và làm theo liên kết để xác nhận tài khoản. Hãy kiểm tra thư rác nếu chưa thấy email.',
                ),
              ),
              if (_feedback != null) ...[
                const SizedBox(height: 16),
                Text(_feedback!, textAlign: TextAlign.center),
              ],
              const SizedBox(height: 24),
              FilledButton(
                onPressed: _busy ? null : _resend,
                child: _busy
                    ? const SizedBox.square(
                        dimension: 20,
                        child: CircularProgressIndicator(strokeWidth: 2),
                      )
                    : Text(
                        t(
                          'Resend confirmation email',
                          'Gửi lại email xác nhận',
                        ),
                      ),
              ),
              TextButton(
                onPressed: _busy ? null : widget.onBackToSignIn,
                child: Text(t('Back to sign in', 'Quay lại đăng nhập')),
              ),
            ],
          ),
        ),
      ),
    ),
  );
}
