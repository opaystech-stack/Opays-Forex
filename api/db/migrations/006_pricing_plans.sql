-- 006_pricing_plans.sql
-- Crée la table de configuration des tarifs SaaS B2B

CREATE TABLE IF NOT EXISTS pricing_plans (
  id VARCHAR(50) PRIMARY KEY,
  name VARCHAR(100) NOT NULL,
  price_monthly NUMERIC(24,8) NOT NULL CHECK (price_monthly >= 0),
  price_yearly NUMERIC(24,8) NOT NULL CHECK (price_yearly >= 0),
  promo_price_monthly NUMERIC(24,8) CHECK (promo_price_monthly >= 0),
  promo_price_yearly NUMERIC(24,8) CHECK (promo_price_yearly >= 0),
  features JSONB DEFAULT '[]'::jsonb,
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Insère les forfaits par défaut s'ils n'existent pas
INSERT INTO pricing_plans (id, name, price_monthly, price_yearly, features)
VALUES 
  ('pro', 'Professionnel', 19.00, 190.00, '["Jusqu''à 10 employés", "Tous les modules premium inclus", "Support prioritaire"]'::jsonb),
  ('enterprise', 'Entreprise', 49.00, 490.00, '["Employés illimités", "Multi-agences connecté", "Support dédié 24/7 + SLA"]'::jsonb)
ON CONFLICT (id) DO NOTHING;
