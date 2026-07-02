# OpaysFox — Architecture Admin & CRM (v2.9)

## Décision franche

**Moi j'opte pour Directus** en conteneur séparé sur le même projet Dokploy, connecté à la base PostgreSQL `fox-db` d'OpaysFox.

Directus est un headless CMS / admin panel open-source qui génère automatiquement une interface premium sur une base PostgreSQL existante. Il répond exactement au besoin : Admin, CRM, Comptable, Support, Logistics et Super Admin, sans réinventer 15 outils.

---

## 1. Pourquoi Directus (et pas Appsmith / ToolJet / NocoDB / Metabase seul)

| Outil | Avantage | Inconvénient pour OpaysFox |
|---|---|---|
| **Directus** | UI premium native, rôles granulaires, workflows, webhooks, REST/GraphQL auto, PostgreSQL natif, multi-tenant possible | Nécessite un conteneur Dokploy séparé |
| Appsmith / ToolJet | Très flexible pour builders | Trop technique à maintenir ; UI moins "prête" pour opérateurs non-tech |
| NocoDB | Spreadsheet-like rapide | Trop limité pour rôles complexes, workflows, comptabilité |
| Metabase | Dashboards/analytics excellents | Pas de CRUD admin avancé, pas de gestion des tickets/workflows |
| PostgREST + Adminer | Léger | UI très cheap, pas utilisable par des opérateurs non-tech |

**Verdict** : Directus est le seul qui combine une interface premium immédiate, la sécurité par rôles, l'automatisation par workflows et la connexion PostgreSQL native.

---

## 2. Architecture cible

```
┌─────────────────────────────────────────────┐
│  Dokploy Project "OpaysFox"                 │
│                                             │
│  ┌─────────────┐     ┌──────────────────┐  │
│  │  fox-app    │     │  fox-admin       │  │
│  │  (Nginx+API)│     │  (Directus)      │  │
│  │  fox.opays  │     │  admin.fox.opays │  │
│  └──────┬──────┘     └────────┬─────────┘  │
│         │                     │             │
│         └──────────┬──────────┘             │
│                    │                        │
│              ┌─────┴─────┐                  │
│              │  fox-db   │                  │
│              │ PostgreSQL │                  │
│              └───────────┘                  │
└─────────────────────────────────────────────┘
```

### Points clés
- **Base de données unique** : OpaysFox et Directus partagent `fox-db` (schéma `public` pour OpaysFox, schéma `directus` pour la config Directus).
- **Domaine séparé** : `admin.fox.opays.io` pour le back-office.
- **Authentification unifiée** : Directus peut utiliser la table `users` d'OpaysFox via un hook/auth externe, ou avoir ses propres utilisateurs synchronisés.
- **Rôles métiers** :
  - `superadmin` : accès plateforme + toutes les agences.
  - `agency_admin` : gestion complète de son agence.
  - `accountant` : lecture/validation comptable, exports.
  - `support` : tickets clients, remote-orders.
  - `logistics` : transferts inter-agences, commandes à distance.
  - `agent` : vue limitée (transactions, clients, wallets en lecture).

---

## 3. Tables OpaysFox exposées dans Directus

Directus va "découvrir" automatiquement les tables existantes et les présenter sous forme de Collections. Voici les collections actuelles et leur rôle métier :

| Collection Directus | Usage métier | Rôles principaux |
|---|---|---|
| `agencies` | Gestion des agences (KYC, activation, forfait) | superadmin, agency_admin |
| `users` | Utilisateurs OpaysFox (agents, admins) | superadmin, agency_admin |
| `employees` | Employés / caissiers | agency_admin, logistics |
| `customers` | CRM clients | agent, support, agency_admin |
| `wallets` | Caisses & liquidités | accountant, agency_admin |
| `transactions` | Opérations de change | agent, accountant, agency_admin |
| `transfers` | Transferts inter-agences | logistics, agency_admin |
| `loans` | Prêts clients | agency_admin, accountant |
| `expenses` | Dépenses | accountant, agency_admin |
| `subscriptions` | Abonnements / services récurrents | support, agency_admin |
| `tickets` | Support client | support, agency_admin |
| `remote_orders` | Commandes à distance (WhatsApp/App) | support, logistics, agent |
| `audit_logs` | Logs d'audit immuables | superadmin, accountant (lecture) |

### Permissions par rôle (exemple)
- `agent` : lecture/écriture sur `transactions`, `customers` (limité à son `agency_id` et son `created_by`).
- `accountant` : lecture sur tout, écriture sur `expenses`, validation sur `transactions`.
- `support` : lecture/écriture sur `tickets`, `remote_orders`, `customers`.
- `logistics` : lecture/écriture sur `transfers`, `remote_orders`.
- `agency_admin` : tout dans son `agency_id`.
- `superadmin` : tout, toutes agences.

---

## 4. Workflows Hermes Agent / Automatisation

Directus propose des **Flows** (webhooks + conditions + actions). Couplé à des fonctions edge Hermes, cela donne :

