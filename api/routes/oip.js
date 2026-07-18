// Route d'exposition du manifest OIP à la racine de l'API (GET /oip).
// Public (aucune auth) : permet à tout client/outil conforme OIP de découvrir
// les intentions et le vocabulaire d'actions de l'application.
import { buildManifest } from '../lib/oip/registry.js';

export default async function oipRoutes(app) {
  const manifest = buildManifest({
    baseUrl: process.env.API_BASE_URL || 'https://fox.opays.io/api',
  });

  app.get(
    '/oip',
    {
      config: { rateLimit: { max: 60, timeWindow: '1 minute' } },
    },
    async () => manifest
  );
}
