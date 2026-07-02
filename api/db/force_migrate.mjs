import { Pool } from 'pg';
import { readFileSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';
import { createHash } from 'crypto';

const __dirname = dirname(fileURLToPath(import.meta.url));
const pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl: false });

try {
  // Nettoyer l'ancienne entrée
  await pool.query("DELETE FROM _migrations WHERE filename = '003_invoices_notifications_audit.sql'");
  console.log('1. Entrée 003 supprimée');

  // Exécuter la migration
  const sql = readFileSync(resolve(__dirname, 'migrations/003_invoices_notifications_audit.sql'), 'utf-8');
  await pool.query(sql);
  console.log('2. Migration 003 exécutée');

  // Marquer comme appliquée
  const hash = createHash('sha256').update(sql).digest('hex');
  await pool.query(
    "INSERT INTO _migrations (filename, checksum) VALUES ($1, $2) ON CONFLICT (filename) DO UPDATE SET checksum = $2",
    ['003_invoices_notifications_audit.sql', hash]
  );
  console.log('3. Migration 003 marquée');

  // Vérification
  const { rows: tables } = await pool.query(
    "SELECT table_name FROM information_schema.tables WHERE table_schema='public' AND table_name IN ('invoices','invoice_items','notifications','audit_logs')"
  );
  console.log('4. Tables créées:', tables.map(r => r.table_name).join(', '));

} catch(e) { console.error('ERREUR:', e.message); }
await pool.end();
