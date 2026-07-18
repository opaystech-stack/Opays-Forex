'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { api, getToken, type CountryProfile, type FxRate, type SubscriptionDto } from '../../lib/api';
import { usePermissions } from '../components/usePermissions';
import { FEATURE_LABELS } from '../../lib/api';
import StoreForm from '../components/StoreForm';

const LOCALE_LABELS: Record<string, string> = { fr: 'Français', en: 'English' };

const PREF_COUNTRY_KEY = 'opb_pref_country';
const PREF_CURRENCY_KEY = 'opb_pref_currency';

export default function SettingsPage() {
  const router = useRouter();
  const { user, features, subscription } = usePermissions();
  const [countries, setCountries] = useState<CountryProfile[]>([]);
  const [countryCode, setCountryCode] = useState('');
  const [locale, setLocale] = useState('');
  const [currency, setCurrency] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [fx, setFx] = useState<FxRate | null>(null);
  const [fxError, setFxError] = useState<string | null>(null);
  const [sub, setSub] = useState<SubscriptionDto | null>(subscription);

  const [stores, setStores] = useState<Array<{ id: string; name: string; location?: string | null; latitude?: number | null; longitude?: number | null; createdAt: string }>>([]);
  const [editingStore, setEditingStore] = useState<typeof stores[number] | null>(null);
  const [showStoreForm, setShowStoreForm] = useState(false);

  useEffect(() => { if (subscription) setSub(subscription); }, [subscription]);

  const selected = useMemo(() => countries.find((c) => c.code === countryCode) ?? null, [countries, countryCode]);

  useEffect(() => {
    if (!getToken()) { router.replace('/login'); return; }
    api.listCountries().then((list) => {
      setCountries(list);
      if (list.length === 0) return;
      const savedCountry = typeof window !== 'undefined' ? window.localStorage.getItem(PREF_COUNTRY_KEY) : null;
      const savedCurrency = typeof window !== 'undefined' ? window.localStorage.getItem(PREF_CURRENCY_KEY) : null;
      const initial = list.find((c) => c.code === savedCountry) ?? list[0];
      setCountryCode(initial.code);
      setLocale(initial.defaultLocale);
      setCurrency(savedCurrency ?? initial.defaultCurrency);
    }).catch((e) => {
      const status = (e as { status?: number }).status;
      if (status === 401 || status === 403) { router.replace('/login'); return; }
      setError((e as Error).message);
    });
    api.stores().then(setStores).catch(() => {});
  }, [router]);

  useEffect(() => {
    if (typeof window !== 'undefined' && countryCode) window.localStorage.setItem(PREF_COUNTRY_KEY, countryCode);
  }, [countryCode]);

  useEffect(() => {
    if (!currency) return;
    if (typeof window !== 'undefined') window.localStorage.setItem(PREF_CURRENCY_KEY, currency);
    setFx(null); setFxError(null);
    if (currency === 'USD') return;
    api.getFxRate(currency, 'USD').then(setFx).catch((e) => setFxError((e as Error).message));
  }, [currency]);

  function selectCountry(code: string) {
    setCountryCode(code);
    const profile = countries.find((c) => c.code === code);
    if (profile) { setLocale(profile.defaultLocale); setCurrency(profile.defaultCurrency); }
  }

  const currencyOptions = useMemo(() => {
    const set = new Set<string>(['USD']);
    countries.forEach((c) => set.add(c.defaultCurrency));
    return Array.from(set);
  }, [countries]);

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold text-opb-primary">Paramètres</h1>
      {error && <p className="text-red-500 bg-red-50 rounded-xl px-4 py-3">{error}</p>}

      {/* Abonnement & fonctionnalités */}
      <section className="bg-white rounded-xl shadow-sm border border-gray-100 p-5">
        <h2 className="text-lg font-semibold text-opb-primary mb-4">Abonnement</h2>
        {sub ? (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-gray-500">Plan actuel</p>
                <p className="text-xl font-bold text-opb-primary">{sub.plan.name}</p>
              </div>
              <span className={`px-3 py-1 rounded-full text-xs font-semibold ${sub.status === 'ACTIVE' ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-700'}`}>
                {sub.status}
              </span>
            </div>
            <div>
              <p className="text-sm text-gray-500 mb-2">Fonctionnalités activées</p>
              <div className="flex flex-wrap gap-2">
                {features.length === 0 && <span className="text-sm text-gray-400">Aucune fonctionnalité liste.</span>}
                {features.map((f) => (
                  <span key={f} className="px-3 py-1 rounded-full bg-opb-accent/10 text-opb-accent text-sm font-medium">
                    {FEATURE_LABELS[f] ?? f}
                  </span>
                ))}
              </div>
            </div>
          </div>
        ) : (
          <p className="text-gray-400 text-sm">Chargement de l'abonnement…</p>
        )}
      </section>

      {/* Mon compte */}
      <section className="bg-white rounded-xl shadow-sm border border-gray-100 p-5">
        <h2 className="text-lg font-semibold text-opb-primary mb-4">Mon compte</h2>
        <div className="flex items-center gap-4">
          <div className="w-12 h-12 rounded-full bg-opb-accent/10 flex items-center justify-center text-lg font-bold text-opb-accent">
            {(user?.name ?? '?').charAt(0).toUpperCase()}
          </div>
          <div>
            <p className="font-medium text-opb-primary">{user?.name}</p>
            <p className="text-sm text-gray-400">{user?.phone} · {user?.role}</p>
          </div>
        </div>
      </section>

      {/* Localisation */}
      <section className="bg-white rounded-xl shadow-sm border border-gray-100 p-5">
        <h2 className="text-lg font-semibold text-opb-primary mb-4">Localisation</h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label className="block text-sm text-gray-500 mb-1">Pays</label>
            <select className="w-full px-4 py-2.5 rounded-xl border border-gray-300 text-sm focus:outline-none focus:ring-2 focus:ring-opb-accent" value={countryCode} onChange={(e) => selectCountry(e.target.value)}>
              {countries.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-sm text-gray-500 mb-1">Langue</label>
            <select className="w-full px-4 py-2.5 rounded-xl border border-gray-300 text-sm focus:outline-none focus:ring-2 focus:ring-opb-accent" value={locale} onChange={(e) => setLocale(e.target.value)}>
              {['fr', 'en'].map((l) => <option key={l} value={l}>{LOCALE_LABELS[l] ?? l}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-sm text-gray-500 mb-1">Devise</label>
            <select className="w-full px-4 py-2.5 rounded-xl border border-gray-300 text-sm focus:outline-none focus:ring-2 focus:ring-opb-accent" value={currency} onChange={(e) => setCurrency(e.target.value)}>
              {currencyOptions.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </div>
        </div>

        {selected && (
          <div className="mt-5 pt-5 border-t border-gray-100 space-y-2">
            <p className="text-xs text-gray-400 uppercase tracking-wider mb-2">Aperçu fiscal & horaire</p>
            <div className="grid grid-cols-2 md:grid-cols-3 gap-3 text-sm">
              <div className="flex justify-between"><span className="text-gray-500">TVA</span><strong className="text-opb-primary">{selected.vatRatePercent} %</strong></div>
              <div className="flex justify-between"><span className="text-gray-500">Fuseau</span><strong className="text-opb-primary">{selected.timezone}</strong></div>
              <div className="flex justify-between"><span className="text-gray-500">{selected.taxIdLabel}</span><strong className="text-opb-primary">—</strong></div>
              <div className="flex justify-between"><span className="text-gray-500">Devise déf.</span><strong className="text-opb-primary">{selected.defaultCurrency}</strong></div>
              <div className="flex justify-between col-span-2">
                <span className="text-gray-500">Taux ({currency} → USD)</span>
                <strong className="text-opb-primary">{currency === 'USD' ? '1.000000' : fx ? (fx.rateMicro / 1_000_000).toFixed(6) : fxError ? '—' : '…'}</strong>
              </div>
            </div>
          </div>
        )}
      </section>

      {/* Mes boutiques (géolocalisées pour le matching B2B2C) */}
      <section className="bg-white rounded-xl shadow-sm border border-gray-100 p-5">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-lg font-semibold text-opb-primary">Mes boutiques</h2>
          {!showStoreForm && (
            <button
              onClick={() => { setEditingStore(null); setShowStoreForm(true); }}
              className="text-sm font-semibold text-opb-accent hover:underline"
            >
              + Ajouter une boutique
            </button>
          )}
        </div>

        {showStoreForm ? (
          <div className="space-y-3">
            <StoreForm
              store={editingStore}
              onSaved={() => {
                setShowStoreForm(false);
                setEditingStore(null);
                api.stores().then(setStores).catch(() => {});
              }}
            />
            <button
              onClick={() => { setShowStoreForm(false); setEditingStore(null); }}
              className="text-xs text-gray-400 hover:underline"
            >
              Annuler
            </button>
          </div>
        ) : (
          <div className="space-y-3">
            {stores.length === 0 && (
              <p className="text-sm text-gray-400">
                Aucune boutique. Ajoutez-en une et renseignez sa position GPS pour apparaître
                dans le matching B2B2C.
              </p>
            )}
            {stores.map((s) => (
              <div key={s.id} className="flex items-center justify-between p-3 rounded-xl border border-gray-100">
                <div>
                  <p className="font-medium text-opb-primary">{s.name}</p>
                  <p className="text-xs text-gray-400">
                    {s.location ?? '—'}
                    {s.latitude != null && s.longitude != null
                      ? ` · 📍 ${s.latitude.toFixed(4)}, ${s.longitude.toFixed(4)}`
                      : ' · position non renseignée'}
                  </p>
                </div>
                <button
                  onClick={() => { setEditingStore(s); setShowStoreForm(true); }}
                  className="text-sm font-semibold text-opb-accent hover:underline"
                >
                  Modifier
                </button>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
