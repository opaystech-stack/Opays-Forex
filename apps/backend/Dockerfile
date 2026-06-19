# OpaysBiz — Backend NestJS
# Contexte de build attendu : RACINE du monorepo (workspaces npm).
#   docker build -f apps/backend/Dockerfile -t opaysbiz-backend .

# --- Etape 1 : build ---
FROM node:20-alpine AS build
WORKDIR /app

# Manifests (cache des dependances). Les workspaces sont resolus a la racine.
COPY package.json package-lock.json ./
COPY apps/backend/package.json apps/backend/
COPY apps/web/package.json apps/web/
COPY packages/design-system/package.json packages/design-system/
COPY packages/shared-types/package.json packages/shared-types/
RUN npm ci

# Sources puis compilation TypeScript -> dist/.
COPY apps/backend apps/backend
COPY packages packages
RUN npm run build -w @opaysbiz/backend \
  && npm prune --omit=dev

# --- Etape 2 : runtime ---
FROM node:20-alpine AS runtime
ENV NODE_ENV=production
WORKDIR /app

# Dependances de production (hoistees a la racine) + artefacts compiles.
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/apps/backend/dist ./apps/backend/dist
COPY --from=build /app/apps/backend/package.json ./apps/backend/package.json

WORKDIR /app/apps/backend
EXPOSE 3000
# La resolution des modules remonte vers /app/node_modules.
CMD ["node", "dist/main.js"]
