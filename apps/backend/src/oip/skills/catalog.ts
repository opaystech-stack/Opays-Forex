/**
 * Catalogue des competences (Skills) marchandes OIP — 7 secteurs physiques.
 *
 * Chaque Skill declare l'entree semantique (intent), les parametres attendus,
 * et l'operation SDK (OipDataProvider) a executer DANS la Sandbox isolee.
 * Le LLM (hote) choisit la Skill ; le runtime OIP enchaine les appels SDK
 * en restant strictement cloisonne par tenantId du contexte.
 */

export interface OipSkillParam {
  name: string;
  type: 'string' | 'number' | 'boolean';
  required: boolean;
  description?: string;
}

export interface OipSkill {
  /** Identifiant stable de la competence. */
  id: string;
  /** Phrase d'intention naturelle (pour le routeur semantique). */
  intent: string;
  /** Secteurs concernes (vide = tous). */
  sectors: string[];
  /** Parametres attendus par le LLM. */
  params: OipSkillParam[];
  /** Operation SDK cible (voir OipDataProvider). */
  sdk:
    | 'creerVente'
    | 'creerFacture'
    | 'enregistrerMouvement'
    | 'listCustomers'
    | 'listProducts'
    | 'getStock'
    | 'autoBulkBreak';
  /** Description courte affichee au marchand. */
  description: string;
}

/** Skills communes a tous les secteurs (stocks, ventes, facturation, gros/detail). */
export const COMMON_SKILLS: OipSkill[] = [
  {
    id: 'sale.create',
    intent: 'enregistrer une vente',
    sectors: [],
    params: [
      { name: 'lines', type: 'string', required: true, description: 'lignes produit×quantite×prix' },
      { name: 'customerId', type: 'string', required: false },
    ],
    sdk: 'creerVente',
    description: 'Creer une vente (declenche autoBulkBreak pour les produits MIXTE/DETAIL)',
  },
  {
    id: 'invoice.create',
    intent: 'emettre une facture',
    sectors: [],
    params: [{ name: 'saleId', type: 'string', required: true }],
    sdk: 'creerFacture',
    description: 'Generer une facture a partir d’une vente',
  },
  {
    id: 'stock.movement',
    intent: 'enregistrer un mouvement de stock',
    sectors: [],
    params: [
      { name: 'productId', type: 'string', required: true },
      { name: 'type', type: 'string', required: true },
      { name: 'quantity', type: 'number', required: true },
    ],
    sdk: 'enregistrerMouvement',
    description: 'Entree / sortie / ajustement de stock',
  },
  {
    id: 'stock.read',
    intent: 'consulter le stock d’un produit',
    sectors: [],
    params: [{ name: 'productId', type: 'string', required: true }],
    sdk: 'getStock',
    description: 'Resume de stock (valorisation CMUP/FIFO)',
  },
  {
    id: 'customer.list',
    intent: 'lister les clients',
    sectors: [],
    params: [],
    sdk: 'listCustomers',
    description: 'Lister les clients du tenant',
  },
  {
    id: 'product.list',
    intent: 'lister les produits',
    sectors: [],
    params: [],
    sdk: 'listProducts',
    description: 'Lister les produits du tenant',
  },
  {
    id: 'bulk.break',
    intent: 'deconditionner du gros vers le detail',
    sectors: [],
    params: [
      { name: 'productId', type: 'string', required: true },
      { name: 'requestedRetailQty', type: 'number', required: true },
    ],
    sdk: 'autoBulkBreak',
    description: 'Ouvrir un carton (gros) pour alimenter le stock detail automatiquement',
  },
];

/**
 * Skills specifiques par secteur (extension du catalogue).
 * Exemples : Restaurant (tables), Bar (consignes), Pharmacie (peremption), Grossiste (chargement).
 */
export const SECTOR_SKILLS: Record<string, OipSkill[]> = {
  RESTAURANT: [
    {
      id: 'restaurant.table.order',
      intent: 'prendre une commande a table',
      sectors: ['RESTAURANT'],
      params: [{ name: 'tableNumber', type: 'number', required: true }],
      sdk: 'creerVente',
      description: 'Nouvelle commande de table (restaurant)',
    },
  ],
  BAR: [
    {
      id: 'bar.consigne',
      intent: 'gerer les consignes et vides',
      sectors: ['BAR'],
      params: [{ name: 'productId', type: 'string', required: true }],
      sdk: 'enregistrerMouvement',
      description: 'Entree/Sortie de consignes (bar)',
    },
  ],
  PHARMACIE: [
    {
      id: 'pharmacie.peremption',
      intent: 'marquer un medicament perime',
      sectors: ['PHARMACIE'],
      params: [{ name: 'productId', type: 'string', required: true }],
      sdk: 'enregistrerMouvement',
      description: 'Sortie de peremption (pharmacie)',
    },
  ],
  GROSSISTE: [
    {
      id: 'grossiste.chargement',
      intent: 'preparer un chargement pour detaillant',
      sectors: ['GROSSISTE'],
      params: [{ name: 'customerId', type: 'string', required: true }],
      sdk: 'creerVente',
      description: 'Vente en gros / chargement detaillant',
    },
  ],
};

/** Retourne le catalogue complet (commun + secteur) pour un secteur donne. */
export function skillsForSector(sector: string): OipSkill[] {
  return [...COMMON_SKILLS, ...(SECTOR_SKILLS[sector] ?? [])];
}
