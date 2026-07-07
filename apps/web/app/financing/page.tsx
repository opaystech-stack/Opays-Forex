'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  api,
  formatMoney,
  toMinor,
  getToken,
  type CreditScoreResult,
  type LoanApplication,
  type InsuranceProduct,
  type InsuranceQuote,
  type InsurancePolicy,
} from '../../lib/api';

const CURRENCIES = ['USD', 'CDF', 'XOF', 'XAF', 'NGN', 'GHS'];

// Couleur de la jauge selon le grade (tokens design-system).
function gradeColor(grade: string): string {
  switch (grade) {
    case 'A':
      return 'var(--opb-success)';
    case 'B':
      return 'var(--opb-accent)';
    case 'C':
      return '#b8860b';
    default:
      return 'var(--opb-danger)';
  }
}

function ScoreGauge({ score, grade }: { score: number; grade: string }) {
  const ratio = Math.max(0, Math.min(1, score / 1000));
  const color = gradeColor(grade);
  // Demi-cercle conique pour visualiser 0..1000.
  const angle = Math.round(ratio * 180);
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 20, flexWrap: 'wrap' }}>
      <div
        aria-label={`Score de crédit ${score} sur 1000`}
        style={{
          position: 'relative',
          width: 180,
          height: 90,
          borderTopLeftRadius: 180,
          borderTopRightRadius: 180,
          overflow: 'hidden',
          background: `conic-gradient(from 270deg at 50% 100%, ${color} 0deg ${angle}deg, #e5e7eb ${angle}deg 180deg)`,
        }}
      >
        <div
          style={{
            position: 'absolute',
            left: 20,
            right: 20,
            bottom: 0,
            top: 20,
            background: 'var(--opb-surface)',
            borderTopLeftRadius: 160,
            borderTopRightRadius: 160,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'flex-end',
            paddingBottom: 4,
          }}
        >
          <span style={{ fontSize: '1.8rem', fontWeight: 700, color: 'var(--opb-primary)' }}>
            {score}
          </span>
          <span style={{ fontSize: '0.75rem', color: 'var(--opb-muted)' }}>/ 1000</span>
        </div>
      </div>
      <div>
        <div style={{ fontSize: '2.4rem', fontWeight: 700, color }}>{grade}</div>
        <div style={{ color: 'var(--opb-muted)' }}>Grade</div>
      </div>
    </div>
  );
}

