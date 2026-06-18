import 'package:drift/drift.dart';

// NOTE : le fichier `app_database.g.dart` est généré par build_runner :
//   flutter pub run build_runner build --delete-conflicting-outputs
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
  DateTimeColumn get updatedAt => dateTime()();

  @override
  Set<Column> get primaryKey => {id};
}

class Customers extends Table {
  TextColumn get id => text()();
  TextColumn get name => text()();
  TextColumn get phone => text().nullable()();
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
  TextColumn get currency => text()();
  IntColumn get subtotalMinor => integer()();
  IntColumn get discountMinor => integer()();
  IntColumn get totalMinor => integer()();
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

@DriftDatabase(tables: [Products, Customers, StockMovements, Sales, PendingSync])
class AppDatabase extends _$AppDatabase {
  AppDatabase(super.e);

  @override
  int get schemaVersion => 1;
}
