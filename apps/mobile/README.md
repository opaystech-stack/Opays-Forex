# apps/mobile — Application Flutter (offline-first)

Application mobile Android (iOS plus tard), **source de vérité locale**, fonctionnant 100%
hors ligne avec synchronisation transparente. C'est le client principal d'OpaysBiz.

## Prérequis
Installer le **Flutter SDK** (https://docs.flutter.dev/get-started/install/windows) puis :
```powershell
flutter doctor
```

## Génération (à faire au démarrage de la Phase 1)
```powershell
# Depuis la racine du repo
flutter create --org io.opays --project-name opaysbiz apps/mobile
```

## Stack
- Flutter 3.19+ · Dart · Clean Architecture (data / domain / presentation)
- State : Riverpod ou BLoC · Modèles immuables : Freezed
- Local DB : **Drift (SQLite)** chiffrée **SQLCipher**
- Réseau : Dio + Retrofit · Secure storage : flutter_secure_storage
- Sync : connectivity_plus + workmanager (tâches background)
- Scan : mobile_scanner / ML Kit · Impression : esc_pos thermique Bluetooth
- Vocal : speech_to_text (STT) + flutter_tts (TTS)

## Règles clés
- Toute opération s'enregistre d'abord en local (voir `.kiro/steering/offline-first.md`).
- Zone de toucher min 48x48dp · contraste 4.5:1 · police min 14sp · portrait only.
- Vente cible < 10s.

## Commandes
- `flutter run` · `flutter test` · `flutter analyze` (avec `very_good_analysis`)
