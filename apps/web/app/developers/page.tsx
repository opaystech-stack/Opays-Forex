'use client';

import { useEffect, useState } from 'react';
import { api } from '../../lib/api';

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
  const [keys, setKeys] = useState<ApiKey[]>([]);
  const [webhooks, setWebhooks] = useState<Webhook[]>([]);
  const [keyName, setKeyName] = useState('');
  const [newSecret, setNewSecret] = useState<string | null>(null);
  const [hookUrl, setHookUrl] = useState('');
  const [error, setError] = useState<string | null>(null);

  async function load() {
    try {
      setKeys(await api.listApiKeys());
      setWebhooks(await api.listWebhooks());
    } catch (e) {
      setError((e as Error).message);
    }
  }

  useEffect(() => {
    load();
  }, []);

  async function createKey(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      const created = await api.createApiKey(keyName);
      setNewSecret(created.key);
      setKeyName('');
      await load();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function revoke(id: string) {
    await api.revokeApiKey(id);
    await load();
  }

  async function createHook(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await api.createWebhook(hookUrl, ['sale.created']);
      setHookUrl('');
      await load();
    } catch (e) {
      setError((e as Error).message);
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
          <button className="opb-btn" style={{ width: 'auto' }} type="submit">
            Générer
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
          <button className="opb-btn" style={{ width: 'auto' }} type="submit">
            Ajouter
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
