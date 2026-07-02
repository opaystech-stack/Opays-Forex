const { Pool } = require('pg');
const pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl: false });
(async () => {
  const { rows: tables } = await pool.query("SELECT table_name FROM information_schema.tables WHERE table_schema='public' AND table_name IN ('invoices','notifications','audit_logs')");
  console.log('Tables existantes:', tables.map(r => r.table_name).join(', ') || 'aucune');
  const { rows: migs } = await pool.query('SELECT filename FROM _migrations ORDER BY id');
  console.log('Migrations appliquees:', migs.map(r => r.filename).join(', ') || 'aucune');
  await pool.query("DELETE FROM _migrations WHERE filename = '003_invoices_notifications_audit.sql'");
  console.log('Nettoyage OK');
  process.exit(0);
})().catch(e => { console.error(e.message); process.exit(1); });
