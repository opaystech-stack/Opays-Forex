/**
 * Profils sectoriels OpaysBiz — 7 secteurs physiques + adaptation sémantique ADR-012.
 *
 * Chaque profil pilote :
 *  - un dictionnaire de synonymes (Copilot IA/OIP) ;
 *  - les entités activées/masquées ;
 *  - les champs spécifiques au métier ;
 *  - les feature flags suggérés par défaut.
 */

import { TenantSector } from '../../auth/tenant.entity';

export interface SectorProfile {
  sector: TenantSector;
  displayName: string;
  dictionary: Record<string, string>;
  enabledEntities: string[];
  hiddenEntities: string[];
  extraFields: Array<{ entity: string; field: string; type: string; label: string }>;
  defaultFeatures: string[];
}

const BASE_ENTITIES = ['customer', 'product', 'sale', 'invoice', 'stock', 'supplier', 'expense'];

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
  enabledEntities: BASE_ENTITIES,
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
  enabledEntities: BASE_ENTITIES,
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

const EPICERIE: SectorProfile = {
  sector: 'EPICERIE',
  displayName: 'Épicerie',
  dictionary: {
    client: 'customer',
    produit: 'product',
    article: 'product',
    vente: 'sale',
    facture: 'invoice',
    stock: 'stock',
    fournisseur: 'supplier',
    depense: 'expense',
  },
  enabledEntities: BASE_ENTITIES,
  hiddenEntities: [],
  extraFields: [
    { entity: 'product', field: 'barcode', type: 'string', label: 'Code-barres' },
    { entity: 'product', field: 'expiryDate', type: 'date', label: 'DLC' },
  ],
  defaultFeatures: ['barcode_scanner', 'stock_replenishment'],
};

const QUINCAILLERIE: SectorProfile = {
  sector: 'QUINCAILLERIE',
  displayName: 'Quincaillerie',
  dictionary: {
    client: 'customer',
    produit: 'product',
    materiau: 'product',
    vente: 'sale',
    facture: 'invoice',
    stock: 'stock',
    fournisseur: 'supplier',
    depense: 'expense',
  },
  enabledEntities: BASE_ENTITIES,
  hiddenEntities: [],
  extraFields: [
    { entity: 'product', field: 'barcode', type: 'string', label: 'Code-barres' },
    { entity: 'product', field: 'unit', type: 'string', label: 'Unité (mètre, kg…)' },
  ],
  defaultFeatures: ['barcode_scanner', 'physical_printing'],
};

const BAR: SectorProfile = {
  sector: 'BAR',
  displayName: 'Bar',
  dictionary: {
    client: 'customer',
    table: 'sale.tableId',
    consigne: 'deposit',
    vide: 'returnable',
    boisson: 'product',
    bouteille: 'product',
    addition: 'invoice',
    serveur: 'user.cashier',
    stock: 'stock',
    fournisseur: 'supplier',
  },
  enabledEntities: BASE_ENTITIES,
  hiddenEntities: [],
  extraFields: [
    { entity: 'sale', field: 'tableId', type: 'string', label: 'Table' },
    { entity: 'product', field: 'depositAmountMinor', type: 'integer', label: 'Montant consigne (unité mineure)' },
    { entity: 'product', field: 'returnable', type: 'boolean', label: 'Consigné / consigne' },
  ],
  defaultFeatures: ['barcode_scanner', 'physical_printing'],
};

const GROSSISTE: SectorProfile = {
  sector: 'GROSSISTE',
  displayName: 'Dépôt / Grossiste',
  dictionary: {
    detaillant: 'customer',
    client: 'customer',
    produit: 'product',
    carton: 'product.wholesaleUnit',
    bouteille: 'product.retailUnit',
    vente: 'sale',
    vente_gros: 'sale.wholesale',
    facture: 'invoice',
    stock: 'stock',
    fournisseur: 'supplier',
    chargement: 'stock.loading',
    depense: 'expense',
  },
  enabledEntities: BASE_ENTITIES,
  hiddenEntities: [],
  extraFields: [
    { entity: 'product', field: 'wholesaleUnit', type: 'string', label: 'Unité de gros (Carton, Sac)' },
    { entity: 'product', field: 'retailUnit', type: 'string', label: 'Unité de détail (Bouteille, Sachet)' },
    { entity: 'product', field: 'conversionFactor', type: 'integer', label: 'Facteur de conversion (gros → détail)' },
    { entity: 'product', field: 'sellingMode', type: 'enum', label: 'Mode de vente (GROS, DETAIL, MIXTE)' },
  ],
  defaultFeatures: ['barcode_scanner', 'stock_replenishment'],
};

const PROFILES: Record<TenantSector, SectorProfile> = {
  BOUTIQUE,
  RESTAURANT,
  PHARMACIE,
  EPICERIE,
  QUINCAILLERIE,
  BAR,
  GROSSISTE,
};

export function getSectorProfile(sector?: TenantSector): SectorProfile {
  if (!sector) {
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
  if (profile.enabledEntities.length === 0) return true;
  return profile.enabledEntities.indexOf(entity) !== -1;
}
