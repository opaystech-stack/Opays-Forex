# OpaysBiz — Frontend web Next.js
# Contexte de build attendu : RACINE du monorepo (workspaces npm).
#   docker build -f apps/web/Dockerfile --build-arg NEXT_PUBLIC_API_URL=https://api.opays.io -t opaysbiz-web .
#
# NOTE : NEXT_PUBLIC_API_URL est injecte au BUILD (variables NEXT_PUBLIC_* inlinees cote client).
#        Indiquer l'URL PUBLIQUE de l'API (joignable par le navigateur), pas le nom de service Docker.

# --- Etape 1 : build ---
FROM node:20-alpine AS build
WORKDIR /app

COPY package.json package-lock.json ./
COPY apps/web/package.json apps/web/
COPY apps/backend/package.json apps/backend/
COPY packages/design-system/package.json packages/design-system/
COPY packages/shared-types/package.json packages/shared-types/
RUN npm ci

COPY apps/web apps/web
COPY packages packages

ARG NEXT_PUBLIC_API_URL=http://localhost:3000
ENV NEXT_PUBLIC_API_URL=${NEXT_PUBLIC_API_URL}
RUN npm run build -w @opaysbiz/web \
  && npm prune --omit=dev

# --- Etape 2 : runtime ---
FROM node:20-alpine AS runtime
ENV NODE_ENV=production
WORKDIR /app

COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/apps/web/.next ./apps/web/.next
COPY --from=build /app/apps/web/package.json ./apps/web/package.json
COPY --from=build /app/apps/web/next.config.mjs ./apps/web/next.config.mjs

WORKDIR /app/apps/web
EXPOSE 3000
CMD ["npx", "next", "start", "-p", "3000"]
