# Phase 10 — API ouverte & écosystème

## Objectif
Ouvrir OpaysBiz aux intégrations tierces : **clés d'API** (accès machine sécurisé), **webhooks
sortants** (notification temps réel des systèmes externes), et **documentation OpenAPI/Swagger**.

### Critères de succès (DoD)
- `npm run build` (backend + web) passe ; tests verts.
- Un appel à l'API publique avec une **clé valide** est autorisé ; une **clé révoquée** (ou
  invalide) est rejetée (401).
- Lors d'une **vente**, un **webhook** est émis vers les abonnés à `sale.created` (livraison
  tracée).
- Swagger exposé sur `/docs`.

## 1. Clés d'API
- **ApiKey** : `id`, `tenantId`, `name`, `prefix` (affichage), `keyHash` (**SHA-256**, jamais en
  clair), `revoked`, `lastUsedAt?`, `createdAt`.
- **Cycle de vie** :
  - Génération : `opb_<aléatoire>` ; le **secret en clair n'est renvoyé qu'une fois** à la
    création ; seul le **hash** est stocké.
  - Usage : en-tête `x-api-key` ; un `ApiKeyGuard` hache la clé reçue, retrouve l'enregistrement
    non révoqué, fixe le `tenantId` de la requête.
  - Révocation : `revoked = true` ⇒ rejet immédiat (401).
- **Endpoints** :
  - Gestion (JWT, commerçant) : `POST /api-keys` (renvoie le secret une fois),
    `GET /api-keys` (sans secret), `POST /api-keys/:id/revoke`.
  - API publique machine (clé d'API) : `GET /api/v1/products` (exemple : produits du tenant).

## 2. Webhooks sortants
- **WebhookSubscription** : `id`, `tenantId`, `url`, `events` (liste), `active`.
- **WebhookDelivery** : `id`, `tenantId`, `subscriptionId`, `event`, `payload`, `status`
  (`PENDING`/`SUCCESS`/`FAILED`), `attempts`, `lastError?`, `createdAt`.
- **Mécanisme** : à la réception d'un événement (`sale.created`, …) via `@nestjs/event-emitter`,
  on recherche les abonnements actifs du tenant souscrits à l'événement et on **émet un POST
  HTTP asynchrone** ; échec ⇒ statut `FAILED` (retries possibles). L'émetteur HTTP est abstrait
  (`WebhookSender`) : implémentation `fetch` en prod, **mock déterministe** en test.
- **Endpoints** (JWT) : `POST /webhooks` (abonnement), `GET /webhooks`, `POST /webhooks/:id/toggle`,
  `GET /webhooks/deliveries`.

## 3. Documentation OpenAPI (Swagger)
- `@nestjs/swagger` : `SwaggerModule` configuré dans `main.ts`, exposé sur `/docs`
  (titre OpaysBiz API, version, sécurité `x-api-key` + Bearer).

## 4. Frontend — section « Développeurs » (`apps/web/`)
- Page protégée `/developers` : génération de clés d'API (secret affiché une seule fois),
  liste/révocation, et gestion des abonnements webhooks (URL + événements).

## 5. Sécurité
- Clés stockées **hachées** (jamais en clair en base ni en logs).
- `ApiKeyGuard` applique le cloisonnement tenant ; rate limiting (throttler) actif.
- Webhooks : payloads sans données sensibles superflues ; en prod, signature HMAC recommandée
  (différée).

## 6. Hors périmètre (différé)
Signature HMAC des webhooks, file d'attente durable (BullMQ) avec backoff exponentiel persistant,
portail développeur complet, quotas par clé.
