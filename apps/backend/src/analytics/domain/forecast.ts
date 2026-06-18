/** Prévision de ventes — logique pure (testable, sans dépendance framework). */

export function movingAverage(values: number[], window: number): number {
  if (values.length === 0) return 0;
  const w = Math.min(window, values.length);
  const slice = values.slice(values.length - w);
  return Math.round(slice.reduce((a, b) => a + b, 0) / w);
}

/**
 * Prévision par régression linéaire (moindres carrés) sur l'historique journalier.
 * Renvoie `horizon` valeurs prédites, bornées à ≥ 0.
 */
export function linearTrendForecast(values: number[], horizon: number): number[] {
  const n = values.length;
  if (horizon <= 0) return [];
  if (n === 0) return new Array(horizon).fill(0);
  if (n === 1) {
    return new Array(horizon).fill(Math.max(0, Math.round(values[0])));
  }

  const meanX = (n - 1) / 2;
  const meanY = values.reduce((a, b) => a + b, 0) / n;
  let num = 0;
  let den = 0;
  for (let i = 0; i < n; i++) {
    num += (i - meanX) * (values[i] - meanY);
    den += (i - meanX) ** 2;
  }
  const slope = den === 0 ? 0 : num / den;
  const intercept = meanY - slope * meanX;

  const predictions: number[] = [];
  for (let k = 1; k <= horizon; k++) {
    const x = n - 1 + k;
    predictions.push(Math.max(0, Math.round(intercept + slope * x)));
  }
  return predictions;
}

export interface ForecastResult {
  method: string;
  dailyAverageMinor: number;
  predictions: number[];
}

export function forecastSales(dailyTotals: number[], horizon: number): ForecastResult {
  return {
    method: 'linear-trend',
    dailyAverageMinor: movingAverage(dailyTotals, 7),
    predictions: linearTrendForecast(dailyTotals, horizon),
  };
}
