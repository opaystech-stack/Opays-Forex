-- ============================================================
-- 004_rls_policies.sql — Row-Level Security pour OpaysFox
-- Active RLS sur toutes les tables critiques et crée les
-- politiques d'accès par agence (isolation multi-tenant).
-- ============================================================

-- ============================================================
-- 1. Fonction helper : récupère l'agence courante depuis le
--    contexte de session (défini par l'API Fastify après auth)
-- ============================================================
CREATE OR REPLACE FUNCTION get_current_agency_id()
RETURNS UUID
LANGUAGE SQL
STABLE
AS $$
  SELECT NULLIF(current_setting('app.current_agency_id', true), '')::UUID;
$$;

-- ============================================================
-- 2. Fonction helper : vérifie si l'utilisateur est superadmin
-- ============================================================
CREATE OR REPLACE FUNCTION is_superadmin()
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
AS $$
  SELECT COALESCE(current_setting('app.is_superadmin', true) = 'true', false);
$$;

-- ============================================================
-- 3. Activer RLS sur toutes les tables
-- ============================================================
ALTER TABLE agencies ENABLE ROW LEVEL SECURITY;
ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE employees ENABLE ROW LEVEL SECURITY;
ALTER TABLE customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE wallets ENABLE ROW LEVEL SECURITY;
ALTER TABLE transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE expenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE loans ENABLE ROW LEVEL SECURITY;
ALTER TABLE debts ENABLE ROW LEVEL SECURITY;
ALTER TABLE transfers ENABLE ROW LEVEL SECURITY;
ALTER TABLE subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE tickets ENABLE ROW LEVEL SECURITY;
ALTER TABLE invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE invoice_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE uploads ENABLE ROW LEVEL SECURITY;
ALTER TABLE currencies ENABLE ROW LEVEL SECURITY;
ALTER TABLE exchange_rates ENABLE ROW LEVEL SECURITY;
ALTER TABLE message_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE reminder_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE flight_bookings ENABLE ROW LEVEL SECURITY;
ALTER TABLE remote_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE order_links ENABLE ROW LEVEL SECURITY;
ALTER TABLE agency_invitations ENABLE ROW LEVEL SECURITY;
ALTER TABLE module_entitlements ENABLE ROW LEVEL SECURITY;
ALTER TABLE module_states ENABLE ROW LEVEL SECURITY;
ALTER TABLE agency_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE transfer_methods ENABLE ROW LEVEL SECURITY;
ALTER TABLE subscription_providers ENABLE ROW LEVEL SECURITY;

-- ============================================================
-- 4. Politiques RLS
-- ============================================================

-- --- agencies ---
-- Les utilisateurs voient uniquement leur propre agence
CREATE POLICY agencies_select ON agencies FOR SELECT
  USING (id = get_current_agency_id() OR is_superadmin());

CREATE POLICY agencies_update ON agencies FOR UPDATE
  USING (id = get_current_agency_id() OR is_superadmin())
  WITH CHECK (id = get_current_agency_id() OR is_superadmin());

-- --- users ---
-- Un utilisateur voit les membres de son agence (et lui-même)
CREATE POLICY users_select ON users FOR SELECT
  USING (
    agency_id = get_current_agency_id()
    OR id = get_current_agency_id()  -- lui-même (cas où agency_id est NULL)
    OR is_superadmin()
  );

CREATE POLICY users_update ON users FOR UPDATE
  USING (agency_id = get_current_agency_id() OR is_superadmin())
  WITH CHECK (agency_id = get_current_agency_id() OR is_superadmin());

-- --- employees ---
CREATE POLICY employees_select ON employees FOR SELECT
  USING (agency_id = get_current_agency_id() OR is_superadmin());

CREATE POLICY employees_insert ON employees FOR INSERT
  WITH CHECK (agency_id = get_current_agency_id() OR is_superadmin());

CREATE POLICY employees_update ON employees FOR UPDATE
  USING (agency_id = get_current_agency_id() OR is_superadmin())
  WITH CHECK (agency_id = get_current_agency_id() OR is_superadmin());

CREATE POLICY employees_delete ON employees FOR DELETE
  USING (agency_id = get_current_agency_id() OR is_superadmin());

-- --- customers ---
CREATE POLICY customers_select ON customers FOR SELECT
  USING (agency_id = get_current_agency_id() OR is_superadmin());

CREATE POLICY customers_insert ON customers FOR INSERT
  WITH CHECK (agency_id = get_current_agency_id() OR is_superadmin());

CREATE POLICY customers_update ON customers FOR UPDATE
  USING (agency_id = get_current_agency_id() OR is_superadmin())
  WITH CHECK (agency_id = get_current_agency_id() OR is_superadmin());

CREATE POLICY customers_delete ON customers FOR DELETE
  USING (agency_id = get_current_agency_id() OR is_superadmin());

-- --- wallets ---
CREATE POLICY wallets_select ON wallets FOR SELECT
  USING (agency_id = get_current_agency_id() OR is_superadmin());

CREATE POLICY wallets_insert ON wallets FOR INSERT
  WITH CHECK (agency_id = get_current_agency_id() OR is_superadmin());

CREATE POLICY wallets_update ON wallets FOR UPDATE
  USING (agency_id = get_current_agency_id() OR is_superadmin())
  WITH CHECK (agency_id = get_current_agency_id() OR is_superadmin());

CREATE POLICY wallets_delete ON wallets FOR DELETE
  USING (agency_id = get_current_agency_id() OR is_superadmin());

-- --- transactions ---
CREATE POLICY transactions_select ON transactions FOR SELECT
  USING (agency_id = get_current_agency_id() OR is_superadmin());

CREATE POLICY transactions_insert ON transactions FOR INSERT
  WITH CHECK (agency_id = get_current_agency_id() OR is_superadmin());

CREATE POLICY transactions_update ON transactions FOR UPDATE
  USING (agency_id = get_current_agency_id() OR is_superadmin())
  WITH CHECK (agency_id = get_current_agency_id() OR is_superadmin());

-- --- expenses ---
CREATE POLICY expenses_select ON expenses FOR SELECT
  USING (agency_id = get_current_agency_id() OR is_superadmin());

CREATE POLICY expenses_insert ON expenses FOR INSERT
  WITH CHECK (agency_id = get_current_agency_id() OR is_superadmin());

CREATE POLICY expenses_update ON expenses FOR UPDATE
  USING (agency_id = get_current_agency_id() OR is_superadmin())
  WITH CHECK (agency_id = get_current_agency_id() OR is_superadmin());

-- --- loans ---
CREATE POLICY loans_select ON loans FOR SELECT
  USING (agency_id = get_current_agency_id() OR is_superadmin());

CREATE POLICY loans_insert ON loans FOR INSERT
  WITH CHECK (agency_id = get_current_agency_id() OR is_superadmin());

CREATE POLICY loans_update ON loans FOR UPDATE
  USING (agency_id = get_current_agency_id() OR is_superadmin())
  WITH CHECK (agency_id = get_current_agency_id() OR is_superadmin());

-- --- debts ---
CREATE POLICY debts_select ON debts FOR SELECT
  USING (agency_id = get_current_agency_id() OR is_superadmin());

CREATE POLICY debts_insert ON debts FOR INSERT
  WITH CHECK (agency_id = get_current_agency_id() OR is_superadmin());

CREATE POLICY debts_update ON debts FOR UPDATE
  USING (agency_id = get_current_agency_id() OR is_superadmin())
  WITH CHECK (agency_id = get_current_agency_id() OR is_superadmin());

-- --- transfers ---
CREATE POLICY transfers_select ON transfers FOR SELECT
  USING (agency_id = get_current_agency_id() OR is_superadmin());

CREATE POLICY transfers_insert ON transfers FOR INSERT
  WITH CHECK (agency_id = get_current_agency_id() OR is_superadmin());

CREATE POLICY transfers_update ON transfers FOR UPDATE
  USING (agency_id = get_current_agency_id() OR is_superadmin())
  WITH CHECK (agency_id = get_current_agency_id() OR is_superadmin());

-- --- subscriptions ---
CREATE POLICY subscriptions_select ON subscriptions FOR SELECT
  USING (agency_id = get_current_agency_id() OR is_superadmin());

CREATE POLICY subscriptions_insert ON subscriptions FOR INSERT
  WITH CHECK (agency_id = get_current_agency_id() OR is_superadmin());

CREATE POLICY subscriptions_update ON subscriptions FOR UPDATE
  USING (agency_id = get_current_agency_id() OR is_superadmin())
  WITH CHECK (agency_id = get_current_agency_id() OR is_superadmin());

-- --- tickets ---
CREATE POLICY tickets_select ON tickets FOR SELECT
  USING (agency_id = get_current_agency_id() OR is_superadmin());

CREATE POLICY tickets_insert ON tickets FOR INSERT
  WITH CHECK (agency_id = get_current_agency_id() OR is_superadmin());

CREATE POLICY tickets_update ON tickets FOR UPDATE
  USING (agency_id = get_current_agency_id() OR is_superadmin())
  WITH CHECK (agency_id = get_current_agency_id() OR is_superadmin());

-- --- invoices ---
CREATE POLICY invoices_select ON invoices FOR SELECT
  USING (agency_id = get_current_agency_id() OR is_superadmin());

CREATE POLICY invoices_insert ON invoices FOR INSERT
  WITH CHECK (agency_id = get_current_agency_id() OR is_superadmin());

CREATE POLICY invoices_update ON invoices FOR UPDATE
  USING (agency_id = get_current_agency_id() OR is_superadmin())
  WITH CHECK (agency_id = get_current_agency_id() OR is_superadmin());

-- --- invoice_items (hérite via JOIN, pas d'agency_id direct) ---
-- On autorise tout SELECT/INSERT via la table parente invoices
-- La sécurité est assurée par le fait que l'utilisateur ne peut
-- insérer que via l'API qui vérifie l'agence.
CREATE POLICY invoice_items_select ON invoice_items FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM invoices
      WHERE invoices.id = invoice_items.invoice_id
      AND (invoices.agency_id = get_current_agency_id() OR is_superadmin())
    )
  );

