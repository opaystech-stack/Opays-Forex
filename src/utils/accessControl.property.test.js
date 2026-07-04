import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import {
  isAccessGranted,
  isAdmin,
  evaluateAccess,
  isRlsDenied,
  validateProfile,
} from './accessControl';

const RUNS = { numRuns: 100 };

// --- Générateurs partagés ---------------------------------------------------

// Un profil quelconque : objet valide, null, undefined, ou valeur non-objet.
const anyProfile = fc.oneof(
  fc.object({ maxDepth: 2, maxKeys: 8 }),
  fc.constant(null),
  fc.constant(undefined),
  fc.constant(42),
  fc.constant('string'),
  fc.constant(true),
  fc.array(fc.anything()),
);

// Un profil avec accessGranted booléen explicite (Z4).
const profileWithExplicitGrant = fc.record({
  accessGranted: fc.boolean(),
  created_at: fc.oneof(fc.constant(undefined), fc.string()),
  acces_autorise: fc.oneof(fc.constant(undefined), fc.boolean()),
});

// Un profil avec created_at valide (30-day trial).
const profileWithCreatedAt = fc.record({
  accessGranted: fc.oneof(fc.constant(undefined), fc.boolean()),
  created_at: fc.oneof(
    fc.constant(new Date().toISOString()),
    fc.constant(new Date(Date.now() - 5 * 24 * 60 * 60 * 1000).toISOString()),
    fc.constant(new Date(Date.now() - 40 * 24 * 60 * 60 * 1000).toISOString()),
  ),
  acces_autorise: fc.oneof(fc.constant(undefined), fc.boolean()),
});

// Un profil avec acces_autorise (fallback).
const profileWithAccesAutorise = fc.record({
  accessGranted: fc.oneof(fc.constant(undefined), fc.boolean()),
  created_at: fc.oneof(fc.constant(undefined), fc.constant('invalid-date')),
  acces_autorise: fc.boolean(),
});

// Un profil complet combinant les trois sources.
const anyFullProfile = fc.oneof(
  profileWithExplicitGrant,
  profileWithCreatedAt,
  profileWithAccesAutorise,
  anyProfile,
);

// Statuts possibles pour evaluateAccess.
const anyStatus = fc.constantFrom('loading', 'ready', 'error', 'unknown', '');

// Erreurs RLS possibles.
const rlsErrorArb = fc.oneof(
  // Statut HTTP 401
  fc.record({ status: fc.constant(401) }),
  // Statut HTTP 403
  fc.record({ statusCode: fc.constant(403) }),
  // Code Postgres 42501
  fc.record({ code: fc.constant('42501') }),
  // Code PostgREST PGRST301
  fc.record({ code: fc.constant('PGRST301') }),
  // Message RLS
  fc.record({ message: fc.constant('violates row-level security policy') }),
  // Message insufficient_privilege
  fc.record({ message: fc.constant('insufficient_privilege') }),
  // Erreur non-RLS (ne doit PAS être détectée)
  fc.record({ status: fc.constant(500), message: fc.constant('Internal Server Error') }),
  // Erreur PGRST116 (absence de ligne, pas un refus RLS)
  fc.record({ code: fc.constant('PGRST116') }),
);

// --- Property 1 : isAccessGranted -------------------------------------------

