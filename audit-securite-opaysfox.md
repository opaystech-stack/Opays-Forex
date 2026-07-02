# 🔐 Audit Sécurité — OpaysFox

**Date :** 2 juillet 2026  
**Projet :** `/home/hermeswebui/projects/opays/opays-fox`  
**Backend :** Fastify 5 + JWT cookie-based auth + PostgreSQL  
**Frontend :** React/Vite PWA  

---

## 1. 🔑 Secrets dans le code

| N° | Sé vérité | Fichier | Détail |
|:--:|:--------:|---------|--------|
| 1 | 🟡 | `api/routes/auth.js:7` | **Google Client ID hardcodé** : `234409145334-fdvn7490d4avgf4ud437abmps192j2cd.apps.googleusercontent.com`. Techniquement un identifiant OAuth public (pas un secret), mais son hardcodage lie le code à un environnement spécifique et complique les tests/CI. |
| 2 | 🟢 | — | `sk-` (OpenAI), `ghp_`/`gho_`/`ghu_` (GitHub), `-----BEGIN` (clés privées) : **aucun trouvé** |
| 3 | 🟢 | `api/routes/gemini.js:7` | `GEMINI_API_KEY` : correctement lu depuis `process.env` uniquement |
| 4 | 🟢 | `api/server.js:54-66` | `JWT_SECRET` et `COOKIE_SECRET` : auto-générés si absents (via `requireSecret()` avec alerte console) |

---

## 2. 🛡️ Middleware d'authentification — Routes API

### Routes avec `app.addHook('preHandler', app.authenticate)` au niveau fichier (COUVERTES)

Toutes les routes ci-dessous sont protégées par `authenticate` + `requireAccess` + `requireAgency` (sauf mention contraire) :

| Fichier | `authenticate` | `requireAccess` | `requireAgency` | Statut |
|---------|:--------------:|:---------------:|:----------------:|:------:|
| `agencies.js` | ✅ addHook | ✅ addHook | ✅ (manuelle) | 🟢 |
| `audit-logs.js` | ✅ addHook | ✅ addHook | ✅ addHook | 🟢 |
| `customers.js` | ✅ addHook | ✅ addHook | ✅ addHook | 🟢 |
| `dashboard.js` | ✅ addHook | ✅ addHook | ✅ addHook | 🟢 |
| `debts.js` | ✅ addHook | ✅ addHook | ✅ addHook | 🟢 |
| `employees.js` | ✅ addHook | ✅ addHook | ✅ addHook | 🟢 |
| `expenses.js` | ✅ addHook | ✅ addHook | ✅ addHook | 🟢 |
| `flight-bookings.js` | ✅ addHook | ✅ addHook | ✅ addHook | 🟢 |
| `gemini.js` | ✅ addHook | ✅ addHook | ❌ (pas besoin) | 🟢 |
| `invitations.js` | ✅ addHook | ✅ addHook | ✅ addHook | 🟢 |
| `invoices.js` | ✅ addHook | ✅ addHook | ✅ addHook | 🟢 |
| `loans.js` | ✅ addHook | ✅ addHook | ✅ addHook | 🟢 |
| `modules.js` | ✅ addHook | ✅ addHook | ✅ addHook | 🟢 |
| `notifications.js` | ✅ addHook | ✅ addHook | ✅ addHook | 🟢 |
| `order-links.js` | ✅ addHook | ✅ addHook | ✅ addHook | 🟢 |
| `rates.js` | ✅ addHook | ✅ addHook | ✅ addHook | 🟢 |
| `reminders.js` | ✅ addHook | ✅ addHook | ✅ addHook | 🟢 |
| `remote-orders.js` | ✅ addHook | ✅ addHook | ✅ addHook | 🟢 |
| `subscription-providers.js` | ✅ addHook | ✅ addHook | ✅ addHook | 🟢 |
| `subscriptions.js` | ✅ addHook | ✅ addHook | ✅ addHook | 🟢 |
| `templates.js` | ✅ addHook | ✅ addHook | ✅ addHook | 🟢 |
| `tickets.js` | ✅ addHook | ✅ addHook | ✅ addHook | 🟢 |
| `transactions.js` | ✅ addHook | ✅ addHook | ✅ addHook | 🟢 |
| `transfer-methods.js` | ✅ addHook | ✅ addHook | ✅ addHook | 🟢 |
| `transfers.js` | ✅ addHook | ✅ addHook | ✅ addHook | 🟢 |
| `uploads.js` | ✅ addHook | ✅ addHook | ✅ addHook | 🟢 |
| `wallets.js` | ✅ addHook | ✅ addHook | ✅ addHook | 🟢 |

