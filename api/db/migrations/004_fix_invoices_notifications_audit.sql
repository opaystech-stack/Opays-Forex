-- 004_fix_invoices_notifications_audit.sql
-- Corrige les colonnes manquantes sur les tables existantes
-- (les CREATE TABLE IF NOT EXISTS de 003 n'ont pas modifié les tables déjà créées)

-- ============================================================
-- Factures — ajouter les colonnes manquantes
-- ============================================================
DO $$ BEGIN
  ALTER TABLE invoices ADD COLUMN IF NOT EXISTS agency_id UUID;
  ALTER TABLE invoices ADD COLUMN IF NOT EXISTS customer_id UUID;
  ALTER TABLE invoices ADD COLUMN IF NOT EXISTS invoice_number VARCHAR(50);
  ALTER TABLE invoices ADD COLUMN IF NOT EXISTS amount NUMERIC(24,8);
  ALTER TABLE invoices ADD COLUMN IF NOT EXISTS currency_code VARCHAR(3) DEFAULT 'USD';
  ALTER TABLE invoices ADD COLUMN IF NOT EXISTS status VARCHAR(20) DEFAULT 'pending';
  ALTER TABLE invoices ADD COLUMN IF NOT EXISTS due_date TIMESTAMPTZ;
  ALTER TABLE invoices ADD COLUMN IF NOT EXISTS items JSONB DEFAULT '[]'::jsonb;
  ALTER TABLE invoices ADD COLUMN IF NOT EXISTS note TEXT;
  ALTER TABLE invoices ADD COLUMN IF NOT EXISTS created_by UUID;
  ALTER TABLE invoices ADD COLUMN IF NOT EXISTS paid_at TIMESTAMPTZ;
  ALTER TABLE invoices ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT NOW();
  ALTER TABLE invoices ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();
EXCEPTION WHEN OTHERS THEN NULL;
END $$;

-- ============================================================
-- Notifications — ajouter les colonnes manquantes
-- ============================================================
DO $$ BEGIN
  ALTER TABLE notifications ADD COLUMN IF NOT EXISTS agency_id UUID;
  ALTER TABLE notifications ADD COLUMN IF NOT EXISTS user_id UUID;
  ALTER TABLE notifications ADD COLUMN IF NOT EXISTS type VARCHAR(50) DEFAULT 'info';
  ALTER TABLE notifications ADD COLUMN IF NOT EXISTS channel VARCHAR(20) DEFAULT 'in_app';
  ALTER TABLE notifications ADD COLUMN IF NOT EXISTS title VARCHAR(255);
  ALTER TABLE notifications ADD COLUMN IF NOT EXISTS body TEXT;
  ALTER TABLE notifications ADD COLUMN IF NOT EXISTS read BOOLEAN DEFAULT false;
  ALTER TABLE notifications ADD COLUMN IF NOT EXISTS metadata JSONB DEFAULT '{}'::jsonb;
  ALTER TABLE notifications ADD COLUMN IF NOT EXISTS sent_at TIMESTAMPTZ;
  ALTER TABLE notifications ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT NOW();
EXCEPTION WHEN OTHERS THEN NULL;
END $$;

-- ============================================================
-- Audit logs — ajouter les colonnes manquantes
-- ============================================================
DO $$ BEGIN
  ALTER TABLE audit_logs ADD COLUMN IF NOT EXISTS agency_id UUID;
  ALTER TABLE audit_logs ADD COLUMN IF NOT EXISTS user_id UUID;
  ALTER TABLE audit_logs ADD COLUMN IF NOT EXISTS action VARCHAR(100);
  ALTER TABLE audit_logs ADD COLUMN IF NOT EXISTS entity_type VARCHAR(100);
  ALTER TABLE audit_logs ADD COLUMN IF NOT EXISTS entity_id UUID;
  ALTER TABLE audit_logs ADD COLUMN IF NOT EXISTS old_values JSONB;
  ALTER TABLE audit_logs ADD COLUMN IF NOT EXISTS new_values JSONB;
  ALTER TABLE audit_logs ADD COLUMN IF NOT EXISTS ip_address VARCHAR(45);
  ALTER TABLE audit_logs ADD COLUMN IF NOT EXISTS user_agent TEXT;
  ALTER TABLE audit_logs ADD COLUMN IF NOT EXISTS metadata JSONB DEFAULT '{}'::jsonb;
  ALTER TABLE audit_logs ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT NOW();
EXCEPTION WHEN OTHERS THEN NULL;
END $$;

-- ============================================================
-- Index (idempotents)
-- ============================================================
CREATE INDEX IF NOT EXISTS idx_invoices_agency ON invoices(agency_id);
CREATE INDEX IF NOT EXISTS idx_invoices_customer ON invoices(customer_id);
CREATE INDEX IF NOT EXISTS idx_invoices_status ON invoices(status);
CREATE INDEX IF NOT EXISTS idx_invoice_items_invoice ON invoice_items(invoice_id);
CREATE INDEX IF NOT EXISTS idx_notifications_agency ON notifications(agency_id);
CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id);
CREATE INDEX IF NOT EXISTS idx_notifications_read ON notifications(read);
CREATE INDEX IF NOT EXISTS idx_audit_logs_agency ON audit_logs(agency_id);
CREATE INDEX IF NOT EXISTS idx_audit_logs_action ON audit_logs(action);
CREATE INDEX IF NOT EXISTS idx_audit_logs_entity ON audit_logs(entity_type, entity_id);
CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON audit_logs(created_at DESC);
