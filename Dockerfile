# Stage 1: Build frontend
FROM node:22-alpine AS frontend-builder
ARG VITE_GOOGLE_CLIENT_ID
WORKDIR /app
ENV VITE_GOOGLE_CLIENT_ID=
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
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

RUN apk add --no-cache nodejs npm supervisor curl wget
RUN rm -f /etc/nginx/conf.d/default.conf
RUN rm -f /docker-entrypoint.d/10-listen-on-ipv6-by-default.sh
RUN mkdir -p /var/log/nginx /tmp /usr/share/nginx/html /var/cache/nginx/client_temp /var/log/supervisor /app/api
RUN sed -i 's|^pid.*|pid /tmp/nginx.pid;|' /etc/nginx/nginx.conf
RUN sed -i '/^user /d' /etc/nginx/nginx.conf

# Copy frontend, backend, nginx config
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=frontend-builder /app/dist /usr/share/nginx/html
COPY --from=backend-builder /app/api /app/api
COPY --from=backend-builder /app/src /app/src
COPY --from=backend-builder /app/node_modules /app/api/node_modules

# Supervisor config
RUN mkdir -p /etc/supervisor.d
COPY supervisord.conf /etc/supervisor.d/supervisord.conf

# Script de demarrage
COPY start.sh /start.sh
RUN chmod +x /start.sh


EXPOSE 80
WORKDIR /app/api
CMD ["sh", "/start.sh"]
