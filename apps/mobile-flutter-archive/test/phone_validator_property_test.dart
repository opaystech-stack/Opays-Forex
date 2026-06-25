import 'dart:math';

import 'package:flutter_test/flutter_test.dart';
import 'package:opaysbiz/features/auth/domain/phone_validator.dart';

/// Test basé sur les propriétés pour le `PhoneValidator`.
///
/// **Feature: mobile-merchant-suite, Property 1**
/// *Validation du format de téléphone international*
///
/// Pour tout texte saisi comme numéro de téléphone, le `PhoneValidator`
/// l'accepte si et seulement si c'est un numéro international valide à
/// indicatif pays (préfixe `+` suivi d'un indicatif et d'un nombre de chiffres
/// valide), et le rejette sinon.
///
/// **Validates: Requirements 1.2**
///
/// La bibliothèque PBT `glados` n'est pas installable dans ce projet (conflit
/// irréductible : `flutter_test` épingle `test_api 0.7.11`, le paquet `test`
/// requis par `glados` exige `analyzer >= 8` alors que `freezed` plafonne
/// `analyzer < 8`). Le test ci-dessous implémente donc une propriété aléatoire
/// avec ses propres générateurs (≥ 100 itérations), sans dépendance nouvelle.

/// Séparateurs de mise en forme tolérés et ignorés par le validateur.
const List<String> _separators = <String>[' ', '-', '.', '(', ')'];

/// Nombre d'itérations par catégorie de génération (≥ 100 au total, et de loin).
const int _iterations = 400;

/// Génère une chaîne de [n] chiffres aléatoires (peut commencer par `0`).
String _digits(Random r, int n) {
  final sb = StringBuffer();
  for (var i = 0; i < n; i++) {
    sb.write(r.nextInt(10));
  }
  return sb.toString();
}

/// Génère un bloc de chiffres significatifs valides : longueur 8..15, premier
/// chiffre (indicatif pays) non nul.
String _validDigits(Random r) {
  final total = 8 + r.nextInt(8); // 8..15 inclus
  final sb = StringBuffer()..write(1 + r.nextInt(9)); // 1..9
  for (var i = 1; i < total; i++) {
    sb.write(r.nextInt(10));
  }
  return sb.toString();
}

/// Insère aléatoirement des séparateurs de mise en forme entre les chiffres,
/// sans modifier le nombre de chiffres significatifs.
String _withSeparators(String digits, Random r) {
  final sb = StringBuffer();
  for (var i = 0; i < digits.length; i++) {
    sb.write(digits[i]);
    final notLast = i < digits.length - 1;
    if (notLast && r.nextInt(3) == 0) {
      sb.write(_separators[r.nextInt(_separators.length)]);
    }
  }
  return sb.toString();
}

/// Génère une entrée nécessairement invalide selon la catégorie [kind] (0..5).
String _invalidNumber(Random r, int kind) {
  switch (kind) {
    case 0:
      // Format local : chiffres sans préfixe `+`.
      return _digits(r, 8 + r.nextInt(8));
    case 1:
      // Caractère interdit (lettre) inséré dans un numéro sinon valide.
      final base = _validDigits(r);
      final pos = r.nextInt(base.length + 1);
      final letter = String.fromCharCode(0x61 + r.nextInt(26));
      return '+${base.substring(0, pos)}$letter${base.substring(pos)}';
    case 2:
      // Trop peu de chiffres significatifs (1..7).
      return '+${_digits(r, 1 + r.nextInt(7))}';
    case 3:
      // Trop de chiffres significatifs (16..20).
      return '+${_digits(r, 16 + r.nextInt(5))}';
    case 4:
      // Indicatif pays commençant par `0` (longueur totale 8..15).
      return '+0${_digits(r, 7 + r.nextInt(8))}';
    default:
      // Chaîne vide ou uniquement des espaces.
      return r.nextBool() ? '' : '   ';
  }
}

void main() {
  group('Feature: mobile-merchant-suite, Property 1', () {
    test(
      'Validation du format de téléphone international (Validates: Requirements 1.2)',
      () {
        final r = Random(0xB12);

        for (var i = 0; i < _iterations; i++) {
          // ---- Cas VALIDE : doit être accepté et normalisé en `+<chiffres>`.
          final digits = _validDigits(r);
          final leading = r.nextBool() ? '  ' : '';
          final trailing = r.nextBool() ? ' ' : '';
          final validInput = '$leading+${_withSeparators(digits, r)}$trailing';

          expect(
            PhoneValidator.isValid(validInput),
            isTrue,
            reason: 'Numéro international valide rejeté : "$validInput"',
          );
          expect(
            PhoneValidator.normalize(validInput),
            '+$digits',
            reason: 'Normalisation E.164 incorrecte pour : "$validInput"',
          );

          // ---- Cas INVALIDE : doit être rejeté (isValid == false).
          final invalidInput = _invalidNumber(r, i % 6);

          expect(
            PhoneValidator.isValid(invalidInput),
            isFalse,
            reason: 'Entrée invalide acceptée à tort : "$invalidInput"',
          );
          expect(
            PhoneValidator.normalize(invalidInput),
            isNull,
            reason: 'Normalisation non nulle pour une entrée invalide : "$invalidInput"',
          );
        }

        // `null` est également une entrée invalide (fonction totale).
        expect(PhoneValidator.isValid(null), isFalse);
        expect(PhoneValidator.normalize(null), isNull);
      },
    );
  });
}
