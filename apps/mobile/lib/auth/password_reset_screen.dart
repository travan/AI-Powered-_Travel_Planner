import 'package:material_ui/material_ui.dart';

import '../app_language.dart';
import 'auth_service.dart';

class PasswordResetScreen extends StatefulWidget {
  const PasswordResetScreen({
    super.key,
    required this.service,
    required this.onUpdated,
    this.initialRecoveryToken,
  });
  final AuthService service;
  final void Function(String token, Map<String, dynamic> user) onUpdated;
  final String? initialRecoveryToken;

  @override
  State<PasswordResetScreen> createState() => _PasswordResetScreenState();
}

class _PasswordResetScreenState extends State<PasswordResetScreen> {
  final _password = TextEditingController();
  final _confirmation = TextEditingController();
  final _recoveryToken = TextEditingController();
  bool _busy = false;
  bool _updated = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    final token = widget.initialRecoveryToken;
    if (token != null && RegExp(r'^[A-Fa-f0-9]{64}$').hasMatch(token)) {
      _recoveryToken.text = token;
    }
  }

  String _text(String english, String vietnamese) =>
      AppLanguage.text(context, english, vietnamese);

  @override
  void dispose() {
    _password.dispose();
    _confirmation.dispose();
    _recoveryToken.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    if (_password.text.length < 8) {
      setState(
        () => _error = _text(
          'Use at least 8 characters.',
          'Dùng ít nhất 8 ký tự.',
        ),
      );
      return;
    }
    if (_password.text != _confirmation.text) {
      setState(
        () => _error = _text('Passwords do not match.', 'Mật khẩu không khớp.'),
      );
      return;
    }
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      if (widget.service.supabaseEnabled) {
        await widget.service.updatePassword(_password.text);
      } else {
        await widget.service.resetLocalPassword(
          _recoveryToken.text,
          _password.text,
        );
      }
      if (!widget.service.supabaseEnabled) {
        if (mounted) setState(() => _updated = true);
        return;
      }
      final token = widget.service.accessToken;
      final user = widget.service.user;
      if (mounted && token != null && user != null) {
        widget.onUpdated(token, user);
      }
    } catch (_) {
      if (mounted) {
        setState(
          () => _error = _text(
            'Could not update the password. Request a new reset link and try again.',
            'Không thể cập nhật mật khẩu. Hãy yêu cầu liên kết đặt lại mới rồi thử lại.',
          ),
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
        constraints: const BoxConstraints(maxWidth: 440),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text(
              _text('Set a new password', 'Đặt mật khẩu mới'),
              style: Theme.of(context).textTheme.headlineMedium,
            ),
            const SizedBox(height: 16),
            if (!widget.service.supabaseEnabled) ...[
              Text(
                _text(
                  'Paste the recovery token from the reset link in your email.',
                  'Dán mã khôi phục từ liên kết đặt lại trong email.',
                ),
              ),
              const SizedBox(height: 12),
              TextField(
                controller: _recoveryToken,
                keyboardType: TextInputType.text,
                autocorrect: false,
                enableSuggestions: false,
                decoration: InputDecoration(
                  labelText: _text('Recovery token', 'Mã khôi phục'),
                ),
              ),
              const SizedBox(height: 12),
            ],
            TextField(
              controller: _password,
              obscureText: true,
              autofillHints: const [AutofillHints.newPassword],
              decoration: InputDecoration(
                labelText: _text('New password', 'Mật khẩu mới'),
              ),
            ),
            const SizedBox(height: 12),
            TextField(
              controller: _confirmation,
              obscureText: true,
              decoration: InputDecoration(
                labelText: _text('Confirm password', 'Xác nhận mật khẩu'),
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
            if (_updated)
              Padding(
                padding: const EdgeInsets.only(top: 12),
                child: Text(
                  _text(
                    'Password updated. Sign in with your new password.',
                    'Đã cập nhật mật khẩu. Hãy đăng nhập bằng mật khẩu mới.',
                  ),
                ),
              ),
            const SizedBox(height: 20),
            FilledButton(
              onPressed: _busy ? null : _submit,
              child: _busy
                  ? const CircularProgressIndicator()
                  : Text(_text('Update password', 'Cập nhật mật khẩu')),
            ),
          ],
        ),
      ),
    ),
  );
}
