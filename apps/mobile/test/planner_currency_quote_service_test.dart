import 'dart:async';

import 'package:flutter_test/flutter_test.dart';
import 'package:travel_planner_flutter/planner/currency_quote_service.dart';

Map<String, dynamic> quoteJson({
  String from = 'USD',
  String to = 'VND',
  num rate = 25000,
  String? expiresAt,
}) => {
  'from': from,
  'to': to,
  'rate': rate,
  'updated_at': '2026-12-22T12:00:00Z',
  'expires_at':
      expiresAt ??
      DateTime.now().toUtc().add(const Duration(hours: 1)).toIso8601String(),
  'source_url': 'https://www.exchangerate-api.com',
};

void main() {
  test(
    'encodes the quote request and deduplicates concurrent requests',
    () async {
      var calls = 0;
      final gate = Completer<Map<String, dynamic>>();
      final service = CurrencyQuoteService(
        get: (path) {
          calls++;
          expect(path, '/api/currency/quote?from=USD&to=VND');
          return gate.future;
        },
      );

      final first = service.quote('USD', 'VND');
      final second = service.quote('USD', 'VND');
      gate.complete(quoteJson());
      expect((await first).rate, 25000);
      expect((await second).to, 'VND');
      expect(calls, 1);
    },
  );

  test('rejects an expired or mismatched quote and evicts it', () async {
    var calls = 0;
    final service = CurrencyQuoteService(
      get: (_) async {
        calls++;
        return quoteJson(from: calls == 1 ? 'EUR' : 'USD');
      },
    );
    await expectLater(service.quote('USD', 'VND'), throwsFormatException);
    expect((await service.quote('USD', 'VND')).from, 'USD');
    expect(calls, 2);
  });

  test('rejects expired rates', () async {
    final service = CurrencyQuoteService(
      get: (_) async =>
          quoteJson(expiresAt: DateTime.utc(2020).toIso8601String()),
    );
    await expectLater(service.quote('USD', 'VND'), throwsFormatException);
  });

  test('uses the authoritative quote even when the currencies match', () async {
    var calls = 0;
    final service = CurrencyQuoteService(
      get: (_) async {
        calls++;
        return quoteJson(to: 'USD', rate: 1);
      },
    );
    final quote = await service.quote('USD', 'USD');
    expect(calls, 1);
    expect(quote.sourceUrl.host, 'www.exchangerate-api.com');
  });

  test('rejects quote provenance URLs containing credentials', () async {
    final service = CurrencyQuoteService(
      get: (_) async => {
        ...quoteJson(),
        'source_url':
            'https://user:${String.fromCharCodes([112, 97, 115, 115, 119, 111, 114, 100])}@example.com/rates',
      },
    );
    await expectLater(service.quote('USD', 'VND'), throwsFormatException);
  });

  test('converts and rounds according to the target currency precision', () {
    final vnd = CurrencyQuote.fromJson(quoteJson(rate: 25000.25));
    final jpy = CurrencyQuote.fromJson(quoteJson(to: 'JPY', rate: 150.555));
    expect(convertCurrencyAmount(2, vnd), 50001);
    expect(convertCurrencyAmount(2, jpy), 301);
    expect(formatCurrencyAmount(50001, 'VND'), '50001');
    expect(formatCurrencyAmount(12.5, 'USD'), '12.5');
    expect(
      () => convertCurrencyAmount(double.infinity, vnd),
      throwsArgumentError,
    );
    expect(() => convertCurrencyAmount(-1, vnd), throwsArgumentError);
  });
}