### Routes dans `auth.js` (gestion manuelle des preHandler)

| Route | Méthode | `authenticate` | Justification | Statut |
|-------|:-------:|:--------------:|---------------|:------:|
| `/register` | POST | ❌ | Inscription publique — OK | 🟢 |
| `/login` | POST | ❌ | Login public — OK | 🟢 |
| `/me` | GET | ✅ `preHandler: [app.authenticate]` | — | 🟢 |
| `/google/callback` | GET | ❌ | Callback OAuth — OK | 🟢 |
| `/switch-agency` | PUT | ✅ `preHandler: [app.authenticate]` | — | 🟢 |
| `/create-agency` | POST | ✅ `preHandler: [app.authenticate]` | — | 🟢 |
| `/logout` | POST | ❌ | Déconnexion — OK | 🟢 |

### Route spéciale

| Route | Méthode | `authenticate` | Justification | Statut |
|-------|:-------:|:--------------:|---------------|:------:|
| `/api/health` | GET | ❌ | Health check public — OK | 🟢 |

**Verdict :** ✅ **Aucune route métier n'est accessible sans authentification.** Toutes les routes de données sensibles sont protégées. Les routes publiques sont correctement identifiées (register, login, google/callback, logout, health).

---

## 3. 🌐 CORS, Cookies, Headers de sécurité

### CORS

| Aspect | Détail | Statut |
|--------|--------|:------:|
| Configuration | `@fastify/cors` avec whitelist explicite | 🟢 |
| Origines autorisées | Variables `CORS_ORIGIN` + toujours `https://fox.opays.io` | 🟢 |
| `credentials: true` | Cookies cross-origin autorisés | 🟢 |
| Comportement hors liste | Erreur refusée | 🟢 |

### Cookies de session

| Attribut | Valeur | Statut |
|----------|--------|:------:|
| `httpOnly` | `true` | 🟢 |
| `secure` | `true` en production | 🟢 |
| `sameSite` | `lax` | 🟢 |
| `path` | `/` | 🟢 |
| `maxAge` | 7 jours | 🟢 |
| Signé | Oui (cookie secret) | 🟢 |

### Headers Nginx

| Header | Valeur | Statut |
|--------|--------|:------:|
| `X-Frame-Options` | `DENY` | 🟢 |
| `X-Content-Type-Options` | `nosniff` | 🟢 |
| `X-XSS-Protection` | `1; mode=block` | 🟢 |
| `Referrer-Policy` | `strict-origin-when-cross-origin` | 🟢 |
| `Permissions-Policy` | `camera=(), microphone=(), geolocation=()` | 🟢 |
| `Content-Security-Policy` | Voir ci-dessous | 🟢 |
| `Strict-Transport-Security` | **ABSENT** | 🔴 |

### Content-Security-Policy

```
default-src 'self'; 
script-src 'self' https://accounts.google.com; 
style-src 'self' 'unsafe-inline'; 
img-src 'self' data:; 
connect-src 'self' https://*.supabase.co wss://*.supabase.co; 
font-src 'self' data:; 
frame-src 'self' https://accounts.google.com; 
object-src 'none'; 
base-uri 'self';
```

**Analyse :** CSP bien configuré. `'unsafe-inline'` sur les styles est nécessaire pour les frameworks CSS-in-JS. Les scripts Google sont limités à `accounts.google.com`. Les connexions Supabase sont spécifiques.  🟢

---

## 4. ⏱️ Rate-limiting