export default function FinancingPage() {
  const [score, setScore] = useState<CreditScoreResult | null>(null);
  const [applications, setApplications] = useState<LoanApplication[]>([]);
  const [products, setProducts] = useState<InsuranceProduct[]>([]);
  const [policies, setPolicies] = useState<InsurancePolicy[]>([]);
  const [error, setError] = useState<string | null>(null);

  // Formulaire de demande de crédit.
  const [loanAmount, setLoanAmount] = useState('');
  const [loanCurrency, setLoanCurrency] = useState('USD');
  const [lastDecision, setLastDecision] = useState(false);

  // Formulaire d'assurance.
  const [productCode, setProductCode] = useState('');
  const [insuredAmount, setInsuredAmount] = useState('');
  const [termDays, setTermDays] = useState('90');
  const [quote, setQuote] = useState<InsuranceQuote | null>(null);

  const [requesting, setRequesting] = useState(false);

  const selectedProduct = useMemo(
    () => products.find((p) => p.code === productCode) ?? null,
    [products, productCode],
  );

  const router = useRouter();

  function handleAuthError(e: unknown) {
    const status = (e as { status?: number }).status;
    if (status === 401 || status === 403) {
      router.replace('/login');
      return true;
    }
    return false;
  }

  async function load() {
    setError(null);
    if (!getToken()) {
      router.replace('/login');
      return;
    }
    try {
      const [sc, apps, prods, pols] = await Promise.all([
        api.creditScore(),
        api.listLoanApplications(),
        api.insuranceProducts(),
        api.listPolicies(),
      ]);
      setScore(sc);
      setApplications(apps);
      setProducts(prods);
      setPolicies(pols);
      if (prods.length > 0 && !productCode) setProductCode(prods[0].code);
    } catch (e) {
      if (handleAuthError(e)) return;
      setError((e as Error).message);
    }
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function requestLoan(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const amountMinor = toMinor(loanAmount, loanCurrency);
    const duration = 30;
    if (amountMinor <= 0) {
      setError('Veuillez saisir un montant positif.');
      return;
    }
    setRequesting(true);
    try {
      await api.applyLoan({ requestedAmountMinor: amountMinor, currency: loanCurrency });
      setLoanAmount('');
      setLastDecision(true);
      setApplications(await api.listLoanApplications());
    } catch (e) {
      if (handleAuthError(e)) return;
      setError((e as Error).message);
    } finally {
      setRequesting(false);
    }
  }

  async function getQuote(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setQuote(null);
    const amountMinor = toMinor(insuredAmount, selectedProduct?.currency ?? 'USD');
    const days = parseInt(termDays || '0', 10);
    if (amountMinor <= 0 || days <= 0) {
      setError('Veuillez saisir un montant assuré et une durée valides.');
      return;
    }
    try {
      const q = await api.quoteInsurance({
        productCode,
        insuredAmountMinor: amountMinor,
        termDays: days,
      });
      setQuote(q);
    } catch (e) {
      if (handleAuthError(e)) return;
      setError((e as Error).message);
    }
  }

  async function subscribe() {
    setError(null);
    try {
      await api.subscribeInsurance({
        productCode,
        insuredAmountMinor: toMinor(insuredAmount, selectedProduct?.currency ?? 'USD'),
        termDays: parseInt(termDays || '0', 10),
      });
      setQuote(null);
      setInsuredAmount('');
      setPolicies(await api.listPolicies());
    } catch (e) {
      if (handleAuthError(e)) return;
      setError((e as Error).message);
    }
  }

  return (
    <section>
      <h1>Financement</h1>
      {error && <p className="opb-error">{error}</p>}

      {/* Carte score de crédit */}
      <div className="opb-card" style={{ marginBottom: 16 }}>
        <h3>Score de crédit</h3>
        {!score ? (
          <p>Chargement du score…</p>
        ) : (
          <>
            <ScoreGauge score={score.score} grade={score.grade} />
            <p style={{ marginTop: 12 }}>
              Niveau de risque : <strong>{score.riskBand}</strong> · Plafond estimé :{' '}
              <strong>{formatMoney(score.maxLoanMinor, loanCurrency)}</strong> · Durée conseillée :{' '}
              <strong>{score.recommendedTermDays} j</strong>
            </p>
            <h4 style={{ margin: '12px 0 4px', color: 'var(--opb-muted)' }}>Facteurs explicables</h4>
            <ul className="opb-list">
              {score.factors.map((f) => (
                <li key={f.name}>
                  <span>
                    {f.name} <small style={{ color: 'var(--opb-muted)' }}>(poids {Math.round(f.impact * 100)}%)</small>
                  </span>
                  <strong>{Math.round(f.value * 100)}%</strong>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>

      {/* Demande de crédit */}
      <div className="opb-card" style={{ marginBottom: 16 }}>
        <h3>Demande de micro-crédit</h3>
        <form onSubmit={requestLoan} style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <input
            className="opb-input"
            style={{ flex: 1, minWidth: 160, marginBottom: 0 }}
            placeholder="Montant souhaité"
            inputMode="decimal"
            value={loanAmount}
            onChange={(e) => setLoanAmount(e.target.value)}
          />
          <select
            className="opb-input"
            style={{ width: 'auto', marginBottom: 0 }}
            value={loanCurrency}
            onChange={(e) => setLoanCurrency(e.target.value)}
          >
            {CURRENCIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
          <button className="opb-btn" style={{ width: 'auto' }} type="submit" disabled={requesting}>
            {requesting ? 'Envoi…' : 'Demander'}
          </button>
        </form>

        {lastDecision && (
          <p style={{ marginTop: 12 }} className="opb-success">
            Demande envoyée. Consultez l’historique ci-dessous pour suivre sa décision.
          </p>
        )}

        {applications.length > 0 && (
          <>
            <h4 style={{ margin: '12px 0 4px', color: 'var(--opb-muted)' }}>Historique des demandes</h4>
            <ul className="opb-list">
              {applications.map((a) => (
                <li key={a.id}>
                  <span>
                    {formatMoney(a.requestedAmountMinor, a.currency)} — grade {a.grade}
                  </span>
                  <strong
                    style={{
                      color: a.status === 'APPROVED' || a.status === 'DISBURSED' ? 'var(--opb-success)' : 'var(--opb-danger)',
                    }}
                  >
                    {a.status}
                  </strong>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>

      {/* Micro-assurance */}
      <div className="opb-card">
        <h3>Micro-assurance</h3>

        <ul className="opb-list" style={{ marginBottom: 12 }}>
          {products.length === 0 && <li>Aucun produit disponible.</li>}
          {products.map((p) => (
            <li key={p.code}>
              <span>
                {p.name} <small style={{ color: 'var(--opb-muted)' }}>({p.coverageType})</small>
              </span>
              <strong>{p.currency}</strong>
            </li>
          ))}
        </ul>

        <form onSubmit={getQuote} style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <select
            className="opb-input"
            style={{ width: 'auto', marginBottom: 0 }}
            value={productCode}
            onChange={(e) => setProductCode(e.target.value)}
          >
            {products.map((p) => (
              <option key={p.code} value={p.code}>
                {p.name}
              </option>
            ))}
          </select>
          <input
            className="opb-input"
            style={{ flex: 1, minWidth: 140, marginBottom: 0 }}
            placeholder="Montant assuré"
            inputMode="decimal"
            value={insuredAmount}
            onChange={(e) => setInsuredAmount(e.target.value)}
          />
          <input
            className="opb-input"
            style={{ width: 120, marginBottom: 0 }}
            placeholder="Durée (j)"
            inputMode="numeric"
            value={termDays}
            onChange={(e) => setTermDays(e.target.value)}
          />
          <button className="opb-btn" style={{ width: 'auto' }} type="submit">
            Devis
          </button>
        </form>

        {quote && (
          <div style={{ marginTop: 12 }}>
            <p>
              Prime estimée :{' '}
              <strong>{formatMoney(quote.premiumMinor, quote.currency)}</strong> pour{' '}
              {formatMoney(quote.insuredAmountMinor, quote.currency)} sur {quote.termDays} j.
            </p>
            <button className="opb-btn" style={{ width: 'auto' }} onClick={subscribe} type="button">
              Souscrire
            </button>
          </div>
        )}

        {policies.length > 0 && (
          <>
            <h4 style={{ margin: '16px 0 4px', color: 'var(--opb-muted)' }}>Mes polices</h4>
            <ul className="opb-list">
              {policies.map((p) => (
                <li key={p.id}>
                  <span>
                    {p.productCode} — {formatMoney(p.insuredAmountMinor, p.currency)} (prime{' '}
                    {formatMoney(p.premiumMinor, p.currency)}) — jusqu'au {p.endDate}
                  </span>
                  <strong style={{ color: p.status === 'ACTIVE' ? 'var(--opb-success)' : 'var(--opb-muted)' }}>
                    {p.status}
                  </strong>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </section>
  );
}