| Workflow | Déclencheur | Action |
|---|---|---|
| **Relance WhatsApp automatique** | `remote_orders` créé ou mis à jour | Appel edge function `whatsapp-send` avec template relance |
| **Alerte fonds insuffisants** | `wallets.balance` < seuil | Notification email/WhatsApp au manager |
| **Validation comptable** | `transactions.status` passe à `completed` | Génération écriture comptable + export CSV |
| **Prêt à échéance** | `loans.due_date` < J+3 | Relance client + tâche agent |
| **Audit immuable** | Toute modification métier | Insertion dans `audit_logs` |

Hermes Agent peut être déclenché par :
- Webhook Directus vers une edge function Supabase/Node.
- Endpoint `/api/hermes-agent/webhook` dans l'API OpaysFox.
- Scheduler interne (cron Dokploy ou Directus scheduled flow).

---

## 5. Déploiement technique

### 5.1 Conteneur Directus (Dockerfile minimal)

```dockerfile
FROM directus/directus:11
EXPOSE 8055
ENV DB_CLIENT=pg
ENV DB_HOST=fox-db
ENV DB_PORT=5432
ENV DB_DATABASE=fox-db
ENV DB_USER=${DB_USER}
ENV DB_PASSWORD=${DB_PASSWORD}
ENV ADMIN_EMAIL=${ADMIN_EMAIL}
ENV ADMIN_PASSWORD=${ADMIN_PASSWORD}
ENV KEY=${DIRECTUS_KEY}
ENV SECRET=${DIRECTUS_SECRET}
ENV PUBLIC_URL=https://admin.fox.opays.io
ENV CORS_ENABLED=true
```

### 5.2 Variables d'environnement Dokploy

- `DB_HOST`, `DB_PORT`, `DB_DATABASE`, `DB_USER`, `DB_PASSWORD` : connexion PostgreSQL existante.
- `ADMIN_EMAIL`, `ADMIN_PASSWORD` : compte admin initial Directus.
- `KEY`, `SECRET` : clés aléatoires pour tokens Directus.
- `PUBLIC_URL=https://admin.fox.opays.io`.
- `CORS_ENABLED=true` pour permettre au frontend OpaysFox d'appeler Directus si besoin.

### 5.3 Configuration réseau

- Directus expose le port **8055**.
- Dokploy route `admin.fox.opays.io` → port 8055.
- Directus et `fox-app` doivent être sur le même réseau Dokploy pour atteindre `fox-db`.

### 5.4 Initialisation

1. Créer l'application Dokploy "fox-admin" avec le Dockerfile ci-dessus.
2. Lui assigner le sous-domaine `admin.fox.opays.io`.
3. Déployer.
4. Se connecter en admin, créer les rôles, importer les collections existantes (`directus schema apply` ou via UI).
5. Configurer les permissions par rôle et les flows.

---

## 6. Avantages immédiats pour OpaysFox

1. **Admin premium en quelques jours**, pas en semaines de dev React.
2. **Pas de duplication de données** : Directus lit/écrit directement dans `fox-db`.
3. **Sécurité par rôles** prête : chaque opérateur ne voit que son périmètre.
4. **CRM intégré** : `customers`, historique transactions, tickets, remote orders.
5. **Comptabilité** : exports CSV/PDF, validation, dashboards.
6. **Support & Logistics** : workflows sur tickets et commandes.
7. **Super Admin** : vue multi-agences, audit logs, gestion utilisateurs.
8. **Ouvert à l'IA** : API REST/GraphQL propres pour Hermes Agent.

---

## 7. Risques et mitigations

| Risque | Mitigation |
|---|---|
| Directus modifie le schéma PostgreSQL | Utiliser un utilisateur DB avec droits limités au départ ; activer le read-only si nécessaire |
| Conflit de migrations OpaysFox vs Directus | Isoler Directus dans le schéma `directus` ; ne pas toucher `public` |
| Performance sur gros volumes | Index existants conservés ; pagination Directus par défaut |
| Auth double (OpaysFox + Directus) | SSO via OpenID si un jour nécessaire ; pour l'instant sync users manuelle ou shared JWT |

---

## 8. Prochaines étapes concrètes

1. **Créer la branche `feat/directus-admin`** sur `opays-fox`.
2. **Ajouter `admin/Dockerfile`** et `admin/README.md`.
3. **Créer l'application Dokploy `fox-admin`** et le domaine `admin.fox.opays.io`.
4. **Configurer les variables d'environnement** dans Dokploy.
5. **Déployer Directus**, créer les rôles et importer les collections.
6. **Configurer les flows** de relance WhatsApp et alertes fonds.
7. **Documenter** les accès par rôle pour les opérateurs.

---

## 9. Alternative si Directus est rejeté

Si Fenelon préfère une solution purement interne à OpaysFox, je reconstruirai un **Admin Console React** dans `src/pages/admin/ConsoleAdmin.jsx` existant, avec :
- Sidebar par rôle.
- Datagrids CRUD via l'API Fastify existante.
- Export CSV côté client.
- Même mapping rôles qu'au §3.

Mais cela demande **beaucoup plus de développement** pour une qualité comparable.

---

*Document généré le 2026-06-27 pour la refonte v2.9 Admin & CRM d'OpaysFox.*
