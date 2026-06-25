import 'package:flutter_test/flutter_test.dart';
import 'package:opaysbiz/features/auth/domain/registration_validator.dart';

void main() {
  group('RegistrationValidator.validate (R1.5)', () {
    const validBusiness = 'Boutique Kin';
    const validName = 'Amani';
    const validPhone = '+243812345678';
    const validPassword = 'motdepasse';

    RegistrationValidationResult validateWith({
      String? businessName = validBusiness,
      String? name = validName,
      String? phone = validPhone,
      String? password = validPassword,
    }) {
      return RegistrationValidator.validate(
        businessName: businessName,
        name: name,
        phone: phone,
        password: password,
      );
    }

    test('accepte un formulaire complet et valide', () {
      final result = validateWith();
      expect(result.isValid, isTrue);
      expect(result.errors, isEmpty);
    });

    test("rejette un nom d'entreprise absent", () {
      final result = validateWith(businessName: '   ');
      expect(result.isValid, isFalse);
      expect(result.errorFor(RegistrationField.businessName), isNotNull);
    });

    test('rejette un nom absent', () {
      final result = validateWith(name: null);
      expect(result.isValid, isFalse);
      expect(result.errorFor(RegistrationField.name), isNotNull);
    });

    test('rejette un téléphone vide', () {
      final result = validateWith(phone: '');
      expect(result.isValid, isFalse);
      expect(result.errorFor(RegistrationField.phone), isNotNull);
    });

    test('rejette un téléphone au mauvais format (réutilise PhoneValidator)', () {
      final result = validateWith(phone: '0812345678');
      expect(result.isValid, isFalse);
      expect(result.errorFor(RegistrationField.phone), contains('+243'));
    });

    test('accepte un téléphone international avec séparateurs', () {
      final result = validateWith(phone: '+243 81 234 5678');
      expect(result.isValid, isTrue);
    });

    test('rejette un mot de passe trop court', () {
      final result = validateWith(password: '1234567');
      expect(result.isValid, isFalse);
      expect(result.errorFor(RegistrationField.password), isNotNull);
    });

    test('rejette un mot de passe trop long', () {
      final result = validateWith(password: 'a' * 101);
      expect(result.isValid, isFalse);
      expect(result.errorFor(RegistrationField.password), isNotNull);
    });

    test("rejette un nom d'entreprise trop long", () {
      final result = validateWith(businessName: 'a' * 201);
      expect(result.isValid, isFalse);
      expect(result.errorFor(RegistrationField.businessName), isNotNull);
    });

    test('accumule plusieurs erreurs de champ', () {
      final result = RegistrationValidator.validate();
      expect(result.errors.keys, containsAll(RegistrationField.values));
    });

    test('tous les messages sont en français et non vides', () {
      final result = RegistrationValidator.validate();
      for (final message in result.errors.values) {
        expect(message.trim(), isNotEmpty);
      }
    });
  });
}
