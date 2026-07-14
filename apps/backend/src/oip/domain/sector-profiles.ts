/**
 * Profils sectoriels OpaysBiz — logique d'adaptation sémantique ADR-012 (Phase 2).
 *
 * Chaque profil pilote définit :
 *  - un dictionnaire de synonymes (le Copilot IA/OIP comprend le jargon métier) ;
 *  - les entités activées/masquées ;
 *  - les champs spécifiques au métier ;
 *  - les feature flags suggérés par défaut.
 *
 * Pour l'instant on livre 3 profils pilotes : BOUTIQUE, RESTAURANT, PHARMACIE.
 * Les 5 autres profils héritent du dictionnaire générique et pourront être affinés plus tard.
 */

import { TenantSector } from '../../auth/tenant.entity';

export interface SectorProfile {
  sector: TenantSector;
  displayName: string;
  /** Synonymes entre le langage naturel utilisateur et les entités OIP. */
  dictionary: Record<string, string>;
  /** Entités du manifeste générique visibles pour ce profil. */
  enabledEntities: string[];
  /** Entités du manifeste générique masquées pour ce profil. */
  hiddenEntities: string[];
  /** Champs métier ajoutés aux entités existantes (clé = entity.field). */
  extraFields: Array<{ entity: string; field: string; type: string; label: string }>;
  /** Feature flags suggérés par défaut pour ce métier. */
  defaultFeatures: string[];
}

const BOUTIQUE: SectorProfile = {
  sector: 'BOUTIQUE',
  displayName: 'Boutique',
  dictionary: {
    client: 'customer',
    article: 'product',
    marchandise: 'product',
    vente: 'sale',
    facture: 'invoice',
    stock: 'stock',
    fournisseur: 'supplier',
    dette: 'customer.debt',
    paiement: 'payment',
  },
  enabledEntities: ['customer', 'product', 'sale', 'invoice', 'stock', 'supplier', 'expense'],
  hiddenEntities: [],
  extraFields: [
    { entity: 'product', field: 'barcode', type: 'string', label: 'Code-barres' },
    { entity: 'product', field: 'size', type: 'string', label: 'Taille' },
    { entity: 'product', field: 'color', type: 'string', label: 'Couleur' },
  ],
  defaultFeatures: ['barcode_scanner', 'physical_printing'],
};

const RESTAURANT: SectorProfile = {
  sector: 'RESTAURANT',
  displayName: 'Restaurant',
  dictionary: {
    table: 'sale.tableId',
    plat: 'product',
    menu: 'product.bundle',
    addition: 'invoice',
    serveur: 'user.cashier',
    livraison: 'delivery',
    client: 'customer',
    stock: 'stock',
    fournisseur: 'supplier',
    depense: 'expense',
  },
  enabledEntities: ['customer', 'product', 'sale', 'invoice', 'stock', 'supplier', 'expense'],
  hiddenEntities: [],
  extraFields: [
    { entity: 'sale', field: 'tableId', type: 'string', label: 'Table' },
    { entity: 'sale', field: 'coverCount', type: 'integer', label: 'Couverts' },
    { entity: 'product', field: 'preparationTimeMin', type: 'integer', label: 'Temps de préparation (min)' },
  ],
  defaultFeatures: ['whatsapp_orders_auto'],
};

const PHARMACIE: SectorProfile = {
  sector: 'PHARMACIE',
  displayName: 'Pharmacie',
  dictionary: {
    patient: 'customer',
    medicament: 'product',
    ordonnance: 'sale.prescriptionId',
    facture: 'invoice',
    mutuelle: 'customer.insurance',
    stock: 'stock',
    fournisseur: 'supplier',
    livreur: 'user.delivery',
  },
  enabledEntities: ['customer', 'product', 'sale', 'invoice', 'stock', 'supplier'],
  hiddenEntities: ['expense'],
  extraFields: [
    { entity: 'product', field: 'expiryDate', type: 'date', label: 'Date de péremption' },
    { entity: 'product', field: 'batchNumber', type: 'string', label: 'Numéro de lot' },
    { entity: 'customer', field: 'insuranceNumber', type: 'string', label: 'Numéro de mutuelle' },
    { entity: 'sale', field: 'prescriptionId', type: 'string', label: 'Ordonnance' },
  ],
  defaultFeatures: ['barcode_scanner', 'stock_replenishment'],
};

const GENERIC: SectorProfile = {
  sector: 'GROSSISTE',
  displayName: 'Grossiste',
  dictionary: {
    client: 'customer',
    produit: 'product',
    vente: 'sale',
    facture: 'invoice',
    stock: 'stock',
    fournisseur: 'supplier',
    depense: 'expense',
  },
  enabledEntities: ['customer', 'product', 'sale', 'invoice', 'stock', 'supplier', 'expense'],
  hiddenEntities: [],
  extraFields: [],
  defaultFeatures: ['stock_replenishment'],
};

const PROFILES: Record<TenantSector, SectorProfile> = {
  BOUTIQUE,
  RESTAURANT,
  PHARMACIE,
  QUINCAILLERIE: GENERIC,
  GROSSISTE: { ...GENERIC, sector: 'GROSSISTE', displayName: 'Grossiste' },
  DETAILLANT: { ...GENERIC, sector: 'DETAILLANT', displayName: 'Détaillant' },
  DEPOT: { ...GENERIC, sector: 'DEPOT', displayName: 'Dépôt' },
  ALIMENTATION: { ...GENERIC, sector: 'ALIMENTATION', displayName: 'Alimentation' },
};

export function getSectorProfile(sector?: TenantSector): SectorProfile {
  if (!sector) {
    // Tenant non profilé : manifeste générique, aucune entité masquée.
    return {
      sector: 'BOUTIQUE',
      displayName: 'Générique',
      dictionary: {},
      enabledEntities: [],
      hiddenEntities: [],
      extraFields: [],
      defaultFeatures: [],
    };
  }
  return PROFILES[sector];
}

export function isEntityEnabled(profile: SectorProfile, entity: string): boolean {
  if (profile.enabledEntities.length === 0) return true; // mode générique
  return profile.enabledEntities.indexOf(entity) !== -1;
}
