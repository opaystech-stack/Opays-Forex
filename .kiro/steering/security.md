# OpaysBiz — Sécurité (toujours appliqué)

## Secrets
- AUCUN secret (clé API, token, credential, mot de passe) dans le code, les prompts, ou les commits.
- Utiliser des variables d'environnement + `.env` (jamais commité) ; fournir un `.env.example`.
- Si un fichier sensible doit être lu, ne jamais réafficher la valeur du secret.

## Authentification & autorisation
- JWT (access + refresh tokens), 2FA optionnel par SMS.
- Inscription/connexion par numéro de téléphone avec vérification OTP SMS.
- **RBAC à 7 rôles** : Super Admin, Propriétaire, Gestionnaire, Caissier, Magasinier,
  Comptable, Commercial. Un utilisateur peut avoir des rôles différents selon le magasin.
- Le Super Admin (équipe OpaysBiz) n'a PAS accès aux données financières sensibles des tenants.

## Chiffrement
- En transit : TLS 1.3 obligatoire.
- Au repos : AES-256 (BDD cloud + stockage objet).
- BDD locale mobile : Expo SQLite (Drizzle ORM) chiffrée via **SQLCipher**.
- Stockage sécurisé des tokens sur mobile : `expo-secure-store`.

## Pratiques obligatoires
- OWASP Top 10 systématique, en particulier A01 (Broken Access Control),
  A02 (Cryptographic Failures), A07 (Auth Failures).
- Requêtes paramétrées (jamais de concaténation SQL). Validation d'entrée stricte (class-validator).
- Webhooks (WhatsApp, Mobile Money) : vérification de signature, anti-rejeu, rate limiting,
  idempotence (protection contre les doubles paiements).
- Audit log immuable : qui, quoi, quand — pour toute action sensible.
- Isolation multi-tenant vérifiée par des tests (tentative d'accès cross-tenant = échec attendu).

## Endpoints réseau
Tout endpoint exposé doit avoir une authentification/contrôle d'accès. Signaler explicitement
toute création de service non authentifié, même si non demandé.

## IA & données
- Privacy-by-design : données vocales et documents ne quittent pas l'appareil sans consentement.
- Anonymisation des données d'entraînement.
- Protéger les LLM contre le prompt injection ; ne jamais exposer de données sensibles d'un
  tenant dans les réponses d'un autre.
- Conformité RGPD/OHADA sur les données personnelles et de conversation.

## Conformité commits IA
Tout code généré par IA passe la même CI/CD (tests, lint, sécurité). Revue humaine obligatoire
avant merge. Jamais de merge automatique sans relecture.
