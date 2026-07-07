'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { api, getToken } from '../../lib/api';

interface ApiKey {
  id: string;
  name: string;
  prefix: string;
  revoked: boolean;
}
interface Webhook {
  id: string;
  url: string;
  events: string[];
  active: boolean;
}

export default function DevelopersPage() {
  const router = useRouter();
  const [keys, setKeys] = useState<ApiKey[]>([]);
  const [webhooks, setWebhooks] = useState<Webhook[]>([]);
  const [keyName, setKeyName] = useState('');
  const [newSecret, setNewSecret] = useState<string | null>(null);
  const [hookUrl, setHookUrl] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  function handleAuthError(e: unknown) {
    const status = (e as { status?: number }).status;
    if (status === 401 || status === 403) {
      router.replace('/login');
      return true;
    }
    return false;
  }

  async function load() {
    if (!getToken()) {
      router.replace('/login');
      return;
    }
    try {
      setKeys(await api.listApiKeys());
      setWebhooks(await api.listWebhooks());
    } catch (e) {
      if (handleAuthError(e)) return;
      setError((e as Error).message);
    }
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function createKey(e: React.FormEvent) {
    e.preventDefault();
    if (!keyName.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const created = await api.createApiKey(keyName.trim());
      setNewSecret(created.key);
      setKeyName('');
      await load();
    } catch (e) {
      if (handleAuthError(e)) return;
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function revoke(id: string) {
    try {
      await api.revokeApiKey(id);
      await load();
    } catch (e) {
      if (handleAuthError(e)) return;
      setError((e as Error).message);
    }
  }

  async function createHook(e: React.FormEvent) {
    e.preventDefault();
    if (!hookUrl.trim()) return;
    setBusy(true);
    setError(null);
    try {
      await api.createWebhook(hookUrl.trim(), ['sale.created']);
      setHookUrl('');
      await load();
    } catch (e) {
      if (handleAuthError(e)) return;
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section>
      <h1>Développeurs</h1>
      {error && <p className="opb-error">{error}</p>}

      <div className="opb-card" style={{ marginBottom: 16 }}>
        <h3>Clés d&apos;API</h3>
        <form onSubmit={createKey} style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <input
            className="opb-input"
            style={{ flex: 1, minWidth: 200, marginBottom: 0 }}
            placeholder="Nom de la clé (ex. Intégration comptable)"
            value={keyName}
            onChange={(e) => setKeyName(e.target.value)}
          />
          <button className="opb-btn" style={{ width: 'auto' }} type="submit" disabled={busy || !keyName.trim()}>
            {busy ? 'Génération…' : 'Générer'}
          </button>
        </form>
        {newSecret && (
          <p style={{ marginTop: 12 }}>
            <strong>Copiez cette clé maintenant (affichée une seule fois) :</strong>
            <br />
            <code>{newSecret}</code>
          </p>
        )}
        <ul className="opb-list" style={{ marginTop: 12 }}>
          {keys.map((k) => (
            <li key={k.id}>
              <span>
                {k.name} — <code>{k.prefix}…</code> {k.revoked && '(révoquée)'}
              </span>
              {!k.revoked && (
                <button className="opb-btn" style={{ width: 'auto' }} onClick={() => revoke(k.id)}>
                  Révoquer
                </button>
              )}
            </li>
          ))}
        </ul>
      </div>

      <div className="opb-card">
        <h3>Webhooks (événement sale.created)</h3>
        <form onSubmit={createHook} style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <input
            className="opb-input"
            style={{ flex: 1, minWidth: 200, marginBottom: 0 }}
            placeholder="https://votre-systeme.exemple/webhook"
            value={hookUrl}
            onChange={(e) => setHookUrl(e.target.value)}
          />
          <button className="opb-btn" style={{ width: 'auto' }} type="submit" disabled={busy || !hookUrl.trim()}>
            {busy ? 'Ajout…' : 'Ajouter'}
          </button>
        </form>
        <ul className="opb-list" style={{ marginTop: 12 }}>
          {webhooks.map((w) => (
            <li key={w.id}>
              <span>{w.url}</span>
              <strong>{w.events.join(', ')}</strong>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
