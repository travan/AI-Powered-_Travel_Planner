import 'dart:async';
import 'dart:math' as math;

import 'package:app_links/app_links.dart';
import 'package:flutter_svg/flutter_svg.dart';
import 'package:material_ui/material_ui.dart';

import 'app_language.dart';
import 'api_client.dart';
import 'auth/auth_screen.dart';
import 'auth/app_deep_link.dart';
import 'auth/auth_service.dart';
import 'auth/password_reset_screen.dart';
import 'auth/supabase_secure_storage.dart';
import 'discovery/comparison_screen.dart';
import 'discovery/explore_screen.dart';
import 'notifications_screen.dart';
import 'planner/planner_screen.dart';
import 'planner/planning_budget_estimate.dart';
import 'planner/confirmed_retry_button.dart';
import 'trips/finance_screen.dart';
import 'trips/logistics_screen.dart';
import 'trips/join_screen.dart';
import 'trips/workspace_screen.dart';
import 'trips/bills_screen.dart';
import 'trips/revisions_screen.dart';
import 'trips/translations_screen.dart';
import 'trips/itinerary_share_screen.dart';
import 'trips/learning_settings_screen.dart';
import 'trips/itinerary_detail_screen.dart';
import 'trips/review_queue_screen.dart';
import 'trips/data_quality_screen.dart';
import 'trips/privacy_policy_screen.dart';

import 'package:supabase_flutter/supabase_flutter.dart';

const _authProvider = String.fromEnvironment(
  'AUTH_PROVIDER',
  defaultValue: 'local',
);
const _supabaseUrl = String.fromEnvironment('SUPABASE_URL');
const _supabaseAnonKey = String.fromEnvironment('SUPABASE_ANON_KEY');
bool _supabaseReady = false;
final _appNavigatorKey = GlobalKey<NavigatorState>();

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  await AppLanguage.restore();
  if (_authProvider == 'supabase' &&
      _supabaseUrl.isNotEmpty &&
      _supabaseAnonKey.isNotEmpty) {
    try {
      await Supabase.initialize(
        url: _supabaseUrl,
        publishableKey: _supabaseAnonKey,
        authOptions: FlutterAuthClientOptions(
          localStorage: SupabaseSecureStorage(),
        ),
      );
      _supabaseReady = true;
    } catch (_) {
      _supabaseReady = false;
    }
  }
  runApp(const TravelPlannerApp());
}

String _initialRoute() => initialAppRoute(
  browserRoute: Uri.base.toString(),
  platformRoute: WidgetsBinding.instance.platformDispatcher.defaultRouteName,
);

class TravelPlannerApp extends StatefulWidget {
  const TravelPlannerApp({super.key});

  @override
  State<TravelPlannerApp> createState() => _TravelPlannerAppState();
}

class _TravelPlannerAppState extends State<TravelPlannerApp> {
  StreamSubscription<Uri>? _appLinkChanges;

  @override
  void initState() {
    super.initState();
    _appLinkChanges = AppLinks().uriLinkStream.listen(_handleIncomingLink);
  }

  @override
  void dispose() {
    _appLinkChanges?.cancel();
    super.dispose();
  }

  void _handleIncomingLink(Uri uri) {
    final route = uri.toString();
    final startupRoute =
        WidgetsBinding.instance.platformDispatcher.defaultRouteName;
    final sharedToken = sharedTokenForRoute(route);
    if (sharedToken != null &&
        sharedToken == sharedTokenForRoute(startupRoute)) {
      return;
    }
    if (sharedToken == null && route == startupRoute) return;

    final navigator = _appNavigatorKey.currentState;
    if (sharedToken != null) {
      if (navigator != null) {
        navigator.pushNamed('/shared/$sharedToken');
      } else {
        WidgetsBinding.instance.addPostFrameCallback((_) {
          _appNavigatorKey.currentState?.pushNamed('/shared/$sharedToken');
        });
      }
      return;
    }

    if (isPasswordRecoveryRoute(route)) {
      final recoveryToken = recoveryTokenForRoute(route);
      void openReset() => _appNavigatorKey.currentState?.pushNamed(
        '/password-reset',
        arguments: recoveryToken,
      );
      if (navigator != null) {
        openReset();
      } else {
        WidgetsBinding.instance.addPostFrameCallback((_) => openReset());
      }
    }
  }

  @override
  Widget build(BuildContext context) => ValueListenableBuilder<Locale>(
    valueListenable: AppLanguage.locale,
    builder: (context, locale, _) => MaterialApp(
      navigatorKey: _appNavigatorKey,
      locale: locale,
      supportedLocales: const [Locale('en'), Locale('vi')],
      localizationsDelegates: GlobalMaterialLocalizations.delegates,
      title: 'Travel Planner',
      debugShowCheckedModeBanner: false,
      theme: ThemeData(
        colorScheme: ColorScheme.fromSeed(seedColor: const Color(0xff1769aa)),
        scaffoldBackgroundColor: const Color(0xfff5f8fb),
        useMaterial3: true,
      ),
      initialRoute: _initialRoute(),
      onGenerateRoute: (settings) {
        final token = sharedTokenForRoute(settings.name);
        if (token != null) {
          return MaterialPageRoute<void>(
            settings: settings,
            builder: (_) => Scaffold(
              appBar: AppBar(
                title: Text(
                  AppLanguage.text(
                    context,
                    'Shared itinerary',
                    'Lịch trình được chia sẻ',
                  ),
                ),
              ),
              body: ItineraryShareScreen(
                initialToken: token,
                api: ApiClient.instance,
              ),
            ),
          );
        }
        if (settings.name == '/password-reset') {
          return MaterialPageRoute<void>(
            settings: settings,
            builder: (_) => AppShell(
              initialTab: 13,
              recoveryToken: settings.arguments is String
                  ? settings.arguments as String
                  : recoveryTokenForRoute(Uri.base.toString()) ??
                        recoveryTokenForRoute(
                          WidgetsBinding
                              .instance
                              .platformDispatcher
                              .defaultRouteName,
                        ),
            ),
          );
        }
        return MaterialPageRoute<void>(
          settings: settings,
          builder: (_) => const AppShell(),
        );
      },
    ),
  );
}

