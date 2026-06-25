import 'package:glados/glados.dart';
import 'package:opaysbiz/features/auth/domain/registration_validator.dart';

/// Test basé sur les propriétés pour le `RegistrationValidator`.
///
/// **Feature: mobile-merchant-suite, Property 2**
/// *Validation des champs obligatoires d'inscription*
///
/// Pour tout formulaire d'inscription auquel il manque au moins un champ
/// obligatoire ou contenant un champ invalide, l'App_Mobile rejette la
/// soumission avec un message français et n'émet aucun appel à
/// `POST /auth/register`.
///
/// **Validates: Requirements 1.5**
///
/// La validation `RegistrationValidator.validate` est la barrière `domain`
/// pure qui décide, **avant tout appel réseau**, si la soumission est permise.
/// Le test vérifie l'invariant universel : le formulaire est valide (donc
/// transmissible à `POST /auth/register`) si et seulement si chacun des quatre
/// champs obligatoires est individuellement valide ; sinon la soumission est
/// bloquée et chaque champ fautif porte un message d'erreur français non vide.
/// Bibliothèque PBT : `glados` (≥ 100 itérations, un test par propriété).

/// Cas généré pour un champ : sa valeur brute et sa validité individuelle
/// attendue selon les règles du `RegistrationValidator`.
class FieldCase {
  const FieldCase(this.value, {required this.valid});

  final String? value;
  final bool valid;
}

/// Formulaire d'inscription complet généré : un cas par champ obligatoire.
class RegistrationForm {
  const RegistrationForm({
    required this.businessName,
    required this.name,
    required this.phone,
    required this.password,
  });

  final FieldCase businessName;
  final FieldCase name;
  final FieldCase phone;
  final FieldCase password;
}

/// Générateur de chiffres `0..9` réutilisable.
final Generator<int> _digit = any.choose<int>(
  List<int>.generate(10, (int i) => i),
);

/// Générateur d'un champ texte obligatoire (`businessName` / `name`).
///
/// Couvre les catégories : `null`, vide, blancs uniquement, valide (1..200),
/// et trop long (> 200). Seule la catégorie « valide » est marquée valide.
Generator<FieldCase> _textField() {
  return any.choose<int>(<int>[0, 1, 2, 3, 4]).bind((int category) {
    switch (category) {
      case 0:
        return any.always(const FieldCase(null, valid: false));
      case 1:
        return any.always(const FieldCase('', valid: false));
      case 2:
        return any
            .choose<String>(<String>[' ', '  ', '\t', '   ', '\n '])
            .map((String s) => FieldCase(s, valid: false));
      case 3:
        // Valide : lettres non vides, longueur ramenée à 200 maximum.
        return any.nonEmptyLetters.map((String s) {
          final v = s.length > 200 ? s.substring(0, 200) : s;
          return FieldCase(v, valid: true);
        });
      default:
        // Trop long : strictement plus de 200 caractères.
        return any.positiveIntOrZero.map(
          (int extra) => FieldCase('a' * (201 + extra), valid: false),
        );
    }
  });
}

/// Générateur d'un numéro de téléphone international valide (E.164 simplifié) :
/// `+` puis un indicatif non nul et un total de 8 à 15 chiffres significatifs.
Generator<String> _validPhone() {
  return any.combine2(
    any.choose<int>(<int>[1, 2, 3, 4, 5, 6, 7, 8, 9]),
    any.listWithLengthInRange<int>(7, 15, _digit),
    (int lead, List<int> rest) => '+$lead${rest.join()}',
  );
}

/// Générateur d'un champ téléphone obligatoire.
///
/// Couvre : `null`, vide, format local (sans `+`), caractères interdits, et
/// numéro international valide. Seule la dernière catégorie est valide.
Generator<FieldCase> _phoneField() {
  return any.choose<int>(<int>[0, 1, 2, 3, 4]).bind((int category) {
    switch (category) {
      case 0:
        return any.always(const FieldCase(null, valid: false));
      case 1:
        return any.always(const FieldCase('', valid: false));
      case 2:
        // Format local : chiffres sans préfixe `+` → invalide.
        return any
            .listWithLengthInRange<int>(8, 16, _digit)
            .map((List<int> d) => FieldCase(d.join(), valid: false));
      case 3:
        // Caractères interdits → invalide.
        return any.nonEmptyLetters.map(
          (String s) => FieldCase('+$s', valid: false),
        );
      default:
        return _validPhone().map((String p) => FieldCase(p, valid: true));
    }
  });
}