CREATE POLICY invoice_items_insert ON invoice_items FOR INSERT
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM invoices
      WHERE invoices.id = invoice_items.invoice_id
      AND (invoices.agency_id = get_current_agency_id() OR is_superadmin())
    )
  );

-- --- notifications ---
CREATE POLICY notifications_select ON notifications FOR SELECT
  USING (agency_id = get_current_agency_id() OR is_superadmin());

CREATE POLICY notifications_insert ON notifications FOR INSERT
  WITH CHECK (agency_id = get_current_agency_id() OR is_superadmin());

CREATE POLICY notifications_update ON notifications FOR UPDATE
  USING (agency_id = get_current_agency_id() OR is_superadmin())
  WITH CHECK (agency_id = get_current_agency_id() OR is_superadmin());

-- --- audit_logs ---
CREATE POLICY audit_logs_select ON audit_logs FOR SELECT
  USING (agency_id = get_current_agency_id() OR is_superadmin());

CREATE POLICY audit_logs_insert ON audit_logs FOR INSERT
  WITH CHECK (agency_id = get_current_agency_id() OR is_superadmin());

-- --- uploads ---
CREATE POLICY uploads_select ON uploads FOR SELECT
  USING (agency_id = get_current_agency_id() OR is_superadmin());

CREATE POLICY uploads_insert ON uploads FOR INSERT
  WITH CHECK (agency_id = get_current_agency_id() OR is_superadmin());

