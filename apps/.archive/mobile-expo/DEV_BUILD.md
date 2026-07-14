# Guide — Compiler & installer le Dev Client OpaysBiz

> Build de développement (Expo Dev Client) pour tester sur appareil réel.
> Android prioritaire (cible OpaysBiz), iOS documenté en complément.

## 0. Pré-requis (à faire UNE fois)

```powershell
# Connexion au compte Expo (EAS)
npx eas login

# Lier le projet à un vrai projectId EAS (OBLIGATOIRE — voir ⚠️ ci-dessous)
npx eas init
```

> ⚠️ **Bloquant pour le build cloud** : `app.json` contient encore des identifiants placeholder :
> - `extra.eas.projectId` = `00000000-0000-0000-0000-000000000000`
> - `updates.url` = `https://u.expo.dev/00000000-...`
>
> `eas init` les remplace par le vrai `projectId` de **ton** compte. Sans cela, `eas build`
> (cloud) échoue. Cette étape nécessite ton compte Expo — je ne peux pas la faire à ta place.

## 1. Lancer la compilation du Dev Client

Depuis `apps/mobile` (les scripts sont déjà prêts dans `package.json`) :

### Android (recommandé)
```powershell
# Build cloud EAS (génère un .apk installable, profil "development")
npm run build:dev

# OU build 100% local (nécessite Android SDK + Java installés sur ce PC)
npm run build:dev:local
```

### iOS (optionnel)
```powershell
# Appareil iOS physique (nécessite un compte Apple Developer)
npm run build:dev:ios

# Simulateur iOS (sur macOS uniquement)
npx eas build --profile development-simulator --platform ios
```

À la fin d'un build cloud, EAS affiche une **URL + QR code** pour télécharger l'artefact.

## 2. Installer sur le téléphone de test

**Android :**
1. Sur le téléphone, ouvre l'URL/QR fourni par EAS et télécharge l'`.apk`.
2. Autorise « installer des applications de sources inconnues » si demandé.
3. Installe et ouvre **OpaysBiz (dev)**.

**iOS :** installe via le lien EAS / TestFlight (selon distribution `internal`).

## 3. Connecter le serveur de dev local

Le PC de dev et le téléphone doivent être sur **le même réseau Wi-Fi**.

```powershell
# Depuis apps/mobile — démarre Metro en mode dev client
npx expo start --dev-client
```

Puis sur le téléphone :
- Ouvre l'app **OpaysBiz (dev)** → elle propose de se connecter au serveur Metro,
- ou scanne le QR code affiché par `expo start`,
- ou saisis l'URL `exp+opaysbiz://expo-development-client/...` (scheme `opaysbiz`).

> Réseau capricieux (cas RDC / firewall) : forcer le tunnel
> ```powershell
> npx expo start --dev-client --tunnel
> ```

## 4. Pointer l'app vers l'API backend

Le backend NestJS tourne en local sur `http://localhost:3000`. Un téléphone physique
ne voit PAS `localhost` : utilise l'IP LAN du PC (ex. `http://192.168.1.20:3000`).
Renseigne cette URL via la variable d'environnement / config attendue par l'app
(`.env` mobile ou écran de configuration). Démarre le backend :

```powershell
# Depuis apps/backend
npm run start:dev
```

## Rappels
- PowerShell : séparateur `;` (jamais `&&`).
- Ne jamais lancer `expo start` / `start:dev` en commande bloquante via un agent : lance-les toi-même.
- Profils EAS disponibles : `development` (dev client), `development-simulator` (iOS sim),
  `preview` (APK de partage sans dev client), `production`.
