# apps/web — Web Next.js (responsive)

Interface web **entièrement responsive** : agréable sur mobile ET sur PC/Mac (clavier, grand
écran). Ce n'est pas un simple back-office : c'est une vue complète pour les utilisateurs qui
préfèrent l'ordinateur. Consomme le design system partagé pour rester cohérente avec le mobile.

## Génération (à faire au moment voulu)
```powershell
# Depuis la racine du repo
npx create-next-app@latest web --typescript --eslint --app --src-dir --use-npm
# (déplacer/générer dans apps/web)
```

## Stack
- Next.js 14+ (App Router) · React · TypeScript
- React Query · Recharts (visualisations) · TanStack Table
- Design system partagé : `packages/design-system`

## Responsive — règles
- Approche mobile-first dans le CSS, breakpoints jusqu'au desktop large.
- Réutiliser les tokens (`packages/design-system`) pour cohérence mobile ↔ web.

## Commandes
- `npm run dev` — serveur de développement
- `npm run build` · `npm run lint`

> ⚠️ Ne pas lancer `dev` en commande bloquante côté agent : process d'arrière-plan.
