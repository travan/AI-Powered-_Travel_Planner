import 'dart:convert';

import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:supabase_flutter/supabase_flutter.dart' as supa;

import '../api_client.dart';

typedef AuthPost = Future<Map<String, dynamic>> Function(
  String path, {
  Map<String, dynamic>? body,
});

/// Local email auth adapter with OS-backed session persistence.
class AuthService {
  AuthService(
    this._post, {
    FlutterSecureStorage? storage,
    this.supabaseEnabled = false,
    this.supabaseRequested = false,
  }) : _storage = storage ?? const FlutterSecureStorage();

  final AuthPost _post;
  final FlutterSecureStorage _storage;
  final bool supabaseEnabled;
  final bool supabaseRequested;
  bool get supportsGoogleAuth => supabaseEnabled;
  bool get googleLinked =>
      supabaseEnabled &&
      (supa.Supabase.instance.client.auth.currentUser?.identities?.any(
            (identity) => identity.provider == 'google',
          ) ??
          false);
  String? get configurationError => supabaseRequested && !supabaseEnabled
      ? 'Supabase sign-in is selected but its build configuration is missing.'
      : null;
  static const _sessionKey = 'travel_planner.auth.session';
  Map<String, dynamic>? _session;
  String? _accessToken;
  Map<String, dynamic>? _user;
  Future<String?>? _refreshInFlight;

  String? get accessToken => _accessToken;
  Map<String, dynamic>? get user => _user;
  bool get isSignedIn => _accessToken != null;

  Future<String?> ensureValidAccessToken() async {
    final pending = _refreshInFlight;
    if (pending != null) return pending;
    final refresh = _refreshIfNeeded();
    _refreshInFlight = refresh;
    try {
      return await refresh;
    } finally {
      _refreshInFlight = null;
    }
  }

  Future<String?> _refreshIfNeeded() async {
    if (supabaseEnabled) {
      final client = supa.Supabase.instance.client;
      final current = client.auth.currentSession;
      if (current == null) return null;
      final expires = current.expiresAt;
      final expiresAt = expires == null
          ? null
          : DateTime.fromMillisecondsSinceEpoch(expires * 1000);
      if (expiresAt == null ||
          expiresAt.isAfter(DateTime.now().add(const Duration(minutes: 1)))) {
        await _acceptSupabase(current, current.user);
        return _accessToken;
      }
      final response = await client.auth.refreshSession();
      await _acceptSupabase(response.session, response.user);
      return _accessToken;
    }

    final current = _session;
    final expires = current?['expires_at'];
    if (current != null &&
        expires is num &&
        expires > DateTime.now().millisecondsSinceEpoch / 1000 + 60 &&
        _accessToken != null) {
      return _accessToken;
    }
    final refreshToken = current?['refresh_token'];
    if (refreshToken is! String || refreshToken.isEmpty) return null;
    try {
      await _accept(
        await _post('/api/auth/refresh', body: {'refresh_token': refreshToken}),
      );
      return _accessToken;
    } on ApiException catch (error) {
      if (error.statusCode == 401) await signOut();
      rethrow;
    }
  }

  Future<void> signIn(String email, String password) async {
    if (supabaseEnabled) {
      final response = await supa.Supabase.instance.client.auth
          .signInWithPassword(
            email: email.trim().toLowerCase(),
            password: password,
          );
      await _acceptSupabase(response.session, response.user);
      return;
    }
    await _accept(
      await _post(
        '/api/auth/session',
        body: {'email': email.trim().toLowerCase(), 'password': password},
      ),
    );
  }

  Future<void> signUp(String email, String password, String fullName) async {
    if (supabaseEnabled) {
      final response = await supa.Supabase.instance.client.auth.signUp(
        email: email.trim().toLowerCase(),
        password: password,
        emailRedirectTo: 'travelplanner://auth-callback',
        data: {'full_name': fullName.trim()},
      );
      await _acceptSupabase(response.session, response.user);
      return;
    }
    await _accept(
      await _post(
        '/api/auth/register',
        body: {
          'email': email.trim().toLowerCase(),
          'password': password,
          'full_name': fullName.trim(),
        },
      ),
    );
  }

  Future<void> signInWithGoogle() async {
    if (!supabaseEnabled) throw StateError('Google sign-in is not configured.');
    final client = supa.Supabase.instance.client;
    final signedIn = client.auth.onAuthStateChange.firstWhere(
      (state) =>
          state.session != null &&
          state.event != supa.AuthChangeEvent.signedOut,
    );
    await client.auth.signInWithOAuth(
      supa.OAuthProvider.google,
      redirectTo: 'travelplanner://auth-callback',
    );
    final state = await signedIn.timeout(const Duration(minutes: 3));
    await _acceptSupabase(state.session, state.session?.user);
  }

