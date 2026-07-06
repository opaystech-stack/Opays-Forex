#!/bin/sh
# Générer le .env à partir des variables d'environnement
cat > /app/api/.env << ENVEOF
DATABASE_URL=${DATABASE_URL}
JWT_SECRET=${JWT_SECRET}
COOKIE_SECRET=${COOKIE_SECRET}
CORS_ORIGIN=${CORS_ORIGIN}
NODE_ENV=${NODE_ENV}
GOOGLE_CLIENT_ID=${GOOGLE_CLIENT_ID}
GOOGLE_CLIENT_SECRET=${GOOGLE_CLIENT_SECRET}
KIMI_API_KEY=${KIMI_API_KEY}
NARA_API_KEY=${NARA_API_KEY}
GEMINI_API_KEY=${GEMINI_API_KEY}
OPENROUTER_API_KEY=${OPENROUTER_API_KEY}
OPENROUTER_BASE_URL=${OPENROUTER_BASE_URL}
OPENROUTER_MODEL=${OPENROUTER_MODEL}
ENVEOF
chmod 600 /app/api/.env

# Migrations
node /app/api/db/migrate.js 2>&1 || echo "Migration skipped, continuing..."

# Démarrer supervisord
exec supervisord -c /etc/supervisor.d/supervisord.conf -n