describe('accessControl — Property 1 : isAccessGranted', () => {
  // Feature: paid-access-control, Property 1: isAccessGranted retourne false
  // pour tout profil non-objet (null, undefined, scalaire, tableau).
  it('retourne false pour tout profil non-objet', () => {
    fc.assert(
      fc.property(
        fc.oneof(
          fc.constant(null),
          fc.constant(undefined),
          fc.integer(),
          fc.string(),
          fc.boolean(),
          fc.array(fc.anything()),
        ),
        (profile) => {
          expect(isAccessGranted(profile)).toBe(false);
        },
      ),
      RUNS,
    );
  });

  // Feature: paid-access-control, Property 2: accessGranted booléen explicite
  // est reflété tel quel (Z4).
  it('accessGranted booléen explicite est reflété tel quel', () => {
    fc.assert(
      fc.property(fc.boolean(), (granted) => {
        const profile = { accessGranted: granted };
        expect(isAccessGranted(profile)).toBe(granted);
      }),
      RUNS,
    );
  });

  // Feature: paid-access-control, Property 3: created_at valide < 30 jours
  // accorde l'accès (trial actif).
  it('created_at valide < 30 jours accorde l\'accès (trial actif)', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 29 }),
        (daysAgo) => {
          const date = new Date(Date.now() - daysAgo * 24 * 60 * 60 * 1000).toISOString();
          const profile = { created_at: date, acces_autorise: false };
          expect(isAccessGranted(profile)).toBe(true);
        },
      ),
      RUNS,
    );
  });

  // Feature: paid-access-control, Property 4: depuis la levée de restriction (juillet 2026),
  // l'accès est accordé par défaut (true) même hors essai.
  it('created_at >= 30 jours : trial expiré, l\'accès reste accordé par défaut', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 30, max: 3650 }),
        fc.boolean(),
        (daysAgo, accesAutorise) => {
          const date = new Date(Date.now() - daysAgo * 24 * 60 * 60 * 1000).toISOString();
          const profile = { created_at: date, acces_autorise: accesAutorise };
          expect(isAccessGranted(profile)).toBe(true);
        },
      ),
      RUNS,
    );
  });

  // Feature: paid-access-control, Property 5: depuis la levée de restriction,
  // l'accès reste accordé par défaut même avec created_at invalide.
  it('created_at invalide est ignoré, l\'accès reste accordé par défaut', () => {
    fc.assert(
      fc.property(
        fc.oneof(fc.constant('not-a-date'), fc.constant(''), fc.constant('2024-13-01')),
        fc.boolean(),
        (badDate, accesAutorise) => {
          const profile = { created_at: badDate, acces_autorise: accesAutorise };
          expect(isAccessGranted(profile)).toBe(true);
        },
      ),
      RUNS,
    );
  });

  // Feature: paid-access-control, Property 6: depuis la levée de restriction,
  // l'accès reste accordé par défaut sans accessGranted ni created_at.
  it('sans accessGranted ni created_at : l\'accès reste accordé par défaut', () => {
    fc.assert(
      fc.property(fc.boolean(), (accesAutorise) => {
        const profile = { acces_autorise: accesAutorise };
        expect(isAccessGranted(profile)).toBe(true);
      }),
      RUNS,
    );
  });
});

// --- Property 2 : isAdmin ---------------------------------------------------

describe('accessControl — Property 2 : isAdmin', () => {
  // Feature: paid-access-control, Property 7: isAdmin retourne false pour tout
  // profil non-objet.
  it('retourne false pour tout profil non-objet', () => {
    fc.assert(
      fc.property(
        fc.oneof(
          fc.constant(null),
          fc.constant(undefined),
          fc.integer(),
          fc.string(),
          fc.boolean(),
          fc.array(fc.anything()),
        ),
        (profile) => {
          expect(isAdmin(profile)).toBe(false);
        },
      ),
      RUNS,
    );
  });

  // Feature: paid-access-control, Property 8: isAdmin === (profile.role === 'admin').
  it('isAdmin === (profile.role === "admin")', () => {
    fc.assert(
      fc.property(
        fc.oneof(
          fc.constant('admin'),
          fc.constant('user'),
          fc.constant(''),
          fc.constant('ADMIN'),
          fc.constant('Admin'),
          fc.constant(null),
          fc.constant(undefined),
          fc.string({ maxLength: 20 }),
        ),
        (role) => {
          const profile = { role };
          expect(isAdmin(profile)).toBe(role === 'admin');
        },
      ),
      RUNS,
    );
  });

  // Feature: paid-access-control, Property 9: un profil sans propriété role
  // n'est pas admin.
  it('un profil sans propriété role n\'est pas admin', () => {
    fc.assert(
      fc.property(
        fc.object({ maxDepth: 1, maxKeys: 4 }).filter(
          (o) => !('role' in o) || o.role === undefined,
        ),
        (profile) => {
          expect(isAdmin(profile)).toBe(false);
        },
      ),
      RUNS,
    );
  });
});

// --- Property 3 : evaluateAccess --------------------------------------------