  Future<bool> linkGoogleIdentity() async {
    if (!supabaseEnabled) {
      throw StateError('Google account linking is not configured.');
    }
    return supa.Supabase.instance.client.auth.linkIdentity(
      supa.OAuthProvider.google,
      redirectTo: 'travelplanner://auth-callback',
    );
  }

  Future<void> signOut() async {
    if (supabaseEnabled) await supa.Supabase.instance.client.auth.signOut();
    _accessToken = null;
    _user = null;
    _session = null;
    await _storage.delete(key: _sessionKey);
  }

  Future<bool> restore() async {
    if (supabaseEnabled) {
      final current = supa.Supabase.instance.client.auth.currentSession;
      if (current == null) return false;
      await _acceptSupabase(current, current.user);
      return true;
    }
    final serialized = await _storage.read(key: _sessionKey);
    if (serialized == null) return false;
    Map<String, dynamic> stored;
    try {
      final stored = jsonDecode(serialized);
      if (stored is! Map<String, dynamic>) throw const FormatException();
      _session = stored;
    } catch (_) {
      await _storage.delete(key: _sessionKey);
      return false;
    }
    stored = _session!;
    final token = stored['access_token'];
    final expires = stored['expires_at'];
    if (token is String &&
        token.isNotEmpty &&
        expires is num &&
        expires > DateTime.now().millisecondsSinceEpoch / 1000 + 30) {
      _accessToken = token;
      _user = stored['user'] is Map<String, dynamic>
          ? Map<String, dynamic>.from(stored['user'] as Map<String, dynamic>)
          : null;
      return true;
    }
    final refreshToken = stored['refresh_token'];
    if (refreshToken is String && refreshToken.isNotEmpty) {
      try {
        await _accept(
          await _post(
            '/api/auth/refresh',
            body: {'refresh_token': refreshToken},
          ),
        );
        return true;
      } on ApiException catch (error) {
        if (error.statusCode == 401) await signOut();
        rethrow;
      }
    }
    await signOut();
    return false;
  }

  Future<void> requestPasswordReset(String email) async {
    if (supabaseEnabled) {
      await supa.Supabase.instance.client.auth.resetPasswordForEmail(
        email.trim().toLowerCase(),
        redirectTo: 'travelplanner://auth-reset',
      );
      return;
    }
    await _post(
      '/api/auth/forgot-password',
      body: {'email': email.trim().toLowerCase()},
    );
  }

  Future<void> resendEmailConfirmation(String email) async {
    if (!supabaseEnabled) {
      throw StateError('Email confirmation is not configured.');
    }
    await supa.Supabase.instance.client.auth.resend(
      type: supa.OtpType.signup,
      email: email.trim().toLowerCase(),
      emailRedirectTo: 'travelplanner://auth-callback',
    );
  }

  Future<void> updatePassword(String password) async {
    if (!supabaseEnabled) {
      throw StateError(
        'Password reset callback is not configured for local auth.',
      );
    }
    await supa.Supabase.instance.client.auth.updateUser(
      supa.UserAttributes(password: password),
    );
  }

  Future<void> resetLocalPassword(String recoveryToken, String password) async {
    if (supabaseEnabled) {
      throw StateError('Local password recovery is unavailable.');
    }
    final token = recoveryToken.trim();
    if (token.length < 32 || token.length > 512) {
      throw const FormatException('Invalid recovery token.');
    }
    await _post(
      '/api/auth/reset-password',
      body: {'token': token, 'password': password},
    );
  }

  Future<void> _accept(Map<String, dynamic> payload) async {
    final session = payload['session'] is Map<String, dynamic>
        ? payload['session'] as Map<String, dynamic>
        : payload;
    final token = session['access_token'];
    if (token is! String || token.isEmpty) {
      throw const FormatException('Authentication response was incomplete.');
    }
    _accessToken = token;
    _session = Map<String, dynamic>.from(session);
    _user = session['user'] is Map<String, dynamic>
        ? Map<String, dynamic>.from(session['user'] as Map<String, dynamic>)
        : null;
    _session!['user'] = _user;
    await _storage.write(key: _sessionKey, value: jsonEncode(_session));
  }

  Future<void> _acceptSupabase(supa.Session? session, supa.User? user) async {
    // Supabase persists its session through SupabaseSecureStorage. Remove any
    // legacy duplicate written by AuthService and keep only the active token
    // and account summary in memory for API calls.
    try {
      await _storage.delete(key: _sessionKey);
    } catch (_) {
      // Supabase storage remains authoritative if legacy cleanup is unavailable.
    }
    _session = null;
    if (session == null) {
      _accessToken = null;
      _user = user == null
          ? null
          : {
              'id': user.id,
              'email': user.email,
              'user_metadata': user.userMetadata,
            };
      return;
    }
    _accessToken = session.accessToken;
    _user = user == null
        ? null
        : {
            'id': user.id,
            'email': user.email,
            'user_metadata': user.userMetadata,
          };
  }
}
