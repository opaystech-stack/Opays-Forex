-- 005_payment_proofs_alignment.sql
-- Aligne la table payment_proofs avec le schéma SaaS B2B attendu

ALTER TABLE payment_proofs ADD COLUMN IF NOT EXISTS mode_paiement VARCHAR(50);
ALTER TABLE payment_proofs ADD COLUMN IF NOT EXISTS reference VARCHAR(100);
ALTER TABLE payment_proofs ADD COLUMN IF NOT EXISTS recu_path VARCHAR(255);
ALTER TABLE payment_proofs ADD COLUMN IF NOT EXISTS amount NUMERIC(24,8);
ALTER TABLE payment_proofs ADD COLUMN IF NOT EXISTS currency_code VARCHAR(3) DEFAULT 'USD';

-- Index de performance pour les requêtes de facturation
CREATE INDEX IF NOT EXISTS idx_payment_proofs_user_id ON payment_proofs(user_id);
CREATE INDEX IF NOT EXISTS idx_payment_proofs_statut ON payment_proofs(statut);
