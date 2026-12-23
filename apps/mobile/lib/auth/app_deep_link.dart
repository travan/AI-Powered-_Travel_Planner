import '../trips/shared_itinerary_link.dart';

String? sharedTokenForRoute(String? route) {
  if (route == null) return null;
  return extractPublicShareToken(route);
}

String? recoveryTokenForRoute(String? route) {
  final uri = Uri.tryParse(route ?? '');
  if (uri == null) return null;
  final fragment = Uri.tryParse('https://local.invalid/?${uri.fragment}');
  final token =
      uri.queryParameters['recovery_token'] ??
      fragment?.queryParameters['recovery_token'];
  return token != null && RegExp(r'^[A-Fa-f0-9]{64}$').hasMatch(token)
      ? token
      : null;
}

bool isPasswordRecoveryRoute(String? route) {
  final uri = Uri.tryParse(route ?? '');
  if (uri == null) return false;
  return (uri.scheme == 'travelplanner' && uri.host == 'auth-reset') ||
      recoveryTokenForRoute(route) != null ||
      uri.queryParameters['type'] == 'recovery' ||
      Uri.tryParse('https://local.invalid/?${uri.fragment}')
              ?.queryParameters['type'] ==
          'recovery';
}

String initialAppRoute({String? browserRoute, String? platformRoute}) {
  final browserToken = sharedTokenForRoute(browserRoute);
  if (browserToken != null) return '/shared/$browserToken';
  if (isPasswordRecoveryRoute(browserRoute)) return '/password-reset';
  final platformToken = sharedTokenForRoute(platformRoute);
  if (platformToken != null) return '/shared/$platformToken';
  return isPasswordRecoveryRoute(platformRoute) ? '/password-reset' : '/';
}
