import { useState, useEffect } from 'react';
import { Network, CheckCircle2, AlertCircle, RefreshCw, Send, ShieldCheck, Copy, Check, ExternalLink } from 'lucide-react';
import { useT } from '../i18n';

export default function WebhooksManager() {
  const t = useT();

  const [url, setUrl] = useState('');
  const [secret, setSecret] = useState('');
  const [isActive, setIsActive] = useState(true);
  const [events, setEvents] = useState([
    'transaction.completed',
    'debt.settled',
    'cash_session.closed',
    'order.created',
  ]);

  const [isLoading, setIsLoading] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isTesting, setIsTesting] = useState(false);
  const [message, setMessage] = useState(null);
  const [testResult, setTestResult] = useState(null);
  const [logs, setLogs] = useState([]);
  const [copiedSecret, setCopiedSecret] = useState(false);

  // Charger la configuration et les logs
  useEffect(() => {
    fetchConfig();
    fetchLogs();
  }, []);

  const fetchConfig = async () => {
    setIsLoading(true);
    try {
      const res = await fetch('/api/webhooks', {
        headers: { 'Content-Type': 'application/json' },
      });
      const data = await res.json();
      if (data.success && data.data) {
        setUrl(data.data.url || '');
        setSecret(data.data.secret || '');
        setIsActive(data.data.isActive ?? true);
        if (Array.isArray(data.data.events) && data.data.events.length > 0) {
          setEvents(data.data.events);
        }
      }
    } catch {
      // Fallback silencieux
    } finally {
      setIsLoading(false);
    }
  };

  const fetchLogs = async () => {
    try {
      const res = await fetch('/api/webhooks/logs');
      const data = await res.json();
      if (data.success && Array.isArray(data.data)) {
        setLogs(data.data);
      }
    } catch {
      // Ignore
    }
  };

  const handleSave = async (e) => {
    e?.preventDefault();
    if (!url) {
      setMessage({ type: 'error', text: 'Veuillez saisir une URL de webhook n8n valide' });
      return;
    }

    setIsSaving(true);
    setMessage(null);
    try {
      const res = await fetch('/api/webhooks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          url,
          secret: secret || undefined,
          isActive,
          events,
        }),
      });
      const data = await res.json();
      if (data.success) {
        setMessage({ type: 'success', text: 'Configuration du webhook enregistrée avec succès' });
        if (data.data?.secret) setSecret(data.data.secret);
      } else {
        setMessage({ type: 'error', text: data.error || 'Erreur lors de l\'enregistrement' });
      }
    } catch (err) {
      setMessage({ type: 'error', text: err.message || 'Erreur réseau' });
    } finally {
      setIsSaving(false);
    }
  };

  const handleTestPing = async () => {
    if (!url) {
      setMessage({ type: 'error', text: 'Renseignez l\'URL avant de tester la connexion' });
      return;
    }

    setIsTesting(true);
    setTestResult(null);
    try {
      const res = await fetch('/api/webhooks/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url, secret }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setTestResult({
          success: true,
          status: data.status,
          durationMs: data.durationMs,
          snippet: data.responseSnippet,
        });
      } else {
        setTestResult({
          success: false,
          error: data.error || `Erreur serveur HTTP ${data.status || res.status}`,
          durationMs: data.durationMs,
        });
      }
      fetchLogs();
    } catch (err) {
      setTestResult({
        success: false,
        error: err.message || 'Impossible de joindre le serveur de test',
      });
    } finally {
      setIsTesting(false);
    }
  };

  const handleCopySecret = () => {
    if (!secret) return;
    navigator.clipboard.writeText(secret);
    setCopiedSecret(true);
    setTimeout(() => setCopiedSecret(false), 2000);
  };

  const toggleEvent = (eventName) => {
    if (events.includes(eventName)) {
      if (events.length > 1) {
        setEvents(events.filter((e) => e !== eventName));
      }
    } else {
      setEvents([...events, eventName]);
    }
  };

  return (
    <div className="card" style={{ marginTop: '16px', background: '#FFFFFF', border: '1px solid #E2E8F0', borderRadius: '16px', padding: '24px' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '16px', flexWrap: 'wrap', gap: '10px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <div style={{ width: '36px', height: '36px', borderRadius: '10px', background: '#EEF2FF', color: '#4F46E5', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <Network size={20} />
          </div>
          <div>
            <h3 style={{ fontSize: '16px', fontWeight: '700', color: '#0F172A', margin: 0 }}>
              Webhooks n8n & Orchestration ERP (Odoo / Hermes)
            </h3>
            <p style={{ fontSize: '12px', color: '#64748B', margin: '2px 0 0 0' }}>
              Diffusion en temps réel des flux de caisse signés par HMAC SHA-256
            </p>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12px', fontWeight: '600', color: '#334155', cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={isActive}
              onChange={(e) => setIsActive(e.target.checked)}
              style={{ width: '16px', height: '16px', accentColor: '#4F46E5' }}
            />
            <span>Actif</span>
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

      {/* Formulaire de configuration */}
      <form onSubmit={handleSave} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
        <div>
          <label style={{ display: 'block', fontSize: '12px', fontWeight: '700', color: '#334155', marginBottom: '6px' }}>
            URL du Webhook de Réception n8n
          </label>
          <input
            type="url"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="https://n8n.votre-serveur.com/webhook/opaysfox-events"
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
          <span style={{ fontSize: '11px', color: '#64748B', marginTop: '4px', display: 'block' }}>
            Cette URL sera appelée en POST pour chaque transaction, règlement de dette ou clôture de caisse.
          </span>
        </div>

        <div>
          <label style={{ display: 'block', fontSize: '12px', fontWeight: '700', color: '#334155', marginBottom: '6px' }}>
            Clé Secrète de Signature (HMAC SHA-256)
          </label>
          <div style={{ display: 'flex', gap: '8px' }}>
            <input
              type="text"
              value={secret}
              onChange={(e) => setSecret(e.target.value)}
              placeholder="Généré automatiquement à la sauvegarde"
              style={{
                flex: 1,
                padding: '10px 14px',
                borderRadius: '10px',
                border: '1px solid #CBD5E1',
                fontSize: '13px',
                fontFamily: 'monospace',
                color: '#0F172A',
                background: '#F8FAFC',
              }}
            />
            {secret && (
              <button
                type="button"
                onClick={handleCopySecret}
                style={{
                  padding: '0 14px',
                  borderRadius: '10px',
                  border: '1px solid #CBD5E1',
                  background: '#FFFFFF',
                  color: '#334155',
                  fontSize: '12px',
                  fontWeight: '600',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px',
                }}
              >
                {copiedSecret ? <Check size={14} color="#059669" /> : <Copy size={14} />}
                <span>{copiedSecret ? 'Copié' : 'Copier'}</span>
              </button>
            )}
          </div>
          <span style={{ fontSize: '11px', color: '#64748B', marginTop: '4px', display: 'block' }}>
            Utilisée dans le header <code style={{ background: '#F1F5F9', padding: '1px 4px', borderRadius: '4px' }}>X-Opays-Signature</code> pour certifier l'authenticité des requêtes.
          </span>
        </div>

        {/* Événements souscrits */}
        <div>
          <label style={{ display: 'block', fontSize: '12px', fontWeight: '700', color: '#334155', marginBottom: '8px' }}>
            Événements à Transmettre
          </label>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '10px' }}>
            {[
              { id: 'transaction.completed', label: 'transaction.completed', desc: 'Change ou transfert validé' },
              { id: 'debt.settled', label: 'debt.settled', desc: 'Dette / créance réglée' },
              { id: 'cash_session.closed', label: 'cash_session.closed', desc: 'Clôture de caisse Rapport Z' },
              { id: 'order.created', label: 'order.created', desc: 'Commande distante reçue' },
            ].map((ev) => {
              const isChecked = events.includes(ev.id);
              return (
                <label
                  key={ev.id}
                  style={{
                    display: 'flex',
                    alignItems: 'flex-start',
                    gap: '8px',
                    padding: '10px 12px',
                    borderRadius: '10px',
                    border: `1px solid ${isChecked ? '#818CF8' : '#E2E8F0'}`,
                    background: isChecked ? '#EEF2FF' : '#FFFFFF',
                    cursor: 'pointer',
                  }}
                >
                  <input
                    type="checkbox"
                    checked={isChecked}
                    onChange={() => toggleEvent(ev.id)}
                    style={{ marginTop: '2px', accentColor: '#4F46E5' }}
                  />
                  <div>
                    <span style={{ fontSize: '12px', fontWeight: '700', color: '#0F172A', display: 'block' }}>
                      {ev.label}
                    </span>
                    <span style={{ fontSize: '11px', color: '#64748B' }}>
                      {ev.desc}
                    </span>
                  </div>
                </label>
              );
            })}
          </div>
        </div>

        {/* Boutons d'action */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px', flexWrap: 'wrap', paddingTop: '10px', borderTop: '1px solid #F1F5F9' }}>
          <button
            type="button"
            onClick={handleTestPing}
            disabled={isTesting || !url}
            style={{
              padding: '10px 18px',
              borderRadius: '10px',
              border: '1px solid #CBD5E1',
              background: '#FFFFFF',
              color: '#334155',
              fontSize: '13px',
              fontWeight: '600',
              cursor: isTesting || !url ? 'not-allowed' : 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              opacity: isTesting || !url ? 0.6 : 1,
            }}
          >
            {isTesting ? <RefreshCw size={15} className="animate-spin" /> : <Send size={15} />}
            <span>{isTesting ? 'Envoi du test...' : 'Tester la connexion n8n'}</span>
          </button>

          <button
            type="submit"
            disabled={isSaving}
            style={{
              padding: '10px 22px',
              borderRadius: '10px',
              border: 'none',
              background: '#4F46E5',
              color: '#FFFFFF',
              fontSize: '13px',
              fontWeight: '700',
              cursor: isSaving ? 'not-allowed' : 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
            }}
          >
            <ShieldCheck size={16} />
            <span>{isSaving ? 'Enregistrement...' : 'Enregistrer la Configuration'}</span>
          </button>
        </div>
      </form>

      {/* Résultat du Test */}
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
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '6px' }}>
            <span style={{ fontSize: '13px', fontWeight: '700', color: testResult.success ? '#047857' : '#B91C1C', display: 'flex', alignItems: 'center', gap: '6px' }}>
              {testResult.success ? <CheckCircle2 size={16} /> : <AlertCircle size={16} />}
              {testResult.success ? `Connexion réussie (HTTP ${testResult.status})` : 'Échec du test de webhook'}
            </span>
            {testResult.durationMs != null && (
              <span style={{ fontSize: '11px', color: '#64748B', fontWeight: '600' }}>
                Latence : {testResult.durationMs} ms
              </span>
            )}
          </div>
          {testResult.snippet && (
            <div style={{ fontSize: '11px', color: '#334155', background: '#FFFFFF', padding: '8px 10px', borderRadius: '6px', border: '1px solid #E2E8F0', marginTop: '6px' }}>
              <strong>Réponse du serveur n8n :</strong> {testResult.snippet}
            </div>
          )}
          {testResult.error && (
            <div style={{ fontSize: '12px', color: '#B91C1C', marginTop: '4px' }}>
              {testResult.error}
            </div>
          )}
        </div>
      )}

      {/* Logs Récents */}
      {logs.length > 0 && (
        <div style={{ marginTop: '24px', paddingTop: '16px', borderTop: '1px solid #E2E8F0' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '10px' }}>
            <h4 style={{ fontSize: '13px', fontWeight: '700', color: '#0F172A', margin: 0 }}>
              Derniers Événements Diffusés
            </h4>
            <button
              type="button"
              onClick={fetchLogs}
              style={{ background: 'none', border: 'none', color: '#4F46E5', fontSize: '11px', fontWeight: '600', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '4px' }}
            >
              <RefreshCw size={12} /> Actualiser
            </button>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
            {logs.slice(0, 5).map((log) => {
              const isOk = log.response_status >= 200 && log.response_status < 300;
              return (
                <div
                  key={log.id}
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
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <span
                      style={{
                        padding: '2px 6px',
                        borderRadius: '4px',
                        fontSize: '10px',
                        fontWeight: '700',
                        background: isOk ? '#DCFCE7' : '#FEE2E2',
                        color: isOk ? '#15803D' : '#B91C1C',
                      }}
                    >
                      {log.response_status || 'ERR'}
                    </span>
                    <span style={{ fontWeight: '600', color: '#0F172A' }}>{log.event}</span>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '12px', color: '#64748B', fontSize: '11px' }}>
                    <span>{log.duration_ms} ms</span>
                    <span>{new Date(log.created_at).toLocaleTimeString()}</span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
