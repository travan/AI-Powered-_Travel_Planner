import 'dart:async';

import '../api_client.dart';

typedef CurrencyQuoteGetter = Future<Map<String, dynamic>> Function(
  String path,
);

class CurrencyQuote {
  const CurrencyQuote({
    required this.from,
    required this.to,
    required this.rate,
    required this.updatedAt,
    required this.expiresAt,
    required this.sourceUrl,
  });

  final String from;
  final String to;
  final double rate;
  final DateTime updatedAt;
  final DateTime expiresAt;
  final Uri sourceUrl;

  factory CurrencyQuote.fromJson(Map<String, dynamic> json) {
    final from = json['from'];
    final to = json['to'];
    final rate = json['rate'];
    final updated = json['updated_at'];
    final expires = json['expires_at'];
    final source = json['source_url'];
    if (from is! String ||
        to is! String ||
        rate is! num ||
        updated is! String ||
        expires is! String ||
        source is! String) {
      throw const FormatException('Invalid currency quote response.');
    }
    final updatedAt = DateTime.tryParse(updated);
    final expiresAt = DateTime.tryParse(expires);
    final sourceUrl = Uri.tryParse(source);
    if (updatedAt == null ||
        expiresAt == null ||
        !expiresAt.isAfter(updatedAt) ||
        sourceUrl == null ||
        sourceUrl.scheme != 'https' ||
        sourceUrl.host.isEmpty ||
        sourceUrl.userInfo.isNotEmpty ||
        !rate.toDouble().isFinite ||
        rate <= 0) {
      throw const FormatException('Invalid currency quote response.');
    }
    return CurrencyQuote(
      from: from,
      to: to,
      rate: rate.toDouble(),
      updatedAt: updatedAt,
      expiresAt: expiresAt,
      sourceUrl: sourceUrl,
    );
  }
}

class CurrencyQuoteService {
  CurrencyQuoteService({CurrencyQuoteGetter? get})
    : _get = get ?? ((path) => ApiClient.instance.get(path));

  static const supportedCurrencies = <String>{
    'USD',
    'VND',
    'EUR',
    'GBP',
    'JPY',
    'AUD',
    'CAD',
    'SGD',
    'THB',
  };

  final CurrencyQuoteGetter _get;
  final Map<String, Future<CurrencyQuote>> _quotes = {};

  Future<CurrencyQuote> quote(String from, String to) async {
    if (!supportedCurrencies.contains(from) ||
        !supportedCurrencies.contains(to)) {
      throw const FormatException('Unsupported currency.');
    }
    final key = '$from:$to';
    final cached = _quotes[key];
    if (cached != null) {
      try {
        final value = await cached;
        if (value.expiresAt.isAfter(DateTime.now().toUtc())) return value;
      } catch (_) {
        _quotes.remove(key);
        rethrow;
      }
      _quotes.remove(key);
    }
    final pending = _fetch(from, to);
    _quotes[key] = pending;
    try {
      final value = await pending;
      if (!value.expiresAt.isAfter(DateTime.now().toUtc())) {
        throw const FormatException('Currency quote has expired.');
      }
      return value;
    } catch (_) {
      _quotes.remove(key);
      rethrow;
    }
  }

  Future<CurrencyQuote> _fetch(String from, String to) async {
    final path =
        '/api/currency/quote?from=${Uri.encodeQueryComponent(from)}'
        '&to=${Uri.encodeQueryComponent(to)}';
    final quote = CurrencyQuote.fromJson(await _get(path));
    if (quote.from != from || quote.to != to) {
      throw const FormatException('Currency quote pair does not match.');
    }
    return quote;
  }
}

double convertCurrencyAmount(double amount, CurrencyQuote quote) {
  if (!amount.isFinite ||
      amount < 0 ||
      !quote.rate.isFinite ||
      quote.rate <= 0) {
    throw ArgumentError(
      'Amount must be finite and non-negative; exchange rate must be finite and positive.',
    );
  }
  final fractionDigits = _currencyFractionDigits[quote.to] ?? 2;
  final scale = _pow10(fractionDigits);
  final converted = amount * quote.rate;
  if (!converted.isFinite) throw ArgumentError('Converted amount overflowed.');
  final scaled = converted * scale;
  if (!scaled.isFinite) throw ArgumentError('Converted amount overflowed.');
  final rounded = scaled.roundToDouble() / scale;
  if (!rounded.isFinite) throw ArgumentError('Converted amount overflowed.');
  return rounded;
}

String formatCurrencyAmount(double amount, String currency) {
  if (!amount.isFinite || amount < 0) {
    throw ArgumentError('Amount must be finite and non-negative.');
  }
  final digits = _currencyFractionDigits[currency] ?? 2;
  final fixed = amount.toStringAsFixed(digits);
  if (digits == 0) return fixed;
  return fixed.replaceFirst(RegExp(r'0+$'), '').replaceFirst(RegExp(r'\.$'), '');
}

const _currencyFractionDigits = <String, int>{'JPY': 0, 'VND': 0};

double _pow10(int digits) {
  var value = 1.0;
  for (var i = 0; i < digits; i++) {
    value *= 10;
  }
  return value;
}
