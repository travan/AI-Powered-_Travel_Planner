import 'package:material_ui/material_ui.dart';

import '../app_language.dart';
import 'auth_service.dart';
import 'email_verification_screen.dart';

class AuthScreen extends StatefulWidget {
  const AuthScreen({
    super.key,
    required this.service,
    required this.onAuthenticated,
  });
  final AuthService service;
  final void Function(String accessToken, Map<String, dynamic> user)
  onAuthenticated;

  @override
  State<AuthScreen> createState() => _AuthScreenState();
}

class _AuthScreenState extends State<AuthScreen> {
  final _form = GlobalKey<FormState>();
  final _email = TextEditingController();
  final _password = TextEditingController();
  final _name = TextEditingController();
  bool _register = false;
  bool _busy = false;
  bool _obscure = true;
  String? _verificationEmail;
  String? _error;

  @override
  void dispose() {
    _email.dispose();
    _password.dispose();
    _name.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    if (!_form.currentState!.validate()) return;
    if (widget.service.configurationError != null) {
      setState(() => _error = widget.service.configurationError);
      return;
    }
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      if (_register) {
        await widget.service.signUp(_email.text, _password.text, _name.text);
      } else {
        await widget.service.signIn(_email.text, _password.text);
      }
      final user = widget.service.user ?? <String, dynamic>{};
      final token = widget.service.accessToken;
      if (mounted && token != null) widget.onAuthenticated(token, user);
      if (mounted &&
          token == null &&
          _register &&
          widget.service.supabaseEnabled) {
        _password.clear();
        setState(() => _verificationEmail = _email.text.trim().toLowerCase());
      }
    } catch (_) {
      // Keep server details and credentials out of UI and logs.
      if (mounted) {
        setState(
          () => _error = t(
            'Could not sign in. Check your details and try again.',
            'Không thể đăng nhập. Hãy kiểm tra thông tin và thử lại.',
          ),
        );
      }
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _signInWithGoogle() async {
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await widget.service.signInWithGoogle();
      final token = widget.service.accessToken;
      final user = widget.service.user;
      if (mounted && token != null && user != null) {
        widget.onAuthenticated(token, user);
      }
    } catch (_) {
      if (mounted) {
        setState(
          () => _error = t(
            'Google sign-in did not complete. Please try again.',
            'Đăng nhập Google chưa hoàn tất. Hãy thử lại.',
          ),
        );
      }
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _resetPassword() async {
    if (!RegExp(r'^[^\s@]+@[^\s@]+\.[^\s@]+$').hasMatch(_email.text.trim())) {
      setState(
        () => _error = t(
          'Enter your email address first.',
          'Trước tiên hãy nhập địa chỉ email.',
        ),
      );
      return;
    }
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await widget.service.requestPasswordReset(_email.text);
      if (mounted) {
        setState(
          () => _error = t(
            'If the account exists, reset instructions will be sent.',
            'Nếu tài khoản tồn tại, hướng dẫn đặt lại mật khẩu sẽ được gửi.',
          ),
        );
      }
    } catch (_) {
      if (mounted) {
        setState(
          () => _error = t(
            'Password reset is unavailable. Please try again later.',
            'Tạm thời không thể đặt lại mật khẩu. Hãy thử lại sau.',
          ),
        );
      }
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  String t(String en, String vi) => AppLanguage.text(context, en, vi);

  @override
  Widget build(BuildContext context) {
    if (_verificationEmail != null) {
      return EmailVerificationScreen(
        email: _verificationEmail!,
        service: widget.service,
        onBackToSignIn: () => setState(() {
          _verificationEmail = null;
          _register = false;
          _error = null;
        }),
      );
    }
    return Scaffold(
      appBar: AppBar(title: Text(t('Travel Planner', 'Lập kế hoạch du lịch'))),
      body: Center(
        child: SingleChildScrollView(
          padding: const EdgeInsets.all(24),
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 440),
            child: Form(
              key: _form,
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Text(
                    _register
                        ? t('Create account', 'Tạo tài khoản')
                        : t('Welcome back', 'Chào mừng trở lại'),
                    style: Theme.of(context).textTheme.headlineMedium,
                  ),
                  const SizedBox(height: 8),
                  Text(
                    t(
                      'Sign in to plan and save your trips.',
                      'Đăng nhập để lên kế hoạch và lưu chuyến đi.',
                    ),
                  ),
                  const SizedBox(height: 24),
                  if (_register)
                    TextFormField(
                      controller: _name,
                      textCapitalization: TextCapitalization.words,
                      decoration: InputDecoration(labelText: t('Name', 'Tên')),
                      validator: (v) => (v ?? '').trim().isEmpty
                          ? t('Enter your name', 'Nhập tên của bạn')
                          : null,
                    ),
                  if (_register) const SizedBox(height: 12),
                  TextFormField(
                    controller: _email,
                    keyboardType: TextInputType.emailAddress,
                    autofillHints: const [AutofillHints.email],
                    decoration: InputDecoration(labelText: t('Email', 'Email')),
                    validator: (v) =>
                        RegExp(r'^[^\s@]+@[^\s@]+\.[^\s@]+$')
                            .hasMatch((v ?? '').trim())
                        ? null
                        : t('Enter a valid email', 'Nhập email hợp lệ'),
                  ),
                  const SizedBox(height: 12),
                  TextFormField(
                    controller: _password,
                    obscureText: _obscure,
                    autofillHints: [
                      _register
                          ? AutofillHints.newPassword
                          : AutofillHints.password,
                    ],
                    decoration: InputDecoration(
                      labelText: t('Password', 'Mật khẩu'),
                      suffixIcon: IconButton(
                        onPressed: () => setState(() => _obscure = !_obscure),
                        icon: Icon(
                          _obscure ? Icons.visibility : Icons.visibility_off,
                        ),
                      ),
                    ),
                    validator: (v) => (v ?? '').length < 8
                        ? t('Use at least 8 characters', 'Dùng ít nhất 8 ký tự')
                        : null,
                  ),
                  if (!_register)
                    Align(
                      alignment: Alignment.centerRight,
                      child: TextButton(
                        onPressed: _busy ? null : _resetPassword,
                        child: Text(t('Forgot password?', 'Quên mật khẩu?')),
                      ),
                    ),
                  if (_error != null) ...[
                    const SizedBox(height: 12),
                    Text(
                      _error!,
                      style: TextStyle(
                        color: Theme.of(context).colorScheme.error,
                      ),
                    ),
                  ],
                  if (widget.service.supportsGoogleAuth) ...[
                    const SizedBox(height: 12),
                    OutlinedButton.icon(
                      onPressed: _busy ? null : _signInWithGoogle,
                      icon: const Icon(Icons.g_mobiledata, size: 28),
                      label: Text(
                        t('Continue with Google', 'Tiếp tục với Google'),
                      ),
                    ),
                  ],
                  const SizedBox(height: 20),
                  FilledButton(
                    onPressed: _busy ? null : _submit,
                    child: _busy
                        ? const SizedBox.square(
                            dimension: 20,
                            child: CircularProgressIndicator(strokeWidth: 2),
                          )
                        : Text(
                            _register
                                ? t('Create account', 'Tạo tài khoản')
                                : t('Sign in', 'Đăng nhập'),
                          ),
                  ),
                  TextButton(
                    onPressed: _busy
                        ? null
                        : () => setState(() {
                            _register = !_register;
                            _error = null;
                          }),
                    child: Text(
                      _register
                          ? t(
                              'Already have an account? Sign in',
                              'Đã có tài khoản? Đăng nhập',
                            )
                          : t(
                              'New here? Create an account',
                              'Chưa có tài khoản? Tạo tài khoản',
                            ),
                    ),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}
