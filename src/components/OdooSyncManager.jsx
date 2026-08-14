import { useState, useEffect } from 'react';
import { Database, CheckCircle2, AlertCircle, RefreshCw, Send, ShieldCheck, Layers, ArrowRight } from 'lucide-react';
import { useT } from '../i18n';

export default function OdooSyncManager() {
  const t = useT();

  const [odooUrl, setOdooUrl] = useState('');
  const [odooDb, setOdooDb] = useState('');
  const [username, setUsername] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [isActive, setIsActive] = useState(false);
  const [autoPostMoves, setAutoPostMoves] = useState(false);
  const [defaultGainLossAccountCode, setDefaultGainLossAccountCode] = useState('756000');

  const [isLoading, setIsLoading] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isTesting, setIsTesting] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [message, setMessage] = useState(null);
  const [testResult, setTestResult] = useState(null);
  const [syncResults, setSyncResults] = useState(null);

  useEffect(() => {
    fetchConfig();
  }, []);

  const fetchConfig = async () => {
    setIsLoading(true);
    try {
      const res = await fetch('/api/odoo');
      const data = await res.json();
      if (data.success && data.data) {
        setOdooUrl(data.data.odooUrl || '');
        setOdooDb(data.data.odooDb || '');
        setUsername(data.data.username || '');
        setApiKey(data.data.apiKey || '');
        setIsActive(data.data.isActive ?? false);
        setAutoPostMoves(data.data.autoPostMoves ?? false);
        if (data.data.defaultGainLossAccountCode) {
          setDefaultGainLossAccountCode(data.data.defaultGainLossAccountCode);
        }
      }
    } catch {
      // Ignorer si hors-ligne
    } finally {
      setIsLoading(false);
    }
  };

  const handleSave = async (e) => {
    e?.preventDefault();
    if (!odooUrl || !odooDb || !username) {
      setMessage({ type: 'error', text: 'Veuillez renseigner l\'URL, la base de données et l\'utilisateur Odoo' });
      return;
    }

    setIsSaving(true);
    setMessage(null);
    try {
      const res = await fetch('/api/odoo', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          odooUrl,
          odooDb,
          username,
          apiKey,
          isActive,
          autoPostMoves,
          defaultGainLossAccountCode,
        }),
      });
      const data = await res.json();
      if (data.success) {
        setMessage({ type: 'success', text: 'Configuration Odoo enregistrée avec succès' });
      } else {
        setMessage({ type: 'error', text: data.error || 'Erreur lors de l\'enregistrement' });
      }
    } catch (err) {
      setMessage({ type: 'error', text: err.message || 'Erreur réseau' });
    } finally {
      setIsSaving(false);
    }
  };

  const handleTest = async () => {
    if (!odooUrl || !odooDb || !username) {
      setMessage({ type: 'error', text: 'Renseignez les identifiants Odoo avant de tester' });
      return;
    }

    setIsTesting(true);
    setTestResult(null);
    try {
      const res = await fetch('/api/odoo/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ odooUrl, odooDb, username, apiKey }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setTestResult({
          success: true,
          message: data.message,
          version: data.odooVersion,
          uid: data.uid,
          durationMs: data.durationMs,
        });
      } else {
        setTestResult({
          success: false,
          error: data.error || 'Impossible de se connecter à Odoo',
        });
      }
    } catch (err) {
      setTestResult({
        success: false,
        error: err.message || 'Erreur de communication avec l\'API Odoo',
      });
    } finally {
      setIsTesting(false);
    }
  };

  const handleSyncWallets = async () => {
    setIsSyncing(true);
    setSyncResults(null);
    try {
      const res = await fetch('/api/odoo/sync-wallets', { method: 'POST' });
      const data = await res.json();
      if (res.ok && data.success) {
        setSyncResults(data.data || []);
        setMessage({ type: 'success', text: data.message || 'Caisses synchronisées avec succès' });
      } else {
        setMessage({ type: 'error', text: data.error || 'Échec de synchronisation des caisses' });
      }
    } catch (err) {
      setMessage({ type: 'error', text: err.message || 'Erreur réseau lors de la synchronisation' });
    } finally {
      setIsSyncing(false);
    }
  };

  return (
    <div className="card" style={{ marginTop: '16px', background: '#FFFFFF', border: '1px solid #E2E8F0', borderRadius: '16px', padding: '24px' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '16px', flexWrap: 'wrap', gap: '10px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <div style={{ width: '36px', height: '36px', borderRadius: '10px', background: '#F0FDF4', color: '#16A34A', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <Database size={20} />
          </div>
          <div>
            <h3 style={{ fontSize: '16px', fontWeight: '700', color: '#0F172A', margin: 0 }}>
              Synchronisation Comptable Odoo ERP (JSON-RPC)
            </h3>
            <p style={{ fontSize: '12px', color: '#64748B', margin: '2px 0 0 0' }}>
              Écritures en partie double automatiques (account.move) et gestion des journaux de caisse (account.journal)
            </p>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12px', fontWeight: '600', color: '#334155', cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={isActive}
              onChange={(e) => setIsActive(e.target.checked)}
              style={{ width: '16px', height: '16px', accentColor: '#16A34A' }}
            />
            <span>Activer Odoo</span>
          </label>
        </div>
      </div>

      {message && (
        <div
          style={{
            padding: '10px 14px',
            borderRadius: '10px',
            marginBottom: '16px',
            fontSize: '13px',
            fontWeight: '500',
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            background: message.type === 'success' ? '#ECFDF5' : '#FEF2F2',
            color: message.type === 'success' ? '#047857' : '#B91C1C',
            border: `1px solid ${message.type === 'success' ? '#A7F3D0' : '#FECACA'}`,
          }}
        >
          {message.type === 'success' ? <CheckCircle2 size={16} /> : <AlertCircle size={16} />}
          <span>{message.text}</span>
        </div>
      )}

      {/* Formulaire de configuration Odoo */}
      <form onSubmit={handleSave} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '12px' }}>
          <div>
            <label style={{ display: 'block', fontSize: '12px', fontWeight: '700', color: '#334155', marginBottom: '6px' }}>
              URL de l'Instance Odoo
            </label>
            <input
              type="url"
              value={odooUrl}
              onChange={(e) => setOdooUrl(e.target.value)}
              placeholder="https://odoo.mon-entreprise.com"
              style={{
                width: '100%',
                padding: '10px 14px',
                borderRadius: '10px',
                border: '1px solid #CBD5E1',
                fontSize: '13px',
                color: '#0F172A',
                background: '#FFFFFF',
                boxSizing: 'border-box',
              }}
            />
          </div>

          <div>
            <label style={{ display: 'block', fontSize: '12px', fontWeight: '700', color: '#334155', marginBottom: '6px' }}>
              Base de Données Odoo
            </label>
            <input
              type="text"
              value={odooDb}
              onChange={(e) => setOdooDb(e.target.value)}
              placeholder="ex: odoo_production"
              style={{
                width: '100%',
                padding: '10px 14px',
                borderRadius: '10px',
                border: '1px solid #CBD5E1',
                fontSize: '13px',
                color: '#0F172A',
                background: '#FFFFFF',
                boxSizing: 'border-box',
              }}
            />
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '12px' }}>
          <div>
            <label style={{ display: 'block', fontSize: '12px', fontWeight: '700', color: '#334155', marginBottom: '6px' }}>
              Utilisateur / E-mail Odoo
            </label>
            <input
              type="text"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="admin@mon-entreprise.com"
              style={{
                width: '100%',
                padding: '10px 14px',
                borderRadius: '10px',
                border: '1px solid #CBD5E1',
                fontSize: '13px',
                color: '#0F172A',
                background: '#FFFFFF',
                boxSizing: 'border-box',
              }}
            />
          </div>

          <div>
            <label style={{ display: 'block', fontSize: '12px', fontWeight: '700', color: '#334155', marginBottom: '6px' }}>
              Clé d'API Odoo / Mot de Passe
            </label>
            <input
              type="password"
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              placeholder="Clé API Odoo ou mot de passe"
              style={{
                width: '100%',
                padding: '10px 14px',
                borderRadius: '10px',
                border: '1px solid #CBD5E1',
                fontSize: '13px',
                color: '#0F172A',
                background: '#FFFFFF',
                boxSizing: 'border-box',
              }}
            />
          </div>
        </div>

        {/* Options de comptabilisation */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '12px', background: '#F8FAFC', padding: '14px', borderRadius: '12px', border: '1px solid #E2E8F0' }}>
          <div>
            <label style={{ display: 'block', fontSize: '12px', fontWeight: '700', color: '#334155', marginBottom: '6px' }}>
              Compte Produit de Change / Marge
            </label>
            <input
              type="text"
              value={defaultGainLossAccountCode}
              onChange={(e) => setDefaultGainLossAccountCode(e.target.value)}
              placeholder="756000"
              style={{
                width: '100%',
                padding: '8px 12px',
                borderRadius: '8px',
                border: '1px solid #CBD5E1',
                fontSize: '13px',
                color: '#0F172A',
                background: '#FFFFFF',
                boxSizing: 'border-box',
              }}
            />
            <span style={{ fontSize: '11px', color: '#64748B', marginTop: '3px', display: 'block' }}>
              Compte crédité pour équilibrer la marge nette réalisée.
            </span>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '12px', fontWeight: '600', color: '#334155', cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={autoPostMoves}
                onChange={(e) => setAutoPostMoves(e.target.checked)}
                style={{ width: '16px', height: '16px', accentColor: '#16A34A' }}
              />
              <span>Valider automatiquement les pièces (action_post)</span>
            </label>
            <span style={{ fontSize: '11px', color: '#64748B', marginTop: '4px', marginLeft: '24px' }}>
              Si décoché, les écritures restent en statut Brouillon (Draft) dans Odoo.
            </span>
          </div>
        </div>

        {/* Boutons d'action */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px', flexWrap: 'wrap', paddingTop: '10px', borderTop: '1px solid #F1F5F9' }}>
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            <button
              type="button"
              onClick={handleTest}
              disabled={isTesting || !odooUrl}
              style={{
                padding: '9px 16px',
                borderRadius: '10px',
                border: '1px solid #CBD5E1',
                background: '#FFFFFF',
                color: '#334155',
                fontSize: '13px',
                fontWeight: '600',
                cursor: isTesting || !odooUrl ? 'not-allowed' : 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                opacity: isTesting || !odooUrl ? 0.6 : 1,
              }}
            >
              {isTesting ? <RefreshCw size={14} className="animate-spin" /> : <Send size={14} />}
              <span>{isTesting ? 'Connexion en cours...' : 'Tester la connexion Odoo'}</span>
            </button>

            <button
              type="button"
              onClick={handleSyncWallets}
              disabled={isSyncing || !odooUrl}
              style={{
                padding: '9px 16px',
                borderRadius: '10px',
                border: '1px solid #CBD5E1',
                background: '#FFFFFF',
                color: '#047857',
                fontSize: '13px',
                fontWeight: '600',
                cursor: isSyncing || !odooUrl ? 'not-allowed' : 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                opacity: isSyncing || !odooUrl ? 0.6 : 1,
              }}
            >
              {isSyncing ? <RefreshCw size={14} className="animate-spin" /> : <Layers size={14} />}
              <span>{isSyncing ? 'Synchronisation...' : 'Synchroniser les Caisses'}</span>
            </button>
          </div>

          <button
            type="submit"
            disabled={isSaving}
            style={{
              padding: '9px 20px',
              borderRadius: '10px',
              border: 'none',
              background: '#16A34A',
              color: '#FFFFFF',
              fontSize: '13px',
              fontWeight: '700',
              cursor: isSaving ? 'not-allowed' : 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
            }}
          >
            <ShieldCheck size={16} />
            <span>{isSaving ? 'Enregistrement...' : 'Enregistrer Odoo'}</span>
          </button>
        </div>
      </form>

      {/* Résultat du test Odoo */}
      {testResult && (
        <div
          style={{
            marginTop: '16px',
            padding: '14px',
            borderRadius: '12px',
            background: testResult.success ? '#ECFDF5' : '#FEF2F2',
            border: `1px solid ${testResult.success ? '#A7F3D0' : '#FECACA'}`,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span style={{ fontSize: '13px', fontWeight: '700', color: testResult.success ? '#047857' : '#B91C1C', display: 'flex', alignItems: 'center', gap: '6px' }}>
              {testResult.success ? <CheckCircle2 size={16} /> : <AlertCircle size={16} />}
              {testResult.message || testResult.error}
            </span>
            {testResult.durationMs != null && (
              <span style={{ fontSize: '11px', color: '#64748B', fontWeight: '600' }}>
                {testResult.durationMs} ms
              </span>
            )}
          </div>
        </div>
      )}

      {/* Résultat de synchronisation des caisses */}
      {Array.isArray(syncResults) && syncResults.length > 0 && (
        <div style={{ marginTop: '16px', paddingTop: '16px', borderTop: '1px solid #E2E8F0' }}>
          <h4 style={{ fontSize: '13px', fontWeight: '700', color: '#0F172A', marginBottom: '10px' }}>
            Journaux Odoo Associés aux Caisses
          </h4>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
            {syncResults.map((res) => (
              <div
                key={res.walletId}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '8px 12px',
                  borderRadius: '8px',
                  background: '#F8FAFC',
                  border: '1px solid #E2E8F0',
                  fontSize: '12px',
                }}
              >
                <span style={{ fontWeight: '600', color: '#0F172A' }}>{res.walletName}</span>
                <span style={{ color: res.status === 'synced' ? '#047857' : '#B91C1C', fontWeight: '600' }}>
                  {res.status === 'synced' ? `Journal Odoo #${res.odooJournalId} (${res.odooCode})` : res.error}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
