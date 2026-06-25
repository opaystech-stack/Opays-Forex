# Design — Mobile Voice-First UI

## Overview

Ce document décrit la conception technique du **chantier 1** de la refonte mobile OpaysBiz :
une expérience **voice-first ultra-minimaliste** permettant de vendre en parlant en moins de
10 secondes, sur smartphone Android d'entrée de gamme, **100 % hors ligne**.

Le périmètre est **strictement la couche présentation Flutter** : aucun endpoint, aucun modèle
serveur, aucune dépendance réseau n'est introduit. La conception met en œuvre les dépendances
déjà déclarées dans `apps/mobile/pubspec.yaml` (`speech_to_text`, `flutter_tts`,
`flutter_riverpod`, `flutter_secure_storage`) et s'aligne sur l'architecture Clean existante
(`lib/core`, `lib/domain`, `lib/features/<feature>/{application,data,domain,presentation}`).

Trois surfaces sont conçues :

1. **Ecran_Accueil voice-first** — un Bouton_Micro géant comme action principale unique
   (Requirement 1), avec gestion de permission et disponibilité offline (Requirement 2).
2. **Capture vocale → Brouillon_Vente → Popup_Confirmation** — transcription en mémoire
   (Requirement 3), récapitulatif clair (Requirement 4), relecture TTS (Requirement 5),
   commandes vocales confirmer/annuler/corriger (Requirement 6).
3. **Listes catalogue/recherche aérées** — gros caractères, grandes cibles tactiles, contraste
   suffisant, état vide explicite (Requirement 7).

Le tout respecte le Theme_App (Requirement 8), le Stockage_Securise des tokens (Requirement 9),
et expose des **points d'extension** pour brancher ultérieurement les specs « zéro saisie »
(vente ad hoc, OCR, recherche floue) sans refondre l'UI (Requirement 10).

### Décisions de conception clés

