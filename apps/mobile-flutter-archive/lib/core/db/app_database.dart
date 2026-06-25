import 'package:drift/drift.dart';

import 'json_converters.dart';

// NOTE : le fichier `app_database.g.dart` est généré par build_runner :
//   dart run build_runner build --delete-conflicting-outputs
part 'app_database.g.dart';

/// Catalogue produit (miroir local).
class Products extends Table {
  TextColumn get id => text()();
  TextColumn get sku => text()();
  TextColumn get name => text()();
  TextColumn get category => text().nullable()();
  IntColumn get sellingPriceMinor => integer()();
  TextColumn get currency => text().withDefault(const Constant('USD'))();
  IntColumn get lowStockThreshold => integer().withDefault(const Constant(0))();

  /// Rattachement Boutique (filtrage multi-boutique / multi-tenant).
  TextColumn get storeId => text().withDefault(const Constant(''))();
  DateTimeColumn get updatedAt => dateTime()();

  @override
  Set<Column> get primaryKey => {id};
}

class Customers extends Table {
  TextColumn get id => text()();
  TextColumn get name => text()();
  TextColumn get phone => text().nullable()();

  /// Numéro WhatsApp distinct du téléphone (R13.1, R13.4).
  TextColumn get whatsapp => text().nullable()();

  /// Rattachement Boutique (filtrage multi-boutique / multi-tenant).
  TextColumn get storeId => text().withDefault(const Constant(''))();
  TextColumn get note => text().nullable()();
  DateTimeColumn get updatedAt => dateTime()();

  @override
  Set<Column> get primaryKey => {id};
}

/// Mouvements de stock (source de vérité du stock local).
class StockMovements extends Table {
  TextColumn get id => text()();
  TextColumn get productId => text()();
  TextColumn get type => text()(); // IN | OUT | ADJUSTMENT
  IntColumn get quantity => integer()();
  IntColumn get unitCostMinor => integer().nullable()();
  TextColumn get reason => text().nullable()();
  TextColumn get saleId => text().nullable()();
  DateTimeColumn get createdAt => dateTime()();

  @override
  Set<Column> get primaryKey => {id};
}

class Sales extends Table {
  TextColumn get id => text()();
  TextColumn get customerId => text().nullable()();

  /// Boutique_Active à laquelle la Vente est attribuée (R10.6).
  TextColumn get storeId => text().withDefault(const Constant(''))();

  /// Origine de la vente : VOICE | MANUAL.
  TextColumn get saleType => text().withDefault(const Constant('MANUAL'))();

  /// Moyen de paiement (espèces, mobile money, ...) — conforme OHADA.
  TextColumn get paymentMethod => text().nullable()();
  TextColumn get currency => text()();
  IntColumn get subtotalMinor => integer()();
  IntColumn get discountMinor => integer()();
  IntColumn get totalMinor => integer()();
  DateTimeColumn get createdAt => dateTime()();

  @override
  Set<Column> get primaryKey => {id};
}

/// Boutiques du Tenant (miroir local pour le Selecteur_Boutiques).
class Stores extends Table {
  TextColumn get id => text()();
  TextColumn get name => text()();
  TextColumn get tenantId => text()();
  DateTimeColumn get updatedAt => dateTime()();

  @override
  Set<Column> get primaryKey => {id};
}

/// Dette d'un Client envers le Tenant (prêt de montant).
class Credits extends Table {
  TextColumn get id => text()();
  TextColumn get customerId => text()();
  TextColumn get storeId => text()();

  /// Montant prêté en plus petite unité (> 0, R14.3).
  IntColumn get principalMinor => integer()();
  TextColumn get currency => text()();
  DateTimeColumn get createdAt => dateTime()();
  DateTimeColumn get updatedAt => dateTime()();

  @override
  Set<Column> get primaryKey => {id};
}

/// Remboursement réduisant le solde d'un Credit.
class CreditPayments extends Table {
  TextColumn get id => text()();
  TextColumn get creditId => text()();

