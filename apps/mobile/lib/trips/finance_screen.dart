import 'package:material_ui/material_ui.dart';

import '../app_language.dart';
import '../api_client.dart';

class TripFinanceScreen extends StatefulWidget {
  const TripFinanceScreen({super.key, required this.tripId, required this.api});
  final String tripId;
  final ApiClient api;

  @override
  State<TripFinanceScreen> createState() => _TripFinanceScreenState();
}

class _TripFinanceScreenState extends State<TripFinanceScreen> {
  String _t(String en, String vi) => AppLanguage.text(context, en, vi);

  String _categoryLabel(Object? value) => switch ('$value') {
    'accommodation' => _t('Accommodation', 'Lưu trú'),
    'food' => _t('Food', 'Ăn uống'),
    'activity' => _t('Activity', 'Hoạt động'),
    'transport' => _t('Transport', 'Di chuyển'),
    'shopping' => _t('Shopping', 'Mua sắm'),
    'other' => _t('Other', 'Khác'),
    _ => _t('Other', 'Khác'),
  };

  String _statusLabel(Object? value) => switch ('$value') {
    'pending_review' => _t('Pending review', 'Chờ duyệt'),
    'approved' => _t('Approved', 'Đã duyệt'),
    'rejected' => _t('Rejected', 'Từ chối'),
    'owed' => _t('Owed', 'Còn nợ'),
    'settled' => _t('Settled', 'Đã thanh toán'),
    'waived' => _t('Waived', 'Đã miễn'),
    _ => '$value',
  };
  bool _loading = true;
  bool _submitting = false;
  bool _canReview = false;
  bool _canContribute = false;
  String? _userId;
  String? _error;
  List<Map<String, dynamic>> _expenses = [];
  List<Map<String, dynamic>> _members = [];

  @override
  void initState() {
    super.initState();
    _load();
  }

