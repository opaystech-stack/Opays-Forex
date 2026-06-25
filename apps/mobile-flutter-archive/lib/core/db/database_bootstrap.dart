/// Bootstrap d'exécution de la base locale chiffrée (offline-first).
///
/// Ouvre l'unique [AppDatabase] SQLite **chiffrée via SQLCipher** (steering
/// sécurité : « BDD locale mobile : SQLite chiffrée via SQLCipher »). La clé de
/// chiffrement AES‑256 est générée aléatoirement au premier lancement et
/// conservée dans `flutter_secure_storage` (Keystore/Keychain), jamais en clair
/// dans le code ni dans les journaux.
///
/// Ce bootstrap est **réservé au runtime de l'application** (appelé depuis
/// `main()`), car il dépend de plugins de plateforme (path_provider,
/// flutter_secure_storage, bibliothèques natives SQLCipher) indisponibles dans
/// les tests `flutter test`. Les tests surchargent donc `appDatabaseProvider`
/// avec une base Drift **en mémoire**, tandis que l'application réelle injecte la
/// base chiffrée produite ici.
library;

import 'dart:convert';
import 'dart:ffi';
import 'dart:io';
import 'dart:math';

import 'package:drift/drift.dart';
import 'package:drift/native.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:path/path.dart' as p;
import 'package:path_provider/path_provider.dart';
import 'package:sqlcipher_flutter_libs/sqlcipher_flutter_libs.dart';
import 'package:sqlite3/open.dart';

import 'app_database.dart';

/// Nom du fichier de base locale dans le répertoire de documents de l'app.
const String _dbFileName = 'opaysbiz.db';

/// Clé de stockage sécurisé hébergeant la clé de chiffrement SQLCipher.
const String _encryptionKeyStorageKey = 'opaysbiz_sqlcipher_key';

/// Taille de la clé de chiffrement (256 bits = 32 octets, AES‑256).
const int _encryptionKeyBytes = 32;

/// Ouvre la base locale chiffrée et renvoie l'[AppDatabase] prête à l'emploi.
///
/// - Force l'utilisation de la bibliothèque **SQLCipher** (et non du SQLite
///   système) pour garantir le chiffrement au repos.
/// - Récupère (ou crée puis persiste) la clé de chiffrement dans le
///   Stockage_Securise.
/// - Applique `PRAGMA key` avant toute requête et vérifie que la base est
///   déchiffrable.
///
/// L'ouverture effective est différée ([LazyDatabase]) afin que l'accès aux
/// plugins de plateforme se fasse paresseusement, sur l'isolate principal.
Future<AppDatabase> openEncryptedAppDatabase({
  FlutterSecureStorage? storage,
}) async {
  final secureStorage = storage ?? const FlutterSecureStorage();

  final executor = LazyDatabase(() async {
    await _useSqlCipherLibrary();
    final key = await _readOrCreateEncryptionKey(secureStorage);
    final dir = await getApplicationDocumentsDirectory();
    final file = File(p.join(dir.path, _dbFileName));
    return NativeDatabase(
      file,
      setup: (rawDb) {
        // Applique la clé SQLCipher AVANT toute autre requête (sinon la base
        // reste illisible). La clé est échappée pour la requête PRAGMA.
        final escaped = key.replaceAll("'", "''");
        rawDb
          ..execute("PRAGMA key = '$escaped';")
          // Migre/valide le format de chiffrement ; lève si la clé est erronée.
          ..execute('PRAGMA cipher_migrate;');
      },
    );
  });

  return AppDatabase(executor);
}

/// Force `sqlite3` à charger la bibliothèque **SQLCipher** plutôt que le SQLite
/// système, sur chaque plateforme native supportée.
Future<void> _useSqlCipherLibrary() async {
  if (Platform.isAndroid) {
    // Contournement requis sur d'anciennes versions d'Android pour charger
    // SQLCipher de façon fiable (recommandation sqlcipher_flutter_libs).
    await applyWorkaroundToOpenSqlCipherOnOldAndroidVersions();
    open.overrideFor(OperatingSystem.android, openCipherOnAndroid);
    return;
  }
  if (Platform.isIOS || Platform.isMacOS) {
    // Sur iOS/macOS, SQLCipher est lié statiquement au process.
    open.overrideFor(
      Platform.isIOS ? OperatingSystem.iOS : OperatingSystem.macOS,
      DynamicLibrary.process,
    );
  }
}

/// Lit la clé de chiffrement existante, ou en génère et persiste une nouvelle au
/// premier lancement. La clé n'est jamais journalisée (steering sécurité).
Future<String> _readOrCreateEncryptionKey(
  FlutterSecureStorage storage,
) async {
  final existing = await storage.read(key: _encryptionKeyStorageKey);
  if (existing != null && existing.isNotEmpty) {
    return existing;
  }
  final generated = _generateEncryptionKey();
  await storage.write(key: _encryptionKeyStorageKey, value: generated);
  return generated;
}

/// Génère une clé AES‑256 aléatoire cryptographiquement sûre, encodée en
/// base64url (texte stable pour `PRAGMA key`).
String _generateEncryptionKey() {
  final random = Random.secure();
  final bytes = Uint8List(_encryptionKeyBytes);
  for (var i = 0; i < bytes.length; i++) {
    bytes[i] = random.nextInt(256);
  }
  return base64Url.encode(bytes);
}
