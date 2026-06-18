# Phase 5 — Intégration WhatsApp & notifications

## Objectif
Faire de WhatsApp un canal de gestion : **notifications automatiques** (vente, stock faible,
paiement reçu), **résumé journalier** pour le patron, et **relances de crédit** progressives et
automatiques. Le tout derrière une abstraction `WhatsAppProvider` permettant de démarrer en
proto (journalisation / OpenWA) puis de basculer vers la **WhatsApp Business API** sans toucher
au métier.

### Critères de succès (Definition of Done)
- `npm run build` passe ; tests verts. En particulier :
  - L'**envoi** d'un message passe par le provider et est tracé dans l'**outbox** (statut `SENT`).
  - Une **vente** déclenche une notification au propriétaire (testé de bout en bout).
  - Le **stock faible** (sous le seuil) déclenche une alerte.
  - Les **relances de crédit** ne ciblent que les crédits en retard, avec une **tonalité
    progressive** (poli → ferme) selon l'ancienneté.
  - Le **résumé journalier** agrège les ventes du jour par magasin.
  - Cloisonnement multi-tenant des notifications.

## 1. Abstraction WhatsAppProvider
- Interface `WhatsAppProvider.send(message): Promise<{ providerId?: string }>`.
- Sélection par `WHATSAPP_PROVIDER` (`log` | `openwa` | `business_api`) :
  - `log` (défaut MVP/proto) : `LogWhatsAppProvider` — n'émet pas réellement, journalise.
    Permet de développer et tester sans dépendance externe.
  - `openwa` : proto via lib non officielle (dev uniquement — risque de bannissement).
  - `business_api` : **WhatsApp Business API** (Meta, via 360dialog/Twilio) — cible production.
- Tout message envoyé est tracé dans une **outbox** (`whatsapp_messages`) : `to`, `kind`,
  `body`, `status` (`SENT`/`FAILED`), `relatedId?`, horodatage. Idempotence/retry pourront
  s'appuyer sur cette table.

## 2. Modèles de messages (français, tonalité terrain)
Fonctions pures (`templates.ts`), testables :
- **Vente réalisée** : « Vous avez vendu pour {total} à {client}. Stock restant : {n}. »
- **Stock faible** : « Alerte : {produit} bientôt épuisé ({restant} restant). Seuil : {seuil}. »
- **Paiement reçu** : « Paiement de {montant} reçu de {client}. Solde restant : {solde}. »
- **Relance de crédit** (tonalité progressive) :
  - poli (≤ 7 j de retard), ferme (> 7 j) — montant, échéance dépassée, invitation à régler.
- **Résumé journalier** : ventes totales du jour par magasin + produit le plus vendu.

## 3. Déclenchement des notifications
- **Événementiel** (découplé via `@nestjs/event-emitter`) :
  - `sale.created` → notification de vente au propriétaire ; pour chaque produit vendu sous son
    seuil → alerte stock faible. (Le listener n'échoue jamais la vente : erreurs isolées.)
- **Déclencheurs périodiques** (manuels au MVP, branchables sur un cron ensuite) :
  - `POST /notifications/run-credit-reminders` : relance tous les crédits en retard du tenant.
  - `POST /notifications/run-daily-summary` : envoie le résumé du jour au propriétaire.
- **Inspection** : `GET /notifications/messages` liste l'outbox du tenant.

## 4. Destinataires
- Propriétaire : utilisateur `PROPRIETAIRE` du tenant (numéro de téléphone du compte).
- Client : `phone` de la fiche client (relances, paiements).

## 5. Sécurité & cloisonnement
- Toutes les routes protégées par JWT ; le `tenantId` provient du token.
- Les notifications, l'outbox et les destinataires sont strictement cloisonnés par tenant.
- (Conformité Meta — templates approuvés, opt-in client — à finaliser côté provider
  `business_api` ; hors périmètre du moteur testé ici.)

## 6. Stack ajoutée
`@nestjs/event-emitter`. Aucune dépendance externe réseau au MVP (provider `log`).

## 7. Hors périmètre (différé)
Envoi réel via Business API (clé/onboarding Meta), réception de commandes clients via WhatsApp
(NLU), catalogue WhatsApp, planificateur cron managé — phases ultérieures.
