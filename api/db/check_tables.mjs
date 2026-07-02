import { Pool } from 'pg';
const pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl: false });
try {
  // Nettoyer l'ancienne entrée si elle existe
  await pool.query("DELETE FROM _migrations WHERE filename = '003_invoices_notifications_audit.sql'");
  console.log('Nettoyage OK');
  // Vérifier les tables
  const { rows: tables } = await pool.query("SELECT table_name FROM information_schema.tables WHERE table_schema='public' AND table_name IN ('invoices','notifications','audit_logs')");
  console.log('Tables:', tables.map(r => r.table_name).join(', ') || 'aucune');
  // Vérifier les colonnes de invoices
  const { rows: cols } = await pool.query("SELECT column_name FROM information_schema.columns WHERE table_name='invoices' ORDER BY ordinal_position");
  console.log('Colonnes invoices:', cols.map(r => r.column_name).join(', '));
} catch(e) { console.error(e.message); }
await pool.end();
