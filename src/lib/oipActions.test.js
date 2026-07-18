import { describe, it, expect } from 'vitest';
import {
  normalizeOipActions,
  oipActionLabel,
  isKnownOipAction,
  OIP_ACTION_TYPES,
} from '../lib/oipActions.js';

describe('oipActions (frontend mapping)', () => {
  it('normalizeOipActions remappe les anciens types', () => {
    expect(
      normalizeOipActions([
        { type: 'navigate', target: 'clients' },
        { type: 'clickText', text: 'Nouveau' },
        { type: 'fillText', placeholder: 'Nom', value: 'Mo' },
        { type: 'wait', duration: 800 },
      ])
    ).toEqual([
      { type: 'navigate_to', target: 'clients' },
      { type: 'click', text: 'Nouveau' },
      { type: 'fill', placeholder: 'Nom', value: 'Mo' },
      { type: 'wait', duration_ms: 800 },
    ]);
  });

  it('normalizeOipActions conserve les actions OIP natives', () => {
    const a = [{ type: 'api_call', method: 'POST', path: '/api/customers', body: {} }];
    expect(normalizeOipActions(a)).toEqual(a);
  });

  it('oipActionLabel produit un libellé lisible', () => {
    expect(oipActionLabel({ type: 'navigate_to', target: 'wallets' })).toMatch(/wallets/);
    expect(oipActionLabel({ type: 'api_call', method: 'POST', path: '/api/invoices' })).toMatch(/POST.*invoices/);
    expect(oipActionLabel({ type: 'notify', text: 'ok' })).toBe('Message : ok');
  });

  it('isKnownOipAction valide le vocabulaire', () => {
    for (const t of OIP_ACTION_TYPES) expect(isKnownOipAction({ type: t })).toBe(true);
    expect(isKnownOipAction({ type: 'hack' })).toBe(false);
    expect(isKnownOipAction(null)).toBe(false);
  });
});
