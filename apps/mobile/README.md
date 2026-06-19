# apps/mobile — Application Flutter (offline-first)

Application mobile Android (iOS plus tard), **source de vérité locale**, fonctionnant 100 %
hors ligne avec synchronisation transparente. C'est le client principal d'OpaysBiz.

> ⚠️ **État (Phase 3)** : le projet est **échafaudé** (structure, domaine, DB locale, client de
> sync) mais **n'a pas été compilé/exécuté** car le SDK Flutter n'est pas installé sur le poste
> de développement actuel. Suivre la mise en route ci-dessous une fois le SDK installé.

## Mise en route
1. **Installer le SDK Flutter** : https://docs.flutter.dev/get-started/install/windows puis
   `flutter doctor` (installer aussi Android Studio / SDK Android pour builder l'APK).
2. **Générer les dossiers de plateforme** (préserve `lib/` et `pubspec.yaml` existants) :
   ```powershell
   flutter create --org io.opays --project-name opaysbiz .
   ```
3. **Récupérer les dépendances** :
   ```powershell
   flutter pub get
   ```
4. **Générer le code** (Drift, Freezed, json_serializable) :
   ```powershell
   flutter pub run build_runner build --delete-conflicting-outputs
   ```
5. **Lancer** :
   ```powershell
   flutter run            # sur un appareil/émulateur Android
   flutter test           # tests (dont test/sale_calculator_test.dart)
   flutter analyze        # very_good_analysis
   ```

## Test d'intégration (flux POS offline-first)
Le test `integration_test/app_test.dart` simule un **flux utilisateur réel** : connexion →
ajout de produits au panier → **création d'une vente en mode hors-ligne** (persistée localement
et mise en file de synchronisation) → **déclenchement de la synchronisation**. Un second
scénario vérifie le comportement **hors-ligne** (la vente reste en file tant que le réseau est
indisponible).

Les dépendances réseau (authentification, synchronisation) sont injectées via Riverpod et
**surchargées par des doubles** dans le test, afin qu'il s'exécute sans backend.

Pré-requis : un **émulateur Android démarré** ou un **appareil physique** branché (le package
`integration_test` exécute le scénario sur un vrai moteur Flutter).

```powershell
# Lister les appareils/émulateurs disponibles
flutter devices

# Lancer le test d'intégration sur l'appareil/émulateur connecté
flutter test integration_test/app_test.dart

# (Optionnel) cibler un appareil précis
flutter test integration_test/app_test.dart -d emulator-5554
```
> Sur poste de dev sans appareil, `flutter analyze` valide la compilation du test ; l'exécution
> du scénario nécessite un émulateur/appareil.

## Structure (Clean Architecture)
```
lib/
  domain/                # logique pure, miroir du backend
    money.dart                 # entiers, anti-flottants (== backend)
    sale_calculator.dart       # calcul de vente (== backend)
  core/
    network/api_client.dart    # Dio + intercepteur JWT + gzip
    db/app_database.dart       # Drift (SQLite chiffré SQLCipher) + file pending_sync
    sync/
      sync_models.dart         # SyncChange / SyncChangeResult (alignés backend)
      sync_client.dart         # push/pull + sync opportuniste (connectivity_plus)
    providers.dart             # providers Riverpod partagés (ApiClient, base URL)
  features/              # écrans par domaine (Clean Architecture data/domain/presentation)
    financing/                 # Phase 11 : score IA + demande de micro-crédit
      domain/credit_score.dart       # modèles immuables (CreditScore, LoanApplication)
      data/financing_repository.dart # REST (offline-first, stub déterministe)
      presentation/financing_screen.dart
    insurance/                 # Phase 11 : catalogue couvertures + souscription
      domain/insurance.dart
      data/insurance_repository.dart
      presentation/insurance_screen.dart
    profile/                   # Phase 11 : sélection pays / langue / devise
      domain/country_profile.dart    # registre statique CD/CI/SN/CM/NG/GH
      presentation/country_screen.dart
  main.dart                # navigation (routes /financing, /insurance, /country)
test/
  sale_calculator_test.dart    # parité de calcul offline/online
  financial_services_test.dart # registre pays + devis assurance déterministe
```

> **Phase 11** : les écrans de services financiers (financement, assurance, pays) sont
> échafaudés et **validés par `flutter analyze` (propre) et `flutter test` (12 tests verts)**
> avec le SDK Flutter 3.44 installé localement. La couche `data` suit le pattern offline-first :
> appel REST avec repli sur un stub local déterministe si le réseau est indisponible.

## Offline-first (rappel)
- Toute opération s'écrit d'abord en local (voir `.kiro/steering/offline-first.md`).
- File `pending_sync` → `POST /sync/push` ; puis `GET /sync/pull?since=` pour récupérer.
- Résolution de conflits gérée côté serveur (cf. `docs/phase_3_spec.md`).
- UI : zone de toucher min 48dp, contraste 4.5:1, police min 14sp, portrait only, vente < 10 s.

## Stack
Flutter 3.22+ · Drift + SQLCipher · Riverpod · Freezed · Dio · connectivity_plus ·
mobile_scanner · speech_to_text / flutter_tts.

## Démarrage Android & connexion au backend local
1. **Démarrer le backend** sur le PC (port 3000) — voir `README.md` racine (seed puis `npm run start:dev`).
2. **Lancer un émulateur Android** (Android Studio → Device Manager) ou brancher un appareil
   physique (mode développeur + débogage USB), puis vérifier : `flutter devices`.
3. **Préparer et lancer l'app** :
   ```powershell
   cd apps\mobile
   flutter pub get
   dart run build_runner build --delete-conflicting-outputs   # genere app_database.g.dart
   flutter run
   ```

### URL de l'API
La base de l'API est définie dans **`lib/core/providers.dart`** (constante `kApiBaseUrl`).
Valeur par défaut : `http://10.0.2.2:3000` — adresse spéciale qui, **depuis l'émulateur Android**,
pointe vers le `localhost` du PC (donc le backend NestJS). Aucune modification n'est nécessaire
pour l'émulateur. Surcharge possible sans éditer le code :
```powershell
flutter run --dart-define=API_BASE_URL=http://10.0.2.2:3000
```
- **Appareil physique** (sur le même Wi-Fi) : remplacer par l'IP LAN du PC, ex.
  `--dart-define=API_BASE_URL=http://192.168.1.20:3000` (récupérer l'IP via `ipconfig`, et
  autoriser le port 3000 dans le pare-feu Windows).

### Compte de connexion conseillé
- **Caissier** : `+243810000002` / `Caisse@2024` (espace de vente restreint — usage type caisse).
- ou **Propriétaire** : `+243810000001` / `Patron@2024` (accès complet).
