import 'package:material_ui/material_ui.dart';

import '../app_language.dart';

/// Displays server-provided estimates when a plan cannot meet its budget.
/// These are advisory values, not verified venue or booking prices.
class PlanningBudgetEstimate extends StatelessWidget {
  const PlanningBudgetEstimate({super.key, required this.params});

  final Map<String, dynamic> params;

  String _text(BuildContext context, String en, String vi) =>
      AppLanguage.text(context, en, vi);

  String _money(num value, String currency) {
    final whole = value.round().toString();
    final grouped = whole.replaceAllMapped(
      RegExp(r'\B(?=(\d{3})+(?!\d))'),
      (_) => ',',
    );
    return '$currency $grouped';
  }

  @override
  Widget build(BuildContext context) {
    final estimate = params['estimated_total'];
    if (estimate is! num || !estimate.isFinite) return const SizedBox.shrink();
    final rawCurrency = params['currency'];
    final currency =
        rawCurrency is String && RegExp(r'^[A-Z]{3}$').hasMatch(rawCurrency)
        ? rawCurrency
        : 'VND';
    const categories = [
      ('accommodation', 'Accommodation', 'Lưu trú'),
      ('food', 'Food', 'Ăn uống'),
      ('activities', 'Activities', 'Hoạt động'),
      ('transport', 'Transport', 'Di chuyển'),
      ('contingency', 'Contingency', 'Dự phòng'),
    ];

    return Card(
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text(
              _text(context, 'Estimated budget breakdown', 'Chi tiết dự toán'),
              style: Theme.of(context).textTheme.titleMedium,
            ),
            const SizedBox(height: 8),
            Text(
              _text(
                context,
                'These are estimates; AI-suggested prices are unverified.',
                'Đây là các khoản dự toán; giá AI đề xuất chưa được xác minh.',
              ),
              style: Theme.of(context).textTheme.bodySmall,
            ),
            const SizedBox(height: 12),
            for (final (key, english, vietnamese) in categories)
              if (params[key] case final num value when value.isFinite)
                _row(
                  context,
                  _text(context, english, vietnamese),
                  value,
                  currency,
                ),
            const Divider(),
            _row(
              context,
              _text(context, 'Estimated total', 'Tổng dự toán'),
              estimate,
              currency,
              emphasized: true,
            ),
            if (params['budget_total'] case final num budget
                when budget.isFinite) ...[
              _row(
                context,
                _text(context, 'Your budget', 'Ngân sách'),
                budget,
                currency,
              ),
              if (estimate > budget)
                _row(
                  context,
                  _text(context, 'Over budget', 'Vượt ngân sách'),
                  estimate - budget,
                  currency,
                  emphasized: true,
                ),
            ],
          ],
        ),
      ),
    );
  }

  Widget _row(
    BuildContext context,
    String label,
    num amount,
    String currency, {
    bool emphasized = false,
  }) => Padding(
    padding: const EdgeInsets.symmetric(vertical: 3),
    child: Row(
      children: [
        Expanded(
          child: Text(
            label,
            style: emphasized
                ? const TextStyle(fontWeight: FontWeight.w700)
                : null,
          ),
        ),
        Text(
          _money(amount, currency),
          style: emphasized
              ? const TextStyle(fontWeight: FontWeight.w700)
              : null,
        ),
      ],
    ),
  );
}
