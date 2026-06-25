// Test de propriété (PBT) — Suite Commerçant Mobile.
//
// **Validates: Requirements 6.3, 6.5, 7.6, 13.2, 13.5, 14.2, 18.2**
//
// Property 11 : Isolation multi-tenant et multi-boutique de l'affichage.
//
// Pour TOUT jeu de données mêlant plusieurs tenants et plusieurs boutiques,
// toute liste affichée (boutiques, employés, clients, ventes, stock, crédits)
// ne contient QUE des éléments du Tenant authentifié et de la Boutique_Active,
// sans aucune donnée d'un autre tenant ni d'une autre boutique. La garde est
// fail-closed : tant que le Tenant (resp. la Boutique_Active) n'est pas résolu,
// rien n'est admis.
//
// Cible sous test : le helper consolidé `TenantScope` (tâche 17.6,
// `lib/core/data/tenant_scope.dart`) — `admitsTenant` / `admitsStore` /
// `retainByTenant` / `retainByStore` — que TOUS les repositories de l'App_Mobile
// utilisent comme seconde barrière d'isolation (défense en profondeur,
// OWASP A01). Comme chaque repository délègue son filtrage à ce helper unique,
// prouver la propriété sur le helper la garantit pour l'ensemble des listes.
//
// Bibliothèque PBT : `glados` (≥ 100 itérations via `ExploreConfig`).
import 'package:glados/glados.dart';
import 'package:opaysbiz/core/data/tenant_scope.dart';

/// Enregistrement arbitraire d'un jeu de données mixte : il porte un Tenant et
/// une Boutique potentiellement nuls, vides, blancs ou appartenant à un AUTRE
/// tenant/boutique que la portée courante.
class _Record {
  const _Record(this.tenantId, this.storeId);
  final String? tenantId;
  final String? storeId;

  @override
  String toString() => '_Record(t: $tenantId, s: $storeId)';
}

// Identifiants possibles pour un enregistrement : null (non attribué), vide,
// blanc, et plusieurs tenants/boutiques distincts (dont des « étrangers »).
const _tenantIds = <String?>[
  null,
  '',
  '  ',
  'tenant-A',
  'tenant-B',
  'tenant-C',
];
const _storeIds = <String?>[null, '', '  ', 'store-1', 'store-2', 'store-3'];

// Identifiants de portée : '' / blanc => portée NON résolue (fail-closed),
// sinon un Tenant/Boutique concret.
const _scopeTenants = <String>['', '   ', 'tenant-A', 'tenant-B'];
const _scopeStores = <String>['', '   ', 'store-1', 'store-2'];

extension _Property11Any on Any {
  Generator<_Record> get record => combine2(
        choose(_tenantIds),
        choose(_storeIds),
        _Record.new,
      );

  /// Jeu de données mixte (plusieurs tenants/boutiques entremêlés).
  Generator<List<_Record>> get mixedDataset => list(record);

  Generator<String> get scopeTenant => choose(_scopeTenants);
  Generator<String> get scopeStore => choose(_scopeStores);
}

// --- Références d'isolation indépendantes (miroir des critères d'acceptation,
// sans réutiliser le code testé) -------------------------------------------

/// Le Tenant courant, normalisé comme le fait `TenantScope` (trim).
String _normalized(String raw) => raw.trim();

/// `true` ssi l'élément doit être admis pour le Tenant courant.
bool _expectAdmitTenant(String scopeTenant, String? itemTenant, bool allow) {
  final tenant = _normalized(scopeTenant);
  if (tenant.isEmpty) return false; // fail-closed : pas de Tenant résolu
  if (itemTenant == null) return allow; // non attribué : selon l'autorisation
  return itemTenant == tenant; // exactement le Tenant authentifié
}

/// `true` ssi l'élément doit être admis pour la Boutique_Active courante.
bool _expectAdmitStore(String scopeStore, String? itemStore, bool allow) {
  final store = _normalized(scopeStore);
  if (store.isEmpty) return false; // fail-closed : pas de Boutique résolue
  if (itemStore == null) return allow;
  return itemStore == store;
}

