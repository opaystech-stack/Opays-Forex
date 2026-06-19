# Déploiement OpaysBiz sur serveur KVM (KVM2)

Guide pas à pas pour déployer l'ensemble des services OpaysBiz (PostgreSQL, Redis, backend
NestJS, web Next.js, service IA FastAPI) sur un serveur KVM mono-hôte, via Docker Compose.

> Cible : pilote 3 mois. Pour une montée en charge (haute dispo, autoscaling), voir la section
> « Vers Kubernetes » à la fin et `README.md` (section « Vers la production »).

---

## 1. Pré-requis sur le serveur KVM

- OS Linux 64 bits (Ubuntu Server 22.04 LTS recommandé).
- Accès SSH avec un utilisateur `sudo`.
- Nom de domaine pointant vers l'IP du serveur (ex. `app.opays.io`, `api.opays.io`) — optionnel
  mais recommandé pour le TLS.
- Ports ouverts : 80/443 (reverse proxy), et 22 (SSH). Les ports applicatifs (3000/3100/5432)
  ne doivent PAS être exposés publiquement en production (passer par le reverse proxy).

### Installer Docker + Compose
```bash
curl -fsSL https://get.docker.com | sh
sudo usermod -aG docker $USER   # se reconnecter ensuite
docker --version
docker compose version
```

---

## 2. Récupérer le code

```bash
git clone <URL_DU_DEPOT> opaysbiz
cd opaysbiz
```

---

## 3. Configurer les variables d'environnement

Copier le modèle et renseigner les secrets :
```bash
cp .env.example .env
nano .env
```
Variables **indispensables** pour le déploiement Docker (lues par `docker-compose.yml`) :

| Variable | Rôle |
|----------|------|
| `DB_USERNAME`, `DB_PASSWORD`, `DB_DATABASE` | Identifiants PostgreSQL (conteneur) |
| `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET` | Secrets JWT (valeurs longues et aléatoires) |
| `SUPER_ADMIN_PHONE`, `SUPER_ADMIN_PASSWORD`, `SUPER_ADMIN_NAME` | Compte Super Admin (seed) |
| `PUBLIC_API_URL` | URL **publique** de l'API, injectée au build du web (ex. `https://api.opays.io`) |
| `CORS_ORIGIN` | Origine autorisée du frontend (ex. `https://app.opays.io`) |
| `DB_SYNCHRONIZE` | `true` au tout premier démarrage (crée le schéma), puis `false` + migrations |

> Générer un secret : `openssl rand -hex 32`.

---

## 4. Construire et démarrer

```bash
docker compose up -d --build
```
Cela démarre 5 services :
- `postgres` (5432, interne) — base de production, volume persistant `pgdata`.
- `redis` (interne) — cache / files (sessions, sync, tâches async).
- `backend` (3000) — API NestJS, connectée à PostgreSQL (`DB_TYPE=postgres`).
- `web` (3100) — interface Next.js, appelant l'API via `PUBLIC_API_URL`.
- `ai` (8000, interne) — microservice IA FastAPI (providers **mock** par défaut).

Vérifier l'état :
```bash
docker compose ps
docker compose logs -f backend
curl http://localhost:3000/health        # {"status":"ok",...}
```

---

## 5. Initialiser les données (seed)

Crée le tenant plateforme et le **compte Super Admin** (idempotent) et affiche le catalogue de
plans (Free/Pro/Enterprise) :
```bash
docker compose exec backend npm run seed:prod
```
> Les plans d'abonnement sont définis dans le code (`subscriptions/domain/plan.ts`) ; aucune
> insertion n'est nécessaire pour les activer.

Se connecter ensuite avec `SUPER_ADMIN_PHONE` / `SUPER_ADMIN_PASSWORD` pour accéder à l'espace
plateforme (`/platform` côté web).

---

## 6. Reverse proxy & TLS (recommandé)

Placer un reverse proxy (Nginx, Caddy ou Traefik) devant les conteneurs pour :
- terminer le **TLS 1.3** (Let's Encrypt),
- router `app.opays.io` → `web:3000` (port hôte 3100) et `api.opays.io` → `backend:3000`,
- ne plus exposer directement les ports applicatifs.

Exemple Caddy (`/etc/caddy/Caddyfile`) :
```
api.opays.io {
    reverse_proxy localhost:3000
}
app.opays.io {
    reverse_proxy localhost:3100
}
```
Mettre alors `PUBLIC_API_URL=https://api.opays.io` et `CORS_ORIGIN=https://app.opays.io`, puis
reconstruire le web : `docker compose up -d --build web`.

---

## 7. Exploitation

```bash
# Logs
docker compose logs -f backend web ai

# Mise à jour (nouvelle version du code)
git pull
docker compose up -d --build

# Sauvegarde PostgreSQL
docker compose exec postgres pg_dump -U "$DB_USERNAME" "$DB_DATABASE" > backup_$(date +%F).sql

# Restauration
cat backup.sql | docker compose exec -T postgres psql -U "$DB_USERNAME" -d "$DB_DATABASE"

# Arrêt
docker compose down            # garde les volumes (données)
docker compose down -v         # SUPPRIME les volumes (DANGER : perte de données)
```

### Migrations de schéma
Pour le pilote, `DB_SYNCHRONIZE=true` crée le schéma automatiquement au premier démarrage.
**Dès la mise en production réelle**, passer à `DB_SYNCHRONIZE=false` et gérer le schéma par
des migrations TypeORM versionnées (éviter toute perte de données).

---

## 8. Activer le vrai OCR / Whisper (optionnel)

Par défaut le service IA tourne en **mock** (léger). Pour le vrai OCR/STT :
1. Dans `services/ai/Dockerfile`, installer `requirements.txt` (au lieu de `requirements-docker.txt`).
2. Définir `AI_OCR_PROVIDER=real` et `AI_STT_PROVIDER=real` (dans `.env`).
3. Monter les modèles via un volume ou un stockage objet (images volumineuses, GPU conseillé).
4. `docker compose up -d --build ai`.

---

## 9. Sécurité (rappel)

- Ne jamais committer `.env` ; secrets longs et uniques ; rotation régulière.
- N'exposer publiquement que le reverse proxy (443) ; garder PostgreSQL/Redis sur le réseau interne.
- Sauvegardes PostgreSQL automatiques + test de restauration.
- Le **Super Admin** n'a pas accès aux données financières des tenants (garanti côté backend).
- TLS 1.3 obligatoire en transit ; chiffrement au repos (volume chiffré conseillé).

---

## 10. Vers Kubernetes (montée en charge)

Pour la production à plus grande échelle (cf. `README.md`) : images poussées sur un registre,
manifests/Helm (Deployments, Services, Ingress TLS, secrets gérés), PostgreSQL managé (ex. AWS
RDS `af-south-1`), Redis managé, MinIO/S3 pour le stockage objet, observabilité Grafana +
Prometheus, CI/CD avec tests + scan de sécurité et revue humaine obligatoire.