class AppShell extends StatefulWidget {
  const AppShell({super.key, this.initialTab = 0, this.recoveryToken});
  final int initialTab;
  final String? recoveryToken;
  @override
  State<AppShell> createState() => _AppShellState();
}

class _AppShellState extends State<AppShell> {
  late int _tab;
  String? _userEmail;
  List<Map<String, dynamic>> _trips = [];
  String? _activeId;
  bool _activeQueued = false;
  bool _activeTrip = false;
  String? _translationSourceId;
  bool _translationIsTrip = false;
  List<String> _comparisonIds = [];
  Map<String, dynamic>? _pendingRequest;
  final _plannerKey = GlobalKey<PlannerScreenState>();
  StreamSubscription<AuthState>? _authChanges;
  late final AuthService _authService = AuthService(
    (path, {body}) => ApiClient.instance.post(path, body: body),
    supabaseEnabled: _supabaseReady,
    supabaseRequested: _authProvider == 'supabase',
  );

  @override
  void initState() {
    super.initState();
    _tab = widget.initialTab;
    ApiClient.instance.setTokenRefresher(_authService.ensureValidAccessToken);
    _restoreSession();
    if (_supabaseReady) {
      _authChanges = Supabase.instance.client.auth.onAuthStateChange.listen((
        state,
      ) {
        ApiClient.instance.setAccessToken(state.session?.accessToken);
        if (!mounted) return;
        final email = state.session?.user.email;
        setState(() {
          _userEmail = email;
          if (state.event == AuthChangeEvent.passwordRecovery) _tab = 13;
        });
      });
    }
  }

  @override
  void dispose() {
    _authChanges?.cancel();
    super.dispose();
  }

  Future<void> _restoreSession() async {
    try {
      if (await _authService.restore()) {
        final user = _authService.user;
        ApiClient.instance.setAccessToken(_authService.accessToken);
        if (mounted) {
          setState(() => _userEmail = user?['email'] as String?);
          unawaited(_loadTrips());
        }
      }
    } catch (_) {
      /* Keep the signed-out view; user can retry authentication. */
    }
  }

  void _signedIn(String token, Map<String, dynamic> user) {
    ApiClient.instance.setAccessToken(token);
    setState(() {
      _userEmail = user['email'] as String?;
      _tab = 0;
    });
    unawaited(_loadTrips());
    final pending = _pendingRequest;
    _pendingRequest = null;
    if (pending != null) unawaited(_generate(pending));
  }

