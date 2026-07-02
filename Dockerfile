# Stage 1: Build frontend
FROM node:22-alpine AS frontend-builder
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .

# Coordonnées de paiement (Mobile Money RDC) — injectées au build
ARG VITE_PAY_MOMO
ARG VITE_PAY_BTC_ADDRESS
ARG VITE_PAY_LIGHTNING
ARG VITE_PAY_USDT_ADDRESS
ARG VITE_PAY_USDT_NETWORK
ENV VITE_PAY_MOMO=${VITE_PAY_MOMO:-'[{"label":"Orange Money RDC","number":"+243812345678","currency":"CDF"},{"label":"Airtel Money RDC","number":"+243901234567","currency":"USD"},{"label":"M-Pesa RDC","number":"+243991234567","currency":"CDF"}]'} \
    VITE_PAY_BTC_ADDRESS=$VITE_PAY_BTC_ADDRESS \
    VITE_PAY_LIGHTNING=$VITE_PAY_LIGHTNING \
    VITE_PAY_USDT_ADDRESS=$VITE_PAY_USDT_ADDRESS \
    VITE_PAY_USDT_NETWORK=$VITE_PAY_USDT_NETWORK

RUN npm run build

# Stage 2: Build backend
FROM node:22-alpine AS backend-builder
WORKDIR /app
COPY api/package.json api/package-lock.json ./
RUN npm install --omit=dev
COPY api/ api/
COPY src/ src/

# Stage 3: Runtime (Nginx + Node API via supervisord)
FROM nginx:stable-alpine

# Install Node.js and supervisor in Alpine
RUN apk add --no-cache nodejs npm supervisor curl \
  && rm -f /etc/nginx/conf.d/default.conf \
  && rm -f /docker-entrypoint.d/10-listen-on-ipv6-by-default.sh \
  && mkdir -p /var/log/nginx /tmp /usr/share/nginx/html /var/cache/nginx/client_temp /var/log/supervisor /app/api \
  && sed -i 's|^pid.*|pid /tmp/nginx.pid;|' /etc/nginx/nginx.conf \
  && sed -i '/^user /d' /etc/nginx/nginx.conf \
  && addgroup -S node && adduser -S node -G node \
  && chown -R node:node /var/log/nginx /tmp /usr/share/nginx/html /var/cache/nginx /var/log/supervisor /app

# Copy frontend, backend, nginx config
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=frontend-builder /app/dist /usr/share/nginx/html
COPY --from=backend-builder /app/api /app/api
COPY --from=backend-builder /app/src /app/src
COPY --from=backend-builder /app/node_modules /app/api/node_modules

# Supervisor config
RUN mkdir -p /etc/supervisor.d
COPY supervisord.conf /etc/supervisor.d/supervisord.conf

# Healthcheck: vérifie Nginx (port 80) et l'API (port 3001)
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -qO- http://127.0.0.1:80/ >/dev/null 2>&1 && wget -qO- http://127.0.0.1:3001/api/health >/dev/null 2>&1 || exit 1

EXPOSE 80

WORKDIR /app/api
CMD sh -c "node db/migrate.js 2>&1 || echo 'Migration skipped, continuing...' && exec supervisord -c /etc/supervisor.d/supervisord.conf -n"
