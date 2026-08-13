// ---------------------------------------------------------------------------
// Logique PURE de la Trading Console (aucun import React / contexte).
// Extraction 100% testable des calculs de conversion croisée, de la résolution
// des devises cibles et de la génération des séries de tendance (sparkline).
// ---------------------------------------------------------------------------

// Taux de change de secours (mode démo / données hors-ligne). Aligne sur les
// constantes de AppContext.jsx pour rester cohérent avec le reste de l'app.
export const FALLBACK_RATES = [
  { currency: 'USD', rate_to_usd: 1 },
  { currency: 'EUR', rate_to_usd: 0.92 },
  { currency: 'CDF', rate_to_usd: 2500.0 },
  { currency: 'UGX', rate_to_usd: 3750.0 },
  { currency: 'KES', rate_to_usd: 130.0 },
  { currency: 'TZS', rate_to_usd: 2600.0 },
  { currency: 'RWF', rate_to_usd: 1300.0 },
  { currency: 'BIF', rate_to_usd: 2850.0 },
  { currency: 'FCFA', rate_to_usd: 600.0 },
];

// Renvoie le taux `rate_to_usd` d'une devise (nombre de `currency` pour 1 USD).
// USD vaut toujours 1. Retourne NaN si la devise est inconnue / taux invalide.
export const rateOf = (currency, rates = []) => {
  if (currency === 'USD') return 1;
  const entry = (rates || []).find((r) => r.currency === currency);
  const v = entry ? Number(entry.rate_to_usd) : NaN;
  return Number.isFinite(v) && v > 0 ? v : NaN;
};

// Conversion croisée via pivot USD.
// amount(from) -> USD -> amount(to). Retourne NaN si un taux manque.
// Exemple : convert(100, 'USD', 'EUR', rates) avec EUR rate 0.92 => 92.
export const convertCross = (amount, from, to, rates = []) => {
  const a = Number(amount);
  if (!Number.isFinite(a)) return NaN;
  if (from === to) return a;
  const rFrom = rateOf(from, rates);
  const rTo = rateOf(to, rates);
  if (!Number.isFinite(rFrom) || !Number.isFinite(rTo)) return NaN;
  // (amount / rFrom) = valeur en USD ; * rTo = valeur en devise cible.
  return (a / rFrom) * rTo;
};

// Résout la liste des 3 devises cibles à afficher dans le convertisseur.
// Priorité : les 3 premières devises des caisses (wallets) distinctes de la
// devise source ; complété par FALLBACK_RATES. Toujours 3 entrées uniques,
// jamais la devise source.
export const resolveTargets = (sourceCurrency, wallets = [], rates = []) => {
  const seen = new Set([sourceCurrency]);
  const out = [];
  const push = (cur) => {
    if (!cur || seen.has(cur)) return;
    seen.add(cur);
    out.push(cur);
  };
  for (const w of wallets || []) {
    if (out.length >= 3) break;
    push(w.currency);
  }
  // Complète avec les taux connus (puis le fallback) si moins de 3 caisses.
  const pool = [...(rates || []), ...FALLBACK_RATES];
  for (const r of pool) {
    if (out.length >= 3) break;
    push(r.currency);
  }
  return out.slice(0, 3);
};

// --- Série de tendance (sparkline) ----------------------------------------
// Génère une série de `count` points autour de `current` (taux courant),
// avec une dérive (drift) et un bruit pseudo-aléatoire DÉTERMINISTE (seeded),
// de sorte que le sparkline d'une même devise soit stable d'un rendu à l'autre.
// La tendance (signe de last - first) pilote la couleur vert/rouge.
const seededNoise = (seed) => {
  // Générateur congruentiel linéaire simple — déterministe, sans Math.random.
  let s = seed >>> 0 || 1;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296; // [0,1)
  };
};

const seedFrom = (currency) => {
  let h = 0;
  for (let i = 0; i < String(currency).length; i += 1) {
    h = (h * 31 + String(currency).charCodeAt(i)) >>> 0;
  }
  return h;
};

// Renvoie { points: number[], trend: 1|-1|0, first, last }.
export const buildTrendSeries = (currency, current, { count = 24 } = {}) => {
  const c = Number(current);
  if (!Number.isFinite(c) || c <= 0) {
    return { points: [], trend: 0, first: 0, last: 0 };
  }
  const rand = seededNoise(seedFrom(currency));
  // Dérive en [-2%, +2%] déterminée par la devise ; volatilité ~1% par point.
  const driftPct = (rand() - 0.5) * 0.04;
  const volPct = 0.01;
  const pts = [];
  let v = c;
  // On construit à rebours : le DERNIER point est le taux courant.
  for (let i = 0; i < count; i += 1) {
    pts.unshift(v);
    // recule d'un pas : v_prev ≈ v / (1 + drift + bruit)
    const step = driftPct / count + (rand() - 0.5) * 2 * volPct;
    v = v / (1 + step);
  }
  const first = pts[0];
  const last = pts[pts.length - 1];
  const trend = last > first ? 1 : last < first ? -1 : 0;
  return { points: pts, trend, first, last };
};

// Variation en % entre le premier et le dernier point (base first).
// Retourne null si non significative.
export const trendPct = (series) => {
  if (!series || !series.first) return null;
  return ((series.last - series.first) / Math.abs(series.first)) * 100;
};
