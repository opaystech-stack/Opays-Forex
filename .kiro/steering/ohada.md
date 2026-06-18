---
inclusion: fileMatch
fileMatchPattern: ['**/finance/**', '**/invoice*/**', '**/accounting/**', '**/*ohada*']
---

# OpaysBiz — Conformité OHADA & finance

Ce steering s'active sur le code financier/comptable et facturation.

## Devises
- **USD** = devise principale, **CDF** (franc congolais) = devise locale.
- Conversion automatique avec taux configurable et historisé.
- Toujours stocker le montant ET la devise ; jamais de montant sans devise.

## Facturation
- Numérotation séquentielle conforme, **par tenant** (et par magasin si requis), sans trou.
- Facture émise = inaltérable (toute correction passe par avoir/retour, pas par modification).
- Génération PDF, partage WhatsApp/email, impression thermique.

## Comptabilité OHADA
- Structure des données comptables conforme au référentiel **OHADA** (exploitable par un
  expert-comptable). Prévoir l'export comptable.
- Distinguer clairement **trésorerie** (argent en caisse) et **bénéfice** (ventes − coûts − dépenses).
- Marge calculée par produit ; valorisation stock **FIFO** et **CMUP**.

## Paiements
- Modes : espèces, Mobile Money (M-Pesa, Airtel Money, Orange Money), virement, mixte.
- Suivi natif des transactions Mobile Money avec référence.
- Paiements partiels (acompte, échelonné, solde), crédits clients avec échéancier.
- Idempotence stricte sur l'enregistrement des paiements (anti double-paiement).

## Rigueur de calcul
- Montants monétaires : éviter les flottants binaires pour les calculs critiques
  (utiliser entiers en plus petite unité ou décimal exact). Gérer arrondis explicitement.
- Tests exhaustifs sur totaux, remises (%, fixe, par ligne/global), taxes, arrondis,
  multi-devises, articles gratuits, remises 100%.
