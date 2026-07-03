import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import {
  getConfiguredMethods,
  readPaymentConfig,
  isCopyable,
} from './paymentConfig';

const RUNS = { numRuns: 100 };

// --- Générateurs partagés ---------------------------------------------------

// Une adresse quelconque : chaîne (vide, espaces, texte) ou valeur non-chaîne.
const anyAddress = fc.oneof(
  fc.string({ maxLength: 100 }),
  fc.constant(''),
  fc.constant('   '),
  fc.constant(null),
  fc.constant(undefined),
  fc.integer(),
  fc.boolean(),
);

// Une entrée Mobile Money valide (label, number, currency optionnels).
const momoEntryArb = fc.record({
  label: fc.oneof(fc.constant(undefined), fc.string({ maxLength: 30 })),
  number: fc.oneof(fc.constant(undefined), fc.string({ maxLength: 20 })),
  currency: fc.oneof(fc.constant(undefined), fc.constantFrom('XAF', 'XOF', 'CDF', 'USD')),
});

// Une configuration brute complète.
const rawConfigArb = fc.record({
  bitcoin: fc.oneof(fc.constant(undefined), fc.string({ maxLength: 100 })),
  lightning: fc.oneof(fc.constant(undefined), fc.string({ maxLength: 100 })),
  usdt: fc.oneof(fc.constant(undefined), fc.string({ maxLength: 100 })),
  usdtNetwork: fc.oneof(fc.constant(undefined), fc.constantFrom('TRC20', 'ERC20', 'BEP20')),
  mobileMoney: fc.oneof(
    fc.constant(undefined),
    fc.array(momoEntryArb, { maxLength: 5 }),
  ),
});

// Un objet d'environnement Vite-like.
const envArb = fc.record({
  VITE_PAY_BTC_ADDRESS: fc.oneof(fc.constant(undefined), fc.string({ maxLength: 100 })),
  VITE_PAY_LIGHTNING: fc.oneof(fc.constant(undefined), fc.string({ maxLength: 100 })),
  VITE_PAY_USDT_ADDRESS: fc.oneof(fc.constant(undefined), fc.string({ maxLength: 100 })),
  VITE_PAY_USDT_NETWORK: fc.oneof(fc.constant(undefined), fc.constantFrom('TRC20', 'ERC20', 'BEP20')),
  VITE_PAY_MOMO: fc.oneof(
    fc.constant(undefined),
    fc.constant(''),
    fc.constant('[{"label":"Orange","number":"+237600000000","currency":"XAF"}]'),
    fc.constant('[{"label":"M-Pesa","number":"+254700000000","currency":"KES"}]'),
    fc.constant('invalid-json'),
    fc.constant('{}'),
  ),
});

// --- Property 1 : isCopyable ------------------------------------------------

describe('paymentConfig — Property 1 : isCopyable', () => {
  // Feature: paid-access-control, Property 1: isCopyable retourne true si et
  // seulement si l'adresse est une chaîne non vide après nettoyage.
  it('isCopyable(address) === (clean(address) !== "")', () => {
    fc.assert(
      fc.property(anyAddress, (address) => {
        const clean = typeof address === 'string' ? address.trim() : '';
        const expected = clean !== '';
        expect(isCopyable(address)).toBe(expected);
      }),
      RUNS,
    );
  });

  // Feature: paid-access-control, Property 2: une chaîne ne contenant que des
  // espaces n'est pas copiable.
  it('une chaîne ne contenant que des espaces n\'est pas copiable', () => {
    fc.assert(
      fc.property(
        fc.array(fc.constantFrom(' ', '\t', '\n'), { minLength: 1, maxLength: 10 })
          .map((chars) => chars.join('')),
        (whitespace) => {
          expect(isCopyable(whitespace)).toBe(false);
        },
      ),
      RUNS,
    );
  });

  // Feature: paid-access-control, Property 3: null, undefined, nombre, booléen
  // ne sont pas copiables.
  it('null, undefined, nombre, booléen ne sont pas copiables', () => {
    fc.assert(
      fc.property(
        fc.oneof(
          fc.constant(null),
          fc.constant(undefined),
          fc.integer(),
          fc.boolean(),
          fc.array(fc.anything()),
        ),
        (value) => {
          expect(isCopyable(value)).toBe(false);
        },
      ),
      RUNS,
    );
  });
});

