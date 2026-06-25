// Test de propriété (PBT) — Suite Commerçant Mobile.
//
// **Validates: Requirements 13.4, 16.4**
//
// Property 19 : Conditionnement des actions WhatsApp à la présence du numéro.
// Pour TOUT Client, les actions de Partage_WhatsApp (partage facture et relance)
// sont activées si et seulement si le Client possède un numéro WhatsApp
// enregistré (valeur non nulle et non vide après trim) ; la fiche Client est
// conservée dans tous les cas.
//
// Cible sous test : le conditionnement `Customer.hasWhatsApp` utilisé comme
// garde par `CustomerWhatsAppActions` (tâche 13.3, `canShare = hasWhatsApp`) et
// par `WhatsAppReminderButton` (tâche 14.8, `canRemind = hasWhatsApp`). Comme
// les deux widgets délèguent strictement leur état d'activation à ce prédicat
// pur, un test du prédicat suffit à garantir la propriété pour les deux actions.
//
// Bibliothèque PBT : `glados` (≥ 100 itérations via `ExploreConfig`).
import 'package:glados/glados.dart';
import 'package:opaysbiz/domain/entities/customer.dart';

// Numéros WhatsApp "vides" : null, chaîne vide ou composée uniquement
// d'espaces/tabulations/retours — tous blancs après trim → actions DÉSACTIVÉES.
const _blankWhatsApps = <String?>[
  null, '', ' ', '   ', '\t', '\n', ' \t ', '  \n  ', '\r\n',
];

// Numéros WhatsApp "valides" (non vides après trim) → actions ACTIVÉES.
const _validCores = <String>[
  '+243990000000', '+243812345678', '0990000000', '243990000000',
  '+1 555 0100', 'whatsapp-1', '42',
];

// Marges d'espaces possibles autour d'un numéro fourni (testent le trim).
const _paddings = <String>['', ' ', '  ', '\t', ' \t '];

extension _Property19Any on Any {
  /// Numéro WhatsApp "vide" (null/vide/espaces).
  Generator<String?> get blankWhatsApp => choose<String?>(_blankWhatsApps);

  /// Numéro WhatsApp "valide" non vide, éventuellement entouré d'espaces.
  Generator<String?> get validWhatsApp => combine2(
        choose(_validCores),
        choose(_paddings),
        (String core, String pad) => '$pad$core$pad',
      );

  /// Numéro WhatsApp arbitraire : mélange de valeurs vides et valides.
  Generator<String?> get whatsAppValue => either(blankWhatsApp, validWhatsApp);
}

void main() {
  // Feature: mobile-merchant-suite, Property 19
  //
  // Validates: Requirements 13.4, 16.4
  Glados2<String, String?>(
    any.nonEmptyLowercaseLetters, // nom du Client (toujours présent)
    any.whatsAppValue, // numéro WhatsApp arbitraire (null/vide/espaces/valide)
    ExploreConfig(numRuns: 200),
  ).test('Feature: mobile-merchant-suite, Property 19', (name, whatsapp) {
    final customer = Customer(
      id: 'cust-1',
      name: name,
      storeId: 'store-1',
      whatsapp: whatsapp,
    );

    // Référence indépendante : un numéro est présent ssi non null et non vide
    // après trim.
    final hasNonBlankNumber = whatsapp != null && whatsapp.trim().isNotEmpty;

    // Le conditionnement WhatsApp s'active ssi le numéro est présent.
    expect(customer.hasWhatsApp, hasNonBlankNumber);

    // Les deux actions (partage facture R13.4, relance R16.4) délèguent leur
    // état d'activation à ce même prédicat : action activée == hasWhatsApp.
    final shareEnabled = customer.hasWhatsApp; // CustomerWhatsAppActions
    final reminderEnabled = customer.hasWhatsApp; // WhatsAppReminderButton
    expect(shareEnabled, hasNonBlankNumber);
    expect(reminderEnabled, hasNonBlankNumber);

    // La fiche Client est conservée dans TOUS les cas (jamais supprimée ni
    // invalidée par l'absence de numéro WhatsApp).
    expect(customer.id, 'cust-1');
    expect(customer.name, name);
    expect(customer.storeId, 'store-1');
  });
}
