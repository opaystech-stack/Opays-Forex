import 'package:flutter_test/flutter_test.dart';
import 'package:opaysbiz/features/onboarding/application/onboarding_express_controller.dart';
import 'package:opaysbiz/features/onboarding/data/onboarding_express_repository.dart';
import 'package:opaysbiz/features/onboarding/domain/onboarding_express.dart';

/// Faux repository d'Onboarding_Express, sans réseau ni token réel.
///
/// Permet de piloter les issues d'envoi/vérification OTP et de complétion pour
/// vérifier la séquence (R13.1) et la résilience OTP (R13.4). Les tokens ne sont
/// jamais exposés (R13.5, Property 22) : aucune valeur n'est conservée ici.
class _FakeOnboardingExpressRepository implements OnboardingExpressRepository {
  _FakeOnboardingExpressRepository({
    this.otpOutcome = OtpVerificationOutcome.verified,
    this.requestThrows = false,
    this.provisionThrows = false,
  });

  OtpVerificationOutcome otpOutcome;
  bool requestThrows;
  bool provisionThrows;

  int requestCount = 0;
  int verifyCount = 0;
  int provisionCount = 0;
  String? lastVerifiedPhone;
  String? provisionedStoreName;
  String? provisionedCommerceType;

  @override
  Future<void> requestOtp(String phone) async {
    requestCount++;
    if (requestThrows) {
      throw const OtpRequestException('Envoi impossible.');
    }
  }

  @override
  Future<OtpVerificationOutcome> verifyOtp({
    required String phone,
    required String code,
  }) async {
    verifyCount++;
    lastVerifiedPhone = phone;
    return otpOutcome;
  }

  @override
  Future<void> provisionTenantAndStore({
    required String phone,
    required String storeName,
    required String commerceType,
  }) async {
    provisionCount++;
    if (provisionThrows) {
      throw const OnboardingProvisioningException('Création impossible.');
    }
    provisionedStoreName = storeName;
    provisionedCommerceType = commerceType;
  }
}

