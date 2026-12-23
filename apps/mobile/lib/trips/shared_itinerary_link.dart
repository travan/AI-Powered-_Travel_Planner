final _shareTokenPattern = RegExp(r'^[A-Za-z0-9_-]{32,128}$');

/// Extracts a share capability from a raw token or supported public link.
/// The caller sends only the validated token to the configured API base URL.
String? extractPublicShareToken(String value) {
  final input = value.trim();
  if (_shareTokenPattern.hasMatch(input)) return input;
  final uri = Uri.tryParse(input);
  if (uri == null ||
      uri.hasQuery ||
      uri.hasFragment ||
      uri.userInfo.isNotEmpty) {
    return null;
  }

  final segments = uri.pathSegments;
  final nativeLink =
      uri.scheme == 'travelplanner' &&
      uri.host == 'shared' &&
      segments.length == 1;
  final relativeWebLink =
      uri.scheme.isEmpty &&
      uri.host.isEmpty &&
      segments.length == 2 &&
      segments.first == 'shared';
  final httpsWebLink =
      uri.scheme == 'https' &&
      uri.host.isNotEmpty &&
      segments.length == 2 &&
      segments.first == 'shared';
  if (!nativeLink && !relativeWebLink && !httpsWebLink) return null;

  final token = segments.last;
  return _shareTokenPattern.hasMatch(token) ? token : null;
}
