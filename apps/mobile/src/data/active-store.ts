// Changement de magasin actif et ajout de magasin (couche Data) — multi-magasins.
//
// Feature: mobile-expo-rewrite — Phase C (socle offline-first), tâche 11.5.
// Requirements:
//   - 7.2 : WHEN l'utilisateur change de magasin actif, recharger depuis la base locale
//           l'intégralité des données filtrées par le store_id du magasin sélectionné en
//           ≤ 1 000 ms.
//   - 7.5 : WHERE Role_Patron, permettre l'ajout d'un magasin UNIQUEMENT si le
//           Gating_Abonnement autorise un magasin supplémentaire au regard du nombre de
//           magasins déjà actifs.
//   - 7.6 : IF le Gating_Abonnement n'autorise pas de magasin supplémentaire, refuser la
//           création, conserver l'état antérieur inchangé, et afficher un message « limite
//           atteinte ».
//
// Ce service délègue :
//   - l'AUTORISATION (Role_Patron) au moteur RBAC via `RbacGuard` (fonction `manage_stores`,
//     accordée uniquement à `owner` et `super_admin` == Role_Patron). Tout refus est journalisé
//     en audit `denied_rbac` par la garde, sans aucune mutation (Req. 8.4) ;
//   - la DÉCISION d'ajout (gating) au domaine pur (`gateAddStore` / `canAddStore`) ;
//   - la PERSISTANCE / lecture à `LocalDatabase` via des requêtes 100 % paramétrées (Req. 3.7).
//
// Particularité multi-magasins : la table `store` est interrogée **par tenant** (et non par
// magasin actif) — la liste et le décompte des magasins d'un commerçant ne dépendent pas du
// magasin actuellement sélectionné. Un magasin se référence lui-même (`store_id` == `id`) afin
// de respecter la convention de double contexte de toutes les tables.
//
// Le changement de magasin actif (`switchActiveStore`) recharge, depuis la base locale, les
// données des dépôts fournis avec le NOUVEAU contexte. Comme chaque dépôt filtre par
// `tenant_id` ET `store_id` (cf. `BaseRepository`), le rechargement ne contient que les données
// du magasin sélectionné (isolation double niveau, Req. 7.2/7.3).

import { canAddStore, gateAddStore, type Tier } from '../domain/gating';
import { type Role } from '../domain/rbac';
import type { LocalDatabase, SqlRow, Transaction } from './local-database';
import type { RbacGuard } from './rbac-guard';
import type {
  IdFactory,
  Repository,
  TenantContext,
  TenantScoped,
} from './repository';

/** Nom de la table des magasins (cohérent avec `schema.ts` / migration `0004_store`). */
export const STORE_TABLE = 'store';

/**
 * Budget de rechargement au changement de magasin actif (Req. 7.2). Exposé pour les tests
 * d'intégration ; le rechargement local est instantané, ce budget sert de garde-fou.
 */
export const ACTIVE_STORE_RELOAD_BUDGET_MS = 1000;

/** Magasin tel que persisté : forme métier `Store` + double contexte d'isolation. */
export interface StoredStore extends TenantScoped {
  readonly id: string;
  readonly name: string;
  readonly createdAt: number;
}

/** Message FR : l'utilisateur n'a pas le Role_Patron pour ajouter un magasin (Req. 7.5). */
export const NOT_PATRON_STORE_MESSAGE =
  "Seul le Propriétaire peut ajouter un magasin.";

/** Message FR : le magasin cible du changement est introuvable pour ce tenant (Req. 7.2). */
export const STORE_NOT_FOUND_MESSAGE =
  "Aucun magasin correspondant n'a été trouvé pour ce commerçant.";

/** Message FR : le nom de magasin saisi est vide/invalide. */
export const INVALID_STORE_NAME_MESSAGE =
  "Le nom du magasin est obligatoire.";

/** Longueur maximale d'un nom de magasin (cohérente avec les autres libellés). */
export const STORE_NAME_MAX_LENGTH = 100;

/** Dépôt rechargeable au changement de magasin actif (toute entité isolée double niveau). */
export type ReloadableRepository = Pick<Repository<TenantScoped>, 'findAll'>;

/** Instantané du rechargement consécutif à un changement de magasin actif (Req. 7.2). */
export interface ActiveStoreReload {
  /** Nouveau contexte d'isolation actif (tenant inchangé, magasin sélectionné). */
  readonly context: TenantContext;
  /** Le magasin sélectionné (vérifié comme appartenant au tenant). */
  readonly store: StoredStore;
  /** Données rechargées par dépôt (clé = nom logique du dépôt), filtrées par le store_id. */
  readonly data: Readonly<Record<string, readonly TenantScoped[]>>;
  /** Durée de rechargement mesurée (ms) — doit rester ≤ {@link ACTIVE_STORE_RELOAD_BUDGET_MS}. */
  readonly elapsedMs: number;
}

