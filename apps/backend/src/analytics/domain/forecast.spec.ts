import { forecastSales, linearTrendForecast, movingAverage } from './forecast';

describe('movingAverage', () => {
  it('moyenne sur la fenêtre disponible', () => {
    expect(movingAverage([100, 200, 300], 3)).toBe(200);
    expect(movingAverage([100, 200, 300, 400], 2)).toBe(350);
  });
  it('retourne 0 sur série vide', () => {
    expect(movingAverage([], 7)).toBe(0);
  });
});

describe('linearTrendForecast', () => {
  it('prolonge une tendance croissante', () => {
    const preds = linearTrendForecast([100, 200, 300, 400], 2);
    expect(preds).toEqual([500, 600]);
  });

  it('série plate → prévisions constantes', () => {
    const preds = linearTrendForecast([300, 300, 300], 3);
    expect(preds).toEqual([300, 300, 300]);
  });

  it('borne les prévisions à ≥ 0 (tendance décroissante)', () => {
    const preds = linearTrendForecast([100, 50, 10], 5);
    expect(preds.every((p) => p >= 0)).toBe(true);
  });

  it('série vide → zéros', () => {
    expect(linearTrendForecast([], 3)).toEqual([0, 0, 0]);
  });

  it('un seul point → répété', () => {
    expect(linearTrendForecast([250], 2)).toEqual([250, 250]);
  });
});

describe('forecastSales', () => {
  it('renvoie méthode, moyenne et prévisions', () => {
    const r = forecastSales([100, 200, 300], 2);
    expect(r.method).toBe('linear-trend');
    expect(r.dailyAverageMinor).toBe(200);
    expect(r.predictions).toHaveLength(2);
  });
});