  Future<void> _generate(Map<String, dynamic> request) async {
    if (_userEmail == null) {
      _pendingRequest = request;
      setState(() => _tab = 4);
      return;
    }
    final result = await ApiClient.instance.post(
      '/api/itinerary/generate',
      body: request,
      authenticated: true,
    );
    if (!mounted) return;
    final tripId = result['itinerary_id'] ?? result['job_id'];
    if (result['status'] == 'unsupported') {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(
            '${result['message'] ?? 'This destination is not supported yet.'}',
          ),
        ),
      );
    } else if (tripId is String) {
      setState(() {
        _activeId = tripId;
        _activeQueued = result['status'] == 'queued';
        _activeTrip = false;
        _tab = 6;
      });
    } else {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text(
            'The planner accepted the request, but returned no itinerary ID yet.',
          ),
        ),
      );
    }
  }

  void _openPlanningRequest(Map<String, dynamic> request) {
    final jobId = request['id'];
    if (jobId is! String || jobId.isEmpty) return;
    final status = request['status'];
    final itineraryId = request['itinerary_id'];
    final completedItineraryId =
        status == 'complete' && itineraryId is String && itineraryId.isNotEmpty
        ? itineraryId
        : null;
    setState(() {
      _activeId = completedItineraryId ?? jobId;
      _activeQueued = completedItineraryId == null;
      _activeTrip = false;
      _translationSourceId = completedItineraryId;
      _translationIsTrip = false;
      _tab = 6;
    });
  }

  void _retryStarted(String jobId) {
    if (!mounted) return;
    setState(() {
      _activeId = jobId;
      _activeQueued = true;
      _activeTrip = false;
      _translationSourceId = null;
      _translationIsTrip = false;
      _tab = 6;
    });
  }

  @override
  Widget build(BuildContext context) {
    final appBarTitle = _tab == 0
        ? 'Plan a trip'
        : _tab == 6
        ? 'Itinerary'
        : _tab == 7
        ? 'Compare trips'
        : _tab == 8
        ? 'Trip workspace'
        : _tab == 9
        ? 'Trip expenses'
        : _tab == 10
        ? 'Activities and transport'
        : _tab == 11
        ? 'Join a trip'
        : _tab == 12
        ? 'Notifications'
        : _tab == 13
        ? 'Reset password'
        : _tab == 14
        ? 'Itinerary revisions'
        : _tab == 15
        ? 'Bills and receipts'
        : _tab == 16
        ? 'Translations'
        : _tab == 17
        ? 'Share itinerary'
        : _tab == 18
        ? 'Travel guides'
        : _tab == 19
        ? 'Privacy and personalization'
        : _tab == 20
        ? 'Review submissions'
        : _tab == 21
        ? 'Data quality insights'
        : _tab == 22
        ? 'Privacy policy'
        : 'Travel Planner';
    final appBarTitleVi = switch (appBarTitle) {
      'Plan a trip' => 'Lập kế hoạch chuyến đi',
      'Itinerary' => 'Lịch trình',
      'Compare trips' => 'So sánh chuyến đi',
      'Trip workspace' => 'Không gian chuyến đi',
      'Trip expenses' => 'Chi phí chuyến đi',
      'Activities and transport' => 'Hoạt động và di chuyển',
      'Join a trip' => 'Tham gia chuyến đi',
      'Notifications' => 'Thông báo',
      'Reset password' => 'Đặt lại mật khẩu',
      'Itinerary revisions' => 'Phiên bản lịch trình',
      'Bills and receipts' => 'Hóa đơn và biên nhận',
      'Translations' => 'Bản dịch',
      'Share itinerary' => 'Chia sẻ lịch trình',
      'Travel guides' => 'Cẩm nang du lịch',
      'Privacy and personalization' => 'Quyền riêng tư và cá nhân hóa',
      'Review submissions' => 'Duyệt nội dung gửi lên',
      'Data quality insights' => 'Chất lượng dữ liệu',
      'Privacy policy' => 'Chính sách quyền riêng tư',
      _ => 'Travel Planner',
    };
    final pages = [
      PlannerScreen(
        key: _plannerKey,
        onGenerate: _generate,
        onOpenRequest: _openPlanningRequest,
        authenticated: _userEmail != null,
        active: _tab == 0,
      ),
      ExploreScreen(
        onCitySelected: (city) {
          final raw = city['name'];
          final name = raw is Map
              ? (raw['en'] as String? ?? city['slug'] as String? ?? '')
              : (raw as String? ?? city['slug'] as String? ?? '');
          setState(() => _tab = 0);
          WidgetsBinding.instance.addPostFrameCallback(
            (_) => _plannerKey.currentState?.prefillCity(name),
          );
        },
      ),
      _TripsScreen(
        title: 'Trips',
        trips: _trips,
        onRefresh: _loadTrips,
        onOpen: _openTrip,
      ),
      _TripsScreen(
        title: 'Saved trips',
        trips: _trips,
        onRefresh: _loadTrips,
        onOpen: _openTrip,
      ),
      _userEmail == null
          ? AuthScreen(service: _authService, onAuthenticated: _signedIn)
          : _ProfileScreen(
              key: ValueKey('profile-$_userEmail'),
              email: _userEmail!,
              active: _tab == 4,
              onSignOut: _signOut,
              onOpenLearning: () => setState(() => _tab = 19),
              onOpenPrivacy: () => setState(() => _tab = 22),
              showGoogleLink: _authService.supportsGoogleAuth,
              googleLinked: _authService.googleLinked,
              onLinkGoogle: _linkGoogle,
            ),
      const SizedBox.shrink(),
      _activeId == null
          ? Center(
              child: Text(
                AppLanguage.text(
                  context,
                  'Start a plan to see results.',
                  'Tạo kế hoạch để xem kết quả.',
                ),
              ),
            )
          : _PlanningResultScreen(
              id: _activeId!,
              queued: _activeQueued,
              isTrip: _activeTrip,
              key: ValueKey('$_activeId-$_activeTrip-$_activeQueued'),
              onDone: (itinerary) {
                final id = itinerary['id'];
                if (id is String) {
                  setState(() {
                    _translationSourceId = id;
                    _translationIsTrip = false;
                  });
                }
                if (mounted &&
                    !_trips.any((item) => item['id'] == itinerary['id'])) {
                  setState(() => _trips = [..._trips, itinerary]);
                }
              },
              onSaved: _loadTrips,
              onRetryStarted: _retryStarted,
            ),
      ItineraryComparisonScreen(itineraryIds: _comparisonIds),
      _activeId == null || !_activeTrip
          ? Center(
              child: Text(
                AppLanguage.text(
                  context,
                  'Open a saved trip to view its workspace.',
                  'Mở chuyến đi đã lưu để xem không gian chuyến đi.',
                ),
              ),
            )
          : WorkspaceScreen(
              key: ValueKey('workspace-$_activeId'),
              tripId: _activeId!,
              api: ApiClient.instance,
            ),
      _activeId == null || !_activeTrip
          ? Center(
              child: Text(
                AppLanguage.text(
                  context,
                  'Open a trip to view its expenses.',
                  'Mở chuyến đi để xem chi phí.',
                ),
              ),
            )
          : TripFinanceScreen(
              key: ValueKey('finance-$_activeId'),
              tripId: _activeId!,
              api: ApiClient.instance,
            ),
      _activeId == null || !_activeTrip
          ? Center(
              child: Text(
                AppLanguage.text(
                  context,
                  'Open a trip to view its activities.',
                  'Mở chuyến đi để xem hoạt động.',
                ),
              ),
            )
          : LogisticsScreen(
              key: ValueKey('logistics-$_activeId'),
              tripId: _activeId!,
              api: ApiClient.instance,
            ),
      JoinTripScreen(
        api: ApiClient.instance,
        onJoined: () {
          unawaited(_loadTrips());
          setState(() => _tab = 2);
        },
      ),
      NotificationsScreen(api: ApiClient.instance),
      PasswordResetScreen(
        service: _authService,
        onUpdated: _signedIn,
        initialRecoveryToken: widget.recoveryToken,
      ),
      _activeId == null || !_activeTrip
          ? Center(
              child: Text(
                AppLanguage.text(
                  context,
                  'Open a trip to review itinerary revisions.',
                  'Mở chuyến đi để xem các phiên bản lịch trình.',
                ),
              ),
            )
          : RevisionsScreen(
              key: ValueKey('revisions-$_activeId'),
              tripId: _activeId!,
              api: ApiClient.instance,
            ),
      _activeId == null || !_activeTrip
          ? Center(
              child: Text(
                AppLanguage.text(
                  context,
                  'Open a trip to manage bills.',
                  'Mở chuyến đi để quản lý hóa đơn.',
                ),
              ),
            )
          : TripBillsScreen(
              key: ValueKey('bills-$_activeId'),
              tripId: _activeId!,
              api: ApiClient.instance,
            ),
      _translationSourceId == null
          ? Center(
              child: Text(
                AppLanguage.text(
                  context,
                  'Open an itinerary to manage translations.',
                  'Mở lịch trình để quản lý bản dịch.',
                ),
              ),
            )
          : TranslationsScreen(
              key: ValueKey(
                'translations-$_translationSourceId-$_translationIsTrip',
              ),
              sourceId: _translationSourceId!,
              isTrip: _translationIsTrip,
              api: ApiClient.instance,
            ),
      ItineraryShareScreen(
        key: ValueKey('share-$_translationSourceId-$_activeTrip'),
        itineraryId: _activeTrip ? null : _translationSourceId,
        api: ApiClient.instance,
      ),
      _GuidesScreen(
        onOpenPlanner: () => setState(() => _tab = 0),
        onOpenSharedItinerary: () => setState(() {
          _translationSourceId = null;
          _activeTrip = false;
          _tab = 17;
        }),
      ),
      LearningSettingsScreen(
        key: const ValueKey('learning-settings'),
        api: ApiClient.instance,
        sourceId: _translationSourceId,
        isTrip: _translationIsTrip,
        showFeedback: false,
      ),
      _activeId == null || !_activeTrip
          ? Center(
              child: Text(
                AppLanguage.text(
                  context,
                  'Open a trip to review submissions.',
                  'Mở chuyến đi để duyệt nội dung gửi lên.',
                ),
              ),
            )
          : ReviewQueueScreen(
              key: ValueKey('review-$_activeId'),
              tripId: _activeId!,
              api: ApiClient.instance,
            ),
      _activeId == null || !_activeTrip
          ? Center(
              child: Text(
                AppLanguage.text(
                  context,
                  'Open a trip to view data quality.',
                  'Mở chuyến đi để xem chất lượng dữ liệu.',
                ),
              ),
            )
          : DataQualityScreen(
              key: ValueKey('quality-$_activeId'),
              tripId: _activeId!,
              api: ApiClient.instance,
            ),
      const PrivacyPolicyScreen(),
    ];
    return Scaffold(
      appBar: AppBar(
        leading: _tab >= 6
            ? IconButton(
                tooltip: AppLanguage.text(context, 'Back', 'Quay lại'),
                onPressed: () => setState(
                  () => _tab == 14 || _tab == 15
                      ? 8
                      : _tab == 16
                      ? 6
                      : _tab == 17
                      ? 6
                      : _tab == 20 || _tab == 21
                      ? 8
                      : _tab == 19
                      ? 4
                      : _tab >= 12
                      ? 0
                      : _tab == 11
                      ? 2
                      : _tab >= 9
                      ? 8
                      : _tab == 8
                      ? 6
                      : _tab == 7
                      ? 3
                      : _tab == 6
                      ? 0
                      : 0,
                ),
                icon: const Icon(Icons.arrow_back),
              )
            : null,
        title: Row(
          children: [
            SvgPicture.asset(
              'assets/brand/co-horizon-mark.svg',
              width: 30,
              height: 30,
              semanticsLabel: 'CoHorizon',
            ),
            const SizedBox(width: 8),
            Flexible(
              child: Text(
                AppLanguage.text(context, appBarTitle, appBarTitleVi),
                overflow: TextOverflow.ellipsis,
              ),
            ),
          ],
        ),
        actions: [
          if (_userEmail == null && _tab < 5)
            IconButton(
              tooltip: AppLanguage.text(
                context,
                'Privacy policy',
                'Chính sách quyền riêng tư',
              ),
              onPressed: () => setState(() => _tab = 22),
              icon: const Icon(Icons.policy_outlined),
            ),
          if (_tab == 3 && _trips.length >= 2)
            IconButton(
              tooltip: AppLanguage.text(
                context,
                'Compare saved trips',
                'So sánh chuyến đi đã lưu',
              ),
              onPressed: _compare,
              icon: const Icon(Icons.compare_arrows),
            ),
          if (_tab == 2)
            IconButton(
              tooltip: AppLanguage.text(
                context,
                'Join a trip',
                'Tham gia chuyến đi',
              ),
              onPressed: () => setState(() => _tab = 11),
              icon: const Icon(Icons.group_add_outlined),
            ),
          if (_userEmail != null && _tab < 5)
            IconButton(
              tooltip: AppLanguage.text(context, 'Notifications', 'Thông báo'),
              onPressed: () => setState(() => _tab = 12),
              icon: const Icon(Icons.notifications_outlined),
            ),
          if (_tab < 5)
            IconButton(
              tooltip: AppLanguage.text(
                context,
                'Travel guides',
                'Cẩm nang du lịch',
              ),
              onPressed: () => setState(() => _tab = 18),
              icon: const Icon(Icons.menu_book_outlined),
            ),
          if (_tab < 5)
            IconButton(
              tooltip: AppLanguage.text(
                context,
                'Open shared itinerary',
                'Mở lịch trình được chia sẻ',
              ),
              onPressed: () => setState(() => _tab = 17),
              icon: const Icon(Icons.link_outlined),
            ),
          if (_tab == 6 && _activeTrip)
            IconButton(
              tooltip: AppLanguage.text(
                context,
                'Trip workspace',
                'Không gian chuyến đi',
              ),
              onPressed: () => setState(() => _tab = 8),
              icon: const Icon(Icons.workspaces_outline),
            ),
          if (_tab == 6 && _translationSourceId != null)
            IconButton(
              tooltip: AppLanguage.text(context, 'Translations', 'Bản dịch'),
              onPressed: () => setState(() => _tab = 16),
              icon: const Icon(Icons.translate),
            ),
          if (_tab == 6 && !_activeTrip && _translationSourceId != null)
            IconButton(
              tooltip: AppLanguage.text(
                context,
                'Share itinerary',
                'Chia sẻ lịch trình',
              ),
              onPressed: () => setState(() => _tab = 17),
              icon: const Icon(Icons.share_outlined),
            ),
          if (_tab == 8) ...[
            IconButton(
              tooltip: AppLanguage.text(
                context,
                'Data quality insights',
                'Chất lượng dữ liệu',
              ),
              onPressed: () => setState(() => _tab = 21),
              icon: const Icon(Icons.insights_outlined),
            ),
            IconButton(
              tooltip: AppLanguage.text(
                context,
                'Review submissions',
                'Duyệt nội dung gửi lên',
              ),
              onPressed: () => setState(() => _tab = 20),
              icon: const Icon(Icons.fact_check_outlined),
            ),
            IconButton(
              tooltip: AppLanguage.text(context, 'Bills', 'Hóa đơn'),
              onPressed: () => setState(() => _tab = 15),
              icon: const Icon(Icons.receipt_long_outlined),
            ),
            IconButton(
              tooltip: AppLanguage.text(
                context,
                'Itinerary revisions',
                'Phiên bản lịch trình',
              ),
              onPressed: () => setState(() => _tab = 14),
              icon: const Icon(Icons.edit_note),
            ),
            IconButton(
              tooltip: AppLanguage.text(
                context,
                'Activities and transport',
                'Hoạt động và di chuyển',
              ),
              onPressed: () => setState(() => _tab = 10),
              icon: const Icon(Icons.directions_transit),
            ),
            IconButton(
              tooltip: AppLanguage.text(context, 'Expenses', 'Chi phí'),
              onPressed: () => setState(() => _tab = 9),
              icon: const Icon(Icons.account_balance_wallet_outlined),
            ),
          ],
          if (_tab < 5)
            IconButton(
              tooltip: AppLanguage.text(context, 'Profile', 'Hồ sơ'),
              onPressed: () => setState(() => _tab = 4),
              icon: const Icon(Icons.account_circle_outlined),
            ),
        ],
      ),
      body: IndexedStack(index: _tab, children: pages),
      bottomNavigationBar: _tab >= 5
          ? null
          : NavigationBar(
              selectedIndex: _tab,
              onDestinationSelected: (i) => setState(() => _tab = i),
              destinations: [
                NavigationDestination(
                  icon: Icon(Icons.explore_outlined),
                  label: AppLanguage.text(context, 'Plan', 'Lập kế hoạch'),
                ),
                NavigationDestination(
                  icon: Icon(Icons.travel_explore_outlined),
                  label: AppLanguage.text(context, 'Explore', 'Khám phá'),
                ),
                NavigationDestination(
                  icon: Icon(Icons.luggage_outlined),
                  label: AppLanguage.text(context, 'Trips', 'Chuyến đi'),
                ),
                NavigationDestination(
                  icon: Icon(Icons.bookmark_outline),
                  label: AppLanguage.text(context, 'Saved', 'Đã lưu'),
                ),
                NavigationDestination(
                  icon: Icon(Icons.person_outline),
                  label: AppLanguage.text(context, 'Profile', 'Hồ sơ'),
                ),
              ],
            ),
    );
  }

  Future<void> _loadTrips() async {
    if (_userEmail == null) return;
    try {
      final result = await ApiClient.instance.get(
        '/api/trips',
        authenticated: true,
      );
      final list = result['trips'] ?? result['data'] ?? result['items'];
      if (list is List && mounted) {
        setState(
          () => _trips = list.whereType<Map<String, dynamic>>().toList(),
        );
      }
    } catch (_) {
      /* Keep the last successful list visible. */
    }
  }

  void _openTrip(Map<String, dynamic> trip) {
    final id = trip['id'];
    if (id is! String) return;
    setState(() {
      _activeId = id;
      _activeQueued = false;
      // `/api/trips` returns trip summaries. A ready trip is still a trip and
      // must load through `/api/itinerary/trips/:id`, not the itinerary route.
      _activeTrip = true;
      _translationSourceId = id;
      _translationIsTrip = true;
      _tab = 6;
    });
  }

  Future<void> _compare() async {
    final available = _trips
        .where((item) => item['id'] is String)
        .toList(growable: false);
    if (available.length < 2) return;
    final selected = <String>{};
    final accepted = await showDialog<bool>(
      context: context,
      builder: (dialogContext) => StatefulBuilder(
        builder: (context, refresh) => AlertDialog(
          title: Text(
            AppLanguage.text(
              context,
              'Choose trips to compare',
              'Chọn chuyến đi để so sánh',
            ),
          ),
          content: SizedBox(
            width: 420,
            child: ListView(
              shrinkWrap: true,
              children: [
                Text(
                  AppLanguage.text(
                    context,
                    'Select 2 to 4 trips.',
                    'Chọn từ 2 đến 4 chuyến đi.',
                  ),
                ),
                ...available.map((trip) {
                  final id = trip['id'] as String;
                  final checked = selected.contains(id);
                  return CheckboxListTile(
                    value: checked,
                    title: Text('${trip['title'] ?? 'Trip'}'),
                    subtitle: Text(
                      '${AppLanguage.text(context, 'Status', 'Trạng thái')}: ${trip['status'] ?? 'saved'}',
                    ),
                    onChanged: (value) {
                      refresh(() {
                        if (value == true && selected.length < 4) {
                          selected.add(id);
                        } else {
                          selected.remove(id);
                        }
                      });
                    },
                  );
                }),
              ],
            ),
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(dialogContext, false),
              child: Text(AppLanguage.text(context, 'Cancel', 'Hủy')),
            ),
            FilledButton(
              onPressed: selected.length >= 2 && selected.length <= 4
                  ? () => Navigator.pop(dialogContext, true)
                  : null,
              child: Text(AppLanguage.text(context, 'Compare', 'So sánh')),
            ),
          ],
        ),
      ),
    );
    if (accepted != true) return;
    setState(() {
      _comparisonIds = selected.toList();
      _tab = 7;
    });
  }

  Future<void> _signOut() async {
    if (!_authService.supabaseEnabled) {
      try {
        await ApiClient.instance.post('/api/auth/logout', authenticated: true);
      } catch (_) {
        /* Local sign-out must work if the server is unavailable. */
      }
    }
    try {
      await _authService.signOut();
    } catch (_) {
      /* Clear in-memory credentials below even if secure storage is unavailable. */
    }
    ApiClient.instance.setAccessToken(null);
    if (mounted) {
      setState(() {
        _userEmail = null;
        _trips = [];
        _activeId = null;
        _activeQueued = false;
        _activeTrip = false;
        _translationSourceId = null;
        _translationIsTrip = false;
        _tab = 0;
      });
    }
  }

  Future<void> _linkGoogle() async {
    try {
      final started = await _authService.linkGoogleIdentity();
      if (!started && mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text(
              AppLanguage.text(
                context,
                'Could not open Google account linking.',
                'Không thể mở liên kết tài khoản Google.',
              ),
            ),
          ),
        );
      }
    } catch (_) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(
            content: Text(
              'Google account linking failed or is disabled in Supabase.',
            ),
          ),
        );
      }
    }
  }
}