/** Résultat d'un changement de magasin actif. */
export type SwitchActiveStoreResult =
  | { readonly ok: true; readonly reload: ActiveStoreReload }
  | { readonly ok: false; readonly reason: 'not_found'; readonly message: string };

/** Résultat d'un ajout de magasin. */
export type AddStoreResult =
  | { readonly ok: true; readonly store: StoredStore }
  | { readonly ok: false; readonly reason: 'forbidden'; readonly message: string }
  | {
      readonly ok: false;
      readonly reason: 'validation';
      readonly message: string;
    }
  | {
      readonly ok: false;
      readonly reason: 'subscription_limit';
      readonly requiredTier: Tier;
      readonly message: string;
    };

/** Identifiant aléatoire par défaut (UUID si disponible, repli horodatage + aléa). */
const defaultIdFactory: IdFactory = () => {
  const maybeCrypto = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto;
  if (maybeCrypto?.randomUUID) {
    return maybeCrypto.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
};

/** Horloge par défaut (epoch ms). */
const defaultNow = (): number => Date.now();

/** Options de construction du service de magasins actifs. */
export interface ActiveStoreServiceOptions {
  /** Base locale chiffrée (lecture/écriture de la table `store`, requêtes paramétrées). */
  readonly db: LocalDatabase;
  /** Garde RBAC : autorise `manage_stores` (== Role_Patron) et journalise les refus. */
  readonly guard: RbacGuard;
  /**
   * Dépôts à recharger au changement de magasin actif (clé = nom logique). Optionnel : si
   * absent, le changement vérifie/sélectionne le magasin sans recharger de données métier.
   */
  readonly reloadables?: Readonly<Record<string, ReloadableRepository>>;
  /** Fabrique d'identifiants (injectable pour des tests déterministes). */
  readonly idFactory?: IdFactory;
  /** Horloge injectable (tests déterministes) et mesure du temps de rechargement. */
  readonly now?: () => number;
}

/**
 * Service multi-magasins : changement de magasin actif (Req. 7.2) et ajout de magasin
 * réservé au Role_Patron sous contrainte de gating (Req. 7.5, 7.6).
 *
 * Toutes les requêtes sont paramétrées (Req. 3.7). Aucun état n'est muté lorsqu'un ajout est
 * refusé (rôle insuffisant ou limite d'abonnement) : la liste de magasins reste inchangée.
 */
export class ActiveStoreService {
  private readonly db: LocalDatabase;
  private readonly guard: RbacGuard;
  private readonly reloadables: Readonly<Record<string, ReloadableRepository>>;
  private readonly idFactory: IdFactory;
  private readonly now: () => number;

  constructor(options: ActiveStoreServiceOptions) {
    this.db = options.db;
    this.guard = options.guard;
    this.reloadables = options.reloadables ?? {};
    this.idFactory = options.idFactory ?? defaultIdFactory;
    this.now = options.now ?? defaultNow;
  }

  /**
   * Liste les magasins d'un tenant (par `tenant_id`, indépendamment du magasin actif).
   * Triés par date de création croissante pour un affichage stable.
   */
  async listStores(tenantId: string): Promise<StoredStore[]> {
    const rows = await this.db.transaction((tx) =>
      tx.all<SqlRow>({
        sql: `SELECT * FROM ${STORE_TABLE} WHERE tenant_id = ? ORDER BY created_at ASC, id ASC`,
        params: [tenantId],
      }),
    );
    return rows.map(fromRow);
  }

  /** Nombre de magasins actifs du tenant (sert au Gating_Abonnement, Req. 7.5). */
  async countStores(tenantId: string): Promise<number> {
    const row = await this.db.transaction((tx) =>
      tx.get<{ n: number }>({
        sql: `SELECT COUNT(*) AS n FROM ${STORE_TABLE} WHERE tenant_id = ?`,
        params: [tenantId],
      }),
    );
    return row ? Number(row.n) : 0;
  }

  /**
   * Change le magasin actif (Req. 7.2).
   *
   * Vérifie que le magasin cible existe et appartient au tenant ; sinon `not_found` sans
   * rechargement. En cas de succès, recharge depuis la base locale les données des dépôts
   * fournis avec le NOUVEAU contexte (filtrées par le `store_id` sélectionné — isolation double
   * niveau), et renvoie l'instantané ainsi que la durée mesurée.
   */
  async switchActiveStore(
    tenantId: string,
    targetStoreId: string,
  ): Promise<SwitchActiveStoreResult> {
    const store = await this.findStore(tenantId, targetStoreId);
    if (store === null) {
      return { ok: false, reason: 'not_found', message: STORE_NOT_FOUND_MESSAGE };
    }

    const context: TenantContext = { tenantId, storeId: targetStoreId };

    const startedAt = this.now();
    const data: Record<string, readonly TenantScoped[]> = {};
    for (const [name, repo] of Object.entries(this.reloadables)) {
      data[name] = await repo.findAll(context);
    }
    const elapsedMs = this.now() - startedAt;

    return { ok: true, reload: { context, store, data, elapsedMs } };
  }

  /**
   * Ajoute un magasin pour le tenant actif (Req. 7.5, 7.6).
   *
   * Ordre d'évaluation :
   *  1. **Autorisation** : `manage_stores` via la garde RBAC (== Role_Patron). Refus →
   *     `forbidden` (audit `denied_rbac` journalisé par la garde), aucune écriture.
   *  2. **Validation** : nom non vide (≤ 100 caractères). Rejet → `validation`, aucune écriture.
   *  3. **Gating** : `gateAddStore(tier, currentCount)`. Bloqué → `subscription_limit` avec le
   *     palier requis et le message « limite atteinte » ; la liste de magasins reste inchangée
   *     (Req. 7.6).
   *  4. Sinon, persiste le nouveau magasin (`store_id` == `id`) et renvoie `ok`.
   *
   * @param ctx        Contexte actif (le tenant détermine le périmètre des magasins comptés).
   * @param actorRoles Rôles de l'utilisateur pour le magasin actif (garde Role_Patron).
   * @param tier       Palier d'abonnement effectif (cf. `effectiveTier`).
   * @param name       Nom du nouveau magasin.
   */
  async addStore(
    ctx: TenantContext,
    actorRoles: readonly Role[],
    tier: Tier,
    name: string,
  ): Promise<AddStoreResult> {
    if (!(await this.guard.isAllowed(ctx, actorRoles, 'manage_stores'))) {
      return { ok: false, reason: 'forbidden', message: NOT_PATRON_STORE_MESSAGE };
    }

    const trimmedName = typeof name === 'string' ? name.trim() : '';
    if (trimmedName.length === 0 || trimmedName.length > STORE_NAME_MAX_LENGTH) {
      return { ok: false, reason: 'validation', message: INVALID_STORE_NAME_MESSAGE };
    }

    const currentCount = await this.countStores(ctx.tenantId);
    if (!canAddStore(tier, currentCount)) {
      // État conservé inchangé (aucune écriture) — Req. 7.6.
      const decision = gateAddStore(tier, currentCount);
      // `decision` est nécessairement un blocage ici (canAddStore == false).
      if (!decision.allowed) {
        return {
          ok: false,
          reason: 'subscription_limit',
          requiredTier: decision.requiredTier,
          message: decision.message,
        };
      }
    }

    const id = this.idFactory();
    const store: StoredStore = {
      id,
      name: trimmedName,
      tenantId: ctx.tenantId,
      storeId: id, // un magasin se référence lui-même (convention double contexte).
      createdAt: this.now(),
    };

    await this.db.transaction((tx) => insertStore(tx, store));
    return { ok: true, store };
  }

  /** Lit un magasin précis du tenant (ou `null` s'il n'existe pas / n'appartient pas au tenant). */
  private async findStore(tenantId: string, storeId: string): Promise<StoredStore | null> {
    const row = await this.db.transaction((tx) =>
      tx.get<SqlRow>({
        sql: `SELECT * FROM ${STORE_TABLE} WHERE tenant_id = ? AND id = ?`,
        params: [tenantId, storeId],
      }),
    );
    return row ? fromRow(row) : null;
  }
}

/** Insère un magasin (toutes valeurs liées en paramètres — Req. 3.7). */
async function insertStore(tx: Transaction, store: StoredStore): Promise<void> {
  await tx.run({
    sql: `INSERT INTO ${STORE_TABLE} (id, tenant_id, store_id, name, created_at)
          VALUES (?, ?, ?, ?, ?)`,
    params: [store.id, store.tenantId, store.storeId, store.name, store.createdAt],
  });
}

/** Reconstruit un `StoredStore` depuis une ligne SQL. */
function fromRow(row: SqlRow): StoredStore {
  return {
    id: String(row['id']),
    name: String(row['name']),
    tenantId: String(row['tenant_id']),
    storeId: String(row['store_id']),
    createdAt: Number(row['created_at']),
  };
}