| Aspect | Valeur | Statut |
|--------|--------|:------:|
| **Global** | 100 req/min/IP | 🟢 |
| **Auth routes** | 5 req/min/IP sur `/register`, `/login`, `/google/callback` | 🟢 |
| Implémentation | `@fastify/rate-limit` v10.2.0 | 🟢 |
| Key generator | Basé sur IP | 🟢 |
| Error response | JSON personnalisé | 🟢 |
| **Nginx level** | ❸ Pas de rate-limiting au niveau nginx | 🟡 |

---

## 5. 🗄️ RLS PostgreSQL

| Aspect | Détail | Statut |
|--------|--------|:------:|
| **RLS sur Fastify API (voie active)** | ❌ **Aucune RLS** dans `api/schema.sql` ni dans les migrations `api/db/migrations/` | 🔴 |
| **RLS sur Supabase (voie legacy)** | `supabase/migrations/0001_paid_access_control.sql` : ✅ RLS complète avec `has_access()` | 🟢 |
| **Ancien schéma** (`supabase_schema.sql`) | ⚠️ RLS activée mais politiques `FOR ALL TO anon USING (true)` — accès anonyme total | 🟠 |
| **Isolation par agence** | ✅ Gérée au niveau applicatif via `resolveTenant()` + `requireAgency` (testable, pure) | 🟢 |

**⚠️ Note importante :** Le chemin actif (Fastify API) **ne REPOSE PAS sur RLS** mais sur l'isolation applicative. Toutes les requêtes SQL incluent `WHERE agency_id = $1` avec l'ID de l'agence extrait du JWT. C'est une approche valide mais différente. L'absence de RLS signifie que si un accès direct à la base est obtenu (ex: credential leak), les données ne sont pas protégées au niveau PostgreSQL.

---

## 6. 🐳 Dockerfile

| Aspect | Détail | Statut |
|--------|--------|:------:|
| **Multi-stage build** | 3 stages (frontend → backend → runtime) | 🟢 |
| **Healthcheck** | ✅ `wget -qO- http://127.0.0.1:80/ && wget -qO- http://127.0.0.1:3001/api/health` | 🟢 |
| **Non-root user** | ❌ Aucun `USER` directive dans le Dockerfile final. Le conteneur tourne par défaut en `root`. | 🔴 |
| **Supervisord user** | `user=node` dans supervisord.conf (nginx + api) | 🟡 |
| **start.sh** | `chmod 600 /app/api/.env` | 🟢 |
| **Nginx config** | `sed -i '/^user /d'` retire la directive user de nginx | 🟡 |
| **Exposed port** | 80 uniquement | 🟢 |
| **Base image** | `nginx:stable-alpine` | 🟢 |

---

## 7. 🌍 Nginx.conf

| Aspect | Détail | Statut |
|--------|--------|:------:|
| **Security headers** | ✅ Voir section 3 | 🟢 |
| **HSTS** | ❌ **Absent** — `Strict-Transport-Security` non défini | 🔴 |
| **Hidden files** | ✅ `\.env`, `\.git`, `composer.json`, `package.json` bloqués | 🟢 |
| **Dotfiles** | ✅ `location ~ /\.` deny all | 🟢 |
| **SPA routing** | ✅ `try_files $uri $uri/ /index.html` | 🟢 |
| **Static cache** | ✅ 1 an avec `immutable` | 🟢 |
| **Service worker** | ✅ Pas de cache | 🟢 |
| **Client max body** | 10M pour `/api/` | 🟢 |
| **proxy_hide_header** | ✅ `X-Powered-By` caché | 🟢 |
| **Rate limiting** | ❌ Pas de `limit_req` au niveau nginx | 🟡 |

---

## 8. 📋 Variables d'environnement

