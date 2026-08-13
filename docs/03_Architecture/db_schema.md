# Schéma de Base de Données — OpaysFox (Fastify + PostgreSQL)

## Vue d'ensemble

PostgreSQL hébergé sur Docker Swarm (service `fox-db-qe6yog`). **34 tables** dont ~30 tables métier, couvrant les portefeuilles, transactions, prêts, abonnements, réservations de vols, commandes à distance, facturation, notifications, contenu WhatsApp et administration plateforme.

La source de vérité du schéma est le fichier `api/db/schema.sql`, complété par les migrations incrémentales `api/db/migrations/001_initial_schema.sql`, `002_cleanup_duplicate_columns.sql` et `003_invoices_notifications_audit.sql`. Les migrations sont exécutées automatiquement au démarrage du conteneur via `node db/migrate.js`.

## Sécurité

**Isolation par agence (multi-tenant)** : chaque route API applique trois hooks côté serveur :

1. **`authenticate`** — vérifie le JWT signé stocké dans un cookie `httpOnly` (ou l'en-tête `Authorization: Bearer`). Le JWT contient `id`, `email`, `role`, `agency_id`.
2. **`requireAgency`** — résout le tenant à partir du JWT via `resolveTenant()`. Injecte `request.agencyId` dans chaque requête.
3. **`requireAccess`** — vérifie que l'utilisateur n'a pas dépassé sa période d'essai de 30 jours (ou possède un accès payant valide). Refus en HTTP 402 si l'essai est expiré.

Le client ne transmet **jamais** d'`agency_id` — l'isolation est garantie côté serveur par filtrage systématique (`WHERE agency_id = $1`) et clés étrangères en `ON DELETE CASCADE` / `RESTRICT` / `SET NULL`.

## Tables

### 1. `agencies` — Agences (tenants)

Colonne | Type | Contraintes | Description
---|---|---|---
`id` | UUID | PK, `gen_random_uuid()` | Identifiant unique
`name` | VARCHAR(255) | NOT NULL | Nom commercial de l'agence
`slug` | VARCHAR(255) | NOT NULL, UNIQUE | Slug URL unique
`email` | VARCHAR(255) | | Email de contact
`phone` | VARCHAR(50) | | Téléphone
`address` | TEXT | | Adresse physique
`owner_id` | UUID | FK → `users(id)` | Propriétaire de l'agence
`currency_code` | VARCHAR(3) | DEFAULT 'USD' | Devise par défaut
`settings` | JSONB | DEFAULT '{}' | Paramètres (préférences, configuration)
`is_active` | BOOLEAN | DEFAULT true | Agence active ou suspendue
`created_at` | TIMESTAMPTZ | DEFAULT NOW() | Date de création
`updated_at` | TIMESTAMPTZ | DEFAULT NOW() | Date de mise à jour

---

### 2. `users` — Utilisateurs de la plateforme

Colonne | Type | Contraintes | Description
---|---|---|---
`id` | UUID | PK, `gen_random_uuid()` | Identifiant unique
`email` | VARCHAR(255) | NOT NULL, UNIQUE | Email de connexion
`password_hash` | VARCHAR(255) | NOT NULL | Hash bcrypt du mot de passe
`first_name` | VARCHAR(100) | DEFAULT '' | Prénom
`last_name` | VARCHAR(100) | DEFAULT '' | Nom
`role` | VARCHAR(50) | DEFAULT 'agent' | `agent`, `agency_admin`, `superadmin`, etc.
`agency_id` | UUID | FK → `agencies(id)` ON DELETE SET NULL | Agence de rattachement
`is_active` | BOOLEAN | DEFAULT true | Compte actif ou désactivé
`email_verified` | BOOLEAN | DEFAULT false | Email vérifié (OAuth Google)
`paid_access` | BOOLEAN | DEFAULT false | Accès payant activé
`paid_access_until` | TIMESTAMPTZ | | Date de fin d'accès payant
`last_login_at` | TIMESTAMPTZ | | Dernière connexion
`created_at` | TIMESTAMPTZ | DEFAULT NOW() | Date de création
`updated_at` | TIMESTAMPTZ | DEFAULT NOW() | Date de mise à jour

---

### 3. `employees` — Employés d'une agence

Colonne | Type | Contraintes | Description
---|---|---|---
`id` | UUID | PK, `gen_random_uuid()` | Identifiant unique
`agency_id` | UUID | NOT NULL, FK → `agencies(id)` ON DELETE CASCADE | Agence propriétaire
`first_name` | VARCHAR(100) | NOT NULL | Prénom
`last_name` | VARCHAR(100) | NOT NULL | Nom
`phone` | VARCHAR(50) | | Téléphone
`email` | VARCHAR(255) | | Email
`role` | VARCHAR(50) | DEFAULT 'agent' | `cashier`, `agent`, `supervisor`
`is_active` | BOOLEAN | DEFAULT true | Employé actif
`permissions` | JSONB | DEFAULT '[]' | Liste des permissions accordées
`created_at` | TIMESTAMPTZ | DEFAULT NOW() | Date de création
`updated_at` | TIMESTAMPTZ | DEFAULT NOW() | Date de mise à jour

---

### 4. `customers` — Clients des agences

Colonne | Type | Contraintes | Description
---|---|---|---
`id` | UUID | PK, `gen_random_uuid()` | Identifiant unique
`agency_id` | UUID | NOT NULL, FK → `agencies(id)` ON DELETE CASCADE | Agence propriétaire
`name` | VARCHAR(255) | NOT NULL | Nom du client
`phone` | VARCHAR(50) | | Numéro de téléphone
`email` | VARCHAR(255) | | Email
`id_number` | VARCHAR(100) | | Numéro de pièce d'identité
`address` | TEXT | | Adresse
`kyc_status` | VARCHAR(20) | DEFAULT 'pending', CHECK (`pending`, `verified`, `rejected`) | Statut KYC
`metadata` | JSONB | DEFAULT '{}' | Métadonnées additionnelles
`created_at` | TIMESTAMPTZ | DEFAULT NOW() | Date de création
`updated_at` | TIMESTAMPTZ | DEFAULT NOW() | Date de mise à jour

---

### 5. `wallets` — Portefeuilles

Colonne | Type | Contraintes | Description
---|---|---|---
`id` | UUID | PK, `gen_random_uuid()` | Identifiant unique
`agency_id` | UUID | NOT NULL, FK → `agencies(id)` ON DELETE CASCADE | Agence propriétaire
`name` | VARCHAR(100) | NOT NULL | Nom du portefeuille (ex: "Caisse USD", "Airtel RDC")
`currency_code` | VARCHAR(3) | NOT NULL | Code devise (USD, UGX, KES, CDF…)
`type` | VARCHAR(20) | NOT NULL, DEFAULT 'cash', CHECK (`cash`, `mobile_money`, `bank`, `crypto`) | Type de portefeuille
`balance` | NUMERIC(24,8) | DEFAULT 0, NOT NULL | Solde actuel
`provider` | VARCHAR(100) | | Opérateur (Airtel, MTN, Orange…)
`account_number` | VARCHAR(100) | | Numéro de compte / ligne
`is_active` | BOOLEAN | DEFAULT true | Portefeuille actif
`created_at` | TIMESTAMPTZ | DEFAULT NOW() | Date de création
`updated_at` | TIMESTAMPTZ | DEFAULT NOW() | Date de mise à jour

---

### 6. `transactions` — Transactions de change et transfert

Table centrale du ledger. Les montants financiers (`dest_amount`, `profit_usd`, `service_amount`) sont **recalculés côté serveur** à partir des taux de référence de l'agence (règle R4/R5) — le client ne peut pas les falsifier.

Colonne | Type | Contraintes | Description
---|---|---|---
`id` | UUID | PK, `gen_random_uuid()` | Identifiant unique
`agency_id` | UUID | NOT NULL, FK → `agencies(id)` ON DELETE CASCADE | Agence propriétaire
`created_by` | UUID | FK → `users(id)` ON DELETE SET NULL | Opérateur ayant créé la transaction
`customer_id` | UUID | FK → `customers(id)` ON DELETE SET NULL | Client associé (optionnel)
`source_wallet_id` | UUID | FK → `wallets(id)` ON DELETE RESTRICT | Portefeuille source (débité)
`dest_wallet_id` | UUID | FK → `wallets(id)` ON DELETE RESTRICT | Portefeuille destination (crédité)
`source_amount` | NUMERIC(24,8) | NOT NULL, CHECK (> 0) | Montant débité
`dest_amount` | NUMERIC(24,8) | NOT NULL, CHECK (> 0) | Montant crédité (recalculé serveur)
`exchange_rate` | NUMERIC(24,8) | NOT NULL | Taux de change appliqué
`fee` | NUMERIC(24,8) | DEFAULT 0, CHECK (>= 0) | Frais prélevés
`fee_wallet_id` | UUID | FK → `wallets(id)` ON DELETE SET NULL | Portefeuille de frais
`profit_usd` | NUMERIC(24,8) | DEFAULT 0 | Profit converti en USD (recalculé)
`service_amount` | NUMERIC(24,8) | DEFAULT 0 | Montant du service (recalculé)
`type` | VARCHAR(20) | DEFAULT 'exchange', CHECK (`exchange`, `deposit`, `withdrawal`, `transfer`) | Type d'opération
`status` | VARCHAR(20) | DEFAULT 'completed', CHECK (`draft`, `pending`, `completed`, `cancelled`) | Statut
`transaction_id` | VARCHAR(100) | | ID réseau (Airtel, MTN, M-Pesa…)
`receipt_text` | TEXT | | Contenu brut du SMS ou OCR
`note` | TEXT | | Note / nom du client
`metadata` | JSONB | DEFAULT '{}' | Métadonnées additionnelles
`timestamp` | TIMESTAMPTZ | DEFAULT NOW() | Horodatage de l'opération
`created_at` | TIMESTAMPTZ | DEFAULT NOW() | Date de création
`updated_at` | TIMESTAMPTZ | DEFAULT NOW() | Date de mise à jour

---

### 7. `expenses` — Dépenses

Colonne | Type | Contraintes | Description
---|---|---|---
`id` | UUID | PK, `gen_random_uuid()` | Identifiant unique
`agency_id` | UUID | NOT NULL, FK → `agencies(id)` ON DELETE CASCADE | Agence propriétaire
`wallet_id` | UUID | NOT NULL, FK → `wallets(id)` ON DELETE RESTRICT | Portefeuille débité
`amount` | NUMERIC(24,8) | NOT NULL, CHECK (> 0) | Montant de la dépense
`is_business` | BOOLEAN | DEFAULT true | `true` = professionnelle, `false` = personnelle
`category` | VARCHAR(50) | NOT NULL | Catégorie (Loyer, Transport, Nourriture…)
`note` | TEXT | | Note / justificatif
`created_by` | UUID | FK → `users(id)` ON DELETE SET NULL | Créateur
`timestamp` | TIMESTAMPTZ | DEFAULT NOW() | Date de l'opération
`created_at` | TIMESTAMPTZ | DEFAULT NOW() | Date de création

---

### 8. `loans` — Prêts

Colonne | Type | Contraintes | Description
---|---|---|---
`id` | UUID | PK, `gen_random_uuid()` | Identifiant unique
`agency_id` | UUID | NOT NULL, FK → `agencies(id)` ON DELETE CASCADE | Agence propriétaire
`customer_id` | UUID | FK → `customers(id)` ON DELETE SET NULL | Client emprunteur
`wallet_id` | UUID | FK → `wallets(id)` ON DELETE RESTRICT | Portefeuille débité
`amount` | NUMERIC(24,8) | NOT NULL, CHECK (> 0) | Montant du prêt
`currency_code` | VARCHAR(3) | NOT NULL | Devise
`interest_rate` | NUMERIC(10,4) | DEFAULT 0 | Taux d'intérêt (%)
`due_date` | TIMESTAMPTZ | | Date d'échéance
`status` | VARCHAR(20) | DEFAULT 'active', CHECK (`pending`, `active`, `repaid`, `defaulted`) | Statut du prêt
`note` | TEXT | | Note
`created_at` | TIMESTAMPTZ | DEFAULT NOW() | Date de création
`updated_at` | TIMESTAMPTZ | DEFAULT NOW() | Date de mise à jour

---

### 9. `debts` — Dettes et créances

Grand livre déclaratif distinct des prêts (sans trigger de solde automatique).

Colonne | Type | Contraintes | Description
---|---|---|---
`id` | UUID | PK, `gen_random_uuid()` | Identifiant unique
`agency_id` | UUID | NOT NULL, FK → `agencies(id)` ON DELETE CASCADE | Agence propriétaire
`type` | VARCHAR(20) | NOT NULL, CHECK (`receivable`, `payable`) | `receivable` = créance, `payable` = dette
`counterparty_name` | VARCHAR(255) | | Nom de la contrepartie
`amount` | NUMERIC(24,8) | NOT NULL, CHECK (> 0) | Montant
`currency` | VARCHAR(8) | NOT NULL | Devise
`note` | TEXT | | Note
`status` | VARCHAR(20) | DEFAULT 'pending', CHECK (`pending`, `settled`) | Statut
`created_by` | UUID | FK → `users(id)` ON DELETE SET NULL | Créateur
`settled_at` | TIMESTAMPTZ | | Date de règlement
`created_at` | TIMESTAMPTZ | DEFAULT NOW() | Date de création
`updated_at` | TIMESTAMPTZ | DEFAULT NOW() | Date de mise à jour

---

### 10. `transfers` — Transferts inter-agences

Colonne | Type | Contraintes | Description
---|---|---|---
`id` | UUID | PK, `gen_random_uuid()` | Identifiant unique
`agency_id` | UUID | NOT NULL, FK → `agencies(id)` ON DELETE CASCADE | Agence expéditrice
`source_wallet_id` | UUID | FK → `wallets(id)` ON DELETE RESTRICT | Portefeuille source (débité)
`dest_agency_id` | UUID | FK → `agencies(id)` ON DELETE RESTRICT | Agence destinataire
`dest_wallet_id` | UUID | FK → `wallets(id)` ON DELETE RESTRICT | Portefeuille destination (crédité)
`amount` | NUMERIC(24,8) | NOT NULL, CHECK (> 0) | Montant transféré
`currency_code` | VARCHAR(3) | NOT NULL | Devise
`fee` | NUMERIC(24,8) | DEFAULT 0 | Frais de transfert
`reference` | VARCHAR(255) | | Référence / code
`note` | TEXT | | Note
`initiated_by` | UUID | FK → `users(id)` ON DELETE SET NULL | Initiateur
`status` | VARCHAR(20) | DEFAULT 'pending', CHECK (`pending`, `completed`, `cancelled`) | Statut
`completed_by` | UUID | FK → `users(id)` ON DELETE SET NULL | Validateur
`created_at` | TIMESTAMPTZ | DEFAULT NOW() | Date de création
`updated_at` | TIMESTAMPTZ | DEFAULT NOW() | Date de mise à jour

---

### 11. `subscriptions` — Abonnements clients

Colonne | Type | Contraintes | Description
---|---|---|---
`id` | UUID | PK, `gen_random_uuid()` | Identifiant unique
`agency_id` | UUID | NOT NULL, FK → `agencies(id)` ON DELETE CASCADE | Agence propriétaire
`customer_id` | UUID | FK → `customers(id)` ON DELETE SET NULL | Client abonné
`plan_name` | VARCHAR(255) | NOT NULL | Nom du forfait / abonnement
`amount` | NUMERIC(24,8) | NOT NULL, CHECK (> 0) | Montant facturé
`currency_code` | VARCHAR(3) | NOT NULL | Devise
`frequency` | VARCHAR(20) | DEFAULT 'monthly', CHECK (`daily`, `weekly`, `monthly`, `yearly`) | Fréquence de facturation
`next_billing_date` | TIMESTAMPTZ | NOT NULL | Prochaine date de facturation
`wallet_id` | UUID | FK → `wallets(id)` ON DELETE SET NULL | Portefeuille de prélèvement
`status` | VARCHAR(20) | DEFAULT 'active', CHECK (`active`, `paused`, `cancelled`, `expired`) | Statut
`created_by` | UUID | FK → `users(id)` ON DELETE SET NULL | Créateur
`created_at` | TIMESTAMPTZ | DEFAULT NOW() | Date de création
`updated_at` | TIMESTAMPTZ | DEFAULT NOW() | Date de mise à jour

---

### 12. `tickets` — Tickets de support

Colonne | Type | Contraintes | Description
---|---|---|---
`id` | UUID | PK, `gen_random_uuid()` | Identifiant unique
`agency_id` | UUID | NOT NULL, FK → `agencies(id)` ON DELETE CASCADE | Agence propriétaire
`customer_id` | UUID | FK → `customers(id)` ON DELETE SET NULL | Client concerné
`created_by` | UUID | FK → `users(id)` ON DELETE SET NULL | Créateur du ticket
`title` | VARCHAR(255) | NOT NULL | Titre
`description` | TEXT | | Description détaillée
`priority` | VARCHAR(20) | DEFAULT 'medium', CHECK (`low`, `medium`, `high`, `critical`) | Priorité
`status` | VARCHAR(20) | DEFAULT 'open', CHECK (`open`, `in_progress`, `resolved`, `closed`) | Statut
`assigned_to` | UUID | FK → `users(id)` ON DELETE SET NULL | Assigné à
`resolution` | TEXT | | Résolution / réponse
`created_at` | TIMESTAMPTZ | DEFAULT NOW() | Date de création
`updated_at` | TIMESTAMPTZ | DEFAULT NOW() | Date de mise à jour

---

### 13. `module_entitlements` — Habilitations modules

Droits accordés par la plateforme à une agence (quels modules lui sont autorisés).

Colonne | Type | Contraintes | Description
---|---|---|---
`id` | UUID | PK, `gen_random_uuid()` | Identifiant unique
`agency_id` | UUID | NOT NULL, FK → `agencies(id)` ON DELETE CASCADE | Agence
`module_name` | VARCHAR(100) | NOT NULL | Nom du module (`transfert_argent`, `abonnements`, `billets_avion`…)
`granted` | BOOLEAN | DEFAULT true | Habilitation accordée
`created_at` | TIMESTAMPTZ | DEFAULT NOW() | Date de création
| | | UNIQUE (`agency_id`, `module_name`) |

---

### 14. `module_states` — États des modules

Activation/désactivation des modules par l'agence elle-même.

Colonne | Type | Contraintes | Description
---|---|---|---
`id` | UUID | PK, `gen_random_uuid()` | Identifiant unique
`agency_id` | UUID | NOT NULL, FK → `agencies(id)` ON DELETE CASCADE | Agence
`module_name` | VARCHAR(100) | NOT NULL | Nom du module
`is_enabled` | BOOLEAN | DEFAULT true | Module activé ou non
`created_at` | TIMESTAMPTZ | DEFAULT NOW() | Date de création
`updated_at` | TIMESTAMPTZ | DEFAULT NOW() | Date de mise à jour
| | | UNIQUE (`agency_id`, `module_name`) |

---

### 15. `agency_members` — Membres d'agence

Lien entre un utilisateur et une agence (relation many-to-many).

Colonne | Type | Contraintes | Description
---|---|---|---
`id` | UUID | PK, `gen_random_uuid()` | Identifiant unique
`agency_id` | UUID | NOT NULL, FK → `agencies(id)` ON DELETE CASCADE | Agence
`user_id` | UUID | NOT NULL, FK → `users(id)` ON DELETE CASCADE | Utilisateur
`role` | VARCHAR(50) | DEFAULT 'agent' | Rôle dans cette agence
`created_at` | TIMESTAMPTZ | DEFAULT NOW() | Date de création
| | | UNIQUE (`agency_id`, `user_id`) |

---

### 16. `agency_invitations` — Invitations

Colonne | Type | Contraintes | Description
---|---|---|---
`id` | UUID | PK, `gen_random_uuid()` | Identifiant unique
`agency_id` | UUID | NOT NULL, FK → `agencies(id)` ON DELETE CASCADE | Agence émettrice
`email` | VARCHAR(255) | NOT NULL | Email du destinataire
`role` | VARCHAR(50) | DEFAULT 'caissier' | Rôle proposé
`token` | VARCHAR(255) | NOT NULL | Jeton d'invitation unique
`status` | VARCHAR(20) | DEFAULT 'en_attente', CHECK (`en_attente`, `acceptee`, `expiree`) | Statut
`invited_by` | UUID | FK → `users(id)` ON DELETE SET NULL | Expéditeur
`expires_at` | TIMESTAMPTZ | | Date d'expiration
`created_at` | TIMESTAMPTZ | DEFAULT NOW() | Date de création

---

### 17. `transfer_methods` — Méthodes de transfert

Colonne | Type | Contraintes | Description
---|---|---|---
`id` | UUID | PK, `gen_random_uuid()` | Identifiant unique
`agency_id` | UUID | FK → `agencies(id)` ON DELETE CASCADE | Agence (NULL = globale)
`name` | VARCHAR(100) | | Nom technique
`label` | TEXT | | Libellé affiché
`is_active` | BOOLEAN | DEFAULT true | Méthode active
`is_permanent` | BOOLEAN | DEFAULT false | Protégée contre la suppression
`created_at` | TIMESTAMPTZ | DEFAULT NOW() | Date de création

---

### 18. `subscription_providers` — Fournisseurs d'abonnement

Colonne | Type | Contraintes | Description
---|---|---|---
`id` | UUID | PK, `gen_random_uuid()` | Identifiant unique
`agency_id` | UUID | FK → `agencies(id)` ON DELETE CASCADE | Agence (NULL = globale)
`name` | VARCHAR(100) | | Nom technique
`label` | TEXT | | Libellé affiché
`is_active` | BOOLEAN | DEFAULT true | Fournisseur actif
`created_at` | TIMESTAMPTZ | DEFAULT NOW() | Date de création

---

### 19. `currencies` — Taux de change par agence

Remplace l'ancienne table `exchange_rates` pour le contexte multi-agence. Chaque agence définit ses propres taux de référence.

Colonne | Type | Contraintes | Description
---|---|---|---
`id` | UUID | PK, `gen_random_uuid()` | Identifiant unique
`agency_id` | UUID | NOT NULL, FK → `agencies(id)` ON DELETE CASCADE | Agence propriétaire
`code` | VARCHAR(8) | NOT NULL | Code devise (UGX, KES, CDF, EUR…)
`name` | VARCHAR(100) | | Nom complet
`symbol` | VARCHAR(10) | | Symbole monétaire
`rate_to_usd` | NUMERIC(24,8) | NOT NULL | Taux de change vers USD
`is_active` | BOOLEAN | DEFAULT true | Devise active
`created_at` | TIMESTAMPTZ | DEFAULT NOW() | Date de création
`updated_at` | TIMESTAMPTZ | DEFAULT NOW() | Date de mise à jour
| | | UNIQUE (`agency_id`, `code`) |

---

### 20. `exchange_rates` — Taux historiques (legacy)

Table conservée de l'époque Supabase, pour la compatibilité.

Colonne | Type | Contraintes | Description
---|---|---|---
`id` | UUID | PK, `gen_random_uuid()` | Identifiant unique
`currency` | VARCHAR(3) | NOT NULL | Code devise
`rate_to_usd` | NUMERIC(24,8) | NOT NULL | Taux
`date` | DATE | NOT NULL, DEFAULT CURRENT_DATE | Date du taux
`created_at` | TIMESTAMPTZ | DEFAULT NOW() | Date de création
| | | UNIQUE (`currency`, `date`) |

---

### 21. `message_templates` — Modèles de message

Gabarits réutilisables pour les relances WhatsApp.

Colonne | Type | Contraintes | Description
---|---|---|---
`id` | UUID | PK, `gen_random_uuid()` | Identifiant unique
`agency_id` | UUID | NOT NULL, FK → `agencies(id)` ON DELETE CASCADE | Agence propriétaire
`name` | VARCHAR(255) | NOT NULL | Nom du modèle
`lang` | VARCHAR(8) | DEFAULT 'fr' | Langue (fr, en)
`scenario` | VARCHAR(100) | DEFAULT 'personalized' | Scénario (`recovery`, `announcement`, `personalized`, `custom`)
`body` | TEXT | NOT NULL | Corps du message (avec marqueurs `{{variable}}`)
`created_at` | TIMESTAMPTZ | DEFAULT NOW() | Date de création
`updated_at` | TIMESTAMPTZ | DEFAULT NOW() | Date de mise à jour

---

### 22. `reminder_history` — Historique des relances

Journal de toutes les relances envoyées aux clients.

Colonne | Type | Contraintes | Description
---|---|---|---
`id` | UUID | PK, `gen_random_uuid()` | Identifiant unique
`agency_id` | UUID | NOT NULL, FK → `agencies(id)` ON DELETE CASCADE | Agence propriétaire
`customer_id` | UUID | FK → `customers(id)` ON DELETE SET NULL | Client relancé
`loan_id` | UUID | FK → `loans(id)` ON DELETE SET NULL | Prêt concerné
`template_id` | UUID | FK → `message_templates(id)` ON DELETE SET NULL | Modèle utilisé
`scenario` | TEXT | | Scénario de la relance
`content` | TEXT | | Message effectivement envoyé
`trigger_source` | VARCHAR(32) | DEFAULT 'manual' | `manual` ou `voice`
`status` | VARCHAR(20) | DEFAULT 'sent', CHECK (`sent`, `failed`, `queued`) | Statut d'envoi
`provider_message_id` | TEXT | | ID OpenWA en cas de succès
`error_reason` | TEXT | | Cause en cas d'échec
`created_at` | TIMESTAMPTZ | DEFAULT NOW() | Date de création

---

### 23. `flight_bookings` — Réservations de vols

Colonne | Type | Contraintes | Description
---|---|---|---
`id` | UUID | PK, `gen_random_uuid()` | Identifiant unique
`agency_id` | UUID | NOT NULL, FK → `agencies(id)` ON DELETE CASCADE | Agence propriétaire
`customer_id` | UUID | FK → `customers(id)` ON DELETE SET NULL | Client
`passenger_name` | VARCHAR(255) | | Nom du passager
`route` | TEXT | | Itinéraire
`flight_at` | TIMESTAMPTZ | | Date et heure du vol
`amount` | NUMERIC(24,8) | | Prix client
`cost` | NUMERIC(24,8) | | Coût agence
`currency` | VARCHAR(8) | | Devise
`profit_usd` | NUMERIC(24,8) | DEFAULT 0 | Profit en USD
`status` | VARCHAR(20) | DEFAULT 'pending' | Statut
`note` | TEXT | | Note
`metadata` | JSONB | DEFAULT '{}' | Métadonnées additionnelles
`created_at` | TIMESTAMPTZ | DEFAULT NOW() | Date de création

---

### 24. `remote_orders` — Commandes à distance

Commandes reçues par WhatsApp, application ou web.

Colonne | Type | Contraintes | Description
---|---|---|---
`id` | UUID | PK, `gen_random_uuid()` | Identifiant unique
`agency_id` | UUID | NOT NULL, FK → `agencies(id)` ON DELETE CASCADE | Agence propriétaire
`customer_id` | UUID | FK → `customers(id)` ON DELETE SET NULL | Client (si identifié)
`customer_phone` | TEXT | | Téléphone du client
`customer_name` | TEXT | | Nom du client
`type` | VARCHAR(20) | DEFAULT 'exchange', CHECK (`exchange`, `deposit`, `withdrawal`) | Type d'opération
`source_currency_code` | VARCHAR(3) | | Devise source
`dest_currency_code` | VARCHAR(3) | | Devise destination
`source_amount` | NUMERIC(24,8) | | Montant source
`dest_amount` | NUMERIC(24,8) | | Montant destination
`note` | TEXT | | Note
`source` | VARCHAR(20) | DEFAULT 'whatsapp', CHECK (`whatsapp`, `app`, `web`) | Canal d'origine
`status` | VARCHAR(20) | DEFAULT 'pending', CHECK (`pending`, `confirmed`, `rejected`, `completed`) | Statut
`assigned_to` | UUID | FK → `users(id)` ON DELETE SET NULL | Assigné à un opérateur
`metadata` | JSONB | DEFAULT '{}' | Métadonnées additionnelles
`created_at` | TIMESTAMPTZ | DEFAULT NOW() | Date de création
`updated_at` | TIMESTAMPTZ | DEFAULT NOW() | Date de mise à jour

---

### 25. `order_links` — Liens de commande

Liens partageables générés pour permettre aux clients de passer commande en ligne.

Colonne | Type | Contraintes | Description
---|---|---|---
`id` | UUID | PK, `gen_random_uuid()` | Identifiant unique
`agency_id` | UUID | NOT NULL, FK → `agencies(id)` ON DELETE CASCADE | Agence propriétaire
`token` | VARCHAR(255) | NOT NULL | Jeton unique du lien
`expires_at` | TIMESTAMPTZ | NOT NULL | Date d'expiration
`revoked` | BOOLEAN | DEFAULT false | Lien révoqué
`created_by` | UUID | FK → `users(id)` ON DELETE SET NULL | Créateur
`created_at` | TIMESTAMPTZ | DEFAULT NOW() | Date de création

---

### 26. `uploads` — Fichiers téléversés

Stockage des preuves de transaction, reçus, flyers, etc. Les fichiers sont stockés sur le disque (volume persistant Dokploy) ; la table enregistre les métadonnées.

Colonne | Type | Contraintes | Description
---|---|---|---
`id` | UUID | PK, `gen_random_uuid()` | Identifiant unique
`agency_id` | UUID | NOT NULL, FK → `agencies(id)` ON DELETE CASCADE | Agence propriétaire
`owner_id` | UUID | FK → `users(id)` ON DELETE SET NULL | Propriétaire du fichier
`kind` | VARCHAR(50) | DEFAULT 'receipt' | Type (`receipt`, `proof`, `flyer`…)
`original_name` | VARCHAR(255) | | Nom de fichier original
`mime` | VARCHAR(100) | | Type MIME
`size` | INTEGER | | Taille en octets
`path` | TEXT | NOT NULL | Chemin relatif dans le volume de stockage
`created_at` | TIMESTAMPTZ | DEFAULT NOW() | Date de création

---

### 27. `payment_proofs` — Preuves de paiement (console admin)

Soumissions de preuves de paiement par les utilisateurs pour validation par l'équipe plateforme.

Colonne | Type | Contraintes | Description
---|---|---|---
`id` | UUID | PK, `gen_random_uuid()` | Identifiant unique
`user_id` | UUID | FK → `users(id)` ON DELETE CASCADE | Utilisateur soumettant
`statut` | VARCHAR(20) | DEFAULT 'en_attente' | Statut de validation
`submitted_at` | TIMESTAMPTZ | DEFAULT NOW() | Date de soumission
`reviewed_at` | TIMESTAMPTZ | | Date de révision
`reviewed_by` | UUID | FK → `users(id)` ON DELETE SET NULL | Réviseur
`image_url` | TEXT | | URL de l'image de preuve
`note` | TEXT | | Note
`created_at` | TIMESTAMPTZ | DEFAULT NOW() | Date de création

---

### 28. `access_profiles` — Profils d'accès (console admin)

Profils de permissions pour la gestion des droits d'accès.

Colonne | Type | Contraintes | Description
---|---|---|---
`id` | UUID | PK, `gen_random_uuid()` | Identifiant unique
`name` | VARCHAR(100) | NOT NULL | Nom du profil
`permissions` | JSONB | DEFAULT '[]' | Liste des permissions
`created_at` | TIMESTAMPTZ | DEFAULT NOW() | Date de création
`updated_at` | TIMESTAMPTZ | DEFAULT NOW() | Date de mise à jour

---

### 29. `whatsapp_messages` — Messages WhatsApp

Journal des messages WhatsApp entrants et sortants.

Colonne | Type | Contraintes | Description
---|---|---|---
`id` | UUID | PK, `gen_random_uuid()` | Identifiant unique
`agency_id` | UUID | FK → `agencies(id)` ON DELETE CASCADE | Agence concernée
`from_number` | VARCHAR(50) | | Numéro émetteur
`to_number` | VARCHAR(50) | | Numéro destinataire
`body` | TEXT | | Corps du message
`direction` | VARCHAR(10) | CHECK (`inbound`, `outbound`) | Sens du message
`status` | VARCHAR(20) | DEFAULT 'received' | Statut
`metadata` | JSONB | DEFAULT '{}' | Métadonnées
`created_at` | TIMESTAMPTZ | DEFAULT NOW() | Date de création

---

### 30. `invoices` — Factures

Colonne | Type | Contraintes | Description
---|---|---|---
`id` | UUID | PK, `gen_random_uuid()` | Identifiant unique
`agency_id` | UUID | NOT NULL, FK → `agencies(id)` ON DELETE CASCADE | Agence propriétaire
`customer_id` | UUID | FK → `customers(id)` ON DELETE SET NULL | Client facturé
`invoice_number` | VARCHAR(50) | NOT NULL | Numéro de facture (unique par agence)
`amount` | NUMERIC(24,8) | NOT NULL, CHECK (> 0) | Montant total
`currency_code` | VARCHAR(3) | DEFAULT 'USD' | Devise
`status` | VARCHAR(20) | DEFAULT 'pending', CHECK (`pending`, `paid`, `overdue`, `cancelled`) | Statut
`due_date` | TIMESTAMPTZ | | Date d'échéance
`items` | JSONB | DEFAULT '[]' | Lignes de facture (dénormalisées)
`note` | TEXT | | Note
`created_by` | UUID | FK → `users(id)` ON DELETE SET NULL | Créateur
`paid_at` | TIMESTAMPTZ | | Date de paiement
`created_at` | TIMESTAMPTZ | DEFAULT NOW() | Date de création
`updated_at` | TIMESTAMPTZ | DEFAULT NOW() | Date de mise à jour
| | | UNIQUE (`agency_id`, `invoice_number`) |

---

### 31. `invoice_items` — Lignes de facture

Colonne | Type | Contraintes | Description
---|---|---|---
`id` | UUID | PK, `gen_random_uuid()` | Identifiant unique
`invoice_id` | UUID | NOT NULL, FK → `invoices(id)` ON DELETE CASCADE | Facture parente
`description` | TEXT | NOT NULL | Description de la ligne
`quantity` | NUMERIC(12,4) | DEFAULT 1 | Quantité
`unit_price` | NUMERIC(24,8) | NOT NULL | Prix unitaire
`total` | NUMERIC(24,8) | NOT NULL | Total (quantity × unit_price)
`created_at` | TIMESTAMPTZ | DEFAULT NOW() | Date de création

---

### 32. `notifications` — Notifications

Colonne | Type | Contraintes | Description
---|---|---|---
`id` | UUID | PK, `gen_random_uuid()` | Identifiant unique
`agency_id` | UUID | NOT NULL, FK → `agencies(id)` ON DELETE CASCADE | Agence
`user_id` | UUID | FK → `users(id)` ON DELETE CASCADE | Destinataire (NULL = tous)
`type` | VARCHAR(50) | DEFAULT 'info', CHECK (`info`, `warning`, `success`, `error`, `reminder`) | Type
`channel` | VARCHAR(20) | DEFAULT 'in_app', CHECK (`in_app`, `email`, `sms`, `push`) | Canal de diffusion
`title` | VARCHAR(255) | NOT NULL | Titre
`body` | TEXT | | Corps
`read` | BOOLEAN | DEFAULT false | Lecture
`metadata` | JSONB | DEFAULT '{}' | Métadonnées
`sent_at` | TIMESTAMPTZ | | Date d'envoi
`created_at` | TIMESTAMPTZ | DEFAULT NOW() | Date de création

---

### 33. `audit_logs` — Journal d'audit

Trace de toutes les actions importantes pour la conformité et le débogage.

Colonne | Type | Contraintes | Description
---|---|---|---
`id` | UUID | PK, `gen_random_uuid()` | Identifiant unique
`agency_id` | UUID | FK → `agencies(id)` ON DELETE CASCADE | Agence concernée
`user_id` | UUID | FK → `users(id)` ON DELETE SET NULL | Utilisateur à l'origine
`action` | VARCHAR(100) | NOT NULL | Action effectuée
`entity_type` | VARCHAR(100) | NOT NULL | Type d'entité modifiée
`entity_id` | UUID | | ID de l'entité
`old_values` | JSONB | | Anciennes valeurs
`new_values` | JSONB | | Nouvelles valeurs
`ip_address` | VARCHAR(45) | | Adresse IP
`user_agent` | TEXT | | User-Agent du navigateur
`metadata` | JSONB | DEFAULT '{}' | Métadonnées additionnelles
`created_at` | TIMESTAMPTZ | DEFAULT NOW() | Date de création

---

### 34. `_migrations` — Suivi des migrations

Colonne | Type | Contraintes | Description
---|---|---|---
`id` | SERIAL | PK | Identifiant auto-incrémenté
`filename` | VARCHAR(255) | NOT NULL, UNIQUE | Nom du fichier de migration
`applied_at` | TIMESTAMPTZ | DEFAULT NOW() | Date d'exécution
`checksum` | VARCHAR(64) | NOT NULL | SHA-256 du fichier

## Migrations

Les migrations sont versionnées dans `api/db/migrations/` et exécutées automatiquement au démarrage du conteneur via `node db/migrate.js`. L'ordre est le suivant :

1. **`001_initial_schema.sql`** — Ajout de colonnes aux tables existantes (`paid_access`, `paid_access_until` sur `users` ; `timestamp`, `note` sur `expenses` ; colonnes sur `reminder_history`, `transfer_methods`, `subscription_providers` ; création de la table `_migrations`).
2. **`002_cleanup_duplicate_columns.sql`** — Nettoyage des colonnes en double ; ajout de `note`, `profit_usd`, `metadata` sur `flight_bookings` ; ajout des colonnes `customer_phone`, `customer_name`, `source_currency_code`, `dest_currency_code`, `source_amount`, `dest_amount`, `source`, `assigned_to`, `note`, `metadata` sur `remote_orders`.
3. **`003_invoices_notifications_audit.sql`** — Création des tables `invoices`, `invoice_items`, `notifications`, `audit_logs` avec leurs index.

La source de vérité complète est `api/db/schema.sql` qui contient les 34 tables avec leurs colonnes, contraintes, clés étrangères et index.

## Index

Des index sont définis sur les colonnes de filtrage les plus courantes pour chaque table métier : `agency_id` (quasi-systématique), `email`/`customer_id`, `timestamp` (transactions), `status` (invoices), `read` (notifications), `(entity_type, entity_id)` (audit_logs), etc. Voir le fichier `schema.sql` pour la liste exhaustive.

---

## Définition SQL Canonique (Opérations & Ledger)

Le bloc SQL ci-dessous documente les tables fondamentales et contraintes d'intégrité financière du ledger (synchronisé avec `supabase_schema.sql` et `api/schema.sql`) :

```sql
CREATE TABLE IF NOT EXISTS wallets (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(100) NOT NULL,
    currency VARCHAR(5) NOT NULL,
    balance DECIMAL(18, 4) DEFAULT 0 NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT TIMEZONE('utc'::text, NOW()) NOT NULL
);

CREATE TABLE IF NOT EXISTS customers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(100) NOT NULL,
    phone VARCHAR(50),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT TIMEZONE('utc'::text, NOW()) NOT NULL
);

CREATE TABLE IF NOT EXISTS exchange_rates (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    currency VARCHAR(5) NOT NULL,
    rate_to_usd DECIMAL(18, 6) NOT NULL,
    date DATE DEFAULT CURRENT_DATE NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT TIMEZONE('utc'::text, NOW()) NOT NULL,
    UNIQUE (currency, date)
);

CREATE TABLE IF NOT EXISTS transactions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    type VARCHAR(20) NOT NULL CHECK (type IN ('exchange', 'deposit', 'withdrawal', 'transfer')),
    source_wallet_id UUID REFERENCES wallets(id) ON DELETE RESTRICT,
    dest_wallet_id UUID REFERENCES wallets(id) ON DELETE RESTRICT,
    customer_id UUID REFERENCES customers(id) ON DELETE SET NULL,
    source_amount DECIMAL(18, 4) NOT NULL CHECK (source_amount > 0),
    dest_amount DECIMAL(18, 4) NOT NULL CHECK (dest_amount > 0),
    exchange_rate DECIMAL(18, 6) NOT NULL,
    fee DECIMAL(18, 4) DEFAULT 0 CHECK (fee >= 0),
    fee_wallet_id UUID REFERENCES wallets(id) ON DELETE SET NULL,
    profit_usd DECIMAL(18, 4) DEFAULT 0,
    status VARCHAR(20) DEFAULT 'completed' CHECK (status IN ('completed', 'draft')),
    transaction_id VARCHAR(100),
    receipt_text TEXT,
    image_url TEXT,
    note TEXT,
    timestamp TIMESTAMP WITH TIME ZONE DEFAULT TIMEZONE('utc'::text, NOW()) NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT TIMEZONE('utc'::text, NOW()) NOT NULL
);

CREATE TABLE IF NOT EXISTS expenses (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    wallet_id UUID REFERENCES wallets(id) ON DELETE RESTRICT,
    amount DECIMAL(18, 4) NOT NULL CHECK (amount > 0),
    category VARCHAR(50) NOT NULL,
    note TEXT,
    timestamp TIMESTAMP WITH TIME ZONE DEFAULT TIMEZONE('utc'::text, NOW()) NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT TIMEZONE('utc'::text, NOW()) NOT NULL
);

CREATE TABLE IF NOT EXISTS loans (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    customer_id UUID REFERENCES customers(id) ON DELETE SET NULL,
    wallet_id UUID REFERENCES wallets(id) ON DELETE RESTRICT,
    amount DECIMAL(18, 4) NOT NULL CHECK (amount > 0),
    currency VARCHAR(5) NOT NULL,
    status VARCHAR(20) DEFAULT 'active' CHECK (status IN ('active', 'settled', 'cancelled')),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT TIMEZONE('utc'::text, NOW()) NOT NULL
);

CREATE TABLE IF NOT EXISTS debts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    type VARCHAR(20) NOT NULL CHECK (type IN ('receivable', 'payable')),
    counterparty_name VARCHAR(120),
    amount DECIMAL(18, 4) NOT NULL CHECK (amount > 0),
    currency VARCHAR(5) NOT NULL,
    note TEXT,
    status VARCHAR(20) DEFAULT 'pending' NOT NULL CHECK (status IN ('pending', 'settled')),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT TIMEZONE('utc'::text, NOW()) NOT NULL,
    settled_at TIMESTAMP WITH TIME ZONE
);
```