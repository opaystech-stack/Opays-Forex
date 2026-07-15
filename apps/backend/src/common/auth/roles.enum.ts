/** Les rôles RBAC d'OpaysBiz (du plus puissant au plus restreint). */
export enum Role {
  SUPER_ADMIN = 'SUPER_ADMIN',
  PROPRIETAIRE = 'PROPRIETAIRE',
  GESTIONNAIRE = 'GESTIONNAIRE',
  CAISSIER = 'CAISSIER',
  MAGASINIER = 'MAGASINIER',
  COMPTABLE = 'COMPTABLE',
  COMMERCIAL = 'COMMERCIAL',
  LOGISTICIEN = 'LOGISTICIEN',
}

/** Liste des rôles à proposer dans l'onboarding QCM. */
export const ONBOARDING_ROLES: { value: Role; label: string; desc: string }[] = [
  { value: Role.PROPRIETAIRE, label: 'Propriétaire', desc: 'Accès complet à toutes les fonctionnalités' },
  { value: Role.GESTIONNAIRE, label: 'Gérant', desc: 'Gère le magasin au quotidien' },
  { value: Role.CAISSIER, label: 'Caissier', desc: 'Encaisse les ventes et gère les clients' },
  { value: Role.MAGASINIER, label: 'Magasinier', desc: 'Gère le stock et les mouvements' },
  { value: Role.LOGISTICIEN, label: 'Logisticien', desc: 'Ravitaillement, import et transit' },
  { value: Role.COMPTABLE, label: 'Comptable', desc: 'Dépenses et rapports financiers' },
];

/** Contenu du JWT d'accès, attaché à la requête après authentification. */
export interface AuthUser {
  sub: string; // userId
  tenantId: string;
  role: Role;
  phone: string;
}
