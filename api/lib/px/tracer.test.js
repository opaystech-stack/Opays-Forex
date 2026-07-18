import { describe, it, expect } from 'vitest';
import { createTracer } from './tracer.js';

describe('PX tracer', () => {
  it('enregistre et liste les traces (plus récent en tête)', () => {
    const t = createTracer({ max: 10 });
    t.record({ intent: 'create_customer', model: 'kimi', status: 'success', durationMs: 120 });
    t.record({ intent: 'navigate_to', model: 'kimi', status: 'failure', error: 'boom', durationMs: 50 });
    const list = t.list();
    expect(list).toHaveLength(2);
    expect(list[0].intent).toBe('navigate_to'); // le plus récent
    expect(list[0].traceId).toBeTruthy();
  });

  it('respecte la limite max (ring buffer)', () => {
    const t = createTracer({ max: 3 });
    for (let i = 0; i < 5; i++) t.record({ intent: 'x', status: 'success', durationMs: 10 });
    expect(t.list()).toHaveLength(3);
  });

  it('calcule les stats et détecte une anomalie de taux d’échec', () => {
    const t = createTracer({ max: 100, failureThreshold: 0.25 });
    for (let i = 0; i < 4; i++) t.record({ intent: 'a', status: 'failure', durationMs: 10 });
    const s = t.stats();
    expect(s.count).toBe(4);
    expect(s.failureRate).toBe(1);
    expect(s.anomaly).toBe(true);
  });

  it('ne signale pas d’anomalie en fonctionnement nominal', () => {
    const t = createTracer({ max: 100 });
    for (let i = 0; i < 10; i++) t.record({ intent: 'navigate_to', status: 'success', durationMs: 200 });
    const s = t.stats();
    expect(s.anomaly).toBe(false);
    expect(s.successRate).toBe(1);
    expect(s.intentBreakdown.navigate_to).toBe(10);
  });

  it('reset vide le buffer', () => {
    const t = createTracer();
    t.record({ intent: 'x', status: 'success', durationMs: 1 });
    t.reset();
    expect(t.list()).toHaveLength(0);
    expect(t.stats().count).toBe(0);
  });
});
