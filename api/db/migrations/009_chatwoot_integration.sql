-- 009_chatwoot_integration.sql
-- Configuration et intégration du support omnicanal Chatwoot & Hand-off Hermes IA

CREATE TABLE IF NOT EXISTS agency_chatwoot_configs (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  agency_id UUID NOT NULL REFERENCES agencies(id) ON DELETE CASCADE,
  website_token TEXT NOT NULL,
  base_url TEXT DEFAULT 'https://app.chatwoot.com',
  api_access_token TEXT,
  inbox_id INTEGER,
  account_id INTEGER,
  is_active BOOLEAN DEFAULT true,
  auto_human_handoff BOOLEAN DEFAULT true,
  last_status TEXT,
  last_error TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  CONSTRAINT uq_agency_chatwoot UNIQUE(agency_id)
);

CREATE INDEX IF NOT EXISTS idx_chatwoot_agency ON agency_chatwoot_configs(agency_id);
