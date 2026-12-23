import 'package:material_ui/material_ui.dart';

import 'dart:async';

import '../api_client.dart';
import '../app_language.dart';
import 'currency_quote_service.dart';
import 'planner_draft_store.dart';
import 'recent_planning_requests.dart';

void _ignorePlanningRequest(Map<String, dynamic> _) {}

/// Collects a planner request and leaves API execution to the app boundary.
class PlannerScreen extends StatefulWidget {
  const PlannerScreen({
    super.key,
    required this.onGenerate,
    this.draftStore,
    this.searchGet,
    this.rememberCity,
    this.authenticated = false,
    this.active = true,
    this.onOpenRequest = _ignorePlanningRequest,
  });

  final Future<void> Function(Map<String, dynamic>) onGenerate;
  final PlannerDraftStore? draftStore;
  final Future<Map<String, dynamic>> Function(String path)? searchGet;
  final Future<Map<String, dynamic>> Function(String name)? rememberCity;
  final bool authenticated;
  final bool active;
  final ValueChanged<Map<String, dynamic>> onOpenRequest;

  @override
  PlannerScreenState createState() => PlannerScreenState();
}

class PlannerScreenState extends State<PlannerScreen> {
  String _translated(String english, String vietnamese) =>
      AppLanguage.locale.value.languageCode == 'vi' ? vietnamese : english;

  final _city = TextEditingController();
  final _days = TextEditingController(text: '5');
  final _budget = TextEditingController();
  final _travelers = TextEditingController(text: '2');
  final _origin = TextEditingController();
  final _childAges = TextEditingController();
  final _interests = TextEditingController();
  final _endpoint = TextEditingController();
  final _rooms = TextEditingController(text: '1');
  final _nightlyBudget = TextEditingController();
  final _stayRequirements = TextEditingController();
  final _bookedName = TextEditingController();
  final _bookingReference = TextEditingController();
  final _checkIn = TextEditingController();
  final _checkOut = TextEditingController();
  final _airportBuffer = TextEditingController(text: '60');
  final _mealBudget = TextEditingController();
  final _allergies = TextEditingController();
  final _cafe = TextEditingController();
  final _diningRequirements = TextEditingController();
  final _experienceRequirements = TextEditingController();
  final _startDate = TextEditingController();
  final _endDate = TextEditingController();
  final _flexibleMonth = TextEditingController();
  final _arrivalAt = TextEditingController();
  final _departureAt = TextEditingController();
  final _transportBookingReference = TextEditingController();
  final _cities = <String>[];
  final _citySlugs = <String, String>{};
  List<Map<String, dynamic>> _suggestions = [];
  int _citySearchRevision = 0;
  Timer? _searchTimer;
  bool _searching = false;
  bool _addingCity = false;
  String _style = 'mid_range';
  String _transport = 'suggest';
  String _pace = 'balanced';
  String _stayType = 'suggest';
  String _currency = 'USD';
  int _currencyMenuRevision = 0;
  final _currencyQuotes = CurrencyQuoteService();
  CurrencyQuote? _lastCurrencyQuote;
  String? _retryCurrency;
  bool _currencyBusy = false;
  String? _currencyError;
  String _dateMode = 'days';
  bool _returnToOrigin = true;
  bool _transportConfirmed = false;
  bool _independentOnly = false;
  String? _dateError;
  bool _busy = false;
  bool _restoringDraft = true;
  bool _applyingDraft = false;
  bool _editedDuringDraftRestore = false;
  Timer? _draftTimer;
  Future<void> _draftQueue = Future<void>.value();
  int _draftRevision = 0;
  String? _error;

  String get _localeCurrency =>
      AppLanguage.locale.value.languageCode == 'vi' ? 'VND' : 'USD';

  List<TextEditingController> get _moneyControllers => [
    _budget,
    _nightlyBudget,
    _mealBudget,
  ];

  @override
  void initState() {
    super.initState();
    _currency = _localeCurrency;
    AppLanguage.locale.addListener(_localeChanged);
    for (final controller in _draftControllers) {
      controller.addListener(_scheduleDraftSave);
    }
    unawaited(_restoreDraft());
  }

  List<TextEditingController> get _draftControllers => [
    _origin,
    _days,
    _budget,
    _travelers,
    _childAges,
    _interests,
    _endpoint,
    _rooms,
    _nightlyBudget,
    _stayRequirements,
    _bookedName,
    _checkIn,
    _checkOut,
    _airportBuffer,
    _mealBudget,
    _allergies,
    _cafe,
    _diningRequirements,
    _experienceRequirements,
    _startDate,
    _endDate,
    _flexibleMonth,
    _arrivalAt,
    _departureAt,
  ];

  Future<void> _restoreDraft() async {
    try {
      final fields = await (widget.draftStore ?? PlannerDraftStore()).read();
      if (!mounted || fields == null || _editedDuringDraftRestore) return;
      _applyingDraft = true;
      void text(String key, TextEditingController controller) {
        final value = fields[key];
        if (value is String) controller.text = value;
        if (value is num) controller.text = '$value';
      }

      text('origin', _origin);
      text('days', _days);
      text('budget', _budget);
      text('travelers', _travelers);
      text('child_ages', _childAges);
      text('interests', _interests);
      text('endpoint', _endpoint);
      text('rooms', _rooms);
      text('nightly_budget', _nightlyBudget);
      text('stay_requirements', _stayRequirements);
      text('booked_name', _bookedName);
      text('check_in', _checkIn);
      text('check_out', _checkOut);
      text('airport_buffer', _airportBuffer);
      text('meal_budget', _mealBudget);
      text('allergies', _allergies);
      text('cafe', _cafe);
      text('dining_requirements', _diningRequirements);
      text('experience_requirements', _experienceRequirements);
      text('start_date', _startDate);
      text('end_date', _endDate);
      text('flexible_month', _flexibleMonth);
      text('arrival_at', _arrivalAt);
      text('departure_at', _departureAt);
      final cities = fields['cities'];
      if (cities is List) {
        for (final item in cities.whereType<Map>().take(20)) {
          final name = item['name'];
          final slug = item['slug'];
          if (name is String &&
              name.trim().isNotEmpty &&
              name.length <= 250 &&
              slug is String &&
              RegExp(r'^[a-zA-Z0-9_-]{1,128}$').hasMatch(slug) &&
              !_cities.any(
                (city) => city.toLowerCase() == name.toLowerCase(),
              )) {
            _cities.add(name);
            _citySlugs[name] = slug;
          }
        }
      }
      setState(() {
        final currency = fields['currency'];
        if (currency is String &&
            CurrencyQuoteService.supportedCurrencies.contains(currency)) {
          _currency = currency;
        }
        final dateMode = fields['date_mode'];
        if (dateMode == 'days' || dateMode == 'month' || dateMode == 'dates') {
          _dateMode = dateMode as String;
        }
        final style = fields['style'];
        if (style is String &&
            {
              'budget',
              'mid_range',
              'luxury',
              'family',
              'romantic',
            }.contains(style)) {
          _style = style;
        }
        final transport = fields['transport'];
        if (transport is String &&
            {
              'suggest',
              'flight',
              'train',
              'bus',
              'car',
              'motorbike',
              'ferry',
            }.contains(transport)) {
          _transport = transport;
        }
        final pace = fields['pace'];
        if (pace is String &&
            {'relaxed', 'balanced', 'packed'}.contains(pace)) {
          _pace = pace;
        }
        final stayType = fields['stay_type'];
        if (stayType is String &&
            {
              'suggest',
              'hotel',
              'hostel',
              'already_booked',
              'none',
            }.contains(stayType)) {
          _stayType = stayType;
        }
        _returnToOrigin =
            fields['return_to_origin'] as bool? ?? _returnToOrigin;
        _transportConfirmed =
            fields['transport_confirmed'] as bool? ?? _transportConfirmed;
        _independentOnly =
            fields['independent_only'] as bool? ?? _independentOnly;
      });
    } catch (_) {
      // A missing secure-storage backend must not prevent planner use.
    } finally {
      _applyingDraft = false;
      if (mounted) {
        setState(() => _restoringDraft = false);
        if (_editedDuringDraftRestore) _scheduleDraftSave();
      }
    }
  }

  void _scheduleDraftSave() {
    if (!mounted || _applyingDraft) return;
    _draftRevision++;
    if (_restoringDraft) {
      _editedDuringDraftRestore = true;
      return;
    }
    _draftTimer?.cancel();
    _draftTimer = Timer(
      const Duration(milliseconds: 500),
      () => unawaited(_saveDraft()),
    );
  }

  Future<void> _saveDraft() async {
    final fields = <String, dynamic>{
      'origin': _origin.text,
      'cities': _cities
          .map((name) => {'name': name, 'slug': _citySlugs[name]})
          .toList(),
      'days': _days.text,
      'budget': _budget.text,
      'travelers': _travelers.text,
      'child_ages': _childAges.text,
      'interests': _interests.text,
      'endpoint': _endpoint.text,
      'rooms': _rooms.text,
      'nightly_budget': _nightlyBudget.text,
      'stay_requirements': _stayRequirements.text,
      'booked_name': _bookedName.text,
      'check_in': _checkIn.text,
      'check_out': _checkOut.text,
      'airport_buffer': _airportBuffer.text,
      'meal_budget': _mealBudget.text,
      'allergies': _allergies.text,
      'cafe': _cafe.text,
      'dining_requirements': _diningRequirements.text,
      'experience_requirements': _experienceRequirements.text,
      'start_date': _startDate.text,
      'end_date': _endDate.text,
      'flexible_month': _flexibleMonth.text,
      'arrival_at': _arrivalAt.text,
      'departure_at': _departureAt.text,
      'currency': _currency,
      'date_mode': _dateMode,
      'style': _style,
      'transport': _transport,
      'pace': _pace,
      'stay_type': _stayType,
      'return_to_origin': _returnToOrigin,
      'transport_confirmed': _transportConfirmed,
      'independent_only': _independentOnly,
    };
    final store = widget.draftStore ?? PlannerDraftStore();
    final write = _draftQueue
        .catchError((_) {})
        .then((_) => store.save(fields));
    _draftQueue = write.catchError((_) {});
    try {
      await write;
    } catch (_) {
      // Draft persistence is best effort; planner remains usable.
    }
  }

  void _localeChanged() {
    final target = _localeCurrency;
    if (target != _currency && !_currencyBusy) {
      unawaited(_changeCurrency(target));
    }
  }

  Future<void> _changeCurrency(String target) async {
    if (!CurrencyQuoteService.supportedCurrencies.contains(target) ||
        target == _currency) {
      return;
    }
    if (_currencyBusy) return;
    final from = _currency;
    final controllers = _moneyControllers;
    final originalValues = controllers.map((item) => item.text).toList();
    List<double?> amounts;
    try {
      amounts = originalValues.map((value) {
        if (value.trim().isEmpty) return null;
        final amount = num.tryParse(value.trim());
        if (amount == null || !amount.isFinite || amount < 0) {
          throw const FormatException(
            'Enter valid non-negative amounts first.',
          );
        }
        return amount.toDouble();
      }).toList();
    } on FormatException {
      setState(() {
        _currencyMenuRevision++;
        _currencyError = _translated(
          'Enter valid non-negative amounts before changing currency.',
          'Nhập số tiền hợp lệ trước khi đổi tiền tệ.',
        );
        _retryCurrency = target;
      });
      return;
    }
    if (amounts.every((amount) => amount == null)) {
      setState(() {
        _currencyMenuRevision++;
        _currency = target;
        _lastCurrencyQuote = null;
        _currencyError = null;
        _retryCurrency = null;
      });
      _scheduleDraftSave();
      if (_localeCurrency != target) {
        unawaited(_changeCurrency(_localeCurrency));
      }
      return;
    }

    setState(() {
      _currencyMenuRevision++;
      _currencyBusy = true;
      _currencyError = null;
      _retryCurrency = target;
    });
    try {
      final quote = await _currencyQuotes.quote(from, target);
      final converted = amounts
          .map(
            (amount) => amount == null
                ? null
                : formatCurrencyAmount(
                    convertCurrencyAmount(amount, quote),
                    target,
                  ),
          )
          .toList();
      if (!mounted) return;
      if (_currency != from ||
          !_moneyControllers.asMap().entries.every(
            (entry) => entry.value.text == originalValues[entry.key],
          )) {
        setState(() {
          _currencyMenuRevision++;
          _currencyBusy = false;
          _currencyError = _translated(
            'The amounts changed before conversion finished. Review them and retry.',
            'Số tiền đã thay đổi trước khi đổi xong. Kiểm tra rồi thử lại.',
          );
        });
        return;
      }
      setState(() {
        _currencyMenuRevision++;
        for (var i = 0; i < controllers.length; i++) {
          final amount = converted[i];
          if (amount != null) controllers[i].text = amount;
        }
        _currency = target;
        _lastCurrencyQuote = quote;
        _currencyBusy = false;
        _currencyError = null;
        _retryCurrency = null;
      });
      _scheduleDraftSave();
      if (_localeCurrency != target) {
        unawaited(_changeCurrency(_localeCurrency));
      }
    } catch (_) {
      if (mounted) {
        setState(() {
          _currencyMenuRevision++;
          _currencyBusy = false;
          _currencyError = _translated(
            'Currency rates are unavailable. Original amounts were kept.',
            'Không lấy được tỷ giá. Số tiền ban đầu được giữ nguyên.',
          );
        });
      }
    }
  }

  void prefillCity(String name) {
    if (!mounted || name.trim().isEmpty) return;
    _city.text = name.trim();
    setState(() => _suggestions = []);
    _searchCities(name.trim());
  }

  @override
  void dispose() {
    AppLanguage.locale.removeListener(_localeChanged);
    _searchTimer?.cancel();
    if (_draftTimer?.isActive == true && !_restoringDraft) {
      _draftTimer?.cancel();
      unawaited(_saveDraft());
    } else {
      _draftTimer?.cancel();
    }
    for (final controller in _draftControllers) {
      controller.removeListener(_scheduleDraftSave);
    }
    _city.dispose();
    _days.dispose();
    _budget.dispose();
    _travelers.dispose();
    _origin.dispose();
    _childAges.dispose();
    _interests.dispose();
    _endpoint.dispose();
    _rooms.dispose();
    _nightlyBudget.dispose();
    _stayRequirements.dispose();
    _bookedName.dispose();
    _bookingReference.dispose();
    _checkIn.dispose();
    _checkOut.dispose();
    _airportBuffer.dispose();
    _mealBudget.dispose();
    _allergies.dispose();
    _cafe.dispose();
    _diningRequirements.dispose();
    _experienceRequirements.dispose();
    _startDate.dispose();
    _endDate.dispose();
    _flexibleMonth.dispose();
    _arrivalAt.dispose();
    _departureAt.dispose();
    _transportBookingReference.dispose();
    super.dispose();
  }