  /// Montant remboursé en plus petite unité (≤ solde restant, R15.5).
  IntColumn get amountMinor => integer()();
  DateTimeColumn get createdAt => dateTime()();

  @override
  Set<Column> get primaryKey => {id};
}

/// Profil_Commerce issu du Questionnaire_Personnalisation (R3.2).
class CommerceProfile extends Table {
  TextColumn get id => text()();
  TextColumn get businessType => text()();
  TextColumn get employeeCountBand => text()();

  /// Réponses du questionnaire + valeurs par défaut documentées (JSON).
  TextColumn get prefsJson => text().withDefault(const Constant('{}'))();

  /// Chemin local du logo de l'entreprise (onboarding), facultatif (R12.2).
  TextColumn get logoPath => text().nullable()();

  /// Références des Document_Entreprise joints (onboarding → RAG, R12.3),
  /// liste JSON de chaînes (dé)sérialisée de façon robuste et fail-safe.
  TextColumn get documentRefsJson =>
      text().map(const DocumentRefsConverter()).withDefault(
            const Constant('[]'),
          )();
  DateTimeColumn get updatedAt => dateTime()();

  @override
  Set<Column> get primaryKey => {id};
}

/// Brouillon_Alimentation issu de l'OCR (mobile) ou d'une Image_WhatsApp_Entrante.
///
/// Réutilise la table [StockMovements] existante pour les Mouvement_Stock_IN une
/// fois le brouillon validé — cette table ne stocke que le brouillon révisable
/// avant validation, jamais les mouvements de stock eux-mêmes.
class StockFeedDrafts extends Table {
  TextColumn get id => text()();

  /// Rattachement Boutique_Active — requis pour le Cloisonnement multi-boutique.
  TextColumn get storeId => text().withDefault(const Constant(''))();

  /// Articles extraits (label, quantity, unitCostMinor, currency, productId?),
  /// liste JSON (dé)sérialisée de façon robuste et fail-safe.
  TextColumn get itemsJson => text()
      .map(const StockFeedItemsConverter())
      .withDefault(const Constant('[]'))();

  /// Origine du brouillon : WHATSAPP | MOBILE.
  TextColumn get source => text()();
  DateTimeColumn get createdAt => dateTime()();

  @override
  Set<Column> get primaryKey => {id};
}

/// File des modifications locales en attente de synchronisation.
class PendingSync extends Table {
  IntColumn get seq => integer().autoIncrement()();
  TextColumn get entity => text()();
  TextColumn get recordId => text()();
  DateTimeColumn get updatedAt => dateTime()();
  TextColumn get payloadJson => text()();
}

