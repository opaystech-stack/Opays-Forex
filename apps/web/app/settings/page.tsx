'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { api, getToken, type CountryProfile, type FxRate } from '../../lib/api';

const LOCALE_LABELS: Record<string, string> = {
  fr: 'Français',
  en: 'English',
};

// Clés de persistance locale (préférences offline-first, non bloquantes).
const PREF_COUNTRY_KEY = 'opb_pref_country';
const PREF_CURRENCY_KEY = 'opb_pref_currency';

export default function SettingsPage() {
  const router = useRouter();
  const [countries, setCountries] = useState<CountryProfile[]>([]);
  const [countryCode, setCountryCode] = useState('');
  const [locale, setLocale] = useState('');
  const [currency, setCurrency] = useState('');
  const [error, setError] = useState<string | null>(null);

  // Aperçu du taux de change vers la devise de référence (USD).
  const [fx, setFx] = useState<FxRate | null>(null);
  const [fxError, setFxError] = useState<string | null>(null);

  const selected = useMemo(
    () => countries.find((c) => c.code === countryCode) ?? null,
    [countries, countryCode],
  );

  useEffect(() => {
    if (!getToken()) {
      router.replace('/login');
      return;
    }
    api
      .listCountries()
      .then((list) => {
        setCountries(list);
        if (list.length === 0) return;
        const savedCountry =
          typeof window !== 'undefined'
            ? window.localStorage.getItem(PREF_COUNTRY_KEY)
            : null;
        const savedCurrency =
          typeof window !== 'undefined'
            ? window.localStorage.getItem(PREF_CURRENCY_KEY)
            : null;
        const initial = list.find((c) => c.code === savedCountry) ?? list[0];
        setCountryCode(initial.code);
        setLocale(initial.defaultLocale);
        setCurrency(savedCurrency ?? initial.defaultCurrency);
      })
      .catch((e) => {
        const status = (e as { status?: number }).status;
        if (status === 401 || status === 403) {
          router.replace('/login');
          return;
        }
        setError((e as Error).message);
      });
  }, [router]);

  // Persiste pays + devise et rafraîchit l'aperçu du taux de change.
  useEffect(() => {
    if (typeof window !== 'undefined' && countryCode) {
      window.localStorage.setItem(PREF_COUNTRY_KEY, countryCode);
    }
  }, [countryCode]);

  useEffect(() => {
    if (!currency) return;
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(PREF_CURRENCY_KEY, currency);
    }
    // Taux indicatif vers USD (identité si déjà en USD).
    setFx(null);
    setFxError(null);
    if (currency === 'USD') return;
    api
      .getFxRate(currency, 'USD')
      .then(setFx)
      .catch((e) => setFxError((e as Error).message));
  }, [currency]);

  // Aligne langue et devise par défaut lors d'un changement de pays.
  function selectCountry(code: string) {
    setCountryCode(code);
    const profile = countries.find((c) => c.code === code);
    if (profile) {
      setLocale(profile.defaultLocale);
      setCurrency(profile.defaultCurrency);
    }
  }

  // Devises proposées : devise du pays + référence USD.
  const currencyOptions = useMemo(() => {
    const set = new Set<string>(['USD']);
    countries.forEach((c) => set.add(c.defaultCurrency));
    return Array.from(set);
  }, [countries]);

  return (
    <section>
      <h1>Paramètres</h1>
      {error && <p className="opb-error">{error}</p>}

      <div className="opb-grid" style={{ gridTemplateColumns: '1fr' }}>
        <div className="opb-card">
          <h3>Localisation</h3>

          <label style={{ display: 'block', marginBottom: 4, color: 'var(--opb-muted)' }}>Pays</label>
          <select
            className="opb-input"
            value={countryCode}
            onChange={(e) => selectCountry(e.target.value)}
          >
            {countries.map((c) => (
              <option key={c.code} value={c.code}>
                {c.name}
              </option>
            ))}
          </select>

          <label style={{ display: 'block', marginBottom: 4, color: 'var(--opb-muted)' }}>Langue</label>
          <select className="opb-input" value={locale} onChange={(e) => setLocale(e.target.value)}>
            {['fr', 'en'].map((l) => (
              <option key={l} value={l}>
                {LOCALE_LABELS[l] ?? l}
              </option>
            ))}
          </select>

          <label style={{ display: 'block', marginBottom: 4, color: 'var(--opb-muted)' }}>Devise</label>
          <select
            className="opb-input"
            value={currency}
            onChange={(e) => setCurrency(e.target.value)}
          >
            {currencyOptions.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>

        <div className="opb-card">
          <h3>Aperçu fiscal &amp; horaire</h3>
          {!selected ? (
            <p>Sélectionnez un pays.</p>
          ) : (
            <ul className="opb-list">
              <li>
                <span>Taux de TVA</span>
                <strong>{selected.vatRatePercent} %</strong>
              </li>
              <li>
                <span>Fuseau horaire</span>
                <strong>{selected.timezone}</strong>
              </li>
              <li>
                <span>{selected.taxIdLabel}</span>
                <strong>—</strong>
              </li>
              <li>
                <span>Devise par défaut</span>
                <strong>{selected.defaultCurrency}</strong>
              </li>
              <li>
                <span>Langue par défaut</span>
                <strong>{LOCALE_LABELS[selected.defaultLocale] ?? selected.defaultLocale}</strong>
              </li>
              <li>
                <span>Taux de change ({currency} → USD)</span>
                <strong>
                  {currency === 'USD'
                    ? '1.000000'
                    : fx
                      ? (fx.rateMicro / 1_000_000).toFixed(6)
                      : fxError
                        ? '—'
                        : '…'}
                </strong>
              </li>
            </ul>
          )}
        </div>
      </div>
    </section>
  );
}