| Décision | Choix | Justification |
|----------|-------|---------------|
| State management | **Riverpod `StateNotifier`** | Cohérent avec `pos_controller.dart` existant ; déjà au `pubspec` |
| Modèles immuables | **Freezed** | Imposé par `structure.md` ; `freezed`/`json_serializable` déjà au `pubspec` |
| Abstraction STT/TTS | Interfaces `SttProvider` / `TtsProvider` | `tech.md` impose des providers interchangeables (Whisper aujourd'hui, VoxCPM en V2) |
| Résolution produit | Interface `ProductResolver` | Point d'extension Requirement 10 ; implémentation par défaut « non résolu » |
| Couleurs | Teal `#0f2a36` / `#2a9d8f` | Imposé par **Requirement 8** (prévaut sur la palette navy/digital des Figma specs) |
| Persistance du brouillon | **Aucune** (mémoire seule) | Requirement 3.7 / 10.3 : la vente n'est pas persistée dans cette spec |

> Note : les `docs/mobile_figma_specs.md` décrivent une palette marine/digital ; la **spec de
> requirements fait foi** et impose la charte teal (Requirement 8.1/8.2). Le design suit la spec.

## Architecture

La fonctionnalité suit la Clean Architecture en trois couches, isolée dans
`lib/features/voice_sale/`. La logique métier pure (reconnaissance d'intent, construction et
validation du brouillon) est séparée des effets de bord (STT/TTS, permission), eux-mêmes
masqués derrière des interfaces injectables via Riverpod.

```mermaid
flowchart TD
    subgraph Presentation
        HS[VoiceHomeScreen<br/>Bouton_Micro géant]
        CP[ConfirmationSheet<br/>Popup_Confirmation]
        CL[CatalogueListView<br/>Liste_Catalogue]
        IND[ListeningIndicator]
    end

    subgraph Application[Application - Riverpod StateNotifier]
        VC[VoiceSaleController<br/>état + orchestration]
    end

    subgraph Domain[Domain - logique pure]
        IR[IntentRecognizer]
        DB[SaleDraftBuilder]
        DV[DraftValidator]
        M[Money / SaleCalculator<br/>réutilisés]
    end

    subgraph Infra[Data - effets de bord, interfaces]
        STT[SttProvider<br/>speech_to_text]
        TTS[TtsProvider<br/>flutter_tts]
        PERM[MicPermissionService]
        PR[ProductResolver<br/>extension point]
        SEC[SecureTokenStore<br/>flutter_secure_storage]
    end

    HS --> VC
    CP --> VC
    IND --> VC
    VC --> IR
    VC --> DB
    VC --> DV
    DB --> M
    VC --> STT
    VC --> TTS
    VC --> PERM
    VC --> PR
    VC -. tokens .-> SEC
```

### Flux nominal (vente vocale)

```mermaid
sequenceDiagram
    participant U as Commerçant
    participant H as VoiceHomeScreen
    participant C as VoiceSaleController
    participant P as MicPermissionService
    participant S as SttProvider
    participant B as SaleDraftBuilder
    participant R as ProductResolver
    participant Sheet as ConfirmationSheet
    participant T as TtsProvider

    U->>H: appui Bouton_Micro
    H->>C: startCapture()
    C->>P: ensurePermission()
    alt permission refusée
        P-->>C: refusée
        C-->>H: message + lien réglages (R2.2)
    else accordée
        C->>S: listen(locale=fr, pauseFor=2s) (R3.4)
        S-->>C: partiels (R3.1)
        S-->>C: final (silence 2s) (R3.2)
        C->>B: build(transcript)
        B->>R: resolve(productName) (R10.1)
        R-->>B: résolu | non résolu (R10.2)
        B-->>C: Brouillon_Vente (mémoire, R3.7)
        C->>Sheet: afficher (R4.1)
        Sheet->>T: speak(récap + invite) (R5.1/5.2)
        U->>Sheet: Confirmer / Annuler / "corriger" (R6)
        Sheet->>T: stop() (R5.3)
        Sheet->>C: confirm() | cancel() | correct()
    end
```

### Organisation des fichiers (proposée)

```
lib/features/voice_sale/
├── domain/
│   ├── sale_draft.dart           # Brouillon_Vente (Freezed) + DraftField
│   ├── voice_intent.dart         # Intent_Vocal (enum) + IntentRecognizer
│   ├── sale_draft_builder.dart   # transcription -> Brouillon_Vente
│   └── draft_validator.dart      # complétude / champs à compléter
├── data/
│   ├── stt_provider.dart         # SttProvider (abstraction) + Stt impl speech_to_text
│   ├── tts_provider.dart         # TtsProvider (abstraction) + Tts impl flutter_tts
│   ├── mic_permission_service.dart
│   └── product_resolver.dart     # ProductResolver + UnresolvedProductResolver (défaut)
├── application/
│   ├── voice_sale_controller.dart # StateNotifier<VoiceSaleState>
│   └── voice_sale_state.dart      # VoiceSaleState (Freezed)
└── presentation/
    ├── voice_home_screen.dart     # Ecran_Accueil + Bouton_Micro
    ├── listening_indicator.dart
    ├── confirmation_sheet.dart    # Popup_Confirmation
    └── catalogue_list_view.dart   # Liste_Catalogue
lib/core/theme/
└── app_theme.dart                 # Theme_App (teal) + tokens (dp/sp/contraste)
lib/core/security/
└── secure_token_store.dart        # accès tokens via flutter_secure_storage uniquement
```

## Components and Interfaces

### Couche présentation

**`VoiceHomeScreen`** (Requirements 1, 2)
- Affiche le Bouton_Micro comme unique action principale visuellement dominante (R1.1), cible
  tactile ≥ 96×96 dp (R1.2), au plus 1 action principale + 3 secondaires (R1.3).
- Libellé d'invite « Parler pour vendre » (R1.5) ; au tap, démarre la capture en < 300 ms (R1.4).
- Affiche le `ListeningIndicator` tant que la capture est active (R1.6) et la transcription
  partielle (R3.1).
- En cas d'indisponibilité STT, conserve l'accès aux autres fonctions (R2.5).

**`ConfirmationSheet`** (Requirements 4, 5, 6)
- Bottom-sheet modal affichant produit, quantité, prix unitaire, total (R4.2) ; total en police
  plus grande que les autres champs (R4.6).
- Boutons Confirmer / Annuler, cible tactile ≥ 48 dp (R4.3).
- Champs non renseignés signalés visuellement « à compléter » (R4.7) ; produit non résolu
  affiché comme tel sans bloquer (R10.2).
- Au montage, déclenche la relecture TTS (R5.1/5.2) ; contrôle de relecture toujours présent (R5.4).
- Le micro reste actif pour reconnaître confirmer/annuler/corriger (R6.1).

**`CatalogueListView`** (Requirement 7)
- Chaque élément interactif : cible tactile ≥ 48×48 dp (R7.1), libellé ≥ 18 sp (R7.2).
- Au plus 6 éléments visibles en portrait (R7.3), contraste ≥ 4.5:1 (R7.4).
- État vide explicite en français quand la liste chargée est vide (R7.5).

### Couche application

**`VoiceSaleController extends StateNotifier<VoiceSaleState>`**

Orchestrateur unique du flux. Méthodes publiques :

```dart
Future<void> startCapture();          // R1.4, R2.1, R3
void onPartialTranscript(String t);   // R3.1
Future<void> onFinalTranscript(String t); // R3.2/3.3/3.6
void confirm();                       // R4.4, R6.2, R6.6
void cancel();                        // R4.5, R6.3
Future<void> correct();               // R6.4
Future<void> replaySummary();         // R5.4
void onConfirmationTranscript(String t); // R6.1/6.5 (intent durant la popup)
```

Il ne valide jamais un Brouillon_Vente sans confirmation explicite tactile **ou** vocale (R6.6),
et ne persiste rien (R3.7).

### Couche data — interfaces (points d'extension Requirement 10)

```dart
// Abstraction STT — interchangeable (speech_to_text aujourd'hui, autre demain).
abstract class SttProvider {
  Future<bool> isAvailable();                 // R2.5
  Stream<TranscriptEvent> listen({required String localeId, Duration pauseFor});
  Future<void> stop();
}

// Abstraction TTS — interchangeable (flutter_tts au MVP, VoxCPM en V2 — tech.md).
abstract class TtsProvider {
  Future<bool> isAvailable();                 // R5.5
  Future<void> speak(String text, {String localeId = 'fr-FR'});
  Future<void> stop();                        // R5.3
}

// Permission microphone.
abstract class MicPermissionService {
  Future<MicPermissionStatus> ensureGranted(); // R2.1
  Future<void> openSettings();                  // R2.2
}

// Point d'extension Requirement 10 : la résolution produit est substituable
// sans modifier l'Ecran_Accueil ni la Popup_Confirmation.
abstract class ProductResolver {
  ProductResolution resolve(String spokenName); // R10.1
}

// Implémentation par défaut de cette spec : ne résout rien (laisse "non résolu").
class UnresolvedProductResolver implements ProductResolver {
  const UnresolvedProductResolver();
  @override
  ProductResolution resolve(String spokenName) =>
      ProductResolution.unresolved(spokenName); // R10.2/10.3
}
```

### Couche sécurité (Requirement 9)

**`SecureTokenStore`** — wrapper exclusif autour de `flutter_secure_storage` (réutilise le
mécanisme de `ApiClient`). Toute lecture/écriture de token passe par cette API (R9.1/9.2) ; les
valeurs de token ne sont jamais journalisées ni affichées (R9.3). Aucune copie en mémoire longue
durée n'est exposée hors de ce store.

## Data Models

Tous les modèles sont **immuables (Freezed)** et vivent en mémoire uniquement.

**`Intent_Vocal`** (Requirement 6)

```dart
enum VoiceIntent { confirmer, annuler, corriger, aucun }
// `aucun` = aucune commande reconnue (R6.5).
```

**`DraftField<T>`** — représente un champ pouvant être non renseigné (R4.7) :

```dart
@freezed
class DraftField<T> with _$DraftField<T> {
  const factory DraftField.present(T value) = _Present<T>;
  const factory DraftField.missing() = _Missing<T>; // "à compléter"
}
```

**`Brouillon_Vente` (`SaleDraft`)** (Requirements 3, 4, 10)

```dart
@freezed
class SaleDraft with _$SaleDraft {
  const SaleDraft._();
  const factory SaleDraft({
    required DraftField<String> productName,
    required DraftField<int> quantity,
    required DraftField<int> unitPriceMinor,
    required Currency currency,
    @Default(false) bool productResolved, // R10.2 : false => "produit non résolu"
    required String rawTranscript,        // texte source (traçabilité, non persisté)
  }) = _SaleDraft;

  /// Total calculé = quantité × prix unitaire (unités mineures), via SaleCalculator.
  /// `missing` si quantité ou prix manquant.
  DraftField<int> get totalMinor { /* qty * unitPrice, sinon missing */ }

  bool get isComplete =>
      productName is _Present && quantity is _Present && unitPriceMinor is _Present;

  List<String> get missingFields { /* liste des champs manquants (R4.7) */ }
}
```

**`VoiceSaleState`** (état immuable de l'écran) :

```dart
enum CapturePhase { repos, ecoute, traitement, confirmation, indisponible }

@freezed
class VoiceSaleState with _$VoiceSaleState {
  const factory VoiceSaleState({
    @Default(CapturePhase.repos) CapturePhase phase,
    @Default('') String partialTranscript, // R3.1
    SaleDraft? draft,                       // null tant que pas de dictée finalisée
    String? userMessage,                    // messages FR (R2.2/3.6/6.5/5.x)
    @Default(false) bool sttUnavailable,    // R2.5
    @Default(false) bool ttsUnavailable,    // R5.5
    @Default('fr-FR') String recognitionLocale, // R3.4/3.5
  }) = _VoiceSaleState;
}
```

**`ProductResolution`** (point d'extension R10) :

```dart
@freezed
class ProductResolution with _$ProductResolution {
  const factory ProductResolution.resolved(String productId, String name) = _Resolved;
  const factory ProductResolution.unresolved(String spokenName) = _Unresolved;
}
```

Réutilisation : `Money`, `Currency`, `computeSale`/`SaleCalculator` (dans `lib/domain/`) servent
au calcul du total et au formatage d'affichage — aucune duplication de logique monétaire.

## Correctness Properties

*Une propriété est une caractéristique ou un comportement qui doit être vrai pour toutes les
exécutions valides du système — un énoncé formel de ce que le système doit faire. Les propriétés
font le pont entre les spécifications lisibles par l'humain et les garanties de correction
vérifiables par la machine.*

Le périmètre de cette spec est majoritairement de la présentation Flutter (mise en page, thème,
permissions, effets de bord STT/TTS), couverte par des **widget tests** et des **tests à base
d'exemples/mocks** (voir Testing Strategy). Les propriétés ci-dessous ciblent la **logique pure
et testable** du flux vocal : reconnaissance d'intent, construction et validation du brouillon,
invariant de sûreté de confirmation, reflet d'état, et contraste du thème.

### Property 1: Reconnaissance d'intent vocal

*Pour toute* phrase contenant un synonyme connu d'une commande de l'ensemble
{ confirmer, annuler, corriger } (quelle que soit la casse, la ponctuation ou les mots
environnants), `IntentRecognizer` renvoie l'`Intent_Vocal` correspondant.

**Validates: Requirements 6.1**

### Property 2: Absence de commande => état inchangé

*Pour toute* phrase ne contenant aucun mot-commande reconnu, `IntentRecognizer` renvoie
`VoiceIntent.aucun`, et le traitement de cette transcription pendant la Popup_Confirmation laisse
l'état (brouillon et phase) strictement inchangé tout en affichant un message d'aide en français.

**Validates: Requirements 6.5**

### Property 3: Équivalence confirmation/annulation vocale et tactile

*Pour tout* état affichant un Brouillon_Vente, le traitement de l'intent « confirmer » produit
exactement le même état résultant que l'appui sur le bouton Confirmer, et l'intent « annuler »
produit exactement le même état résultant que l'appui sur le bouton Annuler.

**Validates: Requirements 6.2, 6.3**

### Property 4: Invariant de sûreté — aucune validation ni persistance sans confirmation explicite

*Pour toute* séquence d'évènements ne contenant aucune confirmation explicite (ni appui sur
Confirmer, ni intent « confirmer »), le Brouillon_Vente n'est jamais marqué validé et aucune
opération de persistance n'est invoquée.

**Validates: Requirements 3.7, 6.6**

### Property 5: Reflet du texte partiel

*Pour toute* séquence de transcriptions partielles émise par le `SttProvider` pendant une capture
active, la dernière valeur partielle émise est exactement celle exposée dans
`VoiceSaleState.partialTranscript`.

**Validates: Requirements 3.1**

### Property 6: Construction du Brouillon_Vente depuis la dictée

*Pour toute* phrase de vente bien formée (quantité, nom de produit, prix unitaire),
`SaleDraftBuilder` produit un Brouillon_Vente dont les champs renseignés reflètent les valeurs
dictées, et dont le total calculé est égal à quantité × prix unitaire (en unités mineures).

**Validates: Requirements 3.3**

### Property 7: Application de la langue de reconnaissance sélectionnée

*Pour toute* langue de reconnaissance sélectionnée, la session de capture en cours est démarrée
avec exactement cette langue (round-trip de configuration ; défaut = `fr-FR`).

**Validates: Requirements 3.4, 3.5**

### Property 8: Rendu complet du récapitulatif

*Pour tout* Brouillon_Vente complet, le contenu rendu par la Popup_Confirmation inclut le nom du
produit, la quantité, le prix unitaire et le montant total.

**Validates: Requirements 4.2**

### Property 9: Signalement exact des champs manquants

*Pour tout* Brouillon_Vente, l'ensemble des champs signalés « à compléter » par la
Popup_Confirmation est exactement égal à l'ensemble des champs non renseignés (`missing`) du
brouillon.

**Validates: Requirements 4.7**

### Property 10: Texte de relecture vocale

*Pour tout* Brouillon_Vente complet, le texte fourni à `TtsProvider.speak` contient le produit,
la quantité, le prix unitaire et le total, et se termine par une invite de confirmation en français.

**Validates: Requirements 5.1, 5.2**

### Property 11: Produit non résolu non bloquant

*Pour tout* Brouillon_Vente dont le produit n'est pas résolu (`productResolved == false`), la
Popup_Confirmation s'affiche et marque le produit comme « non résolu » sans interrompre le flux.

**Validates: Requirements 10.2**

### Property 12: Contraste du thème suffisant

*Pour toute* paire (couleur de texte, couleur de fond) utilisée par le Theme_App sur l'accueil,
la popup et les listes, le ratio de contraste calculé est supérieur ou égal à 4.5:1.

**Validates: Requirements 7.4**

### Property 13: Non-fuite des tokens d'authentification

*Pour tout* token d'authentification, la valeur du token n'apparaît jamais dans la sérialisation
de l'état applicatif, dans les messages affichés, ni dans la journalisation.

**Validates: Requirements 9.3**

## Error Handling

Le flux voice-first applique le principe **offline-first « jamais de blocage »** (steering
`offline-first.md`) : toute défaillance dégrade gracieusement sans empêcher l'usage.

| Situation | Détection | Comportement | Exigence |
|-----------|-----------|--------------|----------|
| Permission micro refusée | `MicPermissionService.ensureGranted()` | Message FR « Le microphone est nécessaire pour vendre à la voix » + bouton « Ouvrir les réglages » ; pas de capture | R2.2 |
| Reconnaissance vocale indisponible | `SttProvider.isAvailable()` == false | `sttUnavailable=true`, message FR ; les autres actions de l'accueil restent accessibles | R2.5 |
| Transcription finalisée vide / blanche | `SaleDraftBuilder` sur chaîne vide/espaces | Aucun brouillon ; message FR « Je n'ai pas compris, réessayez » ; retour phase `repos` | R3.6 |
| Synthèse vocale indisponible | `TtsProvider.isAvailable()` == false | `ttsUnavailable=true` ; popup affichée **sans** relecture, aucune erreur bloquante ; contrôle de relecture présent mais inopérant | R5.4, R5.5 |
| Transcription sans intent (popup) | `IntentRecognizer` => `aucun` | État inchangé + message FR listant « Dites : confirmer, annuler ou corriger » | R6.5 |
| Produit non résolu | `ProductResolver` => `unresolved` | Récapitulatif affiché, produit marqué « non résolu », flux non bloqué | R10.2 |
| Champ de brouillon manquant | `SaleDraft.missingFields` | Champs signalés « à compléter » ; confirmation possible uniquement après complétion ou correction vocale | R4.7 |

Principes transverses :
- **Aucun message de type « connexion requise »** ni écran de chargement réseau dans ce flux (R2.4).
- Les exceptions des providers STT/TTS sont **capturées** au niveau du `VoiceSaleController` et
  converties en messages utilisateur FR ; elles ne remontent jamais en crash UI.
- Les valeurs de token ne sont jamais incluses dans un message d'erreur (R9.3).

## Testing Strategy

Approche **duale** : tests unitaires/widget à base d'exemples pour l'UI, les dimensions, le thème
et les effets de bord ; tests **à base de propriétés** pour la logique pure. Framework de test :
`flutter_test` (déjà au `pubspec`). Pour les propriétés, utiliser une bibliothèque de
property-based testing Dart existante (p. ex. `glados` ou `fast_check`-like) — **ne pas
réimplémenter** un moteur de génération. Si l'environnement Flutter n'est pas encore installé,
les tests sont écrits puis exécutés une fois le SDK disponible (cf. `roadmap.md`, Phase 3).

### Tests à base de propriétés (PBT)

- Chaque propriété de la section *Correctness Properties* est implémentée par **un seul** test
  basé sur des propriétés.
- **Minimum 100 itérations** par test (générateurs aléatoires).
- Chaque test est annoté par un commentaire au format :
  **Feature: mobile-voice-first-ui, Property {n}: {texte de la propriété}**
- Générateurs à prévoir : phrases de vente (quantité/produit/prix), synonymes de commandes avec
  casse/ponctuation/bruit, brouillons partiels (sous-ensembles de champs manquants), locales,
  paires de couleurs du thème, tokens opaques.
- Cibles principales (logique pure, sans effet de bord) : `IntentRecognizer`, `SaleDraftBuilder`,
  `DraftValidator`/`SaleDraft.missingFields`, construction du texte TTS, calcul de contraste,
  réducteurs d'état du `VoiceSaleController` (avec STT/TTS/permission/persistance mockés).

### Tests à base d'exemples et widget tests

- **Dimensions / cibles tactiles** : Bouton_Micro ≥ 96 dp (R1.2), boutons popup ≥ 48 dp (R4.3),
  tuiles liste ≥ 48 dp (R7.1), libellé liste ≥ 18 sp (R7.2), total > autres champs (R4.6).
- **Composition** : 1 action principale + ≤ 3 secondaires (R1.3), ≤ 6 éléments visibles (R7.3),
  état vide explicite (R7.5), libellé « Parler pour vendre » (R1.5), indicateur d'écoute (R1.6).
- **Thème** : primaire `#0f2a36` (R8.1), accent `#2a9d8f` (R8.2), application aux 3 surfaces (R8.3),
  libellés en français (R8.4).
- **Effets de bord (mocks)** : permission demandée avant capture (R2.1), `listen(pauseFor=2s)`
  (R3.2), `stop()` TTS sur confirmer/annuler (R5.3), capture démarrée en < 300 ms / synchrone
  après le tap (R1.4), pas d'UI réseau bloquante (R2.4).
- **Sécurité** : écriture/lecture des tokens via `SecureTokenStore` uniquement (R9.1/9.2).
- **Extensibilité** : substitution d'un `ProductResolver` alternatif sans modifier accueil/popup
  (R10.1) ; implémentation par défaut ne persiste pas et n'appelle pas le réseau (R10.3).

### Tests d'intégration

- Parcours bout-en-bout « parler → confirmer → retour accueil » avec STT/TTS mockés, **sans
  ApiClient** injecté, prouvant l'absence de dépendance réseau (R2.3) et le parcours < 10 s
  (objectif `roadmap.md` Phase 3), dans `integration_test/`.
