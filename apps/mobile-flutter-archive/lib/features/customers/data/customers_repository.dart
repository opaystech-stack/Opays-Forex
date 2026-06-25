import 'package:drift/drift.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

// La table Drift `Customers` génère une classe-ligne `Customer` qui entrerait en
// collision avec l'entité domain `Customer`. On masque la classe générée : le
// repository ne manipule l'entité domain `Customer` qu'en sortie, les lignes
// Drift étant inférées via `readTable(...)`.
import '../../../core/data/tenant_scope.dart';
import '../../../core/db/app_database.dart' hide Customer;
import '../../../core/providers.dart';
import '../../../core/sync/local_write.dart';
import '../../../core/sync/sync_models.dart';
import '../../../domain/entities/customer.dart';
import '../../admin/stores/application/store_selector_controller.dart';

/// CustomersRepository — base clients offline-first (couche `data`).
///
/// ## Rôle
/// - `create(...)` : enregistre un Client D'ABORD dans le Stockage_Local
///   (SQLite/Drift) puis met **une** entrée en File_Sync ; la synchronisation
///   opportuniste poussera ensuite la création via `POST /customers` (R13.1).
///   Toute l'opération passe par [LocalWrite] (écriture locale atomique +
///   enqueue), conformément au pilier offline-first : aucune dépendance réseau,
///   jamais de chargement bloquant.
/// - `list(...)` : lit les Clients **exclusivement** depuis le Stockage_Local
///   pour la Boutique_Active (R13.2), aucun appel réseau.
///
/// ## Isolation multi-tenant / multi-boutique
/// `list(...)` joint la table `Customers` à `Stores` et filtre sur
/// `Stores.tenantId` : seuls les Clients dont la Boutique appartient au Tenant
/// authentifié sont jamais retournés (R13.5), et uniquement ceux de la
/// Boutique_Active demandée (R13.2). Une Boutique d'un autre Tenant ne peut donc
/// pas exposer ses Clients (garde-fou cross-tenant).
class CustomersRepository {
  CustomersRepository(this._db, this._localWrite);

  final AppDatabase _db;
  final LocalWrite _localWrite;

  /// Crée un Client : écriture locale d'abord, puis mise en File_Sync (R13.1).
  ///
  /// Le Client est rattaché à [storeId] (Boutique_Active) afin de garantir
  /// l'isolation multi-boutique / multi-tenant en lecture. `phone` et `whatsapp`
  /// sont distincts : une fiche sans numéro WhatsApp reste valide (R13.4) et
  /// désactivera simplement les actions de Partage_WhatsApp côté UI.
  ///
  /// Lève [ArgumentError] si le nom est vide ou si aucune Boutique_Active n'est
  /// fournie.
  Future<Customer> create({
    required String name,
    required String storeId,
    String? phone,
    String? whatsapp,
  }) async {
    final trimmedName = name.trim();
    if (trimmedName.isEmpty) {
      throw ArgumentError.value(name, 'name', 'Le nom du client est obligatoire');
    }
    if (storeId.isEmpty) {
      throw ArgumentError.value(
        storeId,
        'storeId',
        'Une Boutique_Active est requise pour créer un client',
      );
    }

    final id = _localWrite.newId();
    final now = DateTime.now().toUtc();
    final phoneN = _normalize(phone);
    final whatsappN = _normalize(whatsapp);

    final customer = Customer(
      id: id,
      name: trimmedName,
      storeId: storeId,
      phone: phoneN,
      whatsapp: whatsappN,
    );

    await _localWrite.commitOne(
      write: () => _db.into(_db.customers).insert(
            CustomersCompanion.insert(
              id: id,
              name: trimmedName,
              storeId: Value(storeId),
              phone: Value(phoneN),
              whatsapp: Value(whatsappN),
              updatedAt: now,
            ),
          ),
      entity: SyncEntity.customer,
      id: id,
      data: <String, dynamic>{
        'id': id,
        'name': trimmedName,
        'phone': phoneN,
        'whatsapp': whatsappN,
        'storeId': storeId,
        'updatedAt': now.toIso8601String(),
      },
      updatedAt: now,
    );

    return customer;
  }

  /// Liste les Clients de la Boutique_Active [storeId] depuis le Stockage_Local
  /// (R13.2), restreints au Tenant [tenantId] via jointure sur `Stores` (R13.5).
  ///
  /// Aucun appel réseau. Tri par nom pour un affichage déterministe. Retourne
  /// une liste vide si l'identifiant de Boutique ou de Tenant est absent.
  Future<List<Customer>> list({
    required String storeId,
    required String tenantId,
  }) async {
    final scope = TenantScope(tenantId: tenantId, storeId: storeId);
    if (!scope.isStoreScoped) return const <Customer>[];

    final query = _db.select(_db.customers).join([
      innerJoin(
        _db.stores,
        _db.stores.id.equalsExp(_db.customers.storeId) &
            _db.stores.tenantId.equals(tenantId),
      ),
    ])
      ..where(_db.customers.storeId.equals(storeId))
      ..orderBy([OrderingTerm(expression: _db.customers.name)]);

    final rows = await query.get();
    final customers = rows.map((row) {
      final r = row.readTable(_db.customers);
      return Customer(
        id: r.id,
        name: r.name,
        storeId: r.storeId,
        phone: r.phone,
        whatsapp: r.whatsapp,
      );
    });

    // Défense en profondeur via le [TenantScope] partagé : la jointure SQL
    // garantit déjà l'isolation Tenant+Boutique, ce filtre en mémoire l'écarte
    // une seconde fois (OWASP A01) au cas où une ligne d'une autre Boutique
    // franchirait la couche `data`.
    return scope.retainByStore(customers, (c) => c.storeId);
  }

  /// Normalise une saisie optionnelle : `null`/vide (après trim) → `null`.
  static String? _normalize(String? value) {
    final trimmed = value?.trim() ?? '';
    return trimmed.isEmpty ? null : trimmed;
  }
}

/// Helper d'écriture offline-first partagé (écriture locale + enqueue File_Sync).
final localWriteProvider = Provider<LocalWrite>((ref) {
  return LocalWrite(ref.watch(appDatabaseProvider));
});

/// Provider du `CustomersRepository`, adossé au Stockage_Local Drift et au
/// helper offline-first [LocalWrite].
final customersRepositoryProvider = Provider<CustomersRepository>((ref) {
  return CustomersRepository(
    ref.watch(appDatabaseProvider),
    ref.watch(localWriteProvider),
  );
});

/// Liste réactive des Clients de la Boutique_Active du Tenant authentifié,
/// lue depuis le Stockage_Local (R13.2, R13.5).
final customersListProvider = FutureProvider<List<Customer>>((ref) {
  final repo = ref.watch(customersRepositoryProvider);
  final storeId = ref.watch(activeStoreIdProvider);
  final tenantId = ref.watch(currentTenantIdProvider);
  return repo.list(storeId: storeId, tenantId: tenantId);
});
