import 'dart:convert';

import 'package:flutter/services.dart';

int? parseMileage(String? input) {
  final value = input?.trim() ?? '';
  if (!RegExp(r'^(?:\d{1,6}|\d{1,3}[.,]\d{3})$').hasMatch(value)) return null;
  return int.tryParse(value.replaceAll(RegExp(r'[.,]'), ''));
}

String formatMileage(Object value) => value.toString().replaceAllMapped(
  RegExp(r'\B(?=(\d{3})+(?!\d))'),
  (_) => '.',
);

final mileageFormatter = TextInputFormatter.withFunction((oldValue, newValue) {
  final raw = newValue.text;
  final parsed = parseMileage(raw);
  if (raw.isEmpty) return newValue;
  if (oldValue.text.isEmpty && parsed == null) return oldValue;
  if (!RegExp(r'^[0-9.]*$').hasMatch(raw) && parsed == null) return oldValue;
  final digits = raw.replaceAll(RegExp(r'[.,]'), '');
  if (raw.length > oldValue.text.length &&
      digits == oldValue.text.replaceAll('.', '')) {
    return oldValue;
  }
  if (digits.length > 6) return oldValue;
  final formatted = formatMileage(digits);
  final offset = newValue.selection.extentOffset.clamp(0, raw.length).toInt();
  final count = raw.substring(0, offset).replaceAll(RegExp(r'[.,]'), '').length;
  var caret = 0;
  for (var seen = 0; caret < formatted.length && seen < count; caret++) {
    if (formatted[caret] != '.') seen++;
  }
  return TextEditingValue(
    text: formatted,
    selection: TextSelection.collapsed(offset: caret),
  );
});

String? mileageError(String? input, {bool allowEmpty = false, int? previous}) {
  final value = input?.trim() ?? '';
  if (value.isEmpty && allowEmpty) return null;
  final reading = parseMileage(value);
  if (reading == null) {
    return 'Ingresa un kilometraje entero de 0 a 999.999 km.';
  }
  if (previous != null && reading <= previous) {
    return 'El nuevo kilometraje debe ser mayor que el último registrado.';
  }
  return null;
}

String? emailError(String? input) {
  final value = input?.trim() ?? '';
  return value.length > 254 ||
          !RegExp(r'^[^\s@]+@[^\s@]+\.[^\s@]+$').hasMatch(value)
      ? 'Ingresa un correo electrónico válido.'
      : null;
}

String? passwordError(String? input, {bool creating = false}) {
  final value = input ?? '';
  if (value.isEmpty) return 'Ingresa tu contraseña.';
  if (creating && value.runes.length < 8) {
    return 'Usa al menos ocho caracteres.';
  }
  if (utf8.encode(value).length > 72) {
    return 'La contraseña supera el tamaño permitido.';
  }
  return null;
}
