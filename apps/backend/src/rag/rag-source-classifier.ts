/**
 * Classifieur de source RAG du Routeur_Semantique (R12.1, R12.4).
 *
 * Décide **seul**, pour une Requete_IA en langage naturel, si la réponse relève :
 *  - du RAG_Structurel (`STRUCTUREL`) — questions métier/données (ventes, dépenses, marge, stock) ;
 *  - du RAG_Vectoriel (`VECTORIEL`) — questions documentaires (contrats, politiques, documents) ;
 *  - d'aucune source identifiable (`INDETERMINE`) — la question n'a pas pu être interprétée (R12.4).
 *
 * Conception **totale et déterministe** (Property 16) : pour TOUTE entrée (y compris non-chaîne,
 * vide, bruitée), la fonction renvoie exactement une valeur de `RagSource`, sans jamais lever.
 * La classification est purement lexicale (mots-clés français normalisés), sans accès réseau ni
 * dépendance d'état — le choix de source ne dépend que de la question, jamais du Commercant.
 */

/** Source RAG retenue par le Routeur_Semantique pour une Requete_IA. */
export enum RagSource {
  /** Recherche sémantique sur les Document_Entreprise (RAG_Vectoriel). */
  VECTORIEL = 'VECTORIEL',
  /** Réponse métier traduite en SQL paramétré cloisonné (RAG_Structurel). */
  STRUCTUREL = 'STRUCTUREL',
  /** Aucune source déterminable : la question n'a pas pu être interprétée (R12.4). */
  INDETERMINE = 'INDETERMINE',
}

/**
 * Mots-clés (déjà normalisés : minuscules, sans accent) signalant une question **métier/données**.
 * Le rapprochement est effectué par sous-chaîne, donc « ventes »/« vendu » sont couverts par
 * « vent », « dépenses »/« dépensé » par « depens », etc.
 */
const STRUCTUREL_KEYWORDS: readonly string[] = [
  // Rentabilité / chiffres
  'marge',
  'benefice',
  'profit',
  'rentab',
  'chiffre',
  'recette',
  'caisse',
  // Ventes
  'vent',
  'vendu',
  'vendre',
  'vends',
  // Dépenses & catégories de dépense
  'depens',
  'cout',
  'transport',
  'loyer',
  'electricite',
  'salaire',
  'marchandise',
  'achat',
  // Stock
  'stock',
  'inventaire',
  'mouvement',
  'quantite',
  'restant',
  'approvision',
  // Mesures / agrégats
  'combien',
  'total',
  'somme',
  'moyenne',
  'nombre',
  'montant',
  // Clients / crédits
  'client',
  'credit',
  // Périodes
  "aujourd'hui",
  'hier',
  'semaine',
  'mois',
  'annee',
  'trimestre',
  'journee',
];

/**
 * Mots-clés (déjà normalisés) signalant une question **documentaire** (RAG_Vectoriel) : référence
 * explicite à un document, un contrat, une politique, etc.
 */
const VECTORIEL_KEYWORDS: readonly string[] = [
  'document',
  'contrat',
  'politique',
  'procedure',
  'reglement',
  'garantie',
  'clause',
  'bail',
  'statut',
  'mention',
  'condition',
  'assurance',
  'certificat',
  'attestation',
  'manuel',
  'notice',
  'fichier',
  'pdf',
  'logo',
  'que dit',
  'selon',
  "d'apres",
  'stipule',
];

/** Normalise une chaîne : minuscules, suppression des accents, espaces de bord retirés. */
function normalize(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

/** Nombre de mots-clés présents (par sous-chaîne) dans le texte normalisé. */
function countMatches(haystack: string, keywords: readonly string[]): number {
  let count = 0;
  for (const keyword of keywords) {
    if (haystack.includes(keyword)) {
      count += 1;
    }
  }
  return count;
}

/**
 * Décide la source RAG d'une Requete_IA. Fonction **totale** : toute entrée renvoie une valeur.
 *
 * Règles :
 *  - entrée non exploitable (non-chaîne, vide/blanche) → `INDETERMINE` ;
 *  - aucun signal métier ni documentaire → `INDETERMINE` (R12.4) ;
 *  - davantage de signaux documentaires que métier → `VECTORIEL` ;
 *  - sinon (signaux métier présents, à égalité ou majoritaires) → `STRUCTUREL` (défaut métier).
 */
export function classifyRagSource(question: unknown): RagSource {
  if (typeof question !== 'string') {
    return RagSource.INDETERMINE;
  }
  const normalized = normalize(question);
  if (normalized.length === 0) {
    return RagSource.INDETERMINE;
  }

  const structurel = countMatches(normalized, STRUCTUREL_KEYWORDS);
  const vectoriel = countMatches(normalized, VECTORIEL_KEYWORDS);

  if (structurel === 0 && vectoriel === 0) {
    return RagSource.INDETERMINE;
  }
  if (vectoriel > structurel) {
    return RagSource.VECTORIEL;
  }
  return RagSource.STRUCTUREL;
}
