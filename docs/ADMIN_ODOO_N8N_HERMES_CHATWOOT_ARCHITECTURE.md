# OpaysFox — Architecture Admin & Gestion Globale (Odoo + n8n + Hermes IA + Chatwoot)

## 1. Vision Stratégique & Écosystème Unifié

OpaysFox fonctionne comme le **front-office de caisse / POS et grand livre de trésorerie ultra-rapide** pour les opérateurs de terrain.  
La gestion centrale, la comptabilité générale, les automatisations, l'intelligence artificielle et la relation client sont réparties de façon modulaire et robuste :

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                          CLIENTS & OPÉRATEURS                               │
│                                                                             │
│   ┌───────────────────────────┐           ┌─────────────────────────────┐   │
│   │   OpaysFox PWA (Guichet)  │           │   WhatsApp / Web Live Chat  │   │
│   │  • Saisie transactions    │           │  • Commandes de devises     │   │
│   │  • Calculateur change     │           │  • Demandes de taux / infos │   │
│   │  • Reçus & Rapport Z      │           │  • Support & Réclamations   │   │
│   └─────────────┬─────────────┘           └──────────────┬──────────────┘   │
└─────────────────┼────────────────────────────────────────┼──────────────────┘
                  │ API REST / Webhooks                    │ Webhooks
                  ▼                                        ▼
┌─────────────────────────────────────────────────────────────────────────────┐
│                           COUCHE D'ORCHESTRATION                            │
│                                                                             │
│   ┌─────────────────────────────────────────────────────────────────────┐   │
│   │                          n8n Orchestrator                           │   │
│   │  • Routage des événements en temps réel (transactions, dettes, Z)   │   │
│   │  • Synchronisation bidirectionnelle OpaysFox ⇄ Odoo                 │   │
│   │  • Déclencheur des tâches et crons pour les agents Hermes IA        │   │
│   │  • Passerelle vers Chatwoot & WhatsApp Business API                 │   │
│   └───────┬───────────────────────────────┬──────────────────────┬──────┘   │
└───────────┼───────────────────────────────┼──────────────────────┼──────────┘
            │                               │                      │
            ▼                               ▼                      ▼
┌───────────────────────┐       ┌───────────────────────┐ ┌───────────────────┐
│       Odoo ERP        │       │   Hermes AI Agents    │ │     Chatwoot      │
│  (Gestion & Compta)   │       │   (Agents Autonomes)  │ │ (Support Client)  │
│                       │       │                       │ │                   │
│ • Grand livre compta  │       │ • Accountant Agent    │ │ • Live Chat Web   │
│ • Journaux de caisse  │       │ • CRM / Relance Agent │ │ • WhatsApp Inbox  │
│ • Factures & Tiers    │       │ • Risk / Fraud Agent  │ │ • Co-pilotage IA  │
│ • Rapprochement bank  │       │ • Concierge Assistant │ │ • Escalade Humain │
└───────────────────────┘       └───────────────────────┘ └───────────────────┘
```

---

## 2. Intégration Odoo ERP (Comptabilité & Gestion d'Entreprise)

Odoo sert de **système de gestion centralisée (Single Source of Truth comptable et légale)**.

### 2.1 Mapping des Entités OpaysFox ➔ Odoo

| Entité OpaysFox | Modèle Odoo | Rôle & Traitement dans Odoo |
|---|---|---|
| `wallets` (Caisses) | `account.journal` (Type Cash / Bank) | Chaque caisse physique ou compte Mobile Money (MTN, Airtel) devient un journal financier dédié avec sa devise propre. |
| `transactions` (Change / Opérations) | `account.move` & `account.move.line` | Génération automatique d'une pièce comptable en partie double (Débit Caisse Source / Crédit Caisse Dest / Compte de produit de change pour la marge). |
| `customers` (Clients) | `res.partner` | Fiche client unifiée avec historique des commandes, KYC, solde de créances et étiquette de fidélité. |
| `debts` / `loans` (Créances & Prêts) | `account.move` (Facture / Pièce diverse) | Comptabilisation des créances clients / dettes fournisseurs avec suivi d'échéance et lettrage lors du règlement. |
| `expenses` (Dépenses) | `hr.expense` ou `account.move` | Note de frais ou pièce de charge directe affectée à l'agence et au compte de charge correspondant. |
| `cash_sessions` (Rapport Z) | `pos.session` / `account.bank.statement` | Session de caisse avec solde initial théorique, encaissements/décaissements et constatation d'écarts de caisse. |

### 2.2 Protocole de Synchronisation
* **Mode Temps Réel via n8n** : Dès qu'une transaction passe au statut `completed`, n8n interroge l'API XML-RPC / JSON-RPC d'Odoo (`/jsonrpc` ou module REST Odoo) pour insérer l'écriture comptable correspondante.
* **Mode Batch / Clôture Journalière (Rapport Z)** : À la clôture de caisse du soir, un récapitulatif consolidé est validé et lettré dans Odoo.

---

## 3. Rôle du Moteur n8n (Orchestrateur Universel)

n8n relie tous les composants sans couplage fort et permet de créer des automatisations visuelles et résilientes.

### 3.1 Workflows Clés dans n8n

```
[OpaysFox Webhook] ──▶ [n8n Filter & Transform] ──┬──▶ [Odoo: Créer écriture comptable]
                                                  ├──▶ [Hermes: Contrôle anti-fraude]
                                                  └──▶ [Chatwoot: Notifier client WhatsApp]