  void _searchCities(String query) {
    _searchTimer?.cancel();
    final requestRevision = ++_citySearchRevision;
    if (query.trim().length < 2) {
      setState(() {
        _suggestions = [];
        _searching = false;
      });
      return;
    }
    _searchTimer = Timer(const Duration(milliseconds: 300), () async {
      if (mounted) setState(() => _searching = true);
      try {
        final encoded = Uri.encodeQueryComponent(query.trim());
        Future<Map<String, dynamic>> get(String path) =>
            widget.searchGet?.call(path) ?? ApiClient.instance.get(path);
        final result = await get('/api/cities/search?q=$encoded');
        final values = result['items'] ?? result['cities'] ?? result['results'];
        Map<String, dynamic> countries = const {};
        try {
          countries = await get('/api/cities/country-suggestions?q=$encoded');
        } catch (_) {
          // City results remain useful when country lookup is unavailable.
        }
        final country = countries['suggestion'];
        final suggestion = <Map<String, dynamic>>[];
        if (country is Map &&
            country['country'] is String &&
            country['names'] is Map) {
          final code = (country['country'] as String).toUpperCase();
          if (RegExp(r'^[A-Z]{2}$').hasMatch(code)) {
            final names = country['names'] as Map;
            final requestedLanguage =
                AppLanguage.locale.value.languageCode == 'vi' ? 'vi' : 'en';
            final localized =
                names[requestedLanguage] ??
                names['en'] ??
                names.values.firstOrNull;
            if (localized is String && localized.trim().isNotEmpty) {
              suggestion.add({
                'slug': 'country-${code.toLowerCase()}',
                'name': localized,
                'country': code,
                'kind': 'country',
              });
            }
          }
        }
        if (mounted &&
            requestRevision == _citySearchRevision &&
            _city.text.trim() == query.trim()) {
          setState(() {
            _suggestions = [
              ...suggestion,
              if (values is List)
                ...values.whereType<Map<String, dynamic>>().take(6),
            ];
            _searching = false;
          });
        }
      } catch (_) {
        if (mounted && requestRevision == _citySearchRevision) {
          setState(() {
            _suggestions = [];
            _searching = false;
          });
        }
      }
    });
  }

  Future<void> _addCity() async {
    final name = _city.text.trim();
    if (name.isEmpty || _addingCity) return;
    final match = _suggestions
        .where((item) => _displayName(item).toLowerCase() == name.toLowerCase())
        .firstOrNull;
    if (match == null || match['slug'] is! String) {
      setState(() {
        _addingCity = true;
        _error = null;
      });
      try {
        final resolved =
            await (widget.rememberCity?.call(name) ??
                ApiClient.instance.post(
                  '/api/cities',
                  body: {'name': name},
                  authenticated: true,
                ));
        final city = resolved['city'] is Map
            ? Map<String, dynamic>.from(resolved['city'] as Map)
            : resolved;
        final slug = city['slug'];
        if (slug is! String ||
            !RegExp(r'^[a-zA-Z0-9_-]{1,128}$').hasMatch(slug)) {
          throw const FormatException('The server returned an invalid city.');
        }
        final rawName = city['name'];
        final canonicalName = rawName is String
            ? rawName
            : rawName is Map
            ? (rawName[AppLanguage.locale.value.languageCode] ??
                  rawName['en'] ??
                  name)
            : name;
        if (canonicalName is! String || canonicalName.trim().isEmpty) {
          throw const FormatException('The server returned an invalid city.');
        }
        if (mounted) {
          setState(() {
            if (!_cities.any(
              (existing) =>
                  existing.toLowerCase() == canonicalName.toLowerCase(),
            )) {
              _cities.add(canonicalName);
              _citySlugs[canonicalName] = slug;
            }
            _suggestions = [];
          });
          _scheduleDraftSave();
          _city.clear();
        }
      } catch (_) {
        if (mounted) {
          setState(
            () => _error = _translated(
              'Could not resolve that destination. Sign in and try another name.',
              'Không thể xác định điểm đến. Hãy đăng nhập và thử tên khác.',
            ),
          );
        }
      } finally {
        if (mounted) setState(() => _addingCity = false);
      }
      return;
    }
    setState(() {
      if (!_cities.any((city) => city.toLowerCase() == name.toLowerCase())) {
        _cities.add(name);
        _citySlugs[name] = match['slug'] as String;
      }
      _error = null;
      _suggestions = [];
    });
    _scheduleDraftSave();
    _city.clear();
  }

  String _displayName(Map<String, dynamic> item) {
    final slug = item['slug'];
    final rawName = item['name'];
    final localized = rawName is Map
        ? (rawName['en'] ?? (rawName.isNotEmpty ? rawName.values.first : null))
        : rawName;
    return localized is String ? localized : (slug is String ? slug : 'City');
  }

