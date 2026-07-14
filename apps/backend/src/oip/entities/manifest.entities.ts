import type { ManifestEntity } from '../manifest.types';

/**
 * Déclarations statiques d'entités du Semantic Manifest (ADR-012).
 *
 * `fields` sont dérivés FACTUELLEMENT des entités/DTO du backend (`InvoiceEntity`,
 * `ExpenseEntity`, `CustomerEntity`, `CreateMovementDto`, `CreateSupplierDto`, ...).
 * `operations.roles` reproduisent LITTÉRALEMENT les `@Roles(...)` des contrôleurs réels.
 *
 * Garde-fous ADR-012 §5 :
 *  - `delete` n'est déclaré QUE si le contrôleur l'expose (`supplier`).
 *  - `invoice` n'expose PAS `delete` → interdit via OIP.
 */

// Rôles RBAC (miroir de common/auth/roles.enum.ts) pour lisibilité des déclarations.
const R = {
  SUPER_ADMIN: 'SUPER_ADMIN',
  PROPRIETAIRE: 'PROPRIETAIRE',
  GESTIONNAIRE: 'GESTIONNAIRE',
  CAISSIER: 'CAISSIER',
  MAGASINIER: 'MAGASINIER',
  COMPTABLE: 'COMPTABLE',
  COMMERCIAL: 'COMMERCIAL',
} as const;

export const INVOICE: ManifestEntity = {
  description: 'Factures clients (création depuis une vente, paiement, relance, envoi).',
  fields: {
    id: { type: 'uuid', readonly: true, description: 'Identifiant interne.' },
    number: { type: 'string', readonly: true, description: 'Numéro séquentiel (INV-AAAA-NNNNNN).' },
    saleId: { type: 'uuid', required: true, description: 'Vente à l’origine de la facture.' },
    customerId: { type: 'uuid', description: 'Client lié (optionnel).' },
    currency: { type: 'string', required: true, description: 'Devise (USD, CDF).' },
    subtotalMinor: { type: 'integer', readonly: true, description: 'Sous-total en unités mineures.' },
    discountMinor: { type: 'integer', readonly: true, description: 'Remise en unités mineures.' },
    totalMinor: { type: 'integer', readonly: true, description: 'Total en unités mineures.' },
    status: {
      type: 'enum',
      readonly: true,
      values: ['draft', 'sent', 'paid', 'partial', 'overdue', 'cancelled'],
      description: 'Statut (calculé côté produit).',
    },
    issuedAt: { type: 'date', readonly: true, description: 'Date d’émission.' },
  },
  operations: {
    create: { roles: [R.PROPRIETAIRE, R.GESTIONNAIRE, R.COMPTABLE, R.CAISSIER] },
    read: { roles: [R.PROPRIETAIRE, R.GESTIONNAIRE, R.COMPTABLE, R.CAISSIER, R.COMMERCIAL] },
    update_status: { roles: [R.PROPRIETAIRE, R.GESTIONNAIRE, R.COMPTABLE] },
    set_due_date: { roles: [R.PROPRIETAIRE, R.GESTIONNAIRE, R.COMPTABLE] },
    record_payment: { roles: [R.PROPRIETAIRE, R.GESTIONNAIRE, R.COMPTABLE, R.CAISSIER] },
    send: { roles: [R.PROPRIETAIRE, R.GESTIONNAIRE, R.COMPTABLE, R.CAISSIER] },
    run_reminders: { roles: [R.PROPRIETAIRE, R.GESTIONNAIRE, R.COMPTABLE, R.CAISSIER] },
    // NB : pas d'opération `delete` → interdite par ADR-012 §5.
  },
};

export const STOCK: ManifestEntity = {
  description: 'Mouvements de stock et inventaires physiques (comptages).',
  fields: {
    productId: { type: 'uuid', required: true, description: 'Produit concerné.' },
    storeId: { type: 'uuid', description: 'Boutique (cloisonnement niveau 2).' },
    movementType: {
      type: 'enum',
      required: true,
      values: ['IN', 'OUT', 'ADJUSTMENT'],
      description: 'Type de mouvement.',
    },
    quantity: { type: 'integer', required: true, description: 'Quantité (signée pour ADJUSTMENT).' },
    unitCostMinor: { type: 'integer', description: 'Coût unitaire en unités mineures.' },
    reason: { type: 'string', description: 'Motif (<=200 car.).' },
    countedQuantity: { type: 'integer', description: 'Quantité décomptée (comptage).' },
  },
  operations: {
    create_movement: { roles: [R.PROPRIETAIRE, R.GESTIONNAIRE, R.MAGASINIER] },
    read: { roles: [R.PROPRIETAIRE, R.GESTIONNAIRE, R.MAGASINIER, R.CAISSIER, R.COMMERCIAL] },
    create_count: { roles: [R.PROPRIETAIRE, R.GESTIONNAIRE, R.MAGASINIER] },
    read_count: { roles: [R.PROPRIETAIRE, R.GESTIONNAIRE, R.MAGASINIER] },
    update_count_line: { roles: [R.PROPRIETAIRE, R.GESTIONNAIRE, R.MAGASINIER] },
    apply_count: { roles: [R.PROPRIETAIRE, R.GESTIONNAIRE] },
    cancel_count: { roles: [R.PROPRIETAIRE, R.GESTIONNAIRE] },
  },
};

