-- 008_odoo_integration.sql
-- Configuration et traçabilité de la synchronisation comptable Odoo ERP

CREATE TABLE IF NOT EXISTS agency_odoo_configs (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  agency_id UUID NOT NULL REFERENCES agencies(id) ON DELETE CASCADE,
  odoo_url TEXT NOT NULL,
  odoo_db TEXT NOT NULL,
  username TEXT NOT NULL,
  api_key TEXT NOT NULL,
  is_active BOOLEAN DEFAULT false,
  auto_post_moves BOOLEAN DEFAULT false,
  default_gain_loss_account_code TEXT DEFAULT '756000',
  default_partner_account_code TEXT DEFAULT '411100',
  last_sync_at TIMESTAMPTZ,
  last_status TEXT,
  last_error TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  CONSTRAINT uq_agency_odoo UNIQUE(agency_id)
);

-- Liaison des portefeuilles / caisses OpaysFox aux journaux de trésorerie Odoo (account.journal)
ALTER TABLE wallets ADD COLUMN IF NOT EXISTS odoo_journal_id INTEGER;
ALTER TABLE wallets ADD COLUMN IF NOT EXISTS odoo_account_id INTEGER;

-- Traçabilité des écritures comptables générées dans Odoo (account.move)
ALTER TABLE transactions ADD COLUMN IF NOT EXISTS odoo_move_id INTEGER;
ALTER TABLE transactions ADD COLUMN IF NOT EXISTS odoo_synced_at TIMESTAMPTZ;