// --- Property 2 : getConfiguredMethods --------------------------------------

describe('paymentConfig — Property 2 : getConfiguredMethods', () => {
  // Feature: paid-access-control, Property 4: getConfiguredMethods retourne
  // { methods: [], anyConfigured: false } pour null, undefined, ou non-objet.
  it('null/undefined/non-objet → { methods: [], anyConfigured: false }', () => {
    fc.assert(
      fc.property(
        fc.oneof(
          fc.constant(null),
          fc.constant(undefined),
          fc.constant(42),
          fc.constant('string'),
          fc.constant(true),
        ),
        (rawConfig) => {
          const result = getConfiguredMethods(rawConfig);
          expect(result).toEqual({ methods: [], anyConfigured: false });
        },
      ),
      RUNS,
    );
  });

  // Feature: paid-access-control, Property 5: tout moyen dont l'adresse est
  // vide après nettoyage est exclu (R4.9).
  it('tout moyen à adresse vide est exclu (R4.9)', () => {
    fc.assert(
      fc.property(
        fc.record({
          bitcoin: fc.oneof(fc.constant(''), fc.constant('   '), fc.constant(undefined)),
          lightning: fc.oneof(fc.constant(''), fc.constant('   '), fc.constant(undefined)),
          usdt: fc.oneof(fc.constant(''), fc.constant('   '), fc.constant(undefined)),
          mobileMoney: fc.oneof(
            fc.constant([]),
            fc.constant([{ number: '' }, { number: '   ' }]),
          ),
        }),
        (config) => {
          const result = getConfiguredMethods(config);
          expect(result.methods).toHaveLength(0);
          expect(result.anyConfigured).toBe(false);
        },
      ),
      RUNS,
    );
  });

  // Feature: paid-access-control, Property 6: Bitcoin configuré → méthode
  // bitcoin présente avec l'adresse nettoyée.
  it('Bitcoin configuré → méthode bitcoin avec adresse nettoyée', () => {
    fc.assert(
      fc.property(
        fc.string({ minLength: 1, maxLength: 80 }).filter((s) => s.trim() !== ''),
        (address) => {
          const result = getConfiguredMethods({ bitcoin: `  ${address}  ` });
          const btc = result.methods.find((m) => m.kind === 'bitcoin');
          expect(btc).toBeDefined();
          expect(btc.address).toBe(address.trim());
          expect(result.anyConfigured).toBe(true);
        },
      ),
      RUNS,
    );
  });

  // Feature: paid-access-control, Property 7: Lightning configuré → méthode
  // lightning présente avec l'adresse nettoyée.
  it('Lightning configuré → méthode lightning avec adresse nettoyée', () => {
    fc.assert(
      fc.property(
        fc.string({ minLength: 1, maxLength: 80 }).filter((s) => s.trim() !== ''),
        (address) => {
          const result = getConfiguredMethods({ lightning: address });
          const ln = result.methods.find((m) => m.kind === 'lightning');
          expect(ln).toBeDefined();
          expect(ln.address).toBe(address.trim());
        },
      ),
      RUNS,
    );
  });

  // Feature: paid-access-control, Property 8: USDT configuré → méthode usdt
  // avec adresse + réseau optionnel.
  it('USDT configuré → méthode usdt avec adresse + réseau optionnel', () => {
    fc.assert(
      fc.property(
        fc.string({ minLength: 1, maxLength: 80 }).filter((s) => s.trim() !== ''),
        fc.oneof(fc.constant(undefined), fc.constant('TRC20'), fc.constant('ERC20')),
        (address, network) => {
          const config = { usdt: address, usdtNetwork: network };
          const result = getConfiguredMethods(config);
          const usdt = result.methods.find((m) => m.kind === 'usdt');
          expect(usdt).toBeDefined();
          expect(usdt.address).toBe(address.trim());
          if (network && network.trim() !== '') {
            expect(usdt.network).toBe(network.trim());
          } else {
            expect(usdt.network).toBeUndefined();
          }
        },
      ),
      RUNS,
    );
  });

  // Feature: paid-access-control, Property 9: Mobile Money configuré →
  // méthodes mobile_money avec label et devise optionnels.
  it('Mobile Money configuré → méthodes mobile_money avec label/currency optionnels', () => {
    fc.assert(
      fc.property(
        fc.array(
          fc.record({
            label: fc.oneof(fc.constant(undefined), fc.string({ maxLength: 20 })),
            number: fc.string({ minLength: 1, maxLength: 20 }).filter((s) => s.trim() !== ''),
            currency: fc.oneof(fc.constant(undefined), fc.constantFrom('XAF', 'XOF')),
          }),
          { minLength: 1, maxLength: 4 },
        ),
        (entries) => {
          const result = getConfiguredMethods({ mobileMoney: entries });
          const momoMethods = result.methods.filter((m) => m.kind === 'mobile_money');
          expect(momoMethods.length).toBeGreaterThanOrEqual(1);
          expect(momoMethods.length).toBeLessThanOrEqual(entries.length);

          for (const entry of entries) {
            const number = entry.number.trim();
            const method = momoMethods.find((m) => m.address === number);
            expect(method).toBeDefined();
            if (entry.label && entry.label.trim() !== '') {
              expect(method.label).toBe(entry.label.trim());
            }
            if (entry.currency && entry.currency.trim() !== '') {
              expect(method.currency).toBe(entry.currency.trim());
            }
          }
        },
      ),
      RUNS,
    );
  });

  // Feature: paid-access-control, Property 10: anyConfigured est vrai si et
  // seulement si methods.length > 0 (R4.10).
  it('anyConfigured === (methods.length > 0) (R4.10)', () => {
    fc.assert(
      fc.property(rawConfigArb, (config) => {
        const result = getConfiguredMethods(config);
        expect(result.anyConfigured).toBe(result.methods.length > 0);
      }),
      RUNS,
    );
  });

  // Feature: paid-access-control, Property 11: chaque méthode retournée a
  // une adresse non vide après nettoyage.
  it('chaque méthode retournée a une adresse non vide', () => {
    fc.assert(
      fc.property(rawConfigArb, (config) => {
        const result = getConfiguredMethods(config);
        for (const method of result.methods) {
          expect(method.address).toBeDefined();
          expect(method.address.trim()).not.toBe('');
        }
      }),
      RUNS,
    );
  });

  // Feature: paid-access-control, Property 12: les entrées Mobile Money non
  // objets (null, scalaire) sont ignorées sans erreur.
  it('les entrées Mobile Money non-objets sont ignorées', () => {
    fc.assert(
      fc.property(
        fc.array(
          fc.oneof(
            fc.constant(null),
            fc.constant(undefined),
            fc.constant(42),
            fc.constant('string'),
          ),
          { minLength: 1, maxLength: 5 },
        ),
        (badEntries) => {
          const result = getConfiguredMethods({ mobileMoney: badEntries });
          const momoMethods = result.methods.filter((m) => m.kind === 'mobile_money');
          expect(momoMethods).toHaveLength(0);
        },
      ),
      RUNS,
    );
  });
});