CREATE POLICY uploads_delete ON uploads FOR DELETE
  USING (agency_id = get_current_agency_id() OR is_superadmin());

-- --- currencies ---
CREATE POLICY currencies_select ON currencies FOR SELECT
  USING (agency_id = get_current_agency_id() OR is_superadmin());

CREATE POLICY currencies_insert ON currencies FOR INSERT
  WITH CHECK (agency_id = get_current_agency_id() OR is_superadmin());

CREATE POLICY currencies_update ON currencies FOR UPDATE
  USING (agency_id = get_current_agency_id() OR is_superadmin())
  WITH CHECK (agency_id = get_current_agency_id() OR is_superadmin());

-- --- exchange_rates (pas d'agency_id — données globales) ---
CREATE POLICY exchange_rates_select ON exchange_rates FOR SELECT
  USING (true);

CREATE POLICY exchange_rates_insert ON exchange_rates FOR INSERT
  WITH CHECK (is_superadmin());

CREATE POLICY exchange_rates_update ON exchange_rates FOR UPDATE
  USING (is_superadmin())
  WITH CHECK (is_superadmin());

-- --- message_templates ---
CREATE POLICY message_templates_select ON message_templates FOR SELECT
  USING (agency_id = get_current_agency_id() OR is_superadmin());

CREATE POLICY message_templates_insert ON message_templates FOR INSERT
  WITH CHECK (agency_id = get_current_agency_id() OR is_superadmin());

CREATE POLICY message_templates_update ON message_templates FOR UPDATE
  USING (agency_id = get_current_agency_id() OR is_superadmin())
  WITH CHECK (agency_id = get_current_agency_id() OR is_superadmin());

-- --- reminder_history ---
CREATE POLICY reminder_history_select ON reminder_history FOR SELECT
  USING (agency_id = get_current_agency_id() OR is_superadmin());

CREATE POLICY reminder_history_insert ON reminder_history FOR INSERT
  WITH CHECK (agency_id = get_current_agency_id() OR is_superadmin());

-- --- flight_bookings ---
CREATE POLICY flight_bookings_select ON flight_bookings FOR SELECT
  USING (agency_id = get_current_agency_id() OR is_superadmin());

CREATE POLICY flight_bookings_insert ON flight_bookings FOR INSERT
  WITH CHECK (agency_id = get_current_agency_id() OR is_superadmin());

CREATE POLICY flight_bookings_update ON flight_bookings FOR UPDATE
  USING (agency_id = get_current_agency_id() OR is_superadmin())
  WITH CHECK (agency_id = get_current_agency_id() OR is_superadmin());

-- --- remote_orders ---
CREATE POLICY remote_orders_select ON remote_orders FOR SELECT
  USING (agency_id = get_current_agency_id() OR is_superadmin());

CREATE POLICY remote_orders_insert ON remote_orders FOR INSERT
  WITH CHECK (agency_id = get_current_agency_id() OR is_superadmin());

CREATE POLICY remote_orders_update ON remote_orders FOR UPDATE
  USING (agency_id = get_current_agency_id() OR is_superadmin())
  WITH CHECK (agency_id = get_current_agency_id() OR is_superadmin());

-- --- order_links ---
CREATE POLICY order_links_select ON order_links FOR SELECT
  USING (agency_id = get_current_agency_id() OR is_superadmin());

CREATE POLICY order_links_insert ON order_links FOR INSERT
  WITH CHECK (agency_id = get_current_agency_id() OR is_superadmin());

-- --- agency_invitations ---
CREATE POLICY agency_invitations_select ON agency_invitations FOR SELECT
  USING (agency_id = get_current_agency_id() OR is_superadmin());

CREATE POLICY agency_invitations_insert ON agency_invitations FOR INSERT
  WITH CHECK (agency_id = get_current_agency_id() OR is_superadmin());

CREATE POLICY agency_invitations_update ON agency_invitations FOR UPDATE
  USING (agency_id = get_current_agency_id() OR is_superadmin())
  WITH CHECK (agency_id = get_current_agency_id() OR is_superadmin());

-- --- module_entitlements ---
CREATE POLICY module_entitlements_select ON module_entitlements FOR SELECT
  USING (agency_id = get_current_agency_id() OR is_superadmin());

CREATE POLICY module_entitlements_insert ON module_entitlements FOR INSERT
  WITH CHECK (agency_id = get_current_agency_id() OR is_superadmin());

CREATE POLICY module_entitlements_update ON module_entitlements FOR UPDATE
  USING (agency_id = get_current_agency_id() OR is_superadmin())
  WITH CHECK (agency_id = get_current_agency_id() OR is_superadmin());

-- --- module_states ---
CREATE POLICY module_states_select ON module_states FOR SELECT
  USING (agency_id = get_current_agency_id() OR is_superadmin());

CREATE POLICY module_states_insert ON module_states FOR INSERT
  WITH CHECK (agency_id = get_current_agency_id() OR is_superadmin());

CREATE POLICY module_states_update ON module_states FOR UPDATE
  USING (agency_id = get_current_agency_id() OR is_superadmin())
  WITH CHECK (agency_id = get_current_agency_id() OR is_superadmin());

-- --- agency_members ---
CREATE POLICY agency_members_select ON agency_members FOR SELECT
  USING (agency_id = get_current_agency_id() OR is_superadmin());

CREATE POLICY agency_members_insert ON agency_members FOR INSERT
  WITH CHECK (agency_id = get_current_agency_id() OR is_superadmin());

CREATE POLICY agency_members_update ON agency_members FOR UPDATE
  USING (agency_id = get_current_agency_id() OR is_superadmin())
  WITH CHECK (agency_id = get_current_agency_id() OR is_superadmin());

CREATE POLICY agency_members_delete ON agency_members FOR DELETE
  USING (agency_id = get_current_agency_id() OR is_superadmin());

-- --- transfer_methods ---
CREATE POLICY transfer_methods_select ON transfer_methods FOR SELECT
  USING (agency_id = get_current_agency_id() OR agency_id IS NULL OR is_superadmin());

CREATE POLICY transfer_methods_insert ON transfer_methods FOR INSERT
  WITH CHECK (agency_id = get_current_agency_id() OR is_superadmin());

CREATE POLICY transfer_methods_update ON transfer_methods FOR UPDATE
  USING (agency_id = get_current_agency_id() OR is_superadmin())
  WITH CHECK (agency_id = get_current_agency_id() OR is_superadmin());

-- --- subscription_providers ---
CREATE POLICY subscription_providers_select ON subscription_providers FOR SELECT
  USING (agency_id = get_current_agency_id() OR agency_id IS NULL OR is_superadmin());

CREATE POLICY subscription_providers_insert ON subscription_providers FOR INSERT
  WITH CHECK (agency_id = get_current_agency_id() OR is_superadmin());

CREATE POLICY subscription_providers_update ON subscription_providers FOR UPDATE
  USING (agency_id = get_current_agency_id() OR is_superadmin())
  WITH CHECK (agency_id = get_current_agency_id() OR is_superadmin());

-- ============================================================
-- 5. Définir les settings de session par défaut (évite les NULL)
-- ============================================================
ALTER DATABASE postgres SET app.current_agency_id TO '';
ALTER DATABASE postgres SET app.is_superadmin TO '';
