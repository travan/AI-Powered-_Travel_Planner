import 'dart:async';
import 'dart:convert';

import 'package:flutter/foundation.dart';
import 'package:http/http.dart' as http;

typedef AccessTokenRefresher = Future<String?> Function();

/// Small API boundary shared by Flutter features. Configure with
/// `--dart-define=API_BASE_URL=https://your-api.example` for device builds.
class ApiClient {
  ApiClient._();

  static final ApiClient instance = ApiClient._();
  static const _configuredBaseUrl = String.fromEnvironment('API_BASE_URL');
  static String get baseUrl => _configuredBaseUrl.isNotEmpty
      ? _configuredBaseUrl.replaceAll(RegExp(r'/$'), '')
      : (defaultTargetPlatform == TargetPlatform.android
            ? 'http://10.0.2.2:3001'
            : 'http://localhost:3001');

  String? _accessToken;
  void setAccessToken(String? value) => _accessToken = value;
  AccessTokenRefresher? _tokenRefresher;
  void setTokenRefresher(AccessTokenRefresher? value) =>
      _tokenRefresher = value;

  Future<void> _refreshAccessToken() async {
    final refresh = _tokenRefresher;
    if (refresh != null) _accessToken = await refresh();
  }

  Future<Map<String, dynamic>> get(String path, {bool authenticated = false}) =>
      _send('GET', path, authenticated: authenticated);
  Future<String> getText(String path, {bool authenticated = false}) =>
      _sendText(path, authenticated: authenticated);
  Future<Map<String, dynamic>> post(
    String path, {
    Map<String, dynamic>? body,
    bool authenticated = false,
    String? idempotencyKey,
  }) => _send(
    'POST',
    path,
    body: body,
    authenticated: authenticated,
    idempotencyKey: idempotencyKey,
  );
  Future<Map<String, dynamic>> patch(
    String path, {
    Map<String, dynamic>? body,
    bool authenticated = false,
  }) => _send('PATCH', path, body: body, authenticated: authenticated);
  Future<Map<String, dynamic>> delete(
    String path, {
    bool authenticated = false,
  }) => _send('DELETE', path, authenticated: authenticated);

  Future<Uri> _uri(String path) async {
    final uri = Uri.parse('$baseUrl$path');
    if (uri.userInfo.isNotEmpty || uri.hasFragment || uri.host.isEmpty) {
      throw const ApiException(0, 'Invalid API URL configuration.');
    }
    if (uri.scheme != 'https' && uri.scheme != 'http') {
      throw const ApiException(0, 'API URL must use HTTP or HTTPS.');
    }
    if (kReleaseMode && uri.scheme != 'https') {
      throw const ApiException(
        0,
        'Release builds require an HTTPS API_BASE_URL.',
      );
    }
    return uri;
  }

  Map<String, String> _headers({required bool authenticated}) {
    final headers = <String, String>{'accept': 'application/json'};
    if (authenticated && _accessToken != null) {
      headers['authorization'] = 'Bearer $_accessToken';
    }
    return headers;
  }

  Future<Map<String, dynamic>> _send(
    String method,
    String path, {
    Map<String, dynamic>? body,
    bool authenticated = false,
    String? idempotencyKey,
  }) async {
    if (idempotencyKey != null &&
        !RegExp(r'^[a-zA-Z0-9_-]{1,128}$').hasMatch(idempotencyKey)) {
      throw const ApiException(0, 'Invalid idempotency key.');
    }
    final uri = await _uri(path);
    if (authenticated) await _refreshAccessToken();
    if (authenticated && (_accessToken == null || _accessToken!.isEmpty)) {
      throw const ApiException(401, 'Sign in to continue.');
    }

    final client = http.Client();
    try {
      final request = http.Request(method, uri)
        ..followRedirects = false
        ..headers.addAll(_headers(authenticated: authenticated));
      if (idempotencyKey != null) {
        request.headers['idempotency-key'] = idempotencyKey;
      }
      if (body != null) {
        request.headers['content-type'] = 'application/json; charset=utf-8';
        request.body = jsonEncode(body);
      }
      final streamed = await client
          .send(request)
          .timeout(const Duration(seconds: 30));
      final response = await http.Response.fromStream(streamed)
          .timeout(const Duration(seconds: 30));
      if (response.statusCode < 200 || response.statusCode >= 300) {
        throw _responseException(response.statusCode, response.body);
      }
      dynamic decoded;
      try {
        decoded = response.body.isEmpty
            ? <String, dynamic>{}
            : jsonDecode(response.body);
      } on FormatException {
        decoded = <String, dynamic>{};
      }
      if (decoded is Map<String, dynamic>) return decoded;
      if (decoded is List) return <String, dynamic>{'items': decoded};
      throw const ApiException(
        502,
        'The server returned an unexpected response.',
      );
    } on http.ClientException {
      throw const ApiException(0, 'Network request failed. Please try again.');
    } on TimeoutException {
      throw const ApiException(0, 'The server took too long to respond.');
    } finally {
      client.close();
    }
  }

  Future<String> _sendText(String path, {bool authenticated = false}) async {
    final uri = await _uri(path);
    if (authenticated) await _refreshAccessToken();
    if (authenticated && (_accessToken == null || _accessToken!.isEmpty)) {
      throw const ApiException(401, 'Sign in to continue.');
    }

    final client = http.Client();
    try {
      final request = http.Request('GET', uri)
        ..followRedirects = false
        ..headers.addAll(_headers(authenticated: authenticated))
        ..headers['accept'] = 'application/x-ndjson';
      final streamed = await client
          .send(request)
          .timeout(const Duration(seconds: 30));
      final response = await http.Response.fromStream(streamed)
          .timeout(const Duration(seconds: 30));
      if (response.statusCode < 200 || response.statusCode >= 300) {
        throw _responseException(response.statusCode, response.body);
      }
      return response.body;
    } on http.ClientException {
      throw const ApiException(0, 'Network request failed. Please try again.');
    } on TimeoutException {
      throw const ApiException(0, 'The server took too long to respond.');
    } finally {
      client.close();
    }
  }

  ApiException _responseException(int statusCode, String text) {
    dynamic decoded;
    try {
      decoded = text.isEmpty ? null : jsonDecode(text);
    } on FormatException {
      decoded = null;
    }
    final message = decoded is Map ? decoded['message'] : null;
    return ApiException(
      statusCode,
      message is String ? message : 'Request failed ($statusCode).',
    );
  }
}

class ApiException implements Exception {
  const ApiException(this.statusCode, this.message);
  final int statusCode;
  final String message;
  @override
  String toString() => message;
}