```

1. **Workflow 1 : Synchronisation Comptable Temps Réel**
   * *Déclencheur* : Webhook OpaysFox `POST /api/webhooks/transactions` (Événement `transaction.completed`).
   * *Actions* :
     1. Formater les montants et devises.
     2. Appeler Odoo `account.move.create()` avec les lignes de débit/crédit et compte de gain de change.
     3. Mettre à jour l'identifiant Odoo (`odoo_move_id`) dans OpaysFox.

2. **Workflow 2 : Relance Automatique des Créances & Dettes**
   * *Déclencheur* : Cron n8n chaque matin à 08h30.
   * *Actions* :
     1. Récupérer les dettes `pending` échues depuis OpaysFox / Odoo.
     2. Solliciter l'agent Hermes CRM pour personnaliser le message de relance selon l'historique client.
     3. Envoyer le message via l'API Chatwoot / WhatsApp.

3. **Workflow 3 : Traitement des Commandes à Distance (Remote Orders)**
   * *Déclencheur* : Formulaire de commande client ou message WhatsApp reçu dans Chatwoot.
   * *Actions* :
     1. Analyser le message avec Hermes AI (extraction de la devise souhaitée, montant, mode de paiement).
     2. Créer une `remote_order` en statut `pending` dans OpaysFox.
     3. Notifier l'opérateur de caisse et générer le lien de confirmation de commande.

---

## 4. Agents IA Hermes (Intelligence Multi-Agentic)

Les agents Hermes s'exécutent en arrière-plan et interviennent comme des collaborateurs numériques spécialisés :

### 4.1 Répartition des Rôles

```mermaid
graph TD
    User([Message Client / Données Caisse]) --> Router[Hermes Semantic Router]
    Router -->|Questions & Devises| Concierge[Hermes Concierge Agent]
    Router -->|Contrôle & Compta| Accountant[Hermes Accountant Agent]
    Router -->|Anomalies & Seuils| Security[Hermes Security & Risk Agent]
    Router -->|Relances & Fidélité| CRM[Hermes CRM Agent]

    Concierge --> Chatwoot[Chatwoot / WhatsApp]
    Accountant --> Odoo[Odoo ERP]
    Security --> Alert[Alertes Telegram / SMS Manager]
    CRM --> Chatwoot
```

1. **`Accountant Agent` (Comptable IA)** :
   * Analyse les flux quotidiens, vérifie la cohérence des marges brutes de change, rapproche les relevés Mobile Money télécom (MTN/Airtel SMS) avec les écritures du journal de caisse.
2. **`Security & Risk Agent` (Contrôle & Vigilance)** :
   * Détecte les opérations anormales (montants inhabituels, fractionnement de transactions, écarts récurrents à la clôture de caisse) et alerte immédiatement la direction.
3. **`CRM & Retention Agent` (Fidélisation & Recouvrement)** :
   * Gère les modèles de message de relance personnalisés, propose des offres ciblées aux clients réguliers en fonction des devises échangées.
4. **`Concierge / Customer Care Agent` (Support WhatsApp & Web)** :
   * Connecté à Chatwoot, répond 24/7 aux demandes de cours de change, donne la localisation des agences et guide le client dans la passation de commande de devises.

---

## 5. Intégration Chatwoot (Support Client & Relation Omnicanale)

Chatwoot est la **plateforme unifiée d'échange avec les clients** de la solution SaaS et des agences de change :

### 5.1 Canaux Connectés
* **Live Chat Web** : Widget intégré directement dans l'application OpaysFox pour le support technique des opérateurs.
* **WhatsApp Business Cloud API** : Ligne officielle de l'agence pour communiquer avec les clients (envoi de reçus, confirmation de commande, relances).
* **Telegram / Email** : Canaux secondaires pour les alertes et notifications B2B.

### 5.2 Collaboration Humains + Agents IA Hermes
* **Réponse Hybride** : L'agent Hermes Concierge traite les demandes courantes (tarifs, horaires, simulations de change).
* **Bascule Humain Transparente (Hand-off)** : Si le client formule une réclamation, demande une négociation spéciale de taux ou si un litige est détecté, l'IA assigne instantanément la conversation à un opérateur humain avec un résumé contextuel.

---

## 6. Synthèse des Endpoints & Webhooks Clés

| Événement / Action | Source | Destination | Protocole / Endpoint |
|---|---|---|---|
| `transaction.completed` | OpaysFox PWA/API | n8n ➔ Odoo | Webhook HTTP POST `/api/webhooks/transactions` |
| `cash_session.closed` (Rapport Z) | OpaysFox PWA | n8n ➔ Odoo / Telegram | Webhook HTTP POST `/api/webhooks/cash-sessions` |
| `remote_order.created` | Formulaire Client | n8n ➔ Hermes ➔ Chatwoot | Webhook HTTP POST `/api/webhooks/remote-orders` |
| `message.received` | WhatsApp / Webchat | Chatwoot ➔ Hermes ➔ Chatwoot | Webhook Chatwoot `message_created` |
| `debt.settled` | OpaysFox PWA | n8n ➔ Odoo | Webhook HTTP POST `/api/webhooks/debts` |

---

*Document d'architecture de référence pour l'intégration OpaysFox × Odoo × n8n × Hermes IA × Chatwoot.*