describe('accessControl — Property 3 : evaluateAccess', () => {
  // Feature: paid-access-control, Property 10: status === 'loading' →
  // { allowed: false, view: 'loading' }.
  it('status "loading" → { allowed: false, view: "loading" }', () => {
    fc.assert(
      fc.property(anyProfile, (profile) => {
        const result = evaluateAccess({ status: 'loading', profile });
        expect(result).toEqual({ allowed: false, view: 'loading' });
      }),
      RUNS,
    );
  });

  // Feature: paid-access-control, Property 11: status === 'ready' ET
  // isAccessGranted(profile) → { allowed: true, view: 'app' }.
  it('status "ready" + accès accordé → { allowed: true, view: "app" }', () => {
    fc.assert(
      fc.property(
        fc.record({ acces_autorise: fc.constant(true) }),
        (profile) => {
          const result = evaluateAccess({ status: 'ready', profile });
          expect(result).toEqual({ allowed: true, view: 'app' });
        },
      ),
      RUNS,
    );
  });

  // Feature: paid-access-control, Property 12: status === 'ready' ET
  // isAccessGranted(profile) === false → { allowed: false, view: 'restricted' }.
  it('status "ready" + accès refusé → { allowed: false, view: "restricted" }', () => {
    fc.assert(
      fc.property(
        fc.record({ accessGranted: fc.constant(false) }),
        (profile) => {
          const result = evaluateAccess({ status: 'ready', profile });
          expect(result).toEqual({ allowed: false, view: 'restricted' });
        },
      ),
      RUNS,
    );
  });

  // Feature: paid-access-control, Property 13: status === 'error' →
  // { allowed: false, view: 'restricted' } quel que soit le profil.
  it('status "error" → { allowed: false, view: "restricted" }', () => {
    fc.assert(
      fc.property(anyProfile, (profile) => {
        const result = evaluateAccess({ status: 'error', profile });
        expect(result).toEqual({ allowed: false, view: 'restricted' });
      }),
      RUNS,
    );
  });

  // Feature: paid-access-control, Property 14: status inconnu ou absent →
  // { allowed: false, view: 'restricted' }.
  it('status inconnu/absent → { allowed: false, view: "restricted" }', () => {
    fc.assert(
      fc.property(
        fc.oneof(
          fc.constant('unknown'),
          fc.constant(''),
          fc.constant(undefined),
          fc.constant(null),
        ),
        anyProfile,
        (status, profile) => {
          const result = evaluateAccess({ status, profile });
          expect(result).toEqual({ allowed: false, view: 'restricted' });
        },
      ),
      RUNS,
    );
  });

  // Feature: paid-access-control, Property 15: evaluateAccess sans argument
  // ou avec objet vide → { allowed: false, view: 'restricted' }.
  it('sans argument ou objet vide → { allowed: false, view: "restricted" }', () => {
    expect(evaluateAccess()).toEqual({ allowed: false, view: 'restricted' });
    expect(evaluateAccess({})).toEqual({ allowed: false, view: 'restricted' });
  });
});

// --- Property 4 : isRlsDenied -----------------------------------------------

describe('accessControl — Property 4 : isRlsDenied', () => {
  // Feature: paid-access-control, Property 16: isRlsDenied retourne false pour
  // toute valeur non-objet (null, undefined, scalaire).
  it('retourne false pour toute valeur non-objet', () => {
    fc.assert(
      fc.property(
        fc.oneof(
          fc.constant(null),
          fc.constant(undefined),
          fc.integer(),
          fc.string(),
          fc.boolean(),
          fc.array(fc.anything()),
        ),
        (error) => {
          expect(isRlsDenied(error)).toBe(false);
        },
      ),
      RUNS,
    );
  });

  // Feature: paid-access-control, Property 17: statut HTTP 401 ou 403 → true.
  it('statut HTTP 401 ou 403 → true', () => {
    fc.assert(
      fc.property(
        fc.oneof(
          fc.record({ status: fc.constant(401) }),
          fc.record({ status: fc.constant(403) }),
          fc.record({ statusCode: fc.constant(401) }),
          fc.record({ statusCode: fc.constant(403) }),
        ),
        (error) => {
          expect(isRlsDenied(error)).toBe(true);
        },
      ),
      RUNS,
    );
  });

  // Feature: paid-access-control, Property 18: code Postgres 42501 ou
  // PostgREST PGRST301 → true.
  it('code 42501 ou PGRST301 → true', () => {
    fc.assert(
      fc.property(
        fc.oneof(
          fc.record({ code: fc.constant('42501') }),
          fc.record({ code: fc.constant('PGRST301') }),
          fc.record({ code: fc.constant('42501'), message: fc.constant('') }),
        ),
        (error) => {
          expect(isRlsDenied(error)).toBe(true);
        },
      ),
      RUNS,
    );
  });

  // Feature: paid-access-control, Property 19: code PGRST116 → false
  // (absence de ligne, pas un refus RLS).
  it('code PGRST116 → false (absence de ligne)', () => {
    fc.assert(
      fc.property(
        fc.record({ code: fc.constant('PGRST116') }),
        (error) => {
          expect(isRlsDenied(error)).toBe(false);
        },
      ),
      RUNS,
    );
  });

  // Feature: paid-access-control, Property 20: message contenant des
  // mentions RLS → true.
  it('message contenant "row-level security" → true', () => {
    fc.assert(
      fc.property(
        fc.oneof(
          fc.record({ message: fc.constant('violates row-level security policy') }),
          fc.record({ message: fc.constant('Row-Level Security violation') }),
          fc.record({ message: fc.constant('row level security policy') }),
          fc.record({ message: fc.constant('insufficient_privilege') }),
        ),
        (error) => {
          expect(isRlsDenied(error)).toBe(true);
        },
      ),
      RUNS,
    );
  });

  // Feature: paid-access-control, Property 21: erreur sans aucun signal RLS
  // (statut 500, code inconnu, message générique) → false.
  it('erreur sans signal RLS → false', () => {
    fc.assert(
      fc.property(
        fc.oneof(
          fc.record({ status: fc.constant(500), message: fc.constant('Server Error') }),
          fc.record({ code: fc.constant('PGRST200') }),
          fc.record({ message: fc.constant('Not found') }),
          fc.record({ status: fc.constant(400), code: fc.constant('23505') }),
        ),
        (error) => {
          expect(isRlsDenied(error)).toBe(false);
        },
      ),
      RUNS,
    );
  });

  // Feature: paid-access-control, Property 22: un objet vide n'est pas un refus RLS.
  it('objet vide → false', () => {
    fc.assert(
      fc.property(fc.record({}), (error) => {
        expect(isRlsDenied(error)).toBe(false);
      }),
      RUNS,
    );
  });
});

