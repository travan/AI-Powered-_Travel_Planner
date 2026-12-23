import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:travel_planner_flutter/auth/auth_screen.dart';
import 'package:travel_planner_flutter/auth/auth_service.dart';
import 'package:travel_planner_flutter/auth/email_verification_screen.dart';

class _ConfirmationAuth extends AuthService {
  _ConfirmationAuth() : super((_, {body}) async => <String, dynamic>{});

  String? resentEmail;
  bool failResend = false;

  @override
  bool get supabaseEnabled => true;

  @override
  bool get supportsGoogleAuth => false;

  @override
  Future<void> signUp(String email, String password, String fullName) async {}

  @override
  Future<void> resendEmailConfirmation(String email) async {
    resentEmail = email;
    if (failResend) throw StateError('private provider detail');
  }
}

void main() {
  testWidgets('Supabase signup shows confirmation screen and clears password', (
    tester,
  ) async {
    final service = _ConfirmationAuth();
    await tester.pumpWidget(
      MaterialApp(
        home: AuthScreen(service: service, onAuthenticated: (_, __) {}),
      ),
    );

    await tester.tap(find.text('New here? Create an account'));
    await tester.pumpAndSettle();
    await tester.enterText(find.byType(TextFormField).at(0), 'Traveler');
    await tester.enterText(
      find.byType(TextFormField).at(1),
      ' Person@Example.com ',
    );
    await tester.enterText(
      find.byType(TextFormField).at(2),
      'example-secret-123',
    );
    await tester.tap(find.widgetWithText(FilledButton, 'Create account'));
    await tester.pumpAndSettle();

    expect(find.text('Check your inbox'), findsOneWidget);
    expect(find.text('person@example.com'), findsOneWidget);
    expect(find.text('example-secret-123'), findsNothing);
    await tester.tap(find.text('Resend confirmation email'));
    await tester.pumpAndSettle();
    expect(service.resentEmail, 'person@example.com');
    expect(
      find.textContaining('confirmation, an email has been sent'),
      findsOneWidget,
    );
    await tester.tap(find.text('Back to sign in'));
    await tester.pumpAndSettle();
    expect(find.text('Welcome back'), findsOneWidget);
  });

  testWidgets('resend failures show a generic message', (tester) async {
    final service = _ConfirmationAuth()..failResend = true;
    await tester.pumpWidget(
      MaterialApp(
        home: EmailVerificationScreen(
          email: 'person@example.com',
          service: service,
          onBackToSignIn: () {},
        ),
      ),
    );

    await tester.tap(find.text('Resend confirmation email'));
    await tester.pumpAndSettle();

    expect(
      find.text('Could not resend the email. Please try again later.'),
      findsOneWidget,
    );
    expect(find.text('private provider detail'), findsNothing);
  });
}
