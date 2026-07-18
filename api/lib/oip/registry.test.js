import { describe, it, expect } from 'vitest';
import {
  INTENTS,
  INTENT_IDS,
  PAGE_TARGETS,
  OIP_ACTIONS,
  SAFE_API_PREFIXES,
  getIntent,
  buildManifest,
  compileActions,
  legacyToOip,
  validateOipPayload,
  intentSystemPrompt,
} from './registry.js';

describe('OIP registry', () => {
  it('expose les intentions de référence', () => {
    expect(INTENTS.length).toBeGreaterThanOrEqual(7);
    expect(INTENT_IDS).toContain('navigate_to');
    expect(INTENT_IDS).toContain('create_customer');
    expect(INTENT_IDS).toContain('draft_transaction');
    expect(INTENT_IDS).toContain('check_balances');
  });

  it('buildManifest produit un manifest OIP cohérent', () => {
    const m = buildManifest({ baseUrl: 'https://x/api' });
    expect(m.protocol).toBe('open-intent-protocol');
    expect(m.version).toBe('1.0');
    expect(m.app.baseUrl).toBe('https://x/api');
    expect(m.actions).toBe(OIP_ACTIONS);
    expect(m.intents).toBe(INTENTS);
  });

  it('getIntent résout par id', () => {
    expect(getIntent('create_customer')?.id).toBe('create_customer');
    expect(getIntent('nope')).toBeNull();
  });

  it('compileActions résout les templates et prune les optionnels manquants', () => {
    const { ok, actions } = compileActions('draft_transaction', {
      type: 'send',
      amount_sent: 100,
      currency_sent: 'USD',
      // amount_received / currency_received / rate / customer omis
    });
    expect(ok).toBe(true);
    const call = actions[0];
    expect(call.type).toBe('api_call');
    expect(call.path).toBe('/api/transactions');
    expect(call.body.status).toBe('draft');
    expect(call.body.amount_sent).toBe(100);
    expect(call.body.currency_sent).toBe('USD');
    // optionnels non fournis -> absents du body
    expect(call.body).not.toHaveProperty('amount_received');
    expect(call.body).not.toHaveProperty('rate');
    expect(call.body).not.toHaveProperty('customer_name');
  });

  it('legacyToOip mappe les anciens types', () => {
    const mapped = legacyToOip([
      { type: 'navigate', target: 'clients' },
      { type: 'clickText', text: 'Nouveau client' },
      { type: 'fillText', placeholder: 'Ex: Jean', value: 'Modeste' },
      { type: 'wait', duration: 800 },
    ]);
    expect(mapped).toEqual([
      { type: 'navigate_to', target: 'clients' },
      { type: 'click', text: 'Nouveau client' },
      { type: 'fill', placeholder: 'Ex: Jean', value: 'Modeste' },
      { type: 'wait', duration_ms: 800 },
    ]);
  });

  it('validateOipPayload accepte un payload OIP valide', () => {
    const { valid, errors } = validateOipPayload({
      response: 'OK',
      intent: 'create_customer',
      actions: [
        { type: 'navigate_to', target: 'clients' },
        { type: 'api_call', method: 'POST', path: '/api/customers', body: { name: 'Modeste' } },
        { type: 'notify', text: 'Client créé', level: 'success' },
      ],
    });
    expect(valid).toBe(true);
    expect(errors).toHaveLength(0);
  });

  it('validateOipPayload rejette un chemin API non autorisé', () => {
    const { valid, errors } = validateOipPayload({
      response: 'x',
      actions: [{ type: 'api_call', method: 'POST', path: '/api/auth/login', body: {} }],
    });
    expect(valid).toBe(false);
    expect(errors.join(' ')).toMatch(/non autorisé/);
  });

  it('validateOipPayload rejette un type d’action inconnu', () => {
    const { valid, errors } = validateOipPayload({
      response: 'x',
      actions: [{ type: 'hack', target: 'x' }],
    });
    expect(valid).toBe(false);
    expect(errors.join(' ')).toMatch(/inconnu/);
  });

  it('validateOipPayload exige target valide pour navigate_to', () => {
    const { valid } = validateOipPayload({
      response: 'x',
      actions: [{ type: 'navigate_to', target: 'page_inexistante' }],
    });
    expect(valid).toBe(false);
  });

  it('intentSystemPrompt embarque les intentions et chemins sûrs', () => {
    const p = intentSystemPrompt();
    expect(p).toMatch(/open-intent-protocol/i);
    expect(p).toMatch(/draft_transaction/);
    SAFE_API_PREFIXES.forEach((pfx) => expect(p).toContain(pfx));
    PAGE_TARGETS.forEach((t) => expect(p).toContain(t));
  });
});
