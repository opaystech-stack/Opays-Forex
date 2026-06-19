'use client';

import { useEffect, useState } from 'react';
import { api, type PlatformStats, type PlatformTenant } from '../../lib/api';

const PLAN_CODES = ['FREE', 'PRO', 'ENTERPRISE'];

export default function PlatformPage() {
  const [stats, setStats] = useState<PlatformStats | null>(null);
  const [tenants, setTenants] = useState<PlatformTenant[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function load() {
    try {
      const [s, t] = await Promise.all([api.platformStats(), api.platformTenants()]);
      setStats(s);
      setTenants(t);
    } catch (e) {
      setError((e as Error).message);
    }
  }

  useEffect(() => {
    load();
  }, []);

  async function act(fn: () => Promise<unknown>) {
    setBusy(true);
    setError(null);
    try {
      await fn();
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section>
      <h1>Plateforme (Super Admin)</h1>
      <p style={{ color: 'var(--opb-muted)' }}>
        Pilotage des tenants et des abonnements. Données opérationnelles uniquement — aucune
        donnée financière des commerces n&apos;est accessible ici.
      </p>
      {error && <p className="opb-error">{error}</p>}

      {stats && (
        <div
          className="opb-grid"
          style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', marginBottom: 16 }}
        >
          <div className="opb-card">
            <h3>Tenants</h3>
            <p style={{ fontSize: 28, fontWeight: 700 }}>{stats.tenantCount}</p>
          </div>
          <div className="opb-card">
            <h3>Utilisateurs</h3>
            <p style={{ fontSize: 28, fontWeight: 700 }}>{stats.userCount}</p>
          </div>
          <div className="opb-card">
            <h3>Boutiques</h3>
            <p style={{ fontSize: 28, fontWeight: 700 }}>{stats.storeCount}</p>
          </div>
          <div className="opb-card">
            <h3>Suspendus</h3>
            <p style={{ fontSize: 28, fontWeight: 700 }}>{stats.suspendedCount}</p>
          </div>
          <div className="opb-card">
            <h3>Répartition des plans</h3>
            <ul className="opb-list">
              {PLAN_CODES.map((c) => (
                <li key={c}>
                  <span>{c}</span>
                  <strong>{stats.planDistribution?.[c] ?? 0}</strong>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}

      <div className="opb-card">
        <h3>Tenants</h3>
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr style={{ textAlign: 'left', color: 'var(--opb-muted)' }}>
                <th>Nom</th>
                <th>Statut</th>
                <th>Plan</th>
                <th>Utilisateurs</th>
                <th>Boutiques</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {tenants.map((t) => (
                <tr key={t.id} style={{ borderTop: '1px solid var(--opb-border, #eee)' }}>
                  <td>{t.name}</td>
                  <td>{t.status === 'SUSPENDED' ? '⛔ Suspendu' : '✓ Actif'}</td>
                  <td>
                    <select
                      className="opb-input"
                      style={{ marginBottom: 0 }}
                      value={t.planCode}
                      disabled={busy}
                      onChange={(e) => act(() => api.platformSetPlan(t.id, e.target.value))}
                    >
                      {PLAN_CODES.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td>{t.userCount}</td>
                  <td>{t.storeCount}</td>
                  <td>
                    {t.status === 'SUSPENDED' ? (
                      <button
                        className="opb-btn"
                        style={{ width: 'auto' }}
                        disabled={busy}
                        onClick={() => act(() => api.platformActivate(t.id))}
                      >
                        Réactiver
                      </button>
                    ) : (
                      <button
                        className="opb-btn"
                        style={{ width: 'auto' }}
                        disabled={busy}
                        onClick={() => act(() => api.platformSuspend(t.id))}
                      >
                        Suspendre
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}
