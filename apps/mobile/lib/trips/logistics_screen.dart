import 'package:material_ui/material_ui.dart';

import '../app_language.dart';
import '../api_client.dart';

class LogisticsScreen extends StatefulWidget {
  const LogisticsScreen({super.key, required this.tripId, required this.api});
  final String tripId;
  final ApiClient api;
  @override
  State<LogisticsScreen> createState() => _LogisticsScreenState();
}

class _LogisticsScreenState extends State<LogisticsScreen> {
  String _t(String en, String vi) => AppLanguage.text(context, en, vi);
  bool _loading = true;
  String? _error;
  List<Map<String, dynamic>> _activities = [];
  List<Map<String, dynamic>> _transport = [];
  String? _userId;
  String? _role;
  bool _canContribute = false;
  bool _canReview = false;
  @override
  void initState() {
    super.initState();
    _load();
  }

  List<Map<String, dynamic>> _items(Map<String, dynamic> data) {
    final list = data['items'] ?? data['activities'] ?? data['bookings'];
    return list is List ? list.whereType<Map<String, dynamic>>().toList() : [];
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final results = await Future.wait([
        widget.api.get(
          '/api/trips/${widget.tripId}/activities',
          authenticated: true,
        ),
        widget.api.get(
          '/api/trips/${widget.tripId}/transport-bookings',
          authenticated: true,
        ),
        widget.api.get(
          '/api/trips/${widget.tripId}/workspace',
          authenticated: true,
        ),
      ]);
      if (!mounted) return;
      setState(() {
        _activities = _items(results[0]);
        _transport = _items(results[1]);
        final workspace = results[2];
        final membership = workspace['membership'];
        _userId = membership is Map ? membership['userId'] as String? : null;
        _role = membership is Map ? membership['role'] as String? : null;
        final permissions = workspace['permissions'];
        _canContribute =
            permissions is Map && permissions['contribute'] == true;
        _canReview =
            permissions is Map && permissions['reviewSubmissions'] == true;
        _loading = false;
      });
    } catch (_) {
      if (mounted) {
        setState(() {
          _error = 'Could not load trip activities and transport.';
          _loading = false;
        });
      }
    }
  }

  Future<void> _setAttendance(
    Map<String, dynamic> activity,
    String status,
  ) async {
    final id = activity['id'];
    final userId = _userId;
    if (id is! String || userId == null) return;
    try {
      await widget.api.patch(
        '/api/trips/${widget.tripId}/activities/${Uri.encodeComponent(id)}/participants/${Uri.encodeComponent(userId)}',
        body: {'status': status},
        authenticated: true,
      );
      await _load();
    } catch (_) {
      _snack('Could not update your attendance.');
    }
  }

  Future<void> _addActivity() async {
    final title = TextEditingController();
    final location = TextEditingController();
    final cost = TextEditingController();
    String category = 'activity';
    final key = GlobalKey<FormState>();
    final submit = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: const Text('Add activity'),
        content: Form(
          key: key,
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              TextFormField(
                controller: title,
                decoration: const InputDecoration(labelText: 'Activity'),
                validator: (v) =>
                    (v ?? '').trim().isEmpty ? 'Enter an activity' : null,
              ),
              TextFormField(
                controller: location,
                decoration: const InputDecoration(labelText: 'Location'),
              ),
              TextFormField(
                controller: cost,
                keyboardType: const TextInputType.numberWithOptions(
                  decimal: true,
                ),
                decoration: const InputDecoration(
                  labelText: 'Estimated cost (optional)',
                ),
              ),
            ],
          ),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context, false),
            child: const Text('Cancel'),
          ),
          FilledButton(
            onPressed: () {
              if (key.currentState!.validate()) {
                Navigator.pop(context, true);
              }
            },
            child: const Text('Add'),
          ),
        ],
      ),
    );
    if (submit != true) return;
    final amount = cost.text.trim().isEmpty
        ? null
        : num.tryParse(cost.text.trim());
    if (cost.text.trim().isNotEmpty && (amount == null || amount < 0)) {
      _snack('Enter a valid non-negative cost.');
      return;
    }
    try {
      await widget.api.post(
        '/api/trips/${widget.tripId}/activities',
        authenticated: true,
        body: {
          'title': title.text.trim(),
          'category': category,
          'location_name': location.text.trim(),
          'currency': 'USD',
          if (amount != null) 'estimated_cost': amount,
        },
      );
      await _load();
    } catch (_) {
      _snack('Could not add this activity.');
    }
    category = 'activity';
  }

  Future<void> _editActivity(Map<String, dynamic> activity) async {
    final id = activity['id'];
    if (id is! String) return;
    if (!_canEditActivity(activity)) return;
    final title = TextEditingController(text: '${activity['title'] ?? ''}');
    final category = TextEditingController(
      text: '${activity['category'] ?? 'activity'}',
    );
    final location = TextEditingController(
      text: '${activity['locationName'] ?? activity['location_name'] ?? ''}',
    );
    final address = TextEditingController(text: '${activity['address'] ?? ''}');
    final cost = TextEditingController(
      text: '${activity['estimatedCost'] ?? activity['estimated_cost'] ?? ''}',
    );
    final currency = TextEditingController(
      text: '${activity['currency'] ?? 'USD'}',
    );
    final scheduledAt = TextEditingController(
      text: '${activity['scheduledAt'] ?? activity['scheduled_at'] ?? ''}',
    );
    String status = '${activity['status'] ?? 'pending_review'}';
    if (![
      'pending_review',
      'approved',
      'rejected',
      'scheduled',
      'done',
      'cancelled',
    ].contains(status)) {
      status = 'pending_review';
    }
    final key = GlobalKey<FormState>();
    final submit = await showDialog<bool>(
      context: context,
      builder: (dialogContext) => StatefulBuilder(
        builder: (context, refresh) => AlertDialog(
          title: const Text('Edit activity'),
          content: SingleChildScrollView(
            child: Form(
              key: key,
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  TextFormField(
                    controller: title,
                    maxLength: 160,
                    decoration: const InputDecoration(labelText: 'Title'),
                    validator: (v) =>
                        (v ?? '').trim().isEmpty ? 'Enter a title' : null,
                  ),
                  TextFormField(
                    controller: category,
                    maxLength: 80,
                    decoration: const InputDecoration(labelText: 'Category'),
                    validator: (v) =>
                        (v ?? '').trim().isEmpty ? 'Enter a category' : null,
                  ),
                  TextFormField(
                    controller: location,
                    maxLength: 160,
                    decoration: const InputDecoration(labelText: 'Location'),
                  ),
                  TextFormField(
                    controller: address,
                    maxLength: 500,
                    decoration: const InputDecoration(labelText: 'Address'),
                  ),
                  TextFormField(
                    controller: scheduledAt,
                    decoration: const InputDecoration(
                      labelText: 'Scheduled time (ISO 8601, optional)',
                    ),
                    validator: (value) {
                      final raw = (value ?? '').trim();
                      if (raw.isEmpty) return null;
                      return DateTime.tryParse(raw) == null
                          ? 'Enter a valid ISO 8601 date and time'
                          : null;
                    },
                  ),
                  TextFormField(
                    controller: cost,
                    keyboardType: const TextInputType.numberWithOptions(
                      decimal: true,
                    ),
                    decoration: const InputDecoration(
                      labelText: 'Estimated cost',
                    ),
                    validator: (v) {
                      final value = (v ?? '').trim();
                      final parsed = value.isEmpty ? null : num.tryParse(value);
                      return value.isNotEmpty && (parsed == null || parsed < 0)
                          ? 'Enter a non-negative cost'
                          : null;
                    },
                  ),
                  TextFormField(
                    controller: currency,
                    maxLength: 3,
                    decoration: const InputDecoration(
                      labelText: 'Currency (3 letters)',
                    ),
                    validator: (v) =>
                        RegExp(r'^[A-Za-z]{3}$').hasMatch((v ?? '').trim())
                        ? null
                        : 'Enter a 3-letter currency',
                  ),
                  if (_canReview)
                    DropdownButtonFormField<String>(
                      initialValue: status,
                      decoration: const InputDecoration(labelText: 'Status'),
                      items:
                          const [
                                'pending_review',
                                'approved',
                                'rejected',
                                'scheduled',
                                'done',
                                'cancelled',
                              ]
                              .map(
                                (value) => DropdownMenuItem(
                                  value: value,
                                  child: Text(value.replaceAll('_', ' ')),
                                ),
                              )
                              .toList(),
                      onChanged: (value) =>
                          refresh(() => status = value ?? status),
                    ),
                ],
              ),
            ),
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(dialogContext, false),
              child: const Text('Cancel'),
            ),
            FilledButton(
              onPressed: () {
                if (key.currentState!.validate()) {
                  Navigator.pop(dialogContext, true);
                }
              },
              child: const Text('Save'),
            ),
          ],
        ),
      ),
    );
    if (submit != true) {
      for (final controller in [
        title,
        category,
        location,
        address,
        cost,
        currency,
        scheduledAt,
      ]) {
        controller.dispose();
      }
      return;
    }
    final amount = cost.text.trim().isEmpty
        ? null
        : num.parse(cost.text.trim());
    try {
      await widget.api.patch(
        '/api/trips/${widget.tripId}/activities/${Uri.encodeComponent(id)}',
        authenticated: true,
        body: {
          'title': title.text.trim(),
          'category': category.text.trim(),
          'location_name': location.text.trim(),
          'address': address.text.trim(),
          if (scheduledAt.text.trim().isNotEmpty)
            'scheduled_at': DateTime.parse(scheduledAt.text.trim())
                .toUtc()
                .toIso8601String(),
          if (amount != null) 'estimated_cost': amount,
          'currency': currency.text.trim().toUpperCase(),
          if (_canReview) 'status': status,
        },
      );
      await _load();
    } catch (_) {
      _snack('Could not edit this activity. Check your access and try again.');
    } finally {
      for (final controller in [
        title,
        category,
        location,
        address,
        cost,
        currency,
        scheduledAt,
      ]) {
        controller.dispose();
      }
    }
  }

  bool _canEditActivity(Map<String, dynamic> activity) =>
      _canContribute &&
      (_role == 'host' ||
          _role == 'co_host' ||
          activity['createdByUserId'] == _userId);

  bool _canEditTransport(Map<String, dynamic> booking) =>
      _canContribute &&
      (_role == 'host' ||
          _role == 'co_host' ||
          booking['createdByUserId'] == _userId);

  Future<void> _addTransport() async {
    final origin = TextEditingController();
    final destination = TextEditingController();
    final price = TextEditingController();
    String mode = 'train';
    final key = GlobalKey<FormState>();
    final submit = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: const Text('Add transport'),
        content: Form(
          key: key,
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              DropdownButtonFormField<String>(
                initialValue: mode,
                decoration: const InputDecoration(labelText: 'Mode'),
                items:
                    const [
                          'flight',
                          'train',
                          'bus',
                          'ferry',
                          'car',
                          'motorbike',
                          'bicycle',
                          'walking',
                          'other',
                        ]
                        .map(
                          (value) => DropdownMenuItem(
                            value: value,
                            child: Text(value),
                          ),
                        )
                        .toList(),
                onChanged: (value) => mode = value ?? 'train',
              ),
              TextFormField(
                controller: origin,
                decoration: const InputDecoration(labelText: 'From'),
                validator: (v) =>
                    (v ?? '').trim().isEmpty ? 'Enter origin' : null,
              ),
              TextFormField(
                controller: destination,
                decoration: const InputDecoration(labelText: 'To'),
                validator: (v) =>
                    (v ?? '').trim().isEmpty ? 'Enter destination' : null,
              ),
              TextFormField(
                controller: price,
                keyboardType: const TextInputType.numberWithOptions(
                  decimal: true,
                ),
                decoration: const InputDecoration(
                  labelText: 'Price (optional)',
                ),
              ),
            ],
          ),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context, false),
            child: const Text('Cancel'),
          ),
          FilledButton(
            onPressed: () {
              if (key.currentState!.validate()) {
                Navigator.pop(context, true);
              }
            },
            child: const Text('Add'),
          ),
        ],
      ),
    );
    if (submit != true) return;
    final amount = price.text.trim().isEmpty
        ? null
        : num.tryParse(price.text.trim());
    if (price.text.trim().isNotEmpty && (amount == null || amount < 0)) {
      _snack('Enter a valid non-negative price.');
      return;
    }
    try {
      await widget.api.post(
        '/api/trips/${widget.tripId}/transport-bookings',
        authenticated: true,
        body: {
          'mode': mode,
          'origin_name': origin.text.trim(),
          'destination_name': destination.text.trim(),
          'currency': 'USD',
          'booking_status': 'planned',
          if (amount != null) 'price': amount,
        },
      );
      await _load();
    } catch (_) {
      _snack('Could not add this transport booking.');
    }
  }

  Future<void> _editTransport(Map<String, dynamic> booking) async {
    final id = booking['id'];
    if (id is! String) return;
    final modeValues = [
      'flight',
      'train',
      'bus',
      'ferry',
      'car',
      'motorbike',
      'bicycle',
      'walking',
      'other',
    ];
    final statusValues = [
      'planned',
      'reserved',
      'ticketed',
      'completed',
      'cancelled',
    ];
    String mode = '${booking['mode'] ?? 'train'}';
    if (!modeValues.contains(mode)) mode = 'other';
    String status =
        '${booking['bookingStatus'] ?? booking['booking_status'] ?? 'planned'}';
    if (!statusValues.contains(status)) status = 'planned';
    final provider = TextEditingController(
      text: '${booking['providerName'] ?? booking['provider_name'] ?? ''}',
    );
    final reference = TextEditingController(
      text:
          '${booking['bookingReference'] ?? booking['booking_reference'] ?? ''}',
    );
    final origin = TextEditingController(
      text: '${booking['originName'] ?? booking['origin_name'] ?? ''}',
    );
    final destination = TextEditingController(
      text:
          '${booking['destinationName'] ?? booking['destination_name'] ?? ''}',
    );
    final departure = TextEditingController(
      text: '${booking['departureAt'] ?? booking['departure_at'] ?? ''}',
    );
    final arrival = TextEditingController(
      text: '${booking['arrivalAt'] ?? booking['arrival_at'] ?? ''}',
    );
    final price = TextEditingController(
      text: '${booking['price'] ?? booking['totalPrice'] ?? ''}',
    );
    final currency = TextEditingController(
      text: '${booking['currency'] ?? 'USD'}',
    );
    final notes = TextEditingController(text: '${booking['notes'] ?? ''}');
    void disposeFields() {
      for (final controller in [
        provider,
        reference,
        origin,
        destination,
        departure,
        arrival,
        price,
        currency,
        notes,
      ]) {
        controller.dispose();
      }
    }

    final key = GlobalKey<FormState>();
    final submit = await showDialog<bool>(
      context: context,
      builder: (dialogContext) => StatefulBuilder(
        builder: (context, refresh) => AlertDialog(
          title: const Text('Edit transport booking'),
          content: SingleChildScrollView(
            child: Form(
              key: key,
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  DropdownButtonFormField<String>(
                    initialValue: mode,
                    decoration: const InputDecoration(labelText: 'Mode'),
                    items: modeValues
                        .map((v) => DropdownMenuItem(value: v, child: Text(v)))
                        .toList(),
                    onChanged: (v) => refresh(() => mode = v ?? mode),
                  ),
                  TextFormField(
                    controller: provider,
                    maxLength: 160,
                    decoration: const InputDecoration(labelText: 'Provider'),
                  ),
                  TextFormField(
                    controller: reference,
                    maxLength: 120,
                    decoration: const InputDecoration(
                      labelText: 'Booking reference',
                    ),
                  ),
                  TextFormField(
                    controller: origin,
                    maxLength: 160,
                    decoration: const InputDecoration(labelText: 'From'),
                    validator: (v) =>
                        (v ?? '').trim().isEmpty ? 'Enter origin' : null,
                  ),
                  TextFormField(
                    controller: destination,
                    maxLength: 160,
                    decoration: const InputDecoration(labelText: 'To'),
                    validator: (v) =>
                        (v ?? '').trim().isEmpty ? 'Enter destination' : null,
                  ),
                  TextFormField(
                    controller: departure,
                    decoration: const InputDecoration(
                      labelText: 'Departure (ISO 8601, optional)',
                    ),
                  ),
                  TextFormField(
                    controller: arrival,
                    decoration: const InputDecoration(
                      labelText: 'Arrival (ISO 8601, optional)',
                    ),
                  ),
                  TextFormField(
                    controller: price,
                    keyboardType: const TextInputType.numberWithOptions(
                      decimal: true,
                    ),
                    decoration: const InputDecoration(labelText: 'Price'),
                    validator: (v) {
                      final x = (v ?? '').trim();
                      final n = x.isEmpty ? null : num.tryParse(x);
                      return x.isNotEmpty && (n == null || n < 0)
                          ? 'Enter a non-negative price'
                          : null;
                    },
                  ),
                  TextFormField(
                    controller: currency,
                    maxLength: 3,
                    decoration: const InputDecoration(labelText: 'Currency'),
                    validator: (v) =>
                        RegExp(r'^[A-Za-z]{3}$').hasMatch((v ?? '').trim())
                        ? null
                        : 'Enter a 3-letter currency',
                  ),
                  DropdownButtonFormField<String>(
                    initialValue: status,
                    decoration: const InputDecoration(
                      labelText: 'Booking status',
                    ),
                    items: statusValues
                        .map((v) => DropdownMenuItem(value: v, child: Text(v)))
                        .toList(),
                    onChanged: (v) => refresh(() => status = v ?? status),
                  ),
                  TextFormField(
                    controller: notes,
                    maxLength: 1000,
                    maxLines: 2,
                    decoration: const InputDecoration(labelText: 'Notes'),
                  ),
                ],
              ),
            ),
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(dialogContext, false),
              child: const Text('Cancel'),
            ),
            FilledButton(
              onPressed: () {
                if (key.currentState!.validate()) {
                  Navigator.pop(dialogContext, true);
                }
              },
              child: const Text('Save'),
            ),
          ],
        ),
      ),
    );
    if (submit != true) {
      disposeFields();
      return;
    }
    DateTime? parseDate(String raw) =>
        raw.trim().isEmpty ? null : DateTime.tryParse(raw.trim());
    final dep = departure.text.trim();
    final arr = arrival.text.trim();
    if ((dep.isNotEmpty && parseDate(dep) == null) ||
        (arr.isNotEmpty && parseDate(arr) == null)) {
      _snack('Enter valid ISO 8601 departure and arrival times.');
      disposeFields();
      return;
    }
    final amount = price.text.trim().isEmpty
        ? null
        : num.parse(price.text.trim());
    try {
      await widget.api.patch(
        '/api/trips/${widget.tripId}/transport-bookings/${Uri.encodeComponent(id)}',
        authenticated: true,
        body: {
          'mode': mode,
          'provider_name': provider.text.trim(),
          'booking_reference': reference.text.trim(),
          'origin_name': origin.text.trim(),
          'destination_name': destination.text.trim(),
          if (dep.isNotEmpty)
            'departure_at': parseDate(dep)!.toUtc().toIso8601String(),
          if (arr.isNotEmpty)
            'arrival_at': parseDate(arr)!.toUtc().toIso8601String(),
          if (amount != null) 'price': amount,
          'currency': currency.text.trim().toUpperCase(),
          'booking_status': status,
          'notes': notes.text.trim(),
        },
      );
      await _load();
    } catch (_) {
      _snack(
        'Could not edit this transport booking. Check your access and try again.',
      );
    } finally {
      disposeFields();
    }
  }

  void _snack(String text) {
    if (mounted) {
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(text)));
    }
  }

  @override
  Widget build(BuildContext context) {
    if (_loading) return const Center(child: CircularProgressIndicator());
    if (_error != null) {
      return Center(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Text(_error!, textAlign: TextAlign.center),
            const SizedBox(height: 12),
            OutlinedButton(onPressed: _load, child: const Text('Retry')),
          ],
        ),
      );
    }
    return RefreshIndicator(
      onRefresh: _load,
      child: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          Row(
            children: [
              Expanded(
                child: Text(
                  _t('Activities', 'Hoạt động'),
                  style: Theme.of(context).textTheme.titleLarge,
                ),
              ),
              if (_canContribute)
                IconButton(
                  tooltip: 'Add activity',
                  onPressed: _addActivity,
                  icon: const Icon(Icons.add),
                ),
            ],
          ),
          if (_activities.isEmpty)
            const Text('No activities yet.')
          else
            ..._activities.map((item) {
              final participants = item['participants'];
              Map? current;
              if (participants is List) {
                for (final participant in participants.whereType<Map>()) {
                  if (participant['userId'] == _userId) {
                    current = participant;
                    break;
                  }
                }
              }
              final cost = item['estimatedCost'] ?? item['estimated_cost'];
              return Card(
                child: ListTile(
                  title: Text('${item['title'] ?? 'Activity'}'),
                  subtitle: Text(
                    '${item['locationName'] ?? item['location_name'] ?? item['category'] ?? ''} · ${current?['status'] ?? 'attendance not set'}',
                  ),
                  trailing: Column(
                    mainAxisSize: MainAxisSize.min,
                    crossAxisAlignment: CrossAxisAlignment.end,
                    children: [
                      if (cost is num) Text('${item['currency'] ?? ''} $cost'),
                      Row(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          if (_canEditActivity(item))
                            IconButton(
                              tooltip: 'Edit activity',
                              onPressed: () => _editActivity(item),
                              icon: const Icon(Icons.edit_outlined),
                            ),
                          if (_userId != null)
                            PopupMenuButton<String>(
                              tooltip: 'Set my attendance',
                              onSelected: (status) =>
                                  _setAttendance(item, status),
                              itemBuilder: (context) => const [
                                PopupMenuItem(
                                  value: 'joined',
                                  child: Text('Join'),
                                ),
                                PopupMenuItem(
                                  value: 'maybe',
                                  child: Text('Maybe'),
                                ),
                                PopupMenuItem(
                                  value: 'declined',
                                  child: Text('Decline'),
                                ),
                              ],
                              icon: const Icon(Icons.how_to_reg_outlined),
                            ),
                        ],
                      ),
                    ],
                  ),
                ),
              );
            }),
          const SizedBox(height: 18),
          Row(
            children: [
              Expanded(
                child: Text(
                  _t('Transport', 'Di chuyển'),
                  style: Theme.of(context).textTheme.titleLarge,
                ),
              ),
              if (_canContribute)
                IconButton(
                  tooltip: 'Add transport',
                  onPressed: _addTransport,
                  icon: const Icon(Icons.add),
                ),
            ],
          ),
          if (_transport.isEmpty)
            const Text('No transport bookings yet.')
          else
            ..._transport.map(
              (item) => Card(
                child: ListTile(
                  leading: const Icon(Icons.directions_transit),
                  title: Text(
                    '${item['originName'] ?? item['origin_name'] ?? ''} → ${item['destinationName'] ?? item['destination_name'] ?? ''}',
                  ),
                  subtitle: Text(
                    '${item['mode'] ?? 'Transport'} · ${item['bookingStatus'] ?? item['booking_status'] ?? 'planned'}',
                  ),
                  trailing: Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      if ((item['price'] ?? item['totalPrice']) is num)
                        Text(
                          '${item['currency'] ?? ''} ${item['price'] ?? item['totalPrice']}',
                        ),
                      if (_canEditTransport(item))
                        IconButton(
                          tooltip: 'Edit transport booking',
                          onPressed: () => _editTransport(item),
                          icon: const Icon(Icons.edit_outlined),
                        ),
                    ],
                  ),
                ),
              ),
            ),
        ],
      ),
    );
  }
}