void main() {
  const validPhone = '+243812345678';
  final commerceType = kCommerceTypeOptions.first.value;

  group('Séquence ordonnée du parcours (R13.1)', () {
    test("démarre à l'étape téléphone", () {
      final c = OnboardingExpressController(_FakeOnboardingExpressRepository());
      expect(c.state.step, OnboardingExpressStep.phone);
      c.dispose();
    });

    test('progresse phone → otp → storeName → commerceType → completed',
        () async {
      final repo = _FakeOnboardingExpressRepository();
      final c = OnboardingExpressController(repo);

      await c.submitPhone(validPhone);
      expect(c.state.step, OnboardingExpressStep.otp);
      expect(c.state.phone, validPhone); // numéro normalisé conservé
      expect(repo.requestCount, 1);

      await c.submitOtp('123456');
      expect(c.state.step, OnboardingExpressStep.storeName);

      c.submitStoreName('Boutique Test');
      expect(c.state.step, OnboardingExpressStep.commerceType);

      await c.completeOnboarding(commerceType);
      expect(c.state.step, OnboardingExpressStep.completed);
      expect(c.state.isCompleted, isTrue);
      expect(repo.provisionCount, 1);
      expect(repo.provisionedStoreName, 'Boutique Test');
      expect(repo.provisionedCommerceType, commerceType);
      c.dispose();
    });

    test('les appels hors étape sont ignorés (ordre préservé)', () async {
      final repo = _FakeOnboardingExpressRepository();
      final c = OnboardingExpressController(repo);

      // À l'étape téléphone : soumettre un OTP ou compléter n'a aucun effet.
      await c.submitOtp('123456');
      c.submitStoreName('X');
      await c.completeOnboarding(commerceType);
      expect(c.state.step, OnboardingExpressStep.phone);
      expect(repo.verifyCount, 0);
      expect(repo.provisionCount, 0);
      c.dispose();
    });
  });

  group('Validation des entrées (messages FR)', () {
    test("numéro invalide reste à l'étape téléphone avec message FR", () async {
      final c = OnboardingExpressController(_FakeOnboardingExpressRepository());
      await c.submitPhone('0812345678'); // pas de +indicatif
      expect(c.state.step, OnboardingExpressStep.phone);
      expect(c.state.errorMessage, OnboardingExpressMessages.invalidPhone);
      c.dispose();
    });
  });

  group('Résilience OTP (R13.4)', () {
    test("échec OTP : message FR, numéro conservé, reste à l'étape OTP",
        () async {
      final repo = _FakeOnboardingExpressRepository(
        otpOutcome: OtpVerificationOutcome.rejected,
      );
      final c = OnboardingExpressController(repo);

      await c.submitPhone(validPhone);
      await c.submitOtp('000000');

      expect(c.state.step, OnboardingExpressStep.otp);
      expect(c.state.phone, validPhone); // numéro NON réinitialisé (R13.4)
      expect(
        c.state.errorMessage,
        OnboardingExpressMessages.otpVerificationFailed,
      );

      // Nouvelle tentative possible sans ressaisir le numéro.
      repo.otpOutcome = OtpVerificationOutcome.verified;
      await c.submitOtp('123456');
      expect(c.state.step, OnboardingExpressStep.storeName);
      expect(repo.lastVerifiedPhone, validPhone);
      c.dispose();
    });

    test("format OTP invalide : message FR, reste à l'étape OTP", () async {
      final c = OnboardingExpressController(_FakeOnboardingExpressRepository());
      await c.submitPhone(validPhone);
      await c.submitOtp('ab'); // non numérique / trop court
      expect(c.state.step, OnboardingExpressStep.otp);
      expect(
        c.state.errorMessage,
        OnboardingExpressMessages.invalidOtpFormat,
      );
      c.dispose();
    });

    test("échec d'envoi OTP : message FR, reste à l'étape téléphone", () async {
      final repo = _FakeOnboardingExpressRepository(requestThrows: true);
      final c = OnboardingExpressController(repo);
      await c.submitPhone(validPhone);
      expect(c.state.step, OnboardingExpressStep.phone);
      expect(c.state.phone, validPhone); // numéro conservé
      expect(c.state.errorMessage, 'Envoi impossible.');
      c.dispose();
    });
  });

  group('Complétion (R13.3)', () {
    Future<OnboardingExpressController> reachCommerceTypeStep(
      _FakeOnboardingExpressRepository repo,
    ) async {
      final c = OnboardingExpressController(repo);
      await c.submitPhone(validPhone);
      await c.submitOtp('123456');
      c.submitStoreName('Boutique Test');
      return c;
    }

    test("type de commerce invalide : message FR, reste à l'étape 4", () async {
      final repo = _FakeOnboardingExpressRepository();
      final c = await reachCommerceTypeStep(repo);
      await c.completeOnboarding('type_inexistant');
      expect(c.state.step, OnboardingExpressStep.commerceType);
      expect(repo.provisionCount, 0);
      expect(
        c.state.errorMessage,
        OnboardingExpressMessages.invalidCommerceType,
      );
      c.dispose();
    });

    test("échec de création : message FR, reste à l'étape 4 (réessai)",
        () async {
      final repo = _FakeOnboardingExpressRepository(provisionThrows: true);
      final c = await reachCommerceTypeStep(repo);
      await c.completeOnboarding(commerceType);
      expect(c.state.step, OnboardingExpressStep.commerceType);
      expect(c.state.errorMessage, 'Création impossible.');
      expect(c.state.storeName, 'Boutique Test'); // champs conservés
      c.dispose();
    });
  });

  group('Sécurité — non-divulgation des tokens (R13.5, Property 22)', () {
    test("toString de l'état ne contient jamais de token", () async {
      final c = OnboardingExpressController(_FakeOnboardingExpressRepository());
      await c.submitPhone(validPhone);
      await c.submitOtp('123456');
      // L'état ne porte aucun champ token ; sa représentation reste sûre.
      expect(c.state.toString().toLowerCase(), isNot(contains('token')));
      c.dispose();
    });
  });
}