class _ProfileScreen extends StatefulWidget {
  const _ProfileScreen({
    super.key,
    required this.email,
    required this.active,
    required this.onSignOut,
    required this.onOpenLearning,
    required this.onOpenPrivacy,
    required this.showGoogleLink,
    required this.googleLinked,
    required this.onLinkGoogle,
  });
  final String email;
  final bool active;
  final VoidCallback onSignOut;
  final VoidCallback onOpenLearning;
  final VoidCallback onOpenPrivacy;
  final bool showGoogleLink;
  final bool googleLinked;
  final VoidCallback onLinkGoogle;

  @override
  State<_ProfileScreen> createState() => _ProfileScreenState();
}

class _ProfileScreenState extends State<_ProfileScreen> {
  Map<String, dynamic>? _profile;
  List<dynamic>? _history;
  bool _loading = false;

  String _t(String english, String vietnamese) =>
      AppLanguage.text(context, english, vietnamese);

  @override
  void initState() {
    super.initState();
    if (widget.active) _loadProfile();
  }

  @override
  void didUpdateWidget(covariant _ProfileScreen oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (widget.active && !oldWidget.active) _loadProfile();
  }

  Future<void> _loadProfile() async {
    setState(() => _loading = true);
    try {
      final data = await ApiClient.instance.get(
        '/api/users/me',
        authenticated: true,
      );
      if (mounted) setState(() => _profile = data);
    } catch (_) {
      if (mounted) {
        _message(_t('Could not load your profile.', 'Không thể tải hồ sơ.'));
      }
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _loadHistory() async {
    try {
      final data = await ApiClient.instance.get(
        '/api/users/me/prompt-history?limit=20',
        authenticated: true,
      );
      if (mounted) {
        setState(
          () => _history = data['items'] is List ? data['items'] as List : [],
        );
      }
    } catch (_) {
      if (mounted) {
        _message(
          _t(
            'Could not load prompt history.',
            'Không thể tải lịch sử yêu cầu.',
          ),
        );
      }
    }
  }

  void _message(String value) {
    ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(value)));
  }