/// Générateur d'un mot de passe obligatoire.
///
/// Couvre : `null`, vide, trop court (1..7), valide (8..100) et trop long
/// (> 100). Le mot de passe n'est jamais rogné : seule sa longueur compte.
Generator<FieldCase> _passwordField() {
  return any.choose<int>(<int>[0, 1, 2, 3, 4]).bind((int category) {
    switch (category) {
      case 0:
        return any.always(const FieldCase(null, valid: false));
      case 1:
        return any.always(const FieldCase('', valid: false));
      case 2:
        // Trop court : longueur 1..7.
        return any
            .listWithLengthInRange<int>(1, 8, _digit)
            .map((List<int> d) => FieldCase(d.join(), valid: false));
      case 3:
        // Valide : longueur 8..100.
        return any
            .listWithLengthInRange<int>(8, 101, _digit)
            .map((List<int> d) => FieldCase(d.join(), valid: true));
      default:
        // Trop long : strictement plus de 100 caractères.
        return any.positiveIntOrZero.map(
          (int extra) => FieldCase('a' * (101 + extra), valid: false),
        );
    }
  });
}

/// Générateur du formulaire complet (les quatre champs combinés).
Generator<RegistrationForm> _form() {
  return any.combine4(
    _textField(),
    _textField(),
    _phoneField(),
    _passwordField(),
    (FieldCase b, FieldCase n, FieldCase p, FieldCase pwd) => RegistrationForm(
      businessName: b,
      name: n,
      phone: p,
      password: pwd,
    ),
  );
}

/// Vérifie la cohérence erreur/validité pour un champ donné.
void _assertField(
  RegistrationValidationResult result,
  RegistrationField field,
  bool fieldValid,
) {
  final message = result.errorFor(field);
  if (fieldValid) {
    expect(
      message,
      isNull,
      reason: 'Un champ valide ($field) ne doit porter aucune erreur.',
    );
  } else {
    expect(
      message,
      isNotNull,
      reason: "Un champ invalide ($field) doit porter un message d'erreur.",
    );
    expect(
      message!.trim(),
      isNotEmpty,
      reason: "Le message d'erreur de $field doit être non vide (français).",
    );
  }
}

void main() {
  Glados<RegistrationForm>(
    _form(),
    ExploreConfig(numRuns: 200),
  ).test(
    'Feature: mobile-merchant-suite, Property 2 — '
    "validation des champs obligatoires d'inscription "
    '(Validates: Requirements 1.5)',
    (RegistrationForm form) {
      final result = RegistrationValidator.validate(
        businessName: form.businessName.value,
        name: form.name.value,
        phone: form.phone.value,
        password: form.password.value,
      );

      final allFieldsValid = form.businessName.valid &&
          form.name.valid &&
          form.phone.valid &&
          form.password.valid;

      // Le formulaire est valide (soumission autorisée vers POST /auth/register)
      // si et seulement si chaque champ obligatoire est individuellement valide.
      expect(
        result.isValid,
        allFieldsValid,
        reason: 'isValid doit valoir (tous les champs valides).',
      );

      // Si la soumission est bloquée, au moins un champ doit être signalé.
      if (!allFieldsValid) {
        expect(
          result.errors,
          isNotEmpty,
          reason: 'Un formulaire invalide doit signaler au moins un champ.',
        );
      }

      // Chaque champ fautif porte un message français ; chaque champ valide
      // n'en porte aucun.
      _assertField(result, RegistrationField.businessName, form.businessName.valid);
      _assertField(result, RegistrationField.name, form.name.valid);
      _assertField(result, RegistrationField.phone, form.phone.valid);
      _assertField(result, RegistrationField.password, form.password.valid);
    },
  );
}
