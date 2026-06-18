# apps/backend — API NestJS

API REST d'OpaysBiz : authentification, métier (produits, stock, ventes, clients, factures),
moteur de synchronisation, génération PDF, et providers externes (WhatsApp, Mobile Money, billing).

## Génération (à faire au démarrage de la Phase 1)
```powershell
# Depuis la racine du repo
npx @nestjs/cli new backend --directory apps/backend --package-manager npm --skip-git
```

## Stack
- NestJS 10 · TypeScript · TypeORM · PostgreSQL · Redis + BullMQ
- Auth JWT (access + refresh) · class-validator · OpenAPI (Swagger)
- Génération PDF : Puppeteer + Handlebars

## Modules prévus (par domaine)
`auth`, `users`, `tenants`, `products`, `stock`, `sales`, `customers`, `invoices`,
`sync`, `whatsapp`, `payments`, `reports`, `audit`.

## Commandes
- `npm run start:dev` — serveur de développement
- `npm run test` — tests unitaires
- `npm run lint` — ESLint

> ⚠️ Ne pas lancer `start:dev` en commande bloquante côté agent : process d'arrière-plan.
