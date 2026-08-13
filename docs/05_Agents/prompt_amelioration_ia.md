# Spécification et Prompt de Refonte — OpaysFox IA (Hermes + OIP + PX)

Ce document contient le prompt technique détaillé à copier-coller dans votre assistant de développement IA (comme Claude 3.5 Sonnet, Gemini 1.5 Pro ou Cursor) pour réaliser l'amélioration de la partie IA et du Dashboard PC.

---

## 📋 Le Prompt à copier-coller

```markdown
Tu es un développeur expert Fullstack (React, Fastify, PostgreSQL) et Architecte IA.
Nous travaillons sur le projet **OpaysFox** (ou Opays-Forex), un outil de suivi de Forex et de Mobile Money PWA pour les kiosques en Afrique de l'Est.

Le projet a été migré avec succès sous **Hermes** (une architecture d'agents IA planifiés par cron et une API Fastify hébergée sur Dokploy). Nous voulons maintenant passer à l'étape supérieure en améliorant la partie IA : la brancher avec **OIP (Open Intent Protocol)** et intégrer **PX (Arize Phoenix / Observabilité et Prompt Experience)** pour le monitoring des performances, tout en repensant le design PC du Dashboard.

Voici les consignes techniques strictes à respecter, tout en conservant l'idée générale et le modèle de données de l'application.

---

### 1. ⚙️ ARCHITECTURE ET TECH STACK ACTUELLE
- **Frontend** : Single Page Application React 19 + Vite + CSS personnalisé (WCAG AAA contrastes, variables CSS, Framer Motion) configurée en PWA (manifest, service worker `public/sw.js`).
- **Backend** : API Fastify 5 (Node.js) connectée à une base de données PostgreSQL (`DATABASE_URL`). Authentification par JWT sécurisé par cookie HTTP-Only.
- **Agents Hermes** : Script `scheduler.js` orchestrant 3 agents via `node-cron` : Comptable, CRM (WhatsApp), Sécurité (audit).
- **Copilote IA actuel** : Route `/api/agent/chat` (dans `api/routes/agent.js`) et widget React `CopilotWidget.jsx` qui traduit les demandes de l'utilisateur en actions DOM (navigation, clic, remplissage) de manière semi-déterminisiste.

---

### 2. 🤖 ÉVOLUTION IA : BRANCHEMENT OIP (Open Intent Protocol)
L'actuel Copilote IA convertit les phrases utilisateur en un JSON d'actions DOM. Nous voulons le standardiser avec le protocole **OIP** :
- **Fichier de Spécification `oip.json`** : Générer et exposer à la racine de l'API un fichier `oip.json` standard décrivant les intentions de l'application (ex: `navigate_to`, `create_customer`, `draft_transaction`, `check_balances`).
- **Parsing OIP Backend** : Mettre à jour `api/routes/agent.js` pour que le système de prompt comprenne et réponde en utilisant les schémas d'intentions d'OIP. L'IA doit être capable d'exécuter des enchaînements logiques en comparant l'intention utilisateur au fichier `oip.json`.
- **Exécution Frontend OIP** : Adapter `CopilotWidget.jsx` pour interpréter les payloads standardisés d'OIP et mapper les actions OIP aux éléments du DOM ou à des appels API directs.

---

### 3. 📊 MONITORING ET EVALUATION : INTEGRATION PX (Arize Phoenix / Prompt Experience)
Pour s'assurer de la pertinence des réponses du copilote et traquer les dérives des prompts :
- **Instrumentation de Tracing (`px`)** : Intégrer un tracing des appels LLM (Gemini / Kimi / Nara) en utilisant le SDK d'observabilité Phoenix (`arize-phoenix` ou équivalent léger sous Node.js comme OpenTelemetry).
- **Enregistrement des Spans/Traces** : Chaque requête `/api/agent/chat` doit générer une trace enregistrant : le prompt système, l'input utilisateur, le JSON d'actions retourné par le LLM, le coût estimé en tokens, et le statut d'exécution (succès/échec).
- **Persistance locale** : Si Phoenix est configuré en local, stocker les traces d'évaluation. Exposer ces métriques de tracing (ou alertes d'anomalies de prompts) dans le panneau de sécurité de l'admin.

---

### 4. 🎨 EXPÉRIENCE DESIGN : MOBILE-FIRST ET DASHBOARD PC PREMIUM
Le design doit être époustouflant, moderne et ultra-professionnel (type Fintech de pointe comme Behance "Shopall") :
- **Mobile-First Conservé** : La version mobile doit rester ultra-rapide, épurée et robuste pour les connexions lentes (Kampala), avec une barre de navigation inférieure fixe (`100dvh`), un accès rapide aux brouillons (drafts) et des boutons tactiles ergonomiques.
- **Dashboard PC Premium** :
  - **Grille responsive** : Une mise en page sur PC avec barre latérale (sidebar) collapsible et de grands espaces aérés.
  - **Composants Glassmorphism** : Utilisation de cartes semi-transparentes avec flou d'arrière-plan (`backdrop-filter: blur`), bordures lumineuses subtiles, et dégradés profonds pour les portefeuilles de devises.
  - **Graphiques interactifs** : Améliorer les SVG charts actuels (`RevenueChart`, `BarChart` dans `Dashboard.jsx`) pour les rendre plus interactifs et dynamiques (animations de tracé au survol, infobulles/tooltips fluides).
  - **Micro-animations** : transitions Framer Motion soignées pour l'apparition des listes de transactions, les ouvertures de modales et la validation des brouillons.
  - **Respect des normes d'accessibilité** : Garder un rapport de contraste WCAG ≥ 4.5:1 sur toutes les couleurs et états actifs.

---

### 5. 🛠️ SÉCURITÉ ET INTÉGRITÉ
- Conserver le flux de validation des brouillons : les transactions issues de l'OCR ou de WhatsApp restent en statut `draft` et ne modifient les soldes de caisse réels que lors de la validation manuelle sur le dashboard.
- Maintenir l'authentification sécurisée Fastify (cookies httpOnly, rate-limiting strict sur l'authentification et l'agent).

Exécute ces modifications de manière incrémentale, en validant le build (`npm run build`) et les tests unitaires (`npm test`) après chaque étape importante.
```
