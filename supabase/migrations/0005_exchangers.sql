-- Recherche de changeurs (Forex / Mobile Money) par rayon géographique.
-- Compatible avec PostgreSQL standard (sans extension PostGIS) : le filtrage
-- par rayon est effectué en SQL via la formule haversine, ou côté applicatif
-- avec api/lib/geo.js pour les jeux de données déjà chargés.
CREATE TABLE IF NOT EXISTS exchangers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  agency_id UUID NOT NULL REFERENCES agencies(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  currency_pair TEXT,                 -- ex: 'USD-EUR', 'UGX-USD'
  address TEXT,
  lat DOUBLE PRECISION NOT NULL,
  lng DOUBLE PRECISION NOT NULL,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  phone TEXT,
  rating NUMERIC(2,1) DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS exchangers_agency_idx ON exchangers(agency_id);
CREATE INDEX IF NOT EXISTS exchangers_active_idx ON exchangers(active);

-- Requête de recherche par rayon (km) utilisant la formule haversine.
-- À exécuter depuis la route avec les paramètres : $1=lat, $2=lng, $3=rayon_km, $4=agency_id
-- 6371 = rayon terrestre moyen (km).
-- CREATE OR REPLACE FUNCTION ... non requis ; la requête est inline dans la route.
