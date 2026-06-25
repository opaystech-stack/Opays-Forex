/// ReceiptValidator — validation **pure** de format et de taille d'un Recu
/// avant tout pré-remplissage par OCR (Requirement 3.7).
///
/// Conformément à R3.7, une photographie de Recu n'est acceptée que si elle
/// satisfait **simultanément** les deux contraintes :
///   1. taille ≤ 10 Mo ([maxReceiptSizeBytes]) ;
///   2. format image pris en charge ∈ { JPEG, PNG } ([ReceiptImageFormat]).
///
/// En cas de rejet, la fonction retourne un [ReceiptValidation] invalide
/// portant un message **en français** indiquant le format et la taille
/// attendus. Cette couche est **purement domain** : déterministe, sans effet de
/// bord, sans dépendance plateforme. Elle ne crée **aucun** Brouillon_Depense —
/// la décision de ne pas construire de brouillon en cas de rejet revient à
/// l'appelant (controller), conformément à R3.7 (« sans créer de
/// Brouillon_Depense »).
library;

/// Taille maximale autorisée d'un Recu, exprimée en octets (R3.7 : « 10 Mo »).
///
/// 10 Mo = 10 × 1024 × 1024 octets = 10 485 760 octets. La borne est
/// **inclusive** : une image d'exactement [maxReceiptSizeBytes] octets est
/// acceptée, une image strictement plus grande est rejetée.
const int maxReceiptSizeBytes = 10 * 1024 * 1024;

/// Formats image pris en charge pour un Recu (R3.7).
///
/// Ensemble **fermé** : toute autre valeur (PDF, GIF, WEBP, HEIC, inconnu…) est
/// rejetée par [ReceiptValidator.validate].
enum ReceiptImageFormat {
  /// Image JPEG (`image/jpeg`, extensions `.jpg` / `.jpeg`).
  jpeg,

  /// Image PNG (`image/png`, extension `.png`).
  png,
}

/// Résout un [ReceiptImageFormat] depuis un type MIME ou une extension de
/// fichier, ou `null` si le format n'est pas pris en charge.
///
/// La résolution est **insensible à la casse** et tolère un point initial sur
/// l'extension (`.PNG`, `png`, `image/PNG` → [ReceiptImageFormat.png]).
/// Retourner `null` (plutôt que lever) permet à [ReceiptValidator.validate] de
/// produire un message FR de rejet sans gérer d'exception.
ReceiptImageFormat? receiptImageFormatFrom(String? mimeTypeOrExtension) {
  if (mimeTypeOrExtension == null) {
    return null;
  }
  final normalized = mimeTypeOrExtension.trim().toLowerCase();
  if (normalized.isEmpty) {
    return null;
  }
  switch (normalized) {
    case 'image/jpeg':
    case 'image/jpg':
    case 'jpeg':
    case 'jpg':
    case '.jpeg':
    case '.jpg':
      return ReceiptImageFormat.jpeg;
    case 'image/png':
    case 'png':
    case '.png':
      return ReceiptImageFormat.png;
    default:
      return null;
  }
}

/// Résultat **immuable** de la validation d'un Recu (R3.7).
///
/// [isValid] vaut `true` si et seulement si la taille **et** le format sont
/// acceptés ; dans ce cas [errorMessage] est `null`. Sinon [errorMessage]
/// contient un message en français destiné au Commercant.
class ReceiptValidation {
  const ReceiptValidation._(this.isValid, this.errorMessage);

  /// Recu accepté : taille ≤ [maxReceiptSizeBytes] et format ∈ {JPEG, PNG}.
  const ReceiptValidation.valid() : this._(true, null);

  /// Recu rejeté avec un message FR explicatif.
  const ReceiptValidation.invalid(String message) : this._(false, message);

  /// `true` si le Recu satisfait simultanément les contraintes de taille et de
  /// format.
  final bool isValid;

  /// Message d'erreur en français lorsque [isValid] vaut `false`, sinon `null`.
  final String? errorMessage;

  @override
  bool operator ==(Object other) =>
      other is ReceiptValidation &&
      other.isValid == isValid &&
      other.errorMessage == errorMessage;

  @override
  int get hashCode => Object.hash(isValid, errorMessage);

  @override
  String toString() =>
      'ReceiptValidation(isValid: $isValid, errorMessage: $errorMessage)';
}

/// Validation pure et déterministe d'un Recu avant extraction OCR (R3.7).
///
/// Aucune dépendance plateforme : l'appelant fournit la taille en octets et un
/// descripteur de format (type MIME ou extension). La validation **ne crée
/// jamais** de Brouillon_Depense ; en cas de rejet, le controller doit
/// abandonner la capture sans construire de brouillon (R3.7).
class ReceiptValidator {
  /// Crée un validateur de Recu (sans état).
  const ReceiptValidator();

  /// Valide une photographie de Recu par sa [sizeBytes] et son
  /// [mimeTypeOrExtension].
  ///
  /// Retourne [ReceiptValidation.valid] si et seulement si :
  ///   - `0 < sizeBytes ≤ [maxReceiptSizeBytes]` (10 Mo, borne inclusive) ; et
  ///   - le format résolu via [receiptImageFormatFrom] ∈ { JPEG, PNG }.
  ///
  /// Sinon, retourne [ReceiptValidation.invalid] avec un message en français
  /// indiquant le format et la taille attendus. Lorsque les deux contraintes
  /// sont violées, un message unique cumulant les deux causes est renvoyé.
  ReceiptValidation validate({
    required int sizeBytes,
    required String? mimeTypeOrExtension,
  }) {
    final tooLarge = sizeBytes > maxReceiptSizeBytes;
    final empty = sizeBytes <= 0;
    final format = receiptImageFormatFrom(mimeTypeOrExtension);
    final badFormat = format == null;

    if (!tooLarge && !empty && !badFormat) {
      return const ReceiptValidation.valid();
    }

    final problems = <String>[];
    if (badFormat) {
      problems.add('le format doit être JPEG ou PNG');
    }
    if (empty) {
      problems.add('le fichier image est vide');
    } else if (tooLarge) {
      problems.add('la taille ne doit pas dépasser 10 Mo');
    }

    final detail = problems.join(' et ');
    return ReceiptValidation.invalid(
      'Reçu non pris en charge : $detail. '
      'Formats acceptés : JPEG ou PNG, taille maximale 10 Mo.',
    );
  }
}