// --- Property 5 : validateProfile -------------------------------------------

describe('accessControl — Property 5 : validateProfile', () => {
  // Feature: paid-access-control, Property 23: validateProfile retourne
  // { ok: true } pour tout profil non-objet.
  it('profil non-objet → { ok: true }', () => {
    fc.assert(
      fc.property(
        fc.oneof(
          fc.constant(null),
          fc.constant(undefined),
          fc.integer(),
          fc.string(),
          fc.boolean(),
          fc.array(fc.anything()),
        ),
        (profile) => {
          expect(validateProfile(profile)).toEqual({ ok: true });
        },
      ),
      RUNS,
    );
  });

  // Feature: paid-access-control, Property 24: acces_autorise !== true →
  // { ok: true } (pas d'accès actif à tracer).
  it('acces_autorise !== true → { ok: true }', () => {
    fc.assert(
      fc.property(
        fc.oneof(
          fc.record({ acces_autorise: fc.constant(false) }),
          fc.record({ acces_autorise: fc.constant(undefined) }),
          fc.record({ acces_autorise: fc.constant(null) }),
          fc.record({}), // pas de propriété acces_autorise
        ),
        (profile) => {
          expect(validateProfile(profile)).toEqual({ ok: true });
        },
      ),
      RUNS,
    );
  });

  // Feature: paid-access-control, Property 25: acces_autorise === true AVEC
  // activated_by non vide → { ok: true }.
  it('acces_autorise=true + activated_by non vide → { ok: true }', () => {
    fc.assert(
      fc.property(
        fc.oneof(
          fc.constant('admin-001'),
          fc.constant('user_abc'),
          fc.constant('  admin  '),
          fc.string({ minLength: 1, maxLength: 20 }).filter((s) => s.trim() !== ''),
        ),
        (activator) => {
          const profile = { acces_autorise: true, activated_by: activator };
          expect(validateProfile(profile)).toEqual({ ok: true });
        },
      ),
      RUNS,
    );
  });

  // Feature: paid-access-control, Property 26: acces_autorise === true SANS
  // activated_by (null, undefined, chaîne vide) → { ok: false, code: 'missing_activator' }.
  it('acces_autorise=true sans activated_by → { ok: false, code: "missing_activator" }', () => {
    fc.assert(
      fc.property(
        fc.oneof(
          fc.constant(null),
          fc.constant(undefined),
          fc.constant(''),
          fc.constant('   '),
        ),
        (activatedBy) => {
          const profile = { acces_autorise: true, activated_by: activatedBy };
          const result = validateProfile(profile);
          expect(result.ok).toBe(false);
          expect(result.code).toBe('missing_activator');
          expect(typeof result.message).toBe('string');
        },
      ),
      RUNS,
    );
  });
});