  @override
  Widget build(BuildContext context) => ListView(
    padding: const EdgeInsets.all(24),
    children: [
      const Icon(Icons.account_circle_outlined, size: 72),
      const SizedBox(height: 12),
      Text(
        '${_profile?['displayName'] ?? widget.email}',
        textAlign: TextAlign.center,
        style: Theme.of(context).textTheme.titleLarge,
      ),
      Text(
        '${_profile?['email'] ?? widget.email}',
        textAlign: TextAlign.center,
      ),
      ListTile(
        leading: const Icon(Icons.language),
        title: Text(_t('App language', 'Ngôn ngữ ứng dụng')),
        trailing: DropdownButton<String>(
          value: AppLanguage.locale.value.languageCode,
          items: const [
            DropdownMenuItem(value: 'en', child: Text('English')),
            DropdownMenuItem(value: 'vi', child: Text('Tiếng Việt')),
          ],
          onChanged: (value) {
            if (value != null) AppLanguage.set(value);
          },
        ),
      ),
      if (_loading) const LinearProgressIndicator(),
      if (_profile?['id'] is String)
        ListTile(
          title: Text(_t('Account ID', 'Mã tài khoản')),
          subtitle: Text('${_profile!['id']}'.substring(0, 8)),
        ),
      ListTile(
        leading: const Icon(Icons.privacy_tip_outlined),
        title: Text(
          _t('Privacy and personalization', 'Quyền riêng tư và cá nhân hóa'),
        ),
        subtitle: Text(
          _t(
            'Manage learning memory and consent',
            'Quản lý ghi nhớ lập kế hoạch và sự đồng ý',
          ),
        ),
        onTap: widget.onOpenLearning,
      ),
      ListTile(
        leading: const Icon(Icons.policy_outlined),
        title: Text(_t('Privacy policy', 'Chính sách quyền riêng tư')),
        onTap: widget.onOpenPrivacy,
      ),
      if (widget.showGoogleLink)
        ListTile(
          leading: const Icon(Icons.account_circle_outlined),
          title: Text(_t('Google account', 'Tài khoản Google')),
          subtitle: Text(
            widget.googleLinked
                ? _t('Google identity linked', 'Đã liên kết danh tính Google')
                : _t(
                    'Link a Google sign-in method',
                    'Liên kết phương thức đăng nhập Google',
                  ),
          ),
          trailing: widget.googleLinked
              ? const Icon(Icons.check_circle_outline)
              : TextButton(
                  onPressed: widget.onLinkGoogle,
                  child: Text(_t('Link', 'Liên kết')),
                ),
        ),
      const SizedBox(height: 12),
      OutlinedButton.icon(
        onPressed: _history == null ? _loadHistory : null,
        icon: const Icon(Icons.history),
        label: Text(
          _t(
            'Show recent planning prompts',
            'Hiện yêu cầu lập kế hoạch gần đây',
          ),
        ),
      ),
      if (_history != null) ...[
        Text(
          _t('Recent planning prompts', 'Yêu cầu lập kế hoạch gần đây'),
          style: Theme.of(context).textTheme.titleMedium,
        ),
        ..._history!.map((row) {
          final item = row is Map ? row : const {};
          return Card(
            child: ListTile(
              title: Text(
                '${item['promptText'] ?? _t('Planning request', 'Yêu cầu lập kế hoạch')}',
              ),
              subtitle: Text('${item['createdAt'] ?? ''}'),
            ),
          );
        }),
      ],
      const SizedBox(height: 20),
      OutlinedButton.icon(
        onPressed: widget.onSignOut,
        icon: const Icon(Icons.logout),
        label: Text(_t('Sign out', 'Đăng xuất')),
      ),
    ],
  );
}