void main() {
  // Feature: mobile-merchant-suite, Property 11
  //
  // Validates: Requirements 6.3, 6.5, 7.6, 13.2, 13.5, 14.2, 18.2
  Glados3<List<_Record>, String, String>(
    any.mixedDataset,
    any.scopeTenant,
    any.scopeStore,
    ExploreConfig(numRuns: 200),
  ).test(
    'Feature: mobile-merchant-suite, Property 11 — '
    "Isolation multi-tenant et multi-boutique de l'affichage. "
    'Validates: Requirements 6.3, 6.5, 7.6, 13.2, 13.5, 14.2, 18.2',
    (dataset, rawTenant, rawStore) {
      final scope = TenantScope(tenantId: rawTenant, storeId: rawStore);

      // Les deux polarités de l'option « non attribué » sont exercées : le
      // défaut (false, écarte les enregistrements sans Tenant/Boutique) et le
      // mode permissif (true) réservé aux cas où l'autorité reste le Backend.
      for (final allow in const [false, true]) {
        // --- Cohérence des prédicats unitaires -----------------------------
        for (final r in dataset) {
          expect(
            scope.admitsTenant(r.tenantId, allowUnattributed: allow),
            _expectAdmitTenant(rawTenant, r.tenantId, allow),
            reason: 'admitsTenant divergent pour $r (allow=$allow)',
          );
          expect(
            scope.admitsStore(r.storeId, allowUnattributed: allow),
            _expectAdmitStore(rawStore, r.storeId, allow),
            reason: 'admitsStore divergent pour $r (allow=$allow)',
          );
        }

        // --- Filtre par Tenant : AUCUNE fuite cross-tenant -----------------
        final byTenant = scope.retainByTenant<_Record>(
          dataset,
          (r) => r.tenantId,
          allowUnattributed: allow,
        );
        for (final r in byTenant) {
          // Un Tenant doit être résolu pour qu'un élément survive.
          expect(
            scope.hasTenant,
            isTrue,
            reason: 'fuite : élément retenu sans Tenant résolu',
          );
          // Jamais un enregistrement d'un AUTRE tenant.
          if (r.tenantId != null) {
            expect(
              r.tenantId,
              scope.tenantId,
              reason: 'FUITE cross-tenant : $r retenu pour ${scope.tenantId}',
            );
          } else {
            // Un élément non attribué ne survit qu'en mode permissif.
            expect(
              allow,
              isTrue,
              reason: 'fuite : élément non attribué retenu sans permission',
            );
          }
        }

        // --- Filtre par Boutique : AUCUNE fuite cross-boutique -------------
        final byStore = scope.retainByStore<_Record>(
          dataset,
          (r) => r.storeId,
          allowUnattributed: allow,
        );
        for (final r in byStore) {
          expect(
            scope.hasActiveStore,
            isTrue,
            reason: 'fuite : élément retenu sans Boutique_Active résolue',
          );
          if (r.storeId != null) {
            expect(
              r.storeId,
              scope.storeId,
              reason: 'FUITE cross-boutique : $r retenu pour ${scope.storeId}',
            );
          } else {
            expect(
              allow,
              isTrue,
              reason: 'fuite : élément non attribué retenu sans permission',
            );
          }
        }

        // --- Équivalence filtre == éléments admis, ordre préservé ----------
        final expectedTenant = dataset
            .where((r) => _expectAdmitTenant(rawTenant, r.tenantId, allow))
            .toList();
        final expectedStore = dataset
            .where((r) => _expectAdmitStore(rawStore, r.storeId, allow))
            .toList();
        expect(
          byTenant,
          orderedEquals(expectedTenant),
          reason: "retainByTenant doit conserver l'ordre et les admis",
        );
        expect(
          byStore,
          orderedEquals(expectedStore),
          reason: "retainByStore doit conserver l'ordre et les admis",
        );

        // --- Fail-closed : portée non résolue => liste vide ----------------
        if (!scope.hasTenant) {
          expect(
            byTenant,
            isEmpty,
            reason: 'Tenant non résolu doit interdire tout affichage',
          );
        }
        if (!scope.hasActiveStore) {
          expect(
            byStore,
            isEmpty,
            reason: 'Boutique non résolue doit interdire tout affichage',
          );
        }

        // --- Affichage scopé Boutique (Tenant + Boutique_Active) -----------
        // L'isolation effective d'une liste scopée par Boutique compose les
        // deux filtres : seuls les enregistrements du Tenant authentifié ET de
        // la Boutique_Active subsistent.
        final scopedDisplay = scope.retainByStore<_Record>(
          scope.retainByTenant<_Record>(
            dataset,
            (r) => r.tenantId,
            allowUnattributed: allow,
          ),
          (r) => r.storeId,
          allowUnattributed: allow,
        );
        for (final r in scopedDisplay) {
          expect(
            scope.isStoreScoped,
            isTrue,
            reason: 'affichage scopé impossible sans Tenant + Boutique',
          );
          if (r.tenantId != null) {
            expect(
              r.tenantId,
              scope.tenantId,
              reason: "FUITE cross-tenant dans l'affichage scopé : $r",
            );
          }
          if (r.storeId != null) {
            expect(
              r.storeId,
              scope.storeId,
              reason: "FUITE cross-boutique dans l'affichage scopé : $r",
            );
          }
        }
        if (!scope.isStoreScoped) {
          expect(
            scopedDisplay,
            isEmpty,
            reason: 'aucun affichage scopé tant que Tenant+Boutique absents',
          );
        }
      }
    },
  );
}
