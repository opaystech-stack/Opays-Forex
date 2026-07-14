/**
 * Clés de fonctionnalités gatées par le plan d'abonnement (logique pure, sans framework).
 *
 * Les capacités « cœur » (produits, stock, ventes, clients, factures, tableau de bord) ne
 * figurent PAS ici : elles sont disponibles sur tous les plans (pilier « simplicité radicale »).
 */
export const FEATURE_KEYS = [
  'multi_store',
  'ai_assistant',
  'rag_vectoriel',
  'ai_agents',
  'whatsapp',
  'public_api',
  'webhooks',
  'financial_services',
  'advanced_reports',
  'physical_printing',
  'whatsapp_orders_auto',
  'stock_replenishment',
  'barcode_scanner',
] as const;

export type FeatureKey = (typeof FEATURE_KEYS)[number];

/** Libellés lisibles (UI / messages d'erreur). */
export const FEATURE_LABELS: Record<FeatureKey, string> = {
  multi_store: 'Multi-boutiques',
  ai_assistant: 'Assistant IA',
  rag_vectoriel: 'RAG vectoriel (documents)',
  ai_agents: 'Agents IA autonomes',
  whatsapp: 'Canal WhatsApp',
  public_api: 'API publique & clés',
  webhooks: 'Webhooks sortants',
  financial_services: 'Services financiers',
  advanced_reports: 'Rapports avancés',
  physical_printing: 'Impression physique (factures/tickets)',
  whatsapp_orders_auto: 'Commandes automatiques WhatsApp',
  stock_replenishment: 'Ravitaillement & réapprovisionnement',
  barcode_scanner: 'Scanner de codes-barres',
};