// --- Property 3 : readPaymentConfig -----------------------------------------

describe('paymentConfig — Property 3 : readPaymentConfig', () => {
  // Feature: paid-access-control, Property 13: readPaymentConfig retourne un
  // objet RawPaymentConfig avec toutes les propriétés nettoyées.
  it('retourne un objet avec toutes les propriétés de type chaîne', () => {
    fc.assert(
      fc.property(envArb, (env) => {
        const result = readPaymentConfig(env);
        expect(typeof result.bitcoin).toBe('string');
        expect(typeof result.lightning).toBe('string');
        expect(typeof result.usdt).toBe('string');
        expect(typeof result.usdtNetwork).toBe('string');
        expect(Array.isArray(result.mobileMoney)).toBe(true);
      }),
      RUNS,
    );
  });

  // Feature: paid-access-control, Property 14: les valeurs sont nettoyées
  // (trim) depuis l'environnement.
  it('les valeurs sont nettoyées (trim) depuis l\'environnement', () => {
    fc.assert(
      fc.property(
        fc.record({
          VITE_PAY_BTC_ADDRESS: fc.constant('  abc  '),
          VITE_PAY_LIGHTNING: fc.constant('\txyz\n'),
          VITE_PAY_USDT_ADDRESS: fc.constant(''),
          VITE_PAY_USDT_NETWORK: fc.constant(undefined),
          VITE_PAY_MOMO: fc.constant(undefined),
        }),
        (env) => {
          const result = readPaymentConfig(env);
          expect(result.bitcoin).toBe('abc');
          expect(result.lightning).toBe('xyz');
          expect(result.usdt).toBe('');
          expect(result.usdtNetwork).toBe('');
        },
      ),
      RUNS,
    );
  });

  // Feature: paid-access-control, Property 15: VITE_PAY_MOMO JSON invalide →
  // mobileMoney = [].
  it('VITE_PAY_MOMO JSON invalide → mobileMoney = []', () => {
    fc.assert(
      fc.property(
        fc.oneof(
          fc.constant('not-json'),
          fc.constant('{bad json'),
          fc.constant('[{broken}]'),
        ),
        (badJson) => {
          const result = readPaymentConfig({ VITE_PAY_MOMO: badJson });
          expect(result.mobileMoney).toEqual([]);
        },
      ),
      RUNS,
    );
  });

  // Feature: paid-access-control, Property 16: VITE_PAY_MOMO JSON valide non
  // tableau → mobileMoney = [].
  it('VITE_PAY_MOMO JSON valide non-tableau → mobileMoney = []', () => {
    fc.assert(
      fc.property(
        fc.oneof(
          fc.constant('"string"'),
          fc.constant('42'),
          fc.constant('{"key":"value"}'),
          fc.constant('true'),
        ),
        (json) => {
          const result = readPaymentConfig({ VITE_PAY_MOMO: json });
          expect(result.mobileMoney).toEqual([]);
        },
      ),
      RUNS,
    );
  });

  // Feature: paid-access-control, Property 17: VITE_PAY_MOMO JSON tableau
  // valide → mobileMoney parsé.
  it('VITE_PAY_MOMO JSON tableau valide → mobileMoney parsé', () => {
    fc.assert(
      fc.property(
        fc.array(
          fc.record({
            label: fc.oneof(fc.constant(undefined), fc.string({ maxLength: 20 })),
            number: fc.oneof(fc.constant(undefined), fc.string({ maxLength: 20 })),
            currency: fc.oneof(fc.constant(undefined), fc.string({ maxLength: 5 })),
          }),
          { minLength: 1, maxLength: 4 },
        ),
        (entries) => {
          const json = JSON.stringify(entries);
          const result = readPaymentConfig({ VITE_PAY_MOMO: json });
          expect(result.mobileMoney).toEqual(entries);
        },
      ),
      RUNS,
    );
  });

  // Feature: paid-access-control, Property 18: readPaymentConfig sans argument
  // ou avec null/undefined → toutes les chaînes vides, mobileMoney = [].
  it('sans argument ou null/undefined → valeurs par défaut', () => {
    expect(readPaymentConfig()).toEqual({
      bitcoin: '',
      lightning: '',
      usdt: '',
      usdtNetwork: '',
      mobileMoney: [],
    });
    expect(readPaymentConfig(null)).toEqual({
      bitcoin: '',
      lightning: '',
      usdt: '',
      usdtNetwork: '',
      mobileMoney: [],
    });
    expect(readPaymentConfig(undefined)).toEqual({
      bitcoin: '',
      lightning: '',
      usdt: '',
      usdtNetwork: '',
      mobileMoney: [],
    });
  });
});