class _GuidesScreen extends StatelessWidget {
  const _GuidesScreen({
    required this.onOpenPlanner,
    required this.onOpenSharedItinerary,
  });
  final VoidCallback onOpenPlanner;
  final VoidCallback onOpenSharedItinerary;

  @override
  Widget build(BuildContext context) => ListView(
    padding: const EdgeInsets.all(24),
    children: [
      Text(
        AppLanguage.text(context, 'Travel guides', 'Cẩm nang du lịch'),
        style: Theme.of(context).textTheme.headlineMedium,
      ),
      const SizedBox(height: 8),
      Text(
        AppLanguage.text(
          context,
          'Curated destination guides are coming soon.',
          'Cẩm nang điểm đến đang được chuẩn bị.',
        ),
      ),
      const SizedBox(height: 20),
      FilledButton.icon(
        onPressed: onOpenPlanner,
        icon: const Icon(Icons.add_location_alt_outlined),
        label: Text(
          AppLanguage.text(context, 'Plan a new trip', 'Lập chuyến đi mới'),
        ),
      ),
      const SizedBox(height: 12),
      OutlinedButton.icon(
        onPressed: onOpenSharedItinerary,
        icon: const Icon(Icons.link_outlined),
        label: Text(
          AppLanguage.text(
            context,
            'Open a public itinerary',
            'Mở lịch trình công khai',
          ),
        ),
      ),
    ],
  );
}

