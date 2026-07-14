/** Les rôles RBAC d'OpaysBiz (du plus puissant au plus restreint). */
export enum Role {
  SUPER_ADMIN = 'SUPER_ADMIN',
  PROPRIETAIRE = 'PROPRIETAIRE',
  GESTIONNAIRE = 'GESTIONNAIRE',
  CAISSIER = 'CAISSIER',
  MAGASINIER = 'MAGASINIER',
  COMPTABLE = 'COMPTABLE',
  COMMERCIAL = 'COMMERCIAL',
  LIVREUR = 'LIVREUR',
}

/** Contenu du JWT d'accès, attaché à la requête après authentification. */
export interface AuthUser {
  sub: string; // userId
  tenantId: string;
  role: Role;
  phone: string;
}
