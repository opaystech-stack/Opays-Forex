/**
 * Types du Semantic Manifest (ADR-012 §2).
 *
 * Le manifeste exposé sur `GET /api/oip/manifest` décrit le domaine métier d'OpaysBiz
 * pour qu'OIP (Dispatcher sémantique) et PX (Moteur UI sémantique) le consomment sans
 * aucune connaissance codée en dur des capacités du produit.
 */

/** Types de champ autorisés par le schéma ADR-012. */
export type ManifestFieldType =
  | 'uuid'
  | 'string'
  | 'integer'
  | 'number'
  | 'currency'
  | 'date'
  | 'boolean'
  | 'enum';

export interface ManifestField {
  type: ManifestFieldType;
  /** Champ requis à la création. */
  required?: boolean;
  /** Champ en lecture seule (jamais accepté en écriture via OIP). */
  readonly?: boolean;
  /** Valeurs autorisées (pour `type: 'enum'`). */
  values?: string[];
  description?: string;
}

export interface ManifestOperation {
  /**
   * Rôles RBAC produit autorisés à invoquer l'opération (ADR-012 §5).
   * Une opération n'existe que si elle est déclarée ici — `delete` interdit s'il est absent.
   */
  roles: string[];
  description?: string;
}

export interface ManifestEntity {
  description: string;
  fields: Record<string, ManifestField>;
  operations: Record<string, ManifestOperation>;
}

export interface SemanticManifest {
  product: string;
  version: string;
  entities: Record<string, ManifestEntity>;
}