class _TripsScreen extends StatelessWidget {
  const _TripsScreen({
    required this.title,
    required this.trips,
    required this.onRefresh,
    required this.onOpen,
  });
  final String title;
  final List<Map<String, dynamic>> trips;
  final Future<void> Function() onRefresh;
  final ValueChanged<Map<String, dynamic>> onOpen;
  @override
  Widget build(BuildContext context) => RefreshIndicator(
    onRefresh: onRefresh,
    child: trips.isEmpty
        ? ListView(
            children: [
              const SizedBox(height: 130),
              const Icon(
                Icons.luggage_outlined,
                size: 54,
                color: Colors.blueGrey,
              ),
              const SizedBox(height: 16),
              Center(
                child: Text(
                  AppLanguage.text(
                    context,
                    '$title: no trips yet. Create a plan to get started.',
                    '${title == 'Saved trips' ? 'Chuyến đi đã lưu' : 'Chuyến đi'}: chưa có chuyến đi. Hãy tạo kế hoạch để bắt đầu.',
                  ),
                ),
              ),
            ],
          )
        : ListView(
            padding: const EdgeInsets.all(16),
            children: [
              Padding(
                padding: const EdgeInsets.only(bottom: 12),
                child: Text(
                  AppLanguage.text(
                    context,
                    title,
                    title == 'Saved trips' ? 'Chuyến đi đã lưu' : 'Chuyến đi',
                  ),
                  style: Theme.of(context).textTheme.headlineSmall,
                ),
              ),
              ...trips.map(
                (trip) => Card(
                  child: ListTile(
                    leading: const Icon(Icons.map_outlined),
                    title: Text('${trip['title'] ?? 'Trip'}'),
                    subtitle: Text(
                      '${AppLanguage.text(context, 'Status', 'Trạng thái')}: ${trip['status'] ?? 'saved'}',
                    ),
                    trailing: const Icon(Icons.chevron_right),
                    onTap: () => onOpen(trip),
                  ),
                ),
              ),
            ],
          ),
  );
}

class _PlanningResultScreen extends StatefulWidget {
  const _PlanningResultScreen({
    super.key,
    required this.id,
    required this.queued,
    required this.isTrip,
    required this.onDone,
    required this.onSaved,
    required this.onRetryStarted,
  });
  final String id;
  final bool queued;
  final bool isTrip;
  final ValueChanged<Map<String, dynamic>> onDone;
  final Future<void> Function() onSaved;
  final ValueChanged<String> onRetryStarted;
  @override
  State<_PlanningResultScreen> createState() => _PlanningResultScreenState();
}

