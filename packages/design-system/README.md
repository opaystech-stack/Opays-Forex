# packages/design-system — Tokens UI partagés

Source unique des **tokens de design** (couleurs, typographie, espacements, rayons, ombres)
partagés entre le **mobile (React Native / Expo)** et le **web (Next.js)** pour une expérience cohérente
mobile ↔ desktop.

## Contenu prévu
- `tokens/` — tokens au format neutre (JSON) : couleurs de marque OpaysBiz, échelle typo
  (min 14sp corps / 16sp actions), espacements, zone de toucher 48dp, contraste ≥ 4.5:1.
- Export web : variables CSS / thème TS.
- Export mobile : thème **TypeScript** consommé par l'app React Native / Expo (`packages/design-system/tokens.ts`).

## Source des couleurs
La charte graphique provient des logos (`Logo/logo-opaysbiz.png`, `Logo/icone-opaysbiz.png`).
Les valeurs exactes seront extraites lors de la création du design system.

## Statut
🚧 Placeholder — à implémenter au démarrage de l'UI (Phase 1).
