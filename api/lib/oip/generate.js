// Génère api/oip.json à partir de la source de vérité unique (registry.js).
// À exécuter après toute modification du registre : `node api/lib/oip/generate.js`
import { writeFileSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import { buildManifest, INTENTS } from './registry.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const manifest = buildManifest({
  baseUrl: process.env.API_BASE_URL || 'https://fox.opays.io/api',
});
const out = join(__dirname, '..', '..', 'oip.json');
writeFileSync(out, JSON.stringify(manifest, null, 2) + '\n', 'utf8');
console.log(`[oip] manifest écrit: ${out} (${INTENTS.length} intentions)`);