class _PlanningResultScreenState extends State<_PlanningResultScreen> {
  Map<String, dynamic>? _itinerary;
  Map<String, dynamic>? _job;
  String? _itineraryId;
  bool _canSave = false;
  bool _saving = false;
  bool _saved = false;
  String? _error;
  bool _loading = true;
  bool _retrying = false;
  String? _retryKey;
  int _attempts = 0;
  Timer? _pollTimer;
  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void didUpdateWidget(covariant _PlanningResultScreen oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.id != widget.id ||
        oldWidget.queued != widget.queued ||
        oldWidget.isTrip != widget.isTrip) {
      _pollTimer?.cancel();
      _attempts = 0;
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted) {
          setState(() {
            _itinerary = null;
            _job = null;
            _error = null;
            _loading = true;
          });
        }
        if (mounted) _load();
      });
    }
  }

  @override
  void dispose() {
    _pollTimer?.cancel();
    super.dispose();
  }

  Future<void> _load() async {
    try {
      var id = widget.id;
      if (widget.queued) {
        final job = await ApiClient.instance.get(
          '/api/itinerary/jobs/$id',
          authenticated: true,
        );
        _job = job;
        final status = job['status'];
        if (status == 'failed') {
          throw ApiException(
            400,
            '${job['error_message'] ?? job['error_code'] ?? 'Itinerary generation failed.'}',
          );
        }
        if (status == 'queued' || status == 'processing') {
          if (_attempts >= 90) {
            throw const ApiException(
              408,
              'Still generating. You can return to Trips and check again later.',
            );
          }
          _attempts++;
          if (mounted) {
            setState(() => _loading = false);
            _pollTimer?.cancel();
            _pollTimer = Timer(const Duration(seconds: 2), _load);
          }
          return;
        }
        if (job['itinerary_id'] is String) id = job['itinerary_id'] as String;
      }
      final data = widget.isTrip
          ? await ApiClient.instance.get(
              '/api/itinerary/trips/$id',
              authenticated: true,
            )
          : await ApiClient.instance.get(
              '/api/itinerary/$id',
              authenticated: true,
            );
      final rows = data['itineraries'];
      final saved = data['itinerary'];
      final itinerary = widget.isTrip && saved is Map<String, dynamic>
          ? Map<String, dynamic>.from(saved)
          : rows is List &&
                rows.isNotEmpty &&
                rows.first is Map<String, dynamic>
          ? Map<String, dynamic>.from(rows.first as Map<String, dynamic>)
          : null;
      if (itinerary == null) {
        throw const ApiException(404, 'No itinerary data is available.');
      }
      if (!mounted) return;
      setState(() {
        _itinerary = itinerary;
        _job = null;
        _itineraryId = itinerary['id'] as String? ?? id;
        _canSave = !widget.isTrip && data['can_share'] == true;
        _loading = false;
      });
      widget.onDone({
        'id': widget.isTrip ? id : itinerary['id'] ?? id,
        'title': _title(itinerary),
        'status': 'ready',
        'data': itinerary,
      });
    } catch (error) {
      if (mounted) {
        setState(() {
          _error = AppLanguage.text(
            context,
            error is ApiException ? error.message : 'Could not load this itinerary. Check your access and try again.',
            error is ApiException ? error.message : 'Không thể tải lịch trình. Kiểm tra quyền truy cập rồi thử lại.',
          );
          _loading = false;
        });
      }
    }
  }

  bool get _canRetryJob {
    final job = _job;
    if (job == null || job['status'] != 'failed' || job['kind'] != 'generate') {
      return false;
    }
    return !const {
      'PLANNING_INVALID',
      'AI_QUOTA_EXHAUSTED',
    }.contains(job['error_code']);
  }

  String _newRetryKey() {
    final random = math.Random.secure();
    return List.generate(
      32,
      (_) => random.nextInt(16).toRadixString(16),
    ).join();
  }

  Future<void> _retryJob() async {
    if (!_canRetryJob || _retrying) return;
    setState(() {
      _retrying = true;
      _error = null;
    });
    try {
      final key = _retryKey ??= _newRetryKey();
      final result = await ApiClient.instance.post(
        '/api/itinerary/jobs/${Uri.encodeComponent(widget.id)}/retry',
        authenticated: true,
        idempotencyKey: key,
      );
      final nextId = result['job_id'];
      if (nextId is! String || nextId.isEmpty) {
        throw const ApiException(502, 'The server returned no retry job ID.');
      }
      _retryKey = null;
      widget.onRetryStarted(nextId);
      if (nextId == widget.id && mounted) {
        _pollTimer?.cancel();
        _attempts = 0;
        setState(() {
          _job = null;
          _loading = true;
          _error = null;
        });
        unawaited(_load());
      }
    } catch (error) {
      if (mounted) {
        setState(() {
          _retryKey ??= _newRetryKey();
          _error = AppLanguage.text(
            context,
            error is ApiException
                ? error.message
                : 'Could not retry this planning request.',
            error is ApiException
                ? error.message
                : 'Không thể thử lại yêu cầu lập kế hoạch này.',
          );
        });
      }
    } finally {
      if (mounted) setState(() => _retrying = false);
    }
  }

  String _title(Map<String, dynamic> data) {
    final overview = data['overview'];
    if (overview is Map && overview['title'] is String) {
      return overview['title'] as String;
    }
    if (data['title'] is String) return data['title'] as String;
    return 'Travel itinerary';
  }

  @override
  Widget build(BuildContext context) {
    if (_loading || (_itinerary == null && _error == null)) {
      return Center(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            const CircularProgressIndicator(),
            const SizedBox(height: 16),
            Text(
              AppLanguage.text(
                context,
                'Preparing your itinerary…',
                'Đang chuẩn bị lịch trình…',
              ),
            ),
          ],
        ),
      );
    }
    if (_error != null) {
      return Center(
        child: Padding(
          padding: const EdgeInsets.all(24),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              const Icon(Icons.error_outline, size: 44),
              const SizedBox(height: 12),
              Text(_error!, textAlign: TextAlign.center),
              if (_job?['error_code'] == 'PLANNING_BUDGET_UNSATISFIABLE' &&
                  _job?['error_params'] is Map)
                Padding(
                  padding: const EdgeInsets.only(top: 12),
                  child: PlanningBudgetEstimate(
                    params: Map<String, dynamic>.from(
                      _job!['error_params'] as Map,
                    ),
                  ),
                ),
              const SizedBox(height: 12),
              FilledButton(
                onPressed: () {
                  setState(() {
                    _error = null;
                    _loading = true;
                  });
                  _load();
                },
                child: Text(AppLanguage.text(context, 'Try again', 'Thử lại')),
              ),
              if (_canRetryJob) ...[
                const SizedBox(height: 8),
                ConfirmedRetryButton(busy: _retrying, onRetry: _retryJob),
              ],
            ],
          ),
        ),
      );
    }
    final data = _itinerary!;
    return Column(
      children: [
        if (_canSave)
          Align(
            alignment: Alignment.centerRight,
            child: Padding(
              padding: const EdgeInsets.fromLTRB(16, 8, 16, 0),
              child: FilledButton.tonalIcon(
                onPressed: _saving || _saved ? null : _save,
                icon: Icon(
                  _saved ? Icons.bookmark : Icons.bookmark_add_outlined,
                ),
                label: Text(
                  _saved
                      ? 'Saved'
                      : _saving
                      ? 'Saving…'
                      : 'Save trip',
                ),
              ),
            ),
          ),
        Expanded(
          child: ItineraryDetailScreen(
            data: data,
            feedbackSourceId: widget.isTrip ? widget.id : _itineraryId,
            feedbackIsTrip: widget.isTrip,
            api: ApiClient.instance,
          ),
        ),
      ],
    );
  }

  Future<void> _save() async {
    if (_itineraryId == null) return;
    setState(() => _saving = true);
    try {
      await ApiClient.instance.post(
        '/api/itinerary/$_itineraryId/save',
        authenticated: true,
      );
      if (mounted) {
        setState(() {
          _saved = true;
          _saving = false;
        });
      }
      await widget.onSaved();
    } catch (_) {
      if (mounted) {
        setState(() => _saving = false);
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text(
              AppLanguage.text(
                context,
                'Could not save this itinerary. Please try again.',
                'Không thể lưu lịch trình. Hãy thử lại.',
              ),
            ),
          ),
        );
      }
    }
  }
}
