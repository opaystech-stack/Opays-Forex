# Phase 9 — Tunnels de commande WhatsApp & Agent IA Convertisseur

## Objectif
Faire de WhatsApp un **canal de vente** : un client envoie une commande en langage naturel,
l'IA l'**analyse** et la **rapproche du catalogue** du commerçant, crée un **brouillon de commande**
(panier) que le commerçant **confirme en un clic** → conversion en vente. Un **Agent
Convertisseur** relance les brouillons en attente (paniers abandonnés) pour augmenter le taux de
conversion.

### Critères de succès (DoD)
- `npm run build` passe ; tests verts.
- **Parsing/rapprochement** (logique pure, testée) : extraire les items (quantité + libellé) d'un
  message FR multi-articles et les rapprocher des produits du catalogue.
- **Tunnel** : message entrant → brouillon rapproché (items résolus + total) → confirmation →
  **vente créée** (stock décrémenté via le moteur existant) ; annulation possible.
- **Agent Convertisseur** : relance des brouillons `DRAFT` en attente via WhatsApp ; rapport de
  conversion. Activable/désactivable comme les autres agents.
- Cloisonnement multi-tenant des brouillons et commandes.

## 1. Modèle
- **WhatsAppOrder** : `id`, `tenantId`, `customerPhone`, `rawMessage`, `items` (JSON :
  `{ productId?, productName, quantity, unitPriceMinor, matched }[]`), `currency`, `totalMinor`,
  `status` (`DRAFT`/`CONFIRMED`/`CANCELLED`), `saleId?`, timestamps.

## 2. Parsing & rapprochement (pur, testé) — `whatsapp/domain/order-parser.ts`
- `parseOrderItems(message)` : segmente sur « et », « , », « + » ; pour chaque segment extrait la
  **quantité** (chiffre ou mot FR : un…dix) et le **libellé produit**.
  Ex. « 2 robes rouges et une perle bleue » → `[{qty:2, query:"robes rouges"}, {qty:1, query:"perle bleue"}]`.
- `matchItems(parsed, products)` : rapproche chaque libellé d'un produit du catalogue
  (correspondance insensible à la casse sur les mots du libellé) ; renvoie items résolus
  (`productId`, `unitPriceMinor`, `matched:true`) et non résolus (`matched:false`).

## 3. Tunnel de commande (endpoints protégés, tenant-aware)
- `POST /whatsapp/inbound` `{ customerPhone, message }` : simule la réception d'un message
  WhatsApp (en prod : webhook Business API signé). Parse + rapproche → crée un brouillon `DRAFT`,
  notifie le commerçant (outbox WhatsApp Phase 5), renvoie le brouillon.
- `GET /whatsapp/orders?status=` : liste des brouillons/commandes du tenant.
- `GET /whatsapp/orders/:id` : détail.
- `POST /whatsapp/orders/:id/confirm` : convertit un `DRAFT` (dont tous les items sont résolus)
  en **vente** (via `SalesService`, décrément de stock) ; statut `CONFIRMED`, `saleId` lié.
- `POST /whatsapp/orders/:id/cancel` : statut `CANCELLED`.

## 4. Agent Convertisseur
- Nouvel agent `whatsapp-converter` dans le registre (Phase 8) :
  - `run` : relance les brouillons `DRAFT` en attente (message WhatsApp de relance via le moteur
    de notifications) ; renvoie `{ pending, remindersSent }`.
  - Activable/désactivable par tenant comme les autres agents.

## 5. Sécurité
JWT requis ; `tenantId` du token = commerçant destinataire. En production, l'endpoint inbound
deviendra un webhook signé (vérification de signature Meta) mappant le numéro au tenant.
Brouillons et commandes strictement cloisonnés par tenant.

## 6. Hors périmètre (différé)
Réception réelle via Business API (webhook signé), paiement intégré WhatsApp, dialogue
multi-tours (clarification), catalogue WhatsApp interactif — ultérieur.
