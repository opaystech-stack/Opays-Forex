/// Modèle de domaine pur du Questionnaire_Personnalisation (R3.1).
///
/// Le questionnaire séquence au minimum deux questions à choix multiples :
/// le **type de commerce** et le **nombre d'employés** (R3.1). Chaque question
/// porte un identifiant logique stable, un libellé en français (R19.7), la liste
/// ordonnée de ses choix, et un indicateur `optional` déterminant si une réponse
/// ignorée déclenche l'application d'une valeur par défaut documentée (R3.4).
library;

/// Identifie la cible d'une réponse dans le `CommerceProfile`.
///
/// Chaque question alimente un champ précis du profil, ce qui permet au
/// contrôleur de construire un `CommerceProfile` complet sans logique ad hoc.
enum OnboardingField { businessType, employeeCountBand }

/// Un choix possible d'une question à choix multiples.
///
/// [value] est la valeur **stockée** dans le `CommerceProfile` (reconnue par le
/// `ProfileConfigMapper`) ; [label] est le texte affiché en français.
class OnboardingOption {
  const OnboardingOption({required this.value, required this.label});

  /// Valeur canonique persistée (ex. `retail`, `solo`).
  final String value;

  /// Libellé affiché au Commercant, en français.
  final String label;

  @override
  bool operator ==(Object other) =>
      other is OnboardingOption && other.value == value && other.label == label;

  @override
  int get hashCode => Object.hash(value, label);
}

/// Une question du Questionnaire_Personnalisation.
class OnboardingQuestion {
  const OnboardingQuestion({
    required this.id,
    required this.field,
    required this.prompt,
    required this.options,
    this.optional = false,
  });

  /// Identifiant logique stable de la question (ex. `business_type`).
  final String id;

  /// Champ du `CommerceProfile` alimenté par cette question.
  final OnboardingField field;

  /// Intitulé de la question, en français (R19.7).
  final String prompt;

  /// Choix possibles, dans l'ordre d'affichage. Toujours non vide.
  final List<OnboardingOption> options;

  /// Indique si la question peut être ignorée (valeur par défaut appliquée, R3.4).
  final bool optional;
}

/// Questions par défaut du Questionnaire_Personnalisation (R3.1).
///
/// Les [OnboardingOption.value] sont alignées sur le `ProfileConfigMapper`
/// (catégories de commerce et tranches d'effectif) afin que la configuration
/// d'affichage soit dérivée sans ambiguïté.
const List<OnboardingQuestion> kDefaultOnboardingQuestions = <OnboardingQuestion>[
  OnboardingQuestion(
    id: 'business_type',
    field: OnboardingField.businessType,
    prompt: 'Quel est votre type de commerce ?',
    options: <OnboardingOption>[
      OnboardingOption(value: 'retail', label: 'Boutique / Détail'),
      OnboardingOption(value: 'food', label: 'Alimentation / Restaurant'),
      OnboardingOption(value: 'services', label: 'Services'),
      OnboardingOption(value: 'wholesale', label: 'Vente en gros'),
      OnboardingOption(value: 'general', label: 'Autre commerce'),
    ],
  ),
  OnboardingQuestion(
    id: 'employee_count',
    field: OnboardingField.employeeCountBand,
    prompt: "Combien d'employés travaillent avec vous ?",
    optional: true,
    options: <OnboardingOption>[
      OnboardingOption(value: 'solo', label: 'Je travaille seul'),
      OnboardingOption(value: 'small', label: '2 à 5 employés'),
      OnboardingOption(value: 'medium', label: '6 à 20 employés'),
      OnboardingOption(value: 'large', label: 'Plus de 20 employés'),
    ],
  ),
];
