'use client';

import { useEffect, useState } from 'react';
import {
  ALL_FEATURE_KEYS,
  FEATURE_LABELS,
  api,
  formatMoney,
  type PlanDefinition,
  type SubscriptionOverview,
} from '../../lib/api';

function quotaLabel(value: number): string {
  return value === -1 ? 'Illimité' : String(value);
}

export default function AdminPage() {
  const [overview, setOverview] = useState<SubscriptionOverview | null>(null);
  const [plans, setPlans] = useState<PlanDefinition[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function load() {
    try {
      const [ov, pl] = await Promise.all([api.getSubscription(), api.listPlans()]);
      setOverview(ov);
      setPlans(pl);
    } catch (e) {
      setError((e as Error).message);
    }
  }

  useEffect(() => {
    load();
  }, []);

  async function change(planCode: string) {
    setBusy(true);
    setError(null);
    try {
      setOverview(await api.changePlan(planCode));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const current = overview?.plan;
  const includedFeatures = new Set(current?.features ?? []);

  return (
    <section>
      <h1>Administration</h1>
      <p style={{ color: 'var(--opb-muted)' }}>
        Gérez votre abonnement, vos quotas et les fonctionnalités incluses dans votre plan.
      </p>
      {error && <p className="opb-error">{error}</p>}

      {overview && current && (
        <div className="opb-card" style={{ marginBottom: 16 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <h3 style={{ margin: 0 }}>
              Plan courant : {current.name}
              {overview.status === 'SUSPENDED' && (
                <span className="opb-error"> — compte suspendu</span>
              )}
            </h3>
            <strong>{formatMoney(current.priceMonthlyMinor, current.currency)} / mois</strong>
          </div>
          <ul className="opb-list" style={{ marginTop: 12 }}>
            <li>
              <span>Boutiques</span>
              <strong>
                {overview.usage.stores} / {quotaLabel(current.maxStores)}
              </strong>
            </li>
            <li>
              <span>Utilisateurs</span>
              <strong>
                {overview.usage.users} / {quotaLabel(current.maxUsers)}
              </strong>
            </li>
            <li>
              <span>Clés d&apos;API</span>
              <strong>{quotaLabel(current.maxApiKeys)}</strong>
            </li>
          </ul>

          <h4 style={{ marginBottom: 8 }}>Fonctionnalités</h4>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            {ALL_FEATURE_KEYS.map((key) => {
              const on = includedFeatures.has(key);
              return (
                <span
                  key={key}
                  className="opb-chip"
                  style={{
                    padding: '4px 10px',
                    borderRadius: 12,
                    border: '1px solid var(--opb-border, #ccc)',
                    opacity: on ? 1 : 0.4,
                    textDecoration: on ? 'none' : 'line-through',
                  }}
                  title={on ? 'Incluse' : 'Non incluse — passez à un plan supérieur'}
                >
                  {on ? '✓ ' : '— '}
                  {FEATURE_LABELS[key] ?? key}
                </span>
              );
            })}
          </div>
        </div>
      )}

      <div className="opb-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))' }}>
        {plans.map((plan) => {
          const isCurrent = overview?.planCode === plan.code;
          return (
            <div key={plan.code} className="opb-card">
              <h3 style={{ marginTop: 0 }}>{plan.name}</h3>
              <p style={{ fontSize: 22, fontWeight: 700 }}>
                {formatMoney(plan.priceMonthlyMinor, plan.currency)}
                <span style={{ fontSize: 13, fontWeight: 400 }}> / mois</span>
              </p>
              <ul className="opb-list">
                <li>
                  <span>Boutiques</span>
                  <strong>{quotaLabel(plan.maxStores)}</strong>
                </li>
                <li>
                  <span>Utilisateurs</span>
                  <strong>{quotaLabel(plan.maxUsers)}</strong>
                </li>
                <li>
                  <span>Fonctionnalités</span>
                  <strong>{plan.features.length || '—'}</strong>
                </li>
              </ul>
              <button
                className="opb-btn"
                disabled={busy || isCurrent}
                onClick={() => change(plan.code)}
              >
                {isCurrent ? 'Plan actuel' : `Choisir ${plan.name}`}
              </button>
            </div>
          );
        })}
      </div>
    </section>
  );
}
