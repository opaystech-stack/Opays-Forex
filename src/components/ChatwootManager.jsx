import { useState, useEffect } from 'react';
import { MessageSquare, CheckCircle2, AlertCircle, RefreshCw, Send, ShieldCheck, UserCheck, Bot } from 'lucide-react';
import { useT } from '../i18n';

export default function ChatwootManager() {
  const t = useT();

  const [websiteToken, setWebsiteToken] = useState('');
  const [baseUrl, setBaseUrl] = useState('https://app.chatwoot.com');
  const [apiAccessToken, setApiAccessToken] = useState('');
  const [inboxId, setInboxId] = useState('');
  const [accountId, setAccountId] = useState('');
  const [isActive, setIsActive] = useState(true);
  const [autoHumanHandoff, setAutoHumanHandoff] = useState(true);

  const [isLoading, setIsLoading] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isTesting, setIsTesting] = useState(false);
  const [message, setMessage] = useState(null);
  const [testResult, setTestResult] = useState(null);

  useEffect(() => {
    fetchConfig();
  }, []);

  const fetchConfig = async () => {
    setIsLoading(true);
    try {
      const res = await fetch('/api/chatwoot');
      const data = await res.json();
      if (data.success && data.data) {
        setWebsiteToken(data.data.websiteToken || '');
        setBaseUrl(data.data.baseUrl || 'https://app.chatwoot.com');
        setApiAccessToken(data.data.apiAccessToken || '');
        setInboxId(data.data.inboxId ? String(data.data.inboxId) : '');
        setAccountId(data.data.accountId ? String(data.data.accountId) : '');
        setIsActive(data.data.isActive ?? true);
        setAutoHumanHandoff(data.data.autoHumanHandoff ?? true);
      }
    } catch {
      // Ignorer
    } finally {
      setIsLoading(false);
    }
  };

  const handleSave = async (e) => {
    e?.preventDefault();
    if (!websiteToken) {
      setMessage({ type: 'error', text: 'Veuillez saisir votre Website Token Chatwoot' });
      return;
    }

    setIsSaving(true);
    setMessage(null);
    try {
      const res = await fetch('/api/chatwoot', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          websiteToken,
          baseUrl,
          apiAccessToken,
          inboxId: inboxId ? parseInt(inboxId, 10) : null,
          accountId: accountId ? parseInt(accountId, 10) : null,
          isActive,
          autoHumanHandoff,
        }),
      });
      const data = await res.json();
      if (data.success) {
        setMessage({ type: 'success', text: 'Configuration Chatwoot enregistrée avec succès' });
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
    if (!apiAccessToken) {
      setMessage({ type: 'error', text: 'Renseignez un API Access Token pour tester l\'API Chatwoot' });
      return;
    }

    setIsTesting(true);
    setTestResult(null);
    try {
      const res = await fetch('/api/chatwoot/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ baseUrl, apiAccessToken }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setTestResult({
          success: true,
          message: data.message,
          durationMs: data.durationMs,
        });
      } else {
        setTestResult({
          success: false,
          error: data.error || 'Échec de connexion à l\'API Chatwoot',
        });
      }
    } catch (err) {
      setTestResult({
        success: false,
        error: err.message || 'Erreur de communication avec Chatwoot',
      });
    } finally {
      setIsTesting(false);
    }
  };

  return (
    <div className="card" style={{ marginTop: '16px', background: '#FFFFFF', border: '1px solid #E2E8F0', borderRadius: '16px', padding: '24px' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '16px', flexWrap: 'wrap', gap: '10px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <div style={{ width: '36px', height: '36px', borderRadius: '10px', background: '#F0F9FF', color: '#0284C7', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <MessageSquare size={20} />
          </div>
          <div>
            <h3 style={{ fontSize: '16px', fontWeight: '700', color: '#0F172A', margin: 0 }}>
              Live Chat Omnicanal Chatwoot & Hand-Off Humain
            </h3>
            <p style={{ fontSize: '12px', color: '#64748B', margin: '2px 0 0 0' }}>
              Support client en temps réel, canal WhatsApp et basculement fluide de l'IA vers les opérateurs humains
            </p>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12px', fontWeight: '600', color: '#334155', cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={isActive}
              onChange={(e) => setIsActive(e.target.checked)}
              style={{ width: '16px', height: '16px', accentColor: '#0284C7' }}
            />
            <span>Activer Chatwoot</span>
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

      {/* Formulaire Chatwoot */}
      <form onSubmit={handleSave} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '12px' }}>
          <div>
            <label style={{ display: 'block', fontSize: '12px', fontWeight: '700', color: '#334155', marginBottom: '6px' }}>
              Website Token (Clé du Widget Web)
            </label>
            <input
              type="text"
              value={websiteToken}
              onChange={(e) => setWebsiteToken(e.target.value)}
              placeholder="ex: Xp8xVn19aM2..."
              style={{
                width: '100%',
                padding: '10px 14px',
                borderRadius: '10px',
                border: '1px solid #CBD5E1',
                fontSize: '13px',
                fontFamily: 'monospace',
                color: '#0F172A',
                background: '#FFFFFF',
                boxSizing: 'border-box',
              }}
            />
          </div>

          <div>
            <label style={{ display: 'block', fontSize: '12px', fontWeight: '700', color: '#334155', marginBottom: '6px' }}>
              URL de l'Instance Chatwoot
            </label>
            <input
              type="url"
              value={baseUrl}
              onChange={(e) => setBaseUrl(e.target.value)}
              placeholder="https://app.chatwoot.com"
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
              API Access Token (pour l'Agent IA Hermes / Bot)
            </label>
            <input
              type="password"
              value={apiAccessToken}
              onChange={(e) => setApiAccessToken(e.target.value)}
              placeholder="Token d'accès API Chatwoot (optionnel)"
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

          <div style={{ display: 'flex', gap: '10px' }}>
            <div style={{ flex: 1 }}>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: '700', color: '#334155', marginBottom: '6px' }}>
                Account ID (Optionnel)
              </label>
              <input
                type="number"
                value={accountId}
                onChange={(e) => setAccountId(e.target.value)}
                placeholder="ex: 1"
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
            <div style={{ flex: 1 }}>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: '700', color: '#334155', marginBottom: '6px' }}>
                Inbox ID (Optionnel)
              </label>
              <input
                type="number"
                value={inboxId}
                onChange={(e) => setInboxId(e.target.value)}
                placeholder="ex: 42"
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
        </div>

        {/* Hand-off rules */}
        <div style={{ background: '#F8FAFC', padding: '14px', borderRadius: '12px', border: '1px solid #E2E8F0' }}>
          <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '13px', fontWeight: '700', color: '#0F172A', cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={autoHumanHandoff}
              onChange={(e) => setAutoHumanHandoff(e.target.checked)}
              style={{ width: '16px', height: '16px', accentColor: '#0284C7' }}
            />
            <span>Activer le Hand-Off Humain Automatique (Bascule IA ➔ Opérateur)</span>
          </label>
          <p style={{ fontSize: '12px', color: '#64748B', margin: '4px 0 0 24px', lineHeight: '1.4' }}>
            Lorsque le client demande à parler à un humain ou exprime une difficulté, Chatwoot émet un webhook d'alerte vers n8n pour notifier immédiatement l'équipe sur WhatsApp.
          </p>
        </div>

        {/* Action Buttons */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px', flexWrap: 'wrap', paddingTop: '10px', borderTop: '1px solid #F1F5F9' }}>
          <button
            type="button"
            onClick={handleTest}
            disabled={isTesting || !apiAccessToken}
            style={{
              padding: '9px 16px',
              borderRadius: '10px',
              border: '1px solid #CBD5E1',
              background: '#FFFFFF',
              color: '#334155',
              fontSize: '13px',
              fontWeight: '600',
              cursor: isTesting || !apiAccessToken ? 'not-allowed' : 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              opacity: isTesting || !apiAccessToken ? 0.6 : 1,
            }}
          >
            {isTesting ? <RefreshCw size={14} className="animate-spin" /> : <Send size={14} />}
            <span>{isTesting ? 'Vérification API...' : 'Tester l\'API Chatwoot'}</span>
          </button>

          <button
            type="submit"
            disabled={isSaving}
            style={{
              padding: '9px 20px',
              borderRadius: '10px',
              border: 'none',
              background: '#0284C7',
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
            <span>{isSaving ? 'Enregistrement...' : 'Enregistrer Chatwoot'}</span>
          </button>
        </div>
      </form>

      {/* Résultat du test */}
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
    </div>
  );
}