| Aspect | Détail | Statut |
|--------|--------|:------:|
| **.env.example** | ✅ Présent et documenté | 🟢 |
| **admin-stack/.env.example** | ✅ Présent | 🟢 |
| **Secrets auto-générés** | ✅ `JWT_SECRET` et `COOKIE_SECRET` auto-générés si absents | 🟢 |
| **start.sh** | ✅ Génère `.env` avec `chmod 600` | 🟢 |
| **Variables requises** | `DATABASE_URL`, `JWT_SECRET`, `COOKIE_SECRET`, `CORS_ORIGIN`, `NODE_ENV` | 🟢 |
| **Variables optionnelles** | `GOOGLE_CLIENT_SECRET`, `GEMINI_API_KEY`, `UPLOAD_DIR`, `PUBLIC_ORIGIN`, `PORT`, `HOST` | 🟢 |
| **GOOGLE_CLIENT_ID hardcodé** | Voir section 1 | 🟡 |

---

## 🔴 Résumé des vulnérabilités critiques

| # | Sévérité | Catégorie | Détail | Recommandation |
|:-:|:--------:|-----------|--------|----------------|
| **C1** | 🔴 | **Dockerfile** | Aucun `USER` non-root dans le conteneur final. Le processus tourne avec les privilèges root. | Ajouter `USER node` après la copie des fichiers et avant le `CMD`. Créer l'utilisateur `node` avec `adduser -D node`. |
| **C2** | 🔴 | **Nginx** | Absence de `Strict-Transport-Security` (HSTS) | Ajouter `add_header Strict-Transport-Security "max-age=31536000; includeSubDomains; preload" always;` dans nginx.conf |
| **C3** | 🔴 | **RLS PostgreSQL** | Aucune RLS sur les tables du schéma actif (Fastify API). L'isolation repose uniquement sur la couche applicative. | Ajouter RLS sur les tables critiques (agencies, users, wallets, transactions) comme couche de défense en profondeur. |

## 🟡 Résumé des vulnérabilités moyennes

| # | Sévérité | Catégorie | Détail | Recommandation |
|:-:|:--------:|-----------|--------|----------------|
| **M1** | 🟡 | **Secret** | GOOGLE_CLIENT_ID hardcodé dans `auth.js:7` | Le lire depuis `process.env.GOOGLE_CLIENT_ID` avec un fallback, au lieu d'une valeur en dur. |
| **M2** | 🟡 | **Nginx** | Pas de rate-limiting au niveau nginx (seulement au niveau app) | Ajouter `limit_req_zone` et `limit_req` dans nginx.conf pour une défense en profondeur. |
| **M3** | 🟡 | **Dockerfile** | Supervisord utilise `user=node` mais nginx et l'API héritent des droits root du conteneur | Ajouter `USER node` dans le Dockerfile final. |

## 🟢 Points forts

| # | Catégorie | Détail |
|:-:|-----------|--------|
| ✅ | **Auth middleware** | 100% des routes métier protégées par `authenticate` + `requireAccess` + `requireAgency` |
| ✅ | **CORS** | Liste blanche stricte, pas de wildcard |
| ✅ | **CSP** | Bien configuré avec restrictions appropriées |
| ✅ | **Rate limiting** | Global (100/min) + renforcé auth (5/min) |
| ✅ | **Secrets critiques** | JWT_SECRET et COOKIE_SECRET auto-générés si absents |
| ✅ | **Healthcheck** | Dockerfile avec HEALTHCHECK couvrant nginx + API |
| ✅ | **Isolation multi-tenant** | `resolveTenant()` avec confinement strict : non-superadmin ne peut pas changer d'agence |
| ✅ | **Audit logs** | Table `audit_logs` avec IP, action, anciennes/nouvelles valeurs |
| ✅ | **Uploads sécurisés** | Anti-traversal + filtre agency_id + validation des types/taille |
| ✅ | **Validation entrées** | Zod schemas sur tous les endpoints |
| ✅ | **SQL injection** | Toutes les requêtes utilisent des paramètres ($1, $2, ...) |
| ✅ | **Cookie security** | httpOnly + secure (prod) + sameSite: lax + signé |
| ✅ | **Nginx** | Blocage des fichiers cachés, pas de cache sur HTML, SW, version.json |

---

## Statistiques

- **🔴 Critique :** 3
- **🟡 Moyen :** 3
- **🟢 Bon :** 20+
- **Fichiers examinés :** 31 (29 routes + server.js + nginx.conf + Dockerfile + start.sh + supervisord.conf + migrations SQL + .env.example)