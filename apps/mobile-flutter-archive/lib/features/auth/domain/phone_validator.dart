/// Validation du format de téléphone international à indicatif pays.
///
/// Couche `domain` pure (aucune dépendance, fonction totale) — miroir de la
/// règle d'inscription côté Backend. Conforme au Requirement 1.2 : l'App_Mobile
/// accepte le format international à indicatif pays (ex. `+243...`) et rejette
/// tout autre format.
///
/// Le format de référence est E.164 : un préfixe `+`, suivi de l'indicatif pays
/// puis du numéro national, pour un total de 8 à 15 chiffres significatifs.
/// L'indicatif pays ne peut pas commencer par `0`.
///
/// La validation est tolérante à la saisie : les séparateurs usuels (espaces,
/// tirets, points, parenthèses) sont ignorés. Tout autre caractère invalide le
/// numéro.
class PhoneValidator {
  const PhoneValidator._();

  /// Nombre minimal de chiffres significatifs (indicatif + national).
  static const int _minDigits = 8;

  /// Nombre maximal de chiffres significatifs (limite E.164).
  static const int _maxDigits = 15;

  /// Séparateurs de mise en forme tolérés et ignorés lors de la validation.
  static const String _allowedSeparators = ' -.()';

  /// Retourne `true` si et seulement si [input] est un numéro international
  /// valide à indicatif pays, `false` sinon. Fonction totale : tout texte
  /// (y compris vide) produit un résultat booléen, jamais d'exception.
  static bool isValid(String? input) => normalize(input) != null;

  /// Normalise [input] vers la forme canonique E.164 (`+` suivi des chiffres),
  /// ou retourne `null` si le numéro est invalide.
  ///
  /// Exemple : `"+243 81 234 5678"` → `"+243812345678"`.
  static String? normalize(String? input) {
    if (input == null) return null;

    final trimmed = input.trim();
    if (!trimmed.startsWith('+')) return null;

    final buffer = StringBuffer();
    // Parcourt les caractères après le `+`.
    for (var i = 1; i < trimmed.length; i++) {
      final char = trimmed[i];
      if (_isDigit(char)) {
        buffer.write(char);
      } else if (_allowedSeparators.contains(char)) {
        // Séparateur de mise en forme : ignoré.
        continue;
      } else {
        // Caractère non autorisé (lettre, second `+`, symbole, etc.).
        return null;
      }
    }

    final digits = buffer.toString();
    if (digits.length < _minDigits || digits.length > _maxDigits) return null;

    // L'indicatif pays ne commence jamais par `0`.
    if (digits.startsWith('0')) return null;

    return '+$digits';
  }

  static bool _isDigit(String char) {
    final code = char.codeUnitAt(0);
    return code >= 0x30 && code <= 0x39; // '0'..'9'
  }
}
