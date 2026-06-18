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
  features/              # écrans par domaine (à venir)
  main.dart
test/
  sale_calculator_test.dart    # parité de calcul offline/online
```

## Offline-first (rappel)
- Toute opération s'écrit d'abord en local (voir `.kiro/steering/offline-first.md`).
- File `pending_sync` → `POST /sync/push` ; puis `GET /sync/pull?since=` pour récupérer.
- Résolution de conflits gérée côté serveur (cf. `docs/phase_3_spec.md`).
- UI : zone de toucher min 48dp, contraste 4.5:1, police min 14sp, portrait only, vente < 10 s.

## Stack
Flutter 3.22+ · Drift + SQLCipher · Riverpod · Freezed · Dio · connectivity_plus ·
mobile_scanner · speech_to_text / flutter_tts.
