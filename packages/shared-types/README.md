# packages/shared-types — Contrats & types partagés

Types et contrats partagés entre le **backend (NestJS)** et le **web (Next.js)** : DTO,
schémas d'API, énumérations métier (rôles RBAC, modes de paiement, statuts).

## Source de vérité
Les contrats d'API sont définis en **OpenAPI 3.0** côté backend ; les types TypeScript en
sont dérivés ici pour garantir la cohérence client/serveur.

> Le mobile (React Native / Expo, TypeScript) consomme les mêmes types partagés, dérivés du
> même contrat OpenAPI.

## Statut
🚧 Placeholder — à peupler dès la définition des premiers contrats d'API (Phase 1).