export const EXPENSE: ManifestEntity = {
  description: 'Dépenses (cloisonnées tenant/boutique ; validation par le comptable).',
  fields: {
    id: { type: 'uuid', readonly: true },
    amountMinor: { type: 'integer', readonly: true, description: 'Montant en unités mineures.' },
    currency: { type: 'string', readonly: true, description: 'Devise.' },
    category: {
      type: 'enum',
      readonly: true,
      values: [
        'transport', 'loyer', 'electricite', 'salaires', 'achat_marchandise',
        'divers', 'marketing', 'maintenance', 'frais_bancaires', 'communication',
        'fournitures_bureau', 'taxes_impots',
      ],
      description: 'Catégorie de dépense (ensemble fermé).',
    },
    description: { type: 'string', readonly: true, description: 'Description libre (<=280 car.).' },
    createdAt: { type: 'date', readonly: true },
  },
  operations: {
    // `read`/`validate` reproduisent ExpensesController (cloisonnement appliqué côté service).
    read: { roles: [R.PROPRIETAIRE, R.GESTIONNAIRE, R.COMPTABLE, R.CAISSIER, R.COMMERCIAL] },
    validate: { roles: [R.COMPTABLE] },
  },
};

export const CUSTOMER: ManifestEntity = {
  description: 'Clients du tenant (création + lecture).',
  fields: {
    id: { type: 'uuid', readonly: true },
    name: { type: 'string', required: true, description: 'Nom du client.' },
    phone: { type: 'string', description: 'Téléphone (optionnel).' },
    note: { type: 'string', description: 'Note libre (optionnel).' },
    createdAt: { type: 'date', readonly: true },
    updatedAt: { type: 'date', readonly: true },
  },
  operations: {
    // CustomersController n'applique PAS de @Roles : tous rôles authentifiés.
    create: { roles: [R.SUPER_ADMIN, R.PROPRIETAIRE, R.GESTIONNAIRE, R.CAISSIER, R.MAGASINIER, R.COMPTABLE, R.COMMERCIAL] },
    read: { roles: [R.SUPER_ADMIN, R.PROPRIETAIRE, R.GESTIONNAIRE, R.CAISSIER, R.MAGASINIER, R.COMPTABLE, R.COMMERCIAL] },
  },
};

export const SUPPLIER: ManifestEntity = {
  description: 'Fournisseurs et bons de commande (inclut suppression + paiement + réception).',
  fields: {
    id: { type: 'uuid', readonly: true },
    name: { type: 'string', required: true, description: 'Nom du fournisseur.' },
    contactName: { type: 'string', description: 'Personne à contacter.' },
    phone: { type: 'string', description: 'Téléphone.' },
    email: { type: 'string', description: 'E-mail.' },
    address: { type: 'string', description: 'Adresse.' },
    taxId: { type: 'string', description: 'Identifiant fiscal.' },
    currency: { type: 'string', description: 'Devise par défaut.' },
    poStatus: {
      type: 'enum',
      values: ['draft', 'sent', 'cancelled'],
      readonly: true,
      description: 'Statut du bon de commande.',
    },
    quantity: { type: 'integer', description: 'Quantité (ligne de BC).' },
    unitCost: { type: 'number', description: 'Coût unitaire (ligne de BC).' },
    amount: { type: 'number', description: 'Montant d’un paiement fournisseur.' },
    method: { type: 'string', description: 'Méthode de paiement.' },
  },
  operations: {
    create: { roles: [R.PROPRIETAIRE, R.GESTIONNAIRE] },
    read: { roles: [R.SUPER_ADMIN, R.PROPRIETAIRE, R.GESTIONNAIRE, R.CAISSIER, R.MAGASINIER, R.COMPTABLE, R.COMMERCIAL] },
    update: { roles: [R.PROPRIETAIRE, R.GESTIONNAIRE] },
    // `delete` EST exposé par SuppliersController → autorisé au sens ADR-012 §5.
    delete: { roles: [R.PROPRIETAIRE, R.GESTIONNAIRE] },
    record_payment: { roles: [R.PROPRIETAIRE, R.GESTIONNAIRE] },
    create_purchase_order: { roles: [R.PROPRIETAIRE, R.GESTIONNAIRE] },
    read_purchase_order: { roles: [R.SUPER_ADMIN, R.PROPRIETAIRE, R.GESTIONNAIRE, R.CAISSIER, R.MAGASINIER, R.COMPTABLE, R.COMMERCIAL] },
    update_po_status: { roles: [R.PROPRIETAIRE, R.GESTIONNAIRE] },
    receive_po: { roles: [R.PROPRIETAIRE, R.GESTIONNAIRE] },
  },
};

export const MANIFEST_ENTITIES = {
  invoice: INVOICE,
  stock: STOCK,
  expense: EXPENSE,
  customer: CUSTOMER,
  supplier: SUPPLIER,
} as const;