/// Depense — charge enregistrée par un Commercant (Module_Depenses, R1).
///
/// Source de vérité locale offline-first : chaque Depense est persistée ici
/// AVANT toute communication réseau (R1.1) puis enfilée en [PendingSync] (R1.3).
/// Le montant est un entier d'unités mineures (`amountMinor`) associé à un code
/// de devise (`currency` ∈ { USD, CDF }) — jamais un flottant (R1.2).
///
/// Double cloisonnement non négociable : l'index `(tenantId, storeId)` permet
/// d'appliquer instantanément le filtre `(tenant_id == Boss_ID) AND
/// (store_id == active_store_id)` à toute lecture/écriture (R1.4, R1.6).
@TableIndex(name: 'idx_expenses_tenant_store', columns: {#tenantId, #storeId})
class Expenses extends Table {
  TextColumn get id => text()();

  /// Tenant propriétaire (= Boss_ID) — cloisonnement (R1.4).
  TextColumn get tenantId => text()();

  /// Boutique_Active (= active_store_id) — cloisonnement (R1.4).
  TextColumn get storeId => text()();

  /// Montant en unités mineures (1..999 999 999 999, R1.2). Entier, jamais float.
  IntColumn get amountMinor => integer()();

  /// Devise du montant (USD | CDF, R1.2).
  TextColumn get currency => text()();

  /// Catégorie de la dépense (`ExpenseCategory`, R1.9).
  TextColumn get category => text()();

  /// Description libre, au plus 280 caractères (R1.1).
  TextColumn get description => text().withDefault(const Constant(''))();

  /// Horodatage de création en UTC (R1.1).
  DateTimeColumn get createdAt => dateTime()();

  @override
  Set<Column> get primaryKey => {id};
}

/// File_OCR persistante — demandes d'extraction OCR en attente (R20).
///
/// Survit à la fermeture de l'app (R20.2) et est rejouée à chaque détection
/// réseau ; les demandes traitées avec succès sont retirées (R20.3), les échecs
/// restent en file pour retry (R20.4). Chaque demande porte `tenantId` +
/// `storeId` (R20.5), d'où l'index `(tenantId, storeId)` pour la restauration
/// scopée par `TenantScope`.
@TableIndex(name: 'idx_ocr_queue_tenant_store', columns: {#tenantId, #storeId})
class OcrQueue extends Table {
  TextColumn get id => text()();

  /// Tenant propriétaire (= Boss_ID) — cloisonnement (R20.5).
  TextColumn get tenantId => text()();

  /// Boutique_Active (= active_store_id) — cloisonnement (R20.5).
  TextColumn get storeId => text()();

  /// Nature de l'extraction (RECEIPT | INVOICE | STOCK).
  TextColumn get kind => text()();

  /// Chemin local de l'image à extraire.
  TextColumn get localImagePath => text()();

  /// Nombre de tentatives de traitement (incrémenté à chaque rejeu, R20.4).
  IntColumn get attempts => integer().withDefault(const Constant(0))();

  /// Horodatage de création en UTC.
  DateTimeColumn get createdAt => dateTime()();

  @override
  Set<Column> get primaryKey => {id};
}

@DriftDatabase(
  tables: [
    Products,
    Customers,
    StockMovements,
    Sales,
    Stores,
    Credits,
    CreditPayments,
    CommerceProfile,
    StockFeedDrafts,
    PendingSync,
    Expenses,
    OcrQueue,
  ],
)
class AppDatabase extends _$AppDatabase {
  AppDatabase(super.e);

  @override
  int get schemaVersion => 4;

  @override
  MigrationStrategy get migration => MigrationStrategy(
        onCreate: (m) async {
          await m.createAll();
        },
        onUpgrade: (m, from, to) async {
          // v1 -> v2 : tables multi-boutique/crédits + colonnes d'isolation.
          if (from < 2) {
            await m.createTable(stores);
            await m.createTable(credits);
            await m.createTable(creditPayments);
            await m.createTable(commerceProfile);

            await m.addColumn(products, products.storeId);

            await m.addColumn(customers, customers.whatsapp);
            await m.addColumn(customers, customers.storeId);

            await m.addColumn(sales, sales.storeId);
            await m.addColumn(sales, sales.saleType);
            await m.addColumn(sales, sales.paymentMethod);
          }

          // v2 -> v3 : couche intelligence (alimentation stock OCR/WhatsApp +
          // onboarding documentaire RAG).
          if (from < 3) {
            await m.createTable(stockFeedDrafts);

            await m.addColumn(commerceProfile, commerceProfile.logoPath);
            await m.addColumn(
              commerceProfile,
              commerceProfile.documentRefsJson,
            );
          }

          // v3 -> v4 : Module_Depenses + File_OCR persistante. Création des
          // SEULES nouvelles tables (Expenses, OcrQueue) + leurs index de
          // cloisonnement — aucune table v1-v3 n'est touchée (non-régression
          // stricte des données existantes).
          if (from < 4) {
            await m.createTable(expenses);
            await m.createTable(ocrQueue);
            await m.create(idxExpensesTenantStore);
            await m.create(idxOcrQueueTenantStore);
          }
        },
      );
}