  List<Map<String, dynamic>> _rows(Map<String, dynamic> payload) {
    final rows = payload['items'] ?? payload['expenses'] ?? payload['data'];
    return rows is List ? rows.whereType<Map<String, dynamic>>().toList() : [];
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final results = await Future.wait([
        widget.api.get(
          '/api/trips/${widget.tripId}/expenses',
          authenticated: true,
        ),
        widget.api.get(
          '/api/trips/${widget.tripId}/workspace',
          authenticated: true,
        ),
      ]);
      final result = results[0];
      final workspace = results[1];
      final permissions = workspace['permissions'];
      final members = workspace['members'];
      final membership = workspace['membership'];
      if (mounted) {
        setState(() {
          _expenses = _rows(result);
          _canReview =
              permissions is Map && permissions['reviewSubmissions'] == true;
          _canContribute =
              permissions is Map && permissions['contribute'] == true;
          _userId = membership is Map ? membership['userId'] as String? : null;
          _members = members is List
              ? members.whereType<Map<String, dynamic>>().where((member) {
                  return member['status'] == 'active' &&
                      member['userId'] is String;
                }).toList()
              : [];
          _loading = false;
        });
      }
    } catch (_) {
      if (mounted) {
        setState(() {
          _error = _t(
            'Could not load trip expenses.',
            'Không thể tải các khoản chi.',
          );
          _loading = false;
        });
      }
    }
  }

  Future<void> _review(Map<String, dynamic> expense, String status) async {
    final id = expense['id'];
    if (id is! String || !_canReview) return;
    setState(() => _submitting = true);
    try {
      await widget.api.patch(
        '/api/trips/${widget.tripId}/expenses/$id',
        authenticated: true,
        body: {'status': status},
      );
      await _load();
    } catch (_) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text(
              _t(
                'Could not update expense review status.',
                'Không thể cập nhật trạng thái duyệt khoản chi.',
              ),
            ),
          ),
        );
      }
    } finally {
      if (mounted) setState(() => _submitting = false);
    }
  }

  Future<void> _settle(
    Map<String, dynamic> expense,
    Map split,
    String status,
  ) async {
    final expenseId = expense['id'];
    final splitId = split['id'];
    if (expenseId is! String || splitId is! String) return;
    try {
      await widget.api.patch(
        '/api/trips/${widget.tripId}/expenses/$expenseId/splits/$splitId',
        authenticated: true,
        body: {'status': status},
      );
      await _load();
    } catch (_) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text(
              _t(
                'Could not update this split.',
                'Không thể cập nhật phần chia này.',
              ),
            ),
          ),
        );
      }
    }
  }

  Future<void> _addExpense() async {
    final title = TextEditingController();
    final amount = TextEditingController();
    final form = GlobalKey<FormState>();
    String category = 'other';
    String strategy = 'equal';
    final memberIds = _members
        .map((member) => member['userId'] as String)
        .toList(growable: false);
    final selectedIds = memberIds.toSet();
    final splitFields = <String, TextEditingController>{
      for (final id in memberIds) id: TextEditingController(),
    };
    final accepted = await showDialog<bool>(
      context: context,
      builder: (dialogContext) => StatefulBuilder(
        builder: (context, refresh) => AlertDialog(
          title: Text(_t('Add expense', 'Thêm khoản chi')),
          content: SizedBox(
            width: 480,
            child: Form(
              key: form,
              child: SingleChildScrollView(
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    TextFormField(
                      controller: title,
                      maxLength: 160,
                      decoration: InputDecoration(
                        labelText: _t('Description', 'Mô tả'),
                      ),
                      validator: (v) => (v ?? '').trim().isEmpty
                          ? _t('Enter a description', 'Nhập mô tả')
                          : null,
                    ),
                    TextFormField(
                      controller: amount,
                      keyboardType: const TextInputType.numberWithOptions(
                        decimal: true,
                      ),
                      decoration: InputDecoration(
                        labelText: _t('Amount', 'Số tiền'),
                      ),
                      validator: (v) {
                        final n = num.tryParse((v ?? '').trim());
                        return n == null || n <= 0
                            ? _t(
                                'Enter an amount above zero',
                                'Nhập số tiền lớn hơn 0',
                              )
                            : null;
                      },
                    ),
                    DropdownButtonFormField<String>(
                      initialValue: category,
                      decoration: InputDecoration(
                        labelText: _t('Category', 'Danh mục'),
                      ),
                      items: [
                        DropdownMenuItem(
                          value: 'accommodation',
                          child: Text(_t('Accommodation', 'Lưu trú')),
                        ),
                        DropdownMenuItem(
                          value: 'food',
                          child: Text(_t('Food', 'Ăn uống')),
                        ),
                        DropdownMenuItem(
                          value: 'activity',
                          child: Text(_t('Activity', 'Hoạt động')),
                        ),
                        DropdownMenuItem(
                          value: 'transport',
                          child: Text(_t('Transport', 'Di chuyển')),
                        ),
                        DropdownMenuItem(
                          value: 'shopping',
                          child: Text(_t('Shopping', 'Mua sắm')),
                        ),
                        DropdownMenuItem(
                          value: 'other',
                          child: Text(_t('Other', 'Khác')),
                        ),
                      ],
                      onChanged: (v) => refresh(() => category = v ?? 'other'),
                    ),
                    DropdownButtonFormField<String>(
                      initialValue: strategy,
                      decoration: InputDecoration(
                        labelText: _t('Split strategy', 'Cách chia'),
                      ),
                      items: [
                        DropdownMenuItem(
                          value: 'equal',
                          child: Text(_t('Split equally', 'Chia đều')),
                        ),
                        DropdownMenuItem(
                          value: 'custom',
                          child: Text(
                            _t('Custom amounts', 'Nhập số tiền riêng'),
                          ),
                        ),
                      ],
                      onChanged: (value) =>
                          refresh(() => strategy = value ?? 'equal'),
                    ),
                    if (memberIds.isNotEmpty) ...[
                      Align(
                        alignment: Alignment.centerLeft,
                        child: Padding(
                          padding: EdgeInsets.only(top: 12),
                          child: Text(_t('Participants', 'Người tham gia')),
                        ),
                      ),
                      for (final member in _members)
                        CheckboxListTile(
                          dense: true,
                          contentPadding: EdgeInsets.zero,
                          value: selectedIds.contains(member['userId']),
                          title: Text(
                            '${member['displayName'] ?? member['email'] ?? _t('Trip member', 'Thành viên chuyến đi')}',
                          ),
                          onChanged: (checked) => refresh(() {
                            final id = member['userId'] as String;
                            if (checked == true) {
                              selectedIds.add(id);
                            } else {
                              selectedIds.remove(id);
                            }
                          }),
                        ),
                      if (strategy == 'custom')
                        for (final member in _members)
                          if (selectedIds.contains(member['userId']))
                            TextFormField(
                              controller:
                                  splitFields[member['userId'] as String],
                              keyboardType:
                                  const TextInputType.numberWithOptions(
                                    decimal: true,
                                  ),
                              decoration: InputDecoration(
                                labelText:
                                    '${_t('Share for', 'Phần của')} ${member['displayName'] ?? member['email'] ?? _t('Trip member', 'Thành viên chuyến đi')}',
                              ),
                              validator: (value) {
                                if (!selectedIds.contains(member['userId'])) {
                                  return null;
                                }
                                final parsed = num.tryParse(
                                  (value ?? '').trim(),
                                );
                                return parsed == null || parsed <= 0
                                    ? _t(
                                        'Enter a share above zero',
                                        'Nhập phần chia lớn hơn 0',
                                      )
                                    : null;
                              },
                            ),
                    ],
                  ],
                ),
              ),
            ),
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(dialogContext, false),
              child: Text(_t('Cancel', 'Hủy')),
            ),
            FilledButton(
              onPressed: () {
                if (form.currentState!.validate()) {
                  Navigator.pop(dialogContext, true);
                }
              },
              child: Text(_t('Save', 'Lưu')),
            ),
          ],
        ),
      ),
    );
    if (accepted != true) {
      for (final field in splitFields.values) {
        field.dispose();
      }
      title.dispose();
      amount.dispose();
      return;
    }
    final total = num.parse(amount.text.trim());
    final customSplits = strategy == 'custom'
        ? selectedIds
              .map(
                (id) => {
                  'user_id': id,
                  'amount': num.parse(splitFields[id]!.text.trim()),
                },
              )
              .toList()
        : <Map<String, dynamic>>[];
    final customTotal = customSplits.fold<num>(
      0,
      (sum, split) => sum + (split['amount'] as num),
    );
    if (selectedIds.isEmpty ||
        (strategy == 'custom' && (customTotal - total).abs() > 0.01)) {
      for (final field in splitFields.values) {
        field.dispose();
      }
      title.dispose();
      amount.dispose();
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text(
              _t(
                'Select participants and make custom shares equal the total.',
                'Chọn người tham gia và đảm bảo tổng các phần bằng số tiền.',
              ),
            ),
          ),
        );
      }
      return;
    }
    setState(() => _submitting = true);
    try {
      await widget.api.post(
        '/api/trips/${widget.tripId}/expenses',
        authenticated: true,
        body: {
          'title': title.text.trim(),
          'amount': num.parse(amount.text.trim()),
          'currency': 'VND',
          'expense_type': category,
          'split_strategy': strategy,
          'participant_user_ids': selectedIds.toList(),
          if (strategy == 'custom') 'splits': customSplits,
        },
      );
      await _load();
    } catch (_) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text(
              _t(
                'Could not save expense. Check your access and try again.',
                'Không thể lưu khoản chi. Kiểm tra quyền truy cập rồi thử lại.',
              ),
            ),
          ),
        );
      }
    } finally {
      if (mounted) setState(() => _submitting = false);
      for (final field in splitFields.values) {
        field.dispose();
      }
      title.dispose();
      amount.dispose();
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
            Text(_error!),
            const SizedBox(height: 12),
            OutlinedButton(
              onPressed: _load,
              child: Text(_t('Retry', 'Thử lại')),
            ),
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
                  _t('Expenses', 'Khoản chi'),
                  style: Theme.of(context).textTheme.headlineSmall,
                ),
              ),
              if (_canContribute)
                IconButton(
                  tooltip: _t('Add expense', 'Thêm khoản chi'),
                  onPressed: _submitting ? null : _addExpense,
                  icon: const Icon(Icons.add),
                ),
            ],
          ),
          if (_submitting) const LinearProgressIndicator(),
          if (_expenses.isEmpty)
            Padding(
              padding: EdgeInsets.symmetric(vertical: 32),
              child: Center(
                child: Text(
                  _t('No expenses recorded yet.', 'Chưa có khoản chi nào.'),
                ),
              ),
            ),
          ..._expenses.map((expense) {
            final splits = expense['splits'];
            final status = '${expense['status'] ?? ''}';
            return Card(
              child: Padding(
                padding: const EdgeInsets.all(12),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    ListTile(
                      contentPadding: EdgeInsets.zero,
                      leading: const Icon(Icons.receipt_long_outlined),
                      title: Text(
                        '${expense['title'] ?? _t('Expense', 'Khoản chi')}',
                      ),
                      subtitle: Text(
                        '${_categoryLabel(expense['expenseType'] ?? expense['expense_type'] ?? 'other')} · ${expense['currency'] ?? 'USD'} ${expense['amount'] ?? '—'}',
                      ),
                      trailing: Text(_statusLabel(status)),
                    ),
                    if (_canReview && status == 'pending_review')
                      Wrap(
                        spacing: 8,
                        children: [
                          OutlinedButton(
                            onPressed: _submitting
                                ? null
                                : () => _review(expense, 'approved'),
                            child: Text(_t('Approve', 'Duyệt')),
                          ),
                          OutlinedButton(
                            onPressed: _submitting
                                ? null
                                : () => _review(expense, 'rejected'),
                            child: Text(_t('Reject', 'Từ chối')),
                          ),
                        ],
                      ),
                    if (splits is List)
                      ...splits.whereType<Map>().map((split) {
                        final splitStatus = '${split['status'] ?? ''}';
                        final splitUserId = split['userId'] ?? split['user_id'];
                        final canSettle =
                            _canReview ||
                            (_userId != null && splitUserId == _userId);
                        return ListTile(
                          dense: true,
                          title: Text(
                            'Share · ${expense['currency'] ?? 'USD'} ${split['amount'] ?? '—'}',
                          ),
                          subtitle: Text(
                            [
                              _statusLabel(splitStatus),
                              if (splitUserId == _userId)
                                _t('your share', 'phần của bạn'),
                            ].join(' · '),
                          ),
                          trailing: splitStatus == 'owed' && canSettle
                              ? Wrap(
                                  children: [
                                    IconButton(
                                      tooltip: _t(
                                        'Mark settled',
                                        'Đánh dấu đã thanh toán',
                                      ),
                                      onPressed: () =>
                                          _settle(expense, split, 'settled'),
                                      icon: const Icon(
                                        Icons.check_circle_outline,
                                      ),
                                    ),
                                    IconButton(
                                      tooltip: _t(
                                        'Waive share',
                                        'Miễn khoản chia',
                                      ),
                                      onPressed: () =>
                                          _settle(expense, split, 'waived'),
                                      icon: const Icon(
                                        Icons.remove_circle_outline,
                                      ),
                                    ),
                                  ],
                                )
                              : null,
                        );
                      }),
                  ],
                ),
              ),
            );
          }),
        ],
      ),
    );
  }
}