  Future<void> _submit() async {
    var days = int.tryParse(_days.text.trim());
    _dateError = null;
    if (_dateMode == 'dates') {
      final start = DateTime.tryParse(_startDate.text.trim());
      final end = DateTime.tryParse(_endDate.text.trim());
      if (start == null || end == null || !end.isAfter(start)) {
        _dateError = _translated(
          'Enter valid travel dates with return after departure.',
          'Nhập ngày đi và ngày về hợp lệ; ngày về phải sau ngày đi.',
        );
        days = null;
      } else {
        days = end.difference(start).inDays + 1;
      }
    } else if (_dateMode == 'month' &&
        !RegExp(r'^\d{4}-(0[1-9]|1[0-2])$')
            .hasMatch(_flexibleMonth.text.trim())) {
      _dateError = _translated(
        'Enter a travel month as YYYY-MM.',
        'Nhập tháng du lịch theo định dạng YYYY-MM.',
      );
    }
    final travelers = int.tryParse(_travelers.text.trim());
    final budget = _budget.text.trim().isEmpty
        ? null
        : num.tryParse(_budget.text.trim());
    final ages = _childAges.text.trim().isEmpty
        ? <int>[]
        : _childAges.text
              .split(',')
              .map((value) => int.tryParse(value.trim()))
              .toList();
    final roomCount = int.tryParse(_rooms.text.trim());
    final airportBuffer = int.tryParse(_airportBuffer.text.trim());
    final nightlyBudget = _parseOptionalNumber(_nightlyBudget.text);
    final mealBudget = _parseOptionalNumber(_mealBudget.text);
    final parsedBudget = budget;
    if (_cities.isEmpty) {
      setState(
        () => _error = _translated(
          'Add at least one city before generating your itinerary.',
          'Thêm ít nhất một thành phố trước khi tạo lịch trình.',
        ),
      );
      return;
    }
    if (days == null ||
        days < 1 ||
        days > 45 ||
        travelers == null ||
        travelers < 1 ||
        travelers > 20 ||
        _interests.text.split(',').any((value) => value.trim().length > 100) ||
        ages.any((age) => age == null || age < 0 || age > 17) ||
        ages.length > 19 ||
        (_budget.text.trim().isNotEmpty && budget == null) ||
        (_dateMode == 'month' && _dateError != null) ||
        roomCount == null ||
        roomCount < 1 ||
        roomCount > 20 ||
        airportBuffer == null ||
        airportBuffer < 30 ||
        airportBuffer > 360 ||
        (nightlyBudget == null && _nightlyBudget.text.trim().isNotEmpty) ||
        (mealBudget == null && _mealBudget.text.trim().isNotEmpty) ||
        (nightlyBudget != null && nightlyBudget < 0) ||
        (mealBudget != null && mealBudget < 0) ||
        (_checkIn.text.trim().isNotEmpty &&
            !RegExp(r'^\d{4}-\d{2}-\d{2}$').hasMatch(_checkIn.text.trim())) ||
        (_checkOut.text.trim().isNotEmpty &&
            !RegExp(r'^\d{4}-\d{2}-\d{2}$').hasMatch(_checkOut.text.trim())) ||
        (_arrivalAt.text.trim().isNotEmpty &&
            !RegExp(
              r'^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2})?(?:Z|[+-]\d{2}:\d{2})?$',
            ).hasMatch(_arrivalAt.text.trim())) ||
        (_departureAt.text.trim().isNotEmpty &&
            !RegExp(
              r'^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2})?(?:Z|[+-]\d{2}:\d{2})?$',
            ).hasMatch(_departureAt.text.trim())) ||
        (!_returnToOrigin && _endpoint.text.trim().isEmpty) ||
        _cafe.text.trim().length > 250 ||
        _stayRequirements.text
            .split(',')
            .any((item) => item.trim().length > 250) ||
        _diningRequirements.text
            .split(',')
            .any((item) => item.trim().length > 250) ||
        _experienceRequirements.text
            .split(',')
            .any((item) => item.trim().length > 250) ||
        _allergies.text.split(',').any((item) => item.trim().length > 100) ||
        (_checkIn.text.trim().isNotEmpty &&
            _checkOut.text.trim().isNotEmpty &&
            DateTime.parse(_checkIn.text.trim())
                    .compareTo(DateTime.parse(_checkOut.text.trim())) >=
                0) ||
        (budget != null && budget <= 0)) {
      setState(
        () => _error =
            _dateError ??
            _translated(
              'Enter 1–45 days, 1–20 travelers, and interests up to 100 characters each.',
              'Nhập 1–45 ngày, 1–20 khách và mỗi sở thích tối đa 100 ký tự.',
            ),
      );
      return;
    }
    setState(() {
      _busy = true;
      _error = null;
    });
    final draftRevisionAtSubmit = _draftRevision;
    final originLabel = _origin.text.trim().isEmpty
        ? _cities.first
        : _origin.text.trim();
    try {
      await widget.onGenerate({
        'cities': _cities.map((name) => _citySlugs[name]!).toList(),
        'city_names': List<String>.from(_cities),
        'destination_refs': _cities.map((name) {
          final slug = _citySlugs[name]!;
          final countryCode = slug.startsWith('country-')
              ? slug.substring(8)
              : null;
          return {
            'id': slug,
            'name': name,
            'kind': countryCode == null ? 'city' : 'country',
            if (countryCode != null) 'country': countryCode.toUpperCase(),
          };
        }).toList(),
        'num_days': days,
        if (_dateMode == 'dates') ...{
          'start_date': _startDate.text.trim(),
          'end_date': _endDate.text.trim(),
        },
        if (_dateMode == 'month') 'flexible_month': _flexibleMonth.text.trim(),
        if (budget != null) 'budget': budget,
        'currency': _currency,
        'trip_style': _style,
        'num_travelers': travelers,
        'locale': AppLanguage.locale.value.languageCode == 'vi' ? 'vi' : 'en',
        'planning': {
          'schema_version': 2,
          'journey': {
            'origin': {
              'label': originLabel,
              if (_origin.text.trim().isEmpty)
                'city_slug': _citySlugs[_cities.first],
              'source': 'manual',
            },
            'return_to_origin': _returnToOrigin,
            if (!_returnToOrigin && _endpoint.text.trim().isNotEmpty)
              'endpoint': {'label': _endpoint.text.trim(), 'source': 'manual'},
            'destinations': _cities.map((name) => _citySlugs[name]!).toList(),
            'timezone': 'Asia/Ho_Chi_Minh',
          },
          'travelers': {'adults': travelers, 'child_ages': ages.cast<int>()},
          'budget': {'total': parsedBudget, 'currency': _currency}
            ..removeWhere((key, value) => value == null),
          'transport_preferences': {
            'mode': _transport,
            'airport_buffer_minutes': airportBuffer,
            'confirmed': _transportConfirmed,
            if (_arrivalAt.text.trim().isNotEmpty)
              'arrival_at': _arrivalAt.text.trim(),
            if (_departureAt.text.trim().isNotEmpty)
              'departure_at': _departureAt.text.trim(),
            if (_transportConfirmed &&
                _transportBookingReference.text.trim().isNotEmpty)
              'booking_reference': _transportBookingReference.text.trim(),
          },
          'stay_preferences': {
            'type': _stayType,
            'rooms': roomCount,
            if (nightlyBudget != null) 'nightly_budget': nightlyBudget,
            if (_stayType == 'already_booked' &&
                _bookedName.text.trim().isNotEmpty)
              'booked_name': _bookedName.text.trim(),
            if (_stayType == 'already_booked' &&
                _bookingReference.text.trim().isNotEmpty)
              'booking_reference': _bookingReference.text.trim(),
            if (_stayType == 'already_booked' &&
                _checkIn.text.trim().isNotEmpty)
              'check_in': _checkIn.text.trim(),
            if (_stayType == 'already_booked' &&
                _checkOut.text.trim().isNotEmpty)
              'check_out': _checkOut.text.trim(),
            'requirements': _requirements(_stayRequirements.text),
          },
          'dining_preferences': {
            'requirements': _requirements(_diningRequirements.text),
            'allergies': _csv(_allergies.text),
            if (mealBudget != null) 'per_person_budget': mealBudget,
            'cafe': _cafe.text.trim(),
            'independent_only': _independentOnly,
          },
          'experience_preferences': {
            'pace': _pace,
            'interests': _interests.text
                .split(',')
                .map((value) => value.trim())
                .where((value) => value.isNotEmpty)
                .take(20)
                .toList(),
            'requirements': _requirements(
              _experienceRequirements.text,
              priority: 'required',
            ),
          },
        },
      });
      if (_draftRevision == draftRevisionAtSubmit) {
        _draftTimer?.cancel();
        await _draftQueue.catchError((_) {});
        await (widget.draftStore ?? PlannerDraftStore()).clear();
      }
    } catch (_) {
      if (mounted) {
        setState(
          () => _error = _translated(
            'Could not start planning. Check your connection and sign-in, then try again.',
            'Không thể bắt đầu lập kế hoạch. Kiểm tra kết nối và đăng nhập rồi thử lại.',
          ),
        );
      }
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  num? _parseOptionalNumber(String value) =>
      value.trim().isEmpty ? null : num.tryParse(value.trim());

  List<String> _csv(String value) => value
      .split(',')
      .map((item) => item.trim())
      .where((item) => item.isNotEmpty)
      .take(20)
      .toList();

  List<Map<String, String>> _requirements(
    String value, {
    String priority = 'preferred',
  }) =>
      _csv(value)
          .where((item) => item.length <= 250)
          .take(20)
          .map((item) => {'value': item, 'priority': priority})
          .toList();

  Future<void> _pickPlannerDate(
    TextEditingController controller, {
    DateTime? firstDate,
  }) async {
    final now = DateTime.now();
    final minimum = firstDate ?? DateTime(now.year, now.month, now.day);
    final parsed = DateTime.tryParse(controller.text.trim());
    final initial = parsed != null && !parsed.isBefore(minimum)
        ? parsed
        : minimum;
    final picked = await showDatePicker(
      context: context,
      initialDate: initial,
      firstDate: minimum,
      lastDate: DateTime(now.year + 5, 12, 31),
      helpText: _translated('Select travel date', 'Chọn ngày đi'),
    );
    if (picked == null || !mounted) return;
    setState(() {
      controller.text =
          '${picked.year.toString().padLeft(4, '0')}-'
          '${picked.month.toString().padLeft(2, '0')}-'
          '${picked.day.toString().padLeft(2, '0')}';
      if (identical(controller, _startDate)) {
        final end = DateTime.tryParse(_endDate.text.trim());
        if (end != null && !end.isAfter(picked)) _endDate.clear();
      }
      _dateError = null;
    });
  }

  @override
  Widget build(BuildContext context) {
    String t(String english, String vietnamese) =>
        AppLanguage.text(context, english, vietnamese);
    return Center(
      child: ConstrainedBox(
        constraints: const BoxConstraints(maxWidth: 768),
        child: ListView(
          padding: const EdgeInsets.fromLTRB(16, 24, 16, 48),
          children: [
            Text(
              t('Plan your trip', 'Lên kế hoạch chuyến đi'),
              style: Theme.of(context).textTheme.headlineSmall
                  ?.copyWith(fontWeight: FontWeight.w700, letterSpacing: -0.4),
            ),
            const SizedBox(height: 12),
            RecentPlanningRequests(
              authenticated: widget.authenticated,
              active: widget.active,
              onOpenRequest: widget.onOpenRequest,
            ),
            const SizedBox(height: 16),
            Theme(
              data: Theme.of(context).copyWith(
                inputDecorationTheme: InputDecorationTheme(
                  filled: true,
                  fillColor: const Color(0xffe7e8e9),
                  contentPadding: const EdgeInsets.symmetric(
                    horizontal: 20,
                    vertical: 16,
                  ),
                  border: OutlineInputBorder(
                    borderRadius: BorderRadius.circular(24),
                    borderSide: BorderSide.none,
                  ),
                  enabledBorder: OutlineInputBorder(
                    borderRadius: BorderRadius.circular(24),
                    borderSide: BorderSide.none,
                  ),
                  focusedBorder: OutlineInputBorder(
                    borderRadius: BorderRadius.circular(24),
                    borderSide: BorderSide(
                      color: Theme.of(context).colorScheme.primary,
                      width: 2,
                    ),
                  ),
                ),
              ),
              child: Material(
                color: Colors.white,
                shape: RoundedRectangleBorder(
                  borderRadius: BorderRadius.circular(24),
                  side: BorderSide(
                    color: Theme.of(context).colorScheme.outlineVariant
                        .withValues(alpha: 0.3),
                  ),
                ),
                clipBehavior: Clip.antiAlias,
                child: Padding(
                  padding: const EdgeInsets.all(24),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      Text(
                        t('Where from?', 'Đi từ đâu?'),
                        style: Theme.of(context).textTheme.bodyMedium
                            ?.copyWith(fontWeight: FontWeight.w600),
                      ),
                      const SizedBox(height: 8),
                      TextField(
                        key: const Key('planner-origin'),
                        controller: _origin,
                        maxLength: 200,
                        textCapitalization: TextCapitalization.words,
                        textInputAction: TextInputAction.next,
                        decoration: InputDecoration(
                          hintText: t('Departure city', 'Thành phố xuất phát'),
                          counterText: '',
                        ),
                      ),
                      const SizedBox(height: 12),
                      Text(
                        t('Where to?', 'Bạn muốn đến đâu?'),
                        style: Theme.of(context).textTheme.bodyMedium
                            ?.copyWith(fontWeight: FontWeight.w600),
                      ),
                      const SizedBox(height: 8),
                      Row(
                        children: [
                          Expanded(
                            child: TextField(
                              key: const Key('planner-city-search'),
                              controller: _city,
                              textCapitalization: TextCapitalization.words,
                              textInputAction: TextInputAction.done,
                              onChanged: _searchCities,
                              onSubmitted: (_) => unawaited(_addCity()),
                              decoration: InputDecoration(
                                hintText: t(
                                  'City or country',
                                  'Thành phố hoặc quốc gia',
                                ),
                              ),
                            ),
                          ),
                          const SizedBox(width: 8),
                          IconButton.filled(
                            onPressed: _addingCity
                                ? null
                                : () => unawaited(_addCity()),
                            tooltip: t('Add city', 'Thêm thành phố'),
                            icon: const Icon(Icons.add),
                          ),
                        ],
                      ),
                      if (_searching) const LinearProgressIndicator(),
                      if (_suggestions.isNotEmpty)
                        Card(
                          child: Column(
                            children: _suggestions.map((item) {
                              final slug = item['slug'];
                              final name = _displayName(item);
                              return ListTile(
                                title: Text(name),
                                subtitle: item['country'] is String
                                    ? Text(item['country'] as String)
                                    : null,
                                onTap: () {
                                  if (!_cities.any(
                                    (city) =>
                                        city.toLowerCase() ==
                                        name.toLowerCase(),
                                  )) {
                                    if (slug is String) {
                                      setState(() {
                                        _cities.add(name);
                                        _citySlugs[name] = slug;
                                      });
                                      _scheduleDraftSave();
                                    }
                                  }
                                  _city.clear();
                                  setState(() => _suggestions = []);
                                },
                              );
                            }).toList(),
                          ),
                        ),
                      if (_cities.isNotEmpty)
                        Wrap(
                          spacing: 8,
                          children: _cities
                              .map(
                                (city) => InputChip(
                                  label: Text(city),
                                  onDeleted: () {
                                    setState(() {
                                      _cities.remove(city);
                                      _citySlugs.remove(city);
                                    });
                                    _scheduleDraftSave();
                                  },
                                ),
                              )
                              .toList(),
                        ),
                      const SizedBox(height: 12),
                      ExpansionTile(
                        shape: RoundedRectangleBorder(
                          borderRadius: BorderRadius.circular(16),
                          side: BorderSide(
                            color: Theme.of(context).colorScheme.outlineVariant
                                .withValues(alpha: 0.5),
                          ),
                        ),
                        collapsedShape: RoundedRectangleBorder(
                          borderRadius: BorderRadius.circular(16),
                          side: BorderSide(
                            color: Theme.of(context).colorScheme.outlineVariant
                                .withValues(alpha: 0.5),
                          ),
                        ),
                        tilePadding: const EdgeInsets.symmetric(horizontal: 16),
                        childrenPadding: const EdgeInsets.fromLTRB(
                          16,
                          12,
                          16,
                          16,
                        ),
                        title: Text(t('Trip options', 'Tùy chọn chuyến đi')),
                        subtitle: Text(
                          t(
                            'Dates, budget, travelers and preferences',
                            'Ngày, ngân sách, khách và tùy chọn',
                          ),
                        ),
                        children: [
                          Column(
                            spacing: 12,
                            crossAxisAlignment: CrossAxisAlignment.stretch,
                            children: [
                              DropdownButtonFormField<String>(
                                initialValue: _dateMode,
                                decoration: InputDecoration(
                                  labelText: t('When', 'Thời gian'),
                                ),
                                items: [
                                  DropdownMenuItem(
                                    value: 'days',
                                    child: Text(
                                      t('Flexible dates', 'Ngày linh hoạt'),
                                    ),
                                  ),
                                  DropdownMenuItem(
                                    value: 'month',
                                    child: Text(
                                      t('Flexible month', 'Tháng linh hoạt'),
                                    ),
                                  ),
                                  DropdownMenuItem(
                                    value: 'dates',
                                    child: Text(
                                      t('Exact dates', 'Ngày cụ thể'),
                                    ),
                                  ),
                                ],
                                onChanged: (value) {
                                  setState(() => _dateMode = value ?? 'days');
                                  _scheduleDraftSave();
                                },
                              ),
                              if (_dateMode == 'days')
                                _numberField(
                                  _days,
                                  t('Number of days', 'Số ngày'),
                                  1,
                                  45,
                                ),
                              if (_dateMode == 'month') ...[
                                TextField(
                                  controller: _flexibleMonth,
                                  maxLength: 7,
                                  decoration: InputDecoration(
                                    labelText: t(
                                      'Travel month (YYYY-MM)',
                                      'Tháng du lịch (YYYY-MM)',
                                    ),
                                    hintText: '2027-04',
                                  ),
                                ),
                                _numberField(
                                  _days,
                                  t('Number of days', 'Số ngày'),
                                  1,
                                  45,
                                ),
                              ],
                              if (_dateMode == 'dates') ...[
                                TextField(
                                  key: const Key('planner-departure-date'),
                                  controller: _startDate,
                                  readOnly: true,
                                  decoration: InputDecoration(
                                    labelText: t('Depart', 'Ngày đi'),
                                    hintText: t('Choose a date', 'Chọn ngày'),
                                    suffixIcon: IconButton(
                                      tooltip: t(
                                        'Choose departure date',
                                        'Chọn ngày đi',
                                      ),
                                      onPressed: () =>
                                          _pickPlannerDate(_startDate),
                                      icon: const Icon(
                                        Icons.calendar_month_outlined,
                                      ),
                                    ),
                                  ),
                                  onTap: () => _pickPlannerDate(_startDate),
                                ),
                                TextField(
                                  key: const Key('planner-return-date'),
                                  controller: _endDate,
                                  readOnly: true,
                                  enabled: _startDate.text.trim().isNotEmpty,
                                  decoration: InputDecoration(
                                    labelText: t('Return', 'Ngày về'),
                                    hintText: t(
                                      'Choose a date after departure',
                                      'Chọn ngày sau ngày đi',
                                    ),
                                    suffixIcon: IconButton(
                                      tooltip: t(
                                        'Choose return date',
                                        'Chọn ngày về',
                                      ),
                                      onPressed: _startDate.text.trim().isEmpty
                                          ? null
                                          : () {
                                              final start = DateTime.parse(
                                                _startDate.text.trim(),
                                              );
                                              _pickPlannerDate(
                                                _endDate,
                                                firstDate: start.add(
                                                  const Duration(days: 1),
                                                ),
                                              );
                                            },
                                      icon: const Icon(
                                        Icons.calendar_month_outlined,
                                      ),
                                    ),
                                  ),
                                  onTap: _startDate.text.trim().isEmpty
                                      ? null
                                      : () {
                                          final start = DateTime.parse(
                                            _startDate.text.trim(),
                                          );
                                          _pickPlannerDate(
                                            _endDate,
                                            firstDate: start.add(
                                              const Duration(days: 1),
                                            ),
                                          );
                                        },
                                ),
                              ],
                              _numberField(
                                _budget,
                                t(
                                  'Total budget (optional)',
                                  'Tổng ngân sách (không bắt buộc)',
                                ),
                                0,
                                null,
                                decimal: true,
                                enabled: !_currencyBusy,
                              ),
                              DropdownButtonFormField<String>(
                                key: ValueKey(
                                  '${_currency}_$_currencyMenuRevision',
                                ),
                                initialValue: _currency,
                                decoration: InputDecoration(
                                  labelText: t('Currency', 'Tiền tệ'),
                                ),
                                items: const [
                                  DropdownMenuItem(
                                    value: 'USD',
                                    child: Text('USD'),
                                  ),
                                  DropdownMenuItem(
                                    value: 'VND',
                                    child: Text('VND'),
                                  ),
                                  DropdownMenuItem(
                                    value: 'EUR',
                                    child: Text('EUR'),
                                  ),
                                  DropdownMenuItem(
                                    value: 'GBP',
                                    child: Text('GBP'),
                                  ),
                                  DropdownMenuItem(
                                    value: 'JPY',
                                    child: Text('JPY'),
                                  ),
                                  DropdownMenuItem(
                                    value: 'AUD',
                                    child: Text('AUD'),
                                  ),
                                  DropdownMenuItem(
                                    value: 'SGD',
                                    child: Text('SGD'),
                                  ),
                                  DropdownMenuItem(
                                    value: 'THB',
                                    child: Text('THB'),
                                  ),
                                ],
                                onChanged: _currencyBusy || _busy
                                    ? null
                                    : (value) {
                                        if (value != null) {
                                          unawaited(_changeCurrency(value));
                                        }
                                      },
                              ),
                              if (_currencyBusy)
                                Row(
                                  children: [
                                    const SizedBox.square(
                                      dimension: 16,
                                      child: CircularProgressIndicator(
                                        strokeWidth: 2,
                                      ),
                                    ),
                                    const SizedBox(width: 8),
                                    Text(
                                      t(
                                        'Converting amounts…',
                                        'Đang đổi số tiền…',
                                      ),
                                    ),
                                  ],
                                ),
                              if (_currencyError != null)
                                Container(
                                  padding: const EdgeInsets.all(12),
                                  decoration: BoxDecoration(
                                    color: Theme.of(context)
                                        .colorScheme
                                        .errorContainer
                                        .withValues(alpha: 0.5),
                                    borderRadius: BorderRadius.circular(12),
                                  ),
                                  child: Row(
                                    children: [
                                      Expanded(
                                        child: Text(
                                          _currencyError!,
                                          style: TextStyle(
                                            color: Theme.of(context)
                                                .colorScheme
                                                .error,
                                          ),
                                        ),
                                      ),
                                      TextButton(
                                        onPressed:
                                            _currencyBusy ||
                                                _retryCurrency == null
                                            ? null
                                            : () => unawaited(
                                                _changeCurrency(
                                                  _retryCurrency!,
                                                ),
                                              ),
                                        child: Text(t('Retry', 'Thử lại')),
                                      ),
                                    ],
                                  ),
                                ),
                              if (_lastCurrencyQuote != null &&
                                  !_currencyBusy &&
                                  _currencyError == null)
                                Text(
                                  t(
                                        'Rate updated {date} · {source}',
                                        'Tỷ giá cập nhật {date} · {source}',
                                      )
                                      .replaceFirst(
                                        '{date}',
                                        MaterialLocalizations.of(context)
                                            .formatMediumDate(
                                              _lastCurrencyQuote!.updatedAt
                                                  .toLocal(),
                                            ),
                                      )
                                      .replaceFirst(
                                        '{source}',
                                        _lastCurrencyQuote!.sourceUrl.host,
                                      ),
                                  style: Theme.of(context).textTheme.bodySmall
                                      ?.copyWith(
                                        color: Theme.of(context)
                                            .colorScheme
                                            .onSurfaceVariant,
                                      ),
                                ),
                              _numberField(
                                _travelers,
                                t('Travelers', 'Số khách'),
                                1,
                                20,
                              ),
                              ExpansionTile(
                                title: Text(
                                  t('Advanced planning', 'Tùy chọn nâng cao'),
                                ),
                                childrenPadding: const EdgeInsets.symmetric(
                                  horizontal: 8,
                                ),
                                children: [
                                  TextField(
                                    controller: _childAges,
                                    maxLength: 60,
                                    decoration: InputDecoration(
                                      labelText: t(
                                        'Child ages, comma separated (optional)',
                                        'Tuổi trẻ em, cách nhau bằng dấu phẩy (không bắt buộc)',
                                      ),
                                      hintText: 'e.g. 7, 12',
                                    ),
                                  ),
                                  CheckboxListTile(
                                    contentPadding: EdgeInsets.zero,
                                    value: _returnToOrigin,
                                    title: Text(
                                      t(
                                        'Return to starting city',
                                        'Quay lại thành phố khởi hành',
                                      ),
                                    ),
                                    onChanged: (value) {
                                      setState(
                                        () => _returnToOrigin = value ?? true,
                                      );
                                      _scheduleDraftSave();
                                    },
                                  ),
                                  if (!_returnToOrigin)
                                    TextField(
                                      controller: _endpoint,
                                      maxLength: 250,
                                      decoration: InputDecoration(
                                        labelText: t(
                                          'Trip end point',
                                          'Điểm kết thúc chuyến đi',
                                        ),
                                      ),
                                    ),
                                  DropdownButtonFormField<String>(
                                    initialValue: _transport,
                                    decoration: InputDecoration(
                                      labelText: t(
                                        'Preferred transport',
                                        'Phương tiện ưu tiên',
                                      ),
                                    ),
                                    items: [
                                      DropdownMenuItem(
                                        value: 'suggest',
                                        child: Text(t('Suggest', 'Gợi ý')),
                                      ),
                                      DropdownMenuItem(
                                        value: 'flight',
                                        child: Text(t('Flight', 'Máy bay')),
                                      ),
                                      DropdownMenuItem(
                                        value: 'train',
                                        child: Text(t('Train', 'Tàu hỏa')),
                                      ),
                                      DropdownMenuItem(
                                        value: 'bus',
                                        child: Text(t('Bus', 'Xe buýt')),
                                      ),
                                      DropdownMenuItem(
                                        value: 'car',
                                        child: Text(t('Car', 'Ô tô')),
                                      ),
                                      DropdownMenuItem(
                                        value: 'motorbike',
                                        child: Text(t('Motorbike', 'Xe máy')),
                                      ),
                                      DropdownMenuItem(
                                        value: 'ferry',
                                        child: Text(t('Ferry', 'Phà')),
                                      ),
                                    ],
                                    onChanged: (value) {
                                      setState(
                                        () => _transport = value ?? 'suggest',
                                      );
                                      _scheduleDraftSave();
                                    },
                                  ),
                                  CheckboxListTile(
                                    contentPadding: EdgeInsets.zero,
                                    value: _transportConfirmed,
                                    title: Text(
                                      t(
                                        'Transport is already booked',
                                        'Đã đặt phương tiện',
                                      ),
                                    ),
                                    onChanged: (value) {
                                      setState(
                                        () => _transportConfirmed =
                                            value ?? false,
                                      );
                                      _scheduleDraftSave();
                                    },
                                  ),
                                  _numberField(
                                    _airportBuffer,
                                    t(
                                      'Airport buffer in minutes',
                                      'Thời gian dự phòng tại sân bay (phút)',
                                    ),
                                    30,
                                    360,
                                  ),
                                  if (_transportConfirmed)
                                    TextField(
                                      controller: _transportBookingReference,
                                      maxLength: 120,
                                      decoration: InputDecoration(
                                        labelText: t(
                                          'Transport booking reference (optional)',
                                          'Mã đặt phương tiện (không bắt buộc)',
                                        ),
                                      ),
                                    ),
                                  if (_transportConfirmed) ...[
                                    TextField(
                                      controller: _arrivalAt,
                                      maxLength: 30,
                                      decoration: InputDecoration(
                                        labelText: t(
                                          'Arrival time (ISO 8601, optional)',
                                          'Giờ đến (ISO 8601, không bắt buộc)',
                                        ),
                                        hintText: '2027-04-10T14:30+07:00',
                                      ),
                                    ),
                                    TextField(
                                      controller: _departureAt,
                                      maxLength: 30,
                                      decoration: InputDecoration(
                                        labelText: t(
                                          'Return departure (ISO 8601, optional)',
                                          'Giờ khởi hành lượt về (ISO 8601, không bắt buộc)',
                                        ),
                                        hintText: '2027-04-16T18:00+07:00',
                                      ),
                                    ),
                                  ],
                                  DropdownButtonFormField<String>(
                                    initialValue: _stayType,
                                    decoration: InputDecoration(
                                      labelText: t(
                                        'Accommodation',
                                        'Nơi lưu trú',
                                      ),
                                    ),
                                    items: [
                                      DropdownMenuItem(
                                        value: 'suggest',
                                        child: Text(t('Suggest', 'Gợi ý')),
                                      ),
                                      DropdownMenuItem(
                                        value: 'hotel',
                                        child: Text(t('Hotel', 'Khách sạn')),
                                      ),
                                      DropdownMenuItem(
                                        value: 'homestay',
                                        child: Text(
                                          t('Homestay', 'Nhà nghỉ homestay'),
                                        ),
                                      ),
                                      DropdownMenuItem(
                                        value: 'apartment',
                                        child: Text(t('Apartment', 'Căn hộ')),
                                      ),
                                      DropdownMenuItem(
                                        value: 'resort',
                                        child: Text(
                                          t('Resort', 'Khu nghỉ dưỡng'),
                                        ),
                                      ),
                                      DropdownMenuItem(
                                        value: 'hostel',
                                        child: Text(t('Hostel', 'Nhà nghỉ')),
                                      ),
                                      DropdownMenuItem(
                                        value: 'already_booked',
                                        child: Text(
                                          t('Already booked', 'Đã đặt'),
                                        ),
                                      ),
                                      DropdownMenuItem(
                                        value: 'none',
                                        child: Text(
                                          t(
                                            'No stay needed',
                                            'Không cần nơi lưu trú',
                                          ),
                                        ),
                                      ),
                                    ],
                                    onChanged: (value) {
                                      setState(
                                        () => _stayType = value ?? 'suggest',
                                      );
                                      _scheduleDraftSave();
                                    },
                                  ),
                                  if (_stayType != 'none') ...[
                                    _numberField(
                                      _rooms,
                                      t('Rooms', 'Số phòng'),
                                      1,
                                      20,
                                    ),
                                    _numberField(
                                      _nightlyBudget,
                                      t(
                                        'Nightly room budget (optional)',
                                        'Ngân sách phòng mỗi đêm (không bắt buộc)',
                                      ),
                                      0,
                                      null,
                                      decimal: true,
                                      enabled: !_currencyBusy,
                                    ),
                                  ],
                                  TextField(
                                    controller: _stayRequirements,
                                    maxLength: 1000,
                                    decoration: InputDecoration(
                                      labelText: t(
                                        'Stay preferences, comma separated',
                                        'Ưu tiên nơi lưu trú, cách nhau bằng dấu phẩy',
                                      ),
                                    ),
                                  ),
                                  if (_stayType == 'already_booked') ...[
                                    TextField(
                                      controller: _bookedName,
                                      maxLength: 200,
                                      decoration: InputDecoration(
                                        labelText: t(
                                          'Booked stay name',
                                          'Tên nơi lưu trú đã đặt',
                                        ),
                                      ),
                                    ),
                                    TextField(
                                      controller: _bookingReference,
                                      maxLength: 120,
                                      decoration: InputDecoration(
                                        labelText: t(
                                          'Stay booking reference',
                                          'Mã đặt nơi lưu trú',
                                        ),
                                      ),
                                    ),
                                    TextField(
                                      controller: _checkIn,
                                      maxLength: 10,
                                      decoration: InputDecoration(
                                        labelText: t(
                                          'Check in (YYYY-MM-DD)',
                                          'Nhận phòng (YYYY-MM-DD)',
                                        ),
                                      ),
                                    ),
                                    TextField(
                                      controller: _checkOut,
                                      maxLength: 10,
                                      decoration: InputDecoration(
                                        labelText: t(
                                          'Check out (YYYY-MM-DD)',
                                          'Trả phòng (YYYY-MM-DD)',
                                        ),
                                      ),
                                    ),
                                  ],
                                  _numberField(
                                    _mealBudget,
                                    t(
                                      'Meal budget per person (optional)',
                                      'Ngân sách ăn uống mỗi người (không bắt buộc)',
                                    ),
                                    0,
                                    null,
                                    decimal: true,
                                    enabled: !_currencyBusy,
                                  ),
                                  TextField(
                                    controller: _allergies,
                                    maxLength: 1000,
                                    decoration: InputDecoration(
                                      labelText: t(
                                        'Food allergies, comma separated',
                                        'Dị ứng thực phẩm, cách nhau bằng dấu phẩy',
                                      ),
                                    ),
                                  ),
                                  TextField(
                                    controller: _cafe,
                                    maxLength: 250,
                                    decoration: InputDecoration(
                                      labelText: t(
                                        'Preferred cafe or cuisine (optional)',
                                        'Quán cà phê hoặc món ăn yêu thích (không bắt buộc)',
                                      ),
                                    ),
                                  ),
                                  CheckboxListTile(
                                    contentPadding: EdgeInsets.zero,
                                    value: _independentOnly,
                                    title: Text(
                                      t(
                                        'Prefer independent local venues',
                                        'Ưu tiên địa điểm địa phương độc lập',
                                      ),
                                    ),
                                    onChanged: (value) {
                                      setState(
                                        () => _independentOnly = value ?? false,
                                      );
                                      _scheduleDraftSave();
                                    },
                                  ),
                                  TextField(
                                    controller: _diningRequirements,
                                    maxLength: 1000,
                                    decoration: InputDecoration(
                                      labelText: t(
                                        'Dietary preferences, comma separated',
                                        'Chế độ ăn uống, cách nhau bằng dấu phẩy',
                                      ),
                                    ),
                                  ),
                                  DropdownButtonFormField<String>(
                                    initialValue: _pace,
                                    decoration: InputDecoration(
                                      labelText: t(
                                        'Trip pace',
                                        'Nhịp độ chuyến đi',
                                      ),
                                    ),
                                    items: [
                                      DropdownMenuItem(
                                        value: 'relaxed',
                                        child: Text(t('Relaxed', 'Thư thả')),
                                      ),
                                      DropdownMenuItem(
                                        value: 'balanced',
                                        child: Text(t('Balanced', 'Cân bằng')),
                                      ),
                                      DropdownMenuItem(
                                        value: 'packed',
                                        child: Text(
                                          t('Packed', 'Dày lịch trình'),
                                        ),
                                      ),
                                    ],
                                    onChanged: (value) {
                                      setState(
                                        () => _pace = value ?? 'balanced',
                                      );
                                      _scheduleDraftSave();
                                    },
                                  ),
                                  TextField(
                                    controller: _interests,
                                    maxLength: 500,
                                    decoration: InputDecoration(
                                      labelText: t(
                                        'Interests, comma separated (optional)',
                                        'Sở thích, cách nhau bằng dấu phẩy (không bắt buộc)',
                                      ),
                                    ),
                                  ),
                                  TextField(
                                    controller: _experienceRequirements,
                                    maxLength: 1000,
                                    decoration: InputDecoration(
                                      labelText: t(
                                        'Required accessibility/special needs',
                                        'Nhu cầu hỗ trợ tiếp cận hoặc đặc biệt',
                                      ),
                                    ),
                                  ),
                                ],
                              ),
                              const SizedBox(height: 8),
                              DropdownButtonFormField<String>(
                                initialValue: _style,
                                decoration: InputDecoration(
                                  labelText: t(
                                    'Trip style',
                                    'Phong cách chuyến đi',
                                  ),
                                ),
                                items: [
                                  DropdownMenuItem(
                                    value: 'mixed',
                                    child: Text(t('Mixed', 'Kết hợp')),
                                  ),
                                  DropdownMenuItem(
                                    value: 'adventure',
                                    child: Text(t('Adventure', 'Phiêu lưu')),
                                  ),
                                  DropdownMenuItem(
                                    value: 'relax',
                                    child: Text(t('Relaxed', 'Thư thả')),
                                  ),
                                  DropdownMenuItem(
                                    value: 'culture',
                                    child: Text(t('Culture', 'Văn hóa')),
                                  ),
                                  DropdownMenuItem(
                                    value: 'food',
                                    child: Text(t('Food', 'Ẩm thực')),
                                  ),
                                  DropdownMenuItem(
                                    value: 'budget',
                                    child: Text(t('Budget', 'Tiết kiệm')),
                                  ),
                                  DropdownMenuItem(
                                    value: 'mid_range',
                                    child: Text(t('Mid range', 'Tầm trung')),
                                  ),
                                  DropdownMenuItem(
                                    value: 'luxury',
                                    child: Text(t('Luxury', 'Sang trọng')),
                                  ),
                                  DropdownMenuItem(
                                    value: 'family',
                                    child: Text(t('Family', 'Gia đình')),
                                  ),
                                  DropdownMenuItem(
                                    value: 'romantic',
                                    child: Text(t('Romantic', 'Lãng mạn')),
                                  ),
                                ],
                                onChanged: (value) {
                                  setState(() => _style = value ?? 'mid_range');
                                  _scheduleDraftSave();
                                },
                              ),
                            ],
                          ),
                        ],
                      ),
                      if (_error != null)
                        Padding(
                          padding: const EdgeInsets.only(top: 16),
                          child: Text(
                            _error!,
                            style: TextStyle(
                              color: Theme.of(context).colorScheme.error,
                            ),
                          ),
                        ),
                      const SizedBox(height: 20),
                      FilledButton.icon(
                        key: const Key('planner-generate-button'),
                        onPressed: _busy ? null : _submit,
                        style: FilledButton.styleFrom(
                          minimumSize: const Size.fromHeight(60),
                          padding: const EdgeInsets.symmetric(horizontal: 24),
                          shape: const StadiumBorder(),
                          textStyle: const TextStyle(
                            fontSize: 18,
                            fontWeight: FontWeight.w700,
                          ),
                        ),
                        icon: _busy
                            ? const SizedBox.square(
                                dimension: 18,
                                child: CircularProgressIndicator(
                                  strokeWidth: 2,
                                ),
                              )
                            : const Icon(Icons.flight_takeoff),
                        label: Text(_busy ? 'Starting…' : 'Generate itinerary'),
                      ),
                    ],
                  ),
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _numberField(
    TextEditingController controller,
    String label,
    int min,
    int? max, {
    bool decimal = false,
    bool enabled = true,
  }) => Padding(
    padding: const EdgeInsets.only(top: 12),
    child: TextField(
      controller: controller,
      enabled: enabled,
      keyboardType: TextInputType.numberWithOptions(decimal: decimal),
      decoration: InputDecoration(labelText: label),
    ),
  );
}
