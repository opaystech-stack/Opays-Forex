import { describe, it, expect, vi } from 'vitest';
import fc from 'fast-check';
import { render, cleanup } from '@testing-library/react';
import Badge from './Badge';

const RUNS = { numRuns: 100 };

// On neutralise framer-motion pour éviter les erreurs d'animation en test.
vi.mock('framer-motion', () => ({
  motion: {
    span: ({ children, ...props }) => {
      // On extrait initial/animate/transition pour ne pas les passer au DOM.
      const { initial, animate, transition, ...rest } = props;
      return <span {...rest}>{children}</span>;
    },
  },
}));

// --- Générateurs partagés ---------------------------------------------------

const anyLabel = fc.oneof(
  fc.string({ minLength: 1, maxLength: 30 }),
  fc.constant(''),
  fc.constant(null),
  fc.constant(undefined),
);

const anyColor = fc.oneof(
  fc.constant('#10B981'),
  fc.constant('#3B82F6'),
  fc.constant('#F59E0B'),
  fc.constant('#EF4444'),
  fc.constant('#64748B'),
  fc.constant('#000000'),
  fc.constant('#FFFFFF'),
  fc.constant(''),
  fc.constant(undefined),
);

const anyBg = fc.oneof(
  fc.constant('rgba(16,185,129,0.1)'),
  fc.constant('rgba(59,130,246,0.1)'),
  fc.constant('#f0f0f0'),
  fc.constant(''),
  fc.constant(undefined),
);

const anySize = fc.constantFrom('sm', 'md', '', undefined, 'lg');

const anyDot = fc.boolean();

// --- Property 1 : rendu conditionnel -----------------------------------------

describe('Badge — Property 1 : rendu conditionnel', () => {
  // Feature: paid-access-control, Property 1: Badge retourne null si label
  // est falsy (null, undefined, chaîne vide).
  it('retourne null si label est falsy', () => {
    fc.assert(
      fc.property(
        fc.oneof(
          fc.constant(null),
          fc.constant(undefined),
          fc.constant(''),
        ),
        (label) => {
          cleanup();
          const { container } = render(
            <Badge label={label} />,
          );
          expect(container.firstChild).toBeNull();
        },
      ),
      RUNS,
    );
  });

  // Feature: paid-access-control, Property 2: Badge rend un élément si label
  // est une chaîne non vide.
  it('rend un élément si label est une chaîne non vide', () => {
    fc.assert(
      fc.property(
        fc.string({ minLength: 1, maxLength: 30 }),
        (label) => {
          cleanup();
          const { container } = render(<Badge label={label} />);
          expect(container.firstChild).not.toBeNull();
        },
      ),
      RUNS,
    );
  });
});

// --- Property 2 : contenu textuel -------------------------------------------

describe('Badge — Property 2 : contenu textuel', () => {
  // Feature: paid-access-control, Property 3: le texte affiché contient le label.
  it('affiche le label dans le contenu textuel', () => {
    fc.assert(
      fc.property(
        fc.string({ minLength: 1, maxLength: 30 }),
        (label) => {
          cleanup();
          const { container } = render(<Badge label={label} />);
          expect(container.textContent).toContain(label);
        },
      ),
      RUNS,
    );
  });
});

// --- Property 3 : point de couleur (dot) ------------------------------------

describe('Badge — Property 3 : point de couleur (dot)', () => {
  // Feature: paid-access-control, Property 4: dot=true (défaut) → un élément
  // span de point est présent.
  it('dot=true → un point de couleur est présent', () => {
    fc.assert(
      fc.property(
        fc.string({ minLength: 1, maxLength: 10 }),
        (label) => {
          cleanup();
          const { container } = render(<Badge label={label} dot={true} />);
          const dots = container.querySelectorAll('span > span');
          // Le premier span enfant est le point (s'il y en a un).
          const hasDot = Array.from(dots).some(
            (el) => el.style.background && el.style.borderRadius === '50%',
          );
          expect(hasDot).toBe(true);
        },
      ),
      RUNS,
    );
  });

  // Feature: paid-access-control, Property 5: dot=false → aucun point de
  // couleur présent.
  it('dot=false → aucun point de couleur', () => {
    fc.assert(
      fc.property(
        fc.string({ minLength: 1, maxLength: 10 }),
        (label) => {
          cleanup();
          const { container } = render(<Badge label={label} dot={false} />);
          const dots = container.querySelectorAll('span > span');
          const hasDot = Array.from(dots).some(
            (el) => el.style.background && el.style.borderRadius === '50%',
          );
          expect(hasDot).toBe(false);
        },
      ),
      RUNS,
    );
  });
});

// --- Property 4 : taille (size) ---------------------------------------------

describe('Badge — Property 4 : taille (size)', () => {
  // Feature: paid-access-control, Property 6: size='sm' → padding 2px 8px,
  // font-size 11px.
  it('size="sm" → padding 2px 8px, font-size 11px', () => {
    fc.assert(
      fc.property(
        fc.string({ minLength: 1, maxLength: 10 }),
        (label) => {
          cleanup();
          const { container } = render(<Badge label={label} size="sm" />);
          const el = container.firstChild;
          expect(el.style.padding).toBe('2px 8px');
          expect(el.style.fontSize).toBe('11px');
        },
      ),
      RUNS,
    );
  });

  // Feature: paid-access-control, Property 7: size='md' → padding 4px 12px,
  // font-size 13px.
  it('size="md" → padding 4px 12px, font-size 13px', () => {
    fc.assert(
      fc.property(
        fc.string({ minLength: 1, maxLength: 10 }),
        (label) => {
          cleanup();
          const { container } = render(<Badge label={label} size="md" />);
          const el = container.firstChild;
          expect(el.style.padding).toBe('4px 12px');
          expect(el.style.fontSize).toBe('13px');
        },
      ),
      RUNS,
    );
  });

  // Feature: paid-access-control, Property 8: size par défaut (non fourni) →
  // comportement 'sm'.
  it('size par défaut → comportement "sm"', () => {
    fc.assert(
      fc.property(
        fc.string({ minLength: 1, maxLength: 10 }),
        (label) => {
          cleanup();
          const { container } = render(<Badge label={label} />);
          const el = container.firstChild;
          expect(el.style.padding).toBe('2px 8px');
          expect(el.style.fontSize).toBe('11px');
        },
      ),
      RUNS,
    );
  });
});

// --- Property 5 : couleur et fond -------------------------------------------

describe('Badge — Property 5 : couleur et fond', () => {
  // Feature: paid-access-control, Property 9: la couleur du texte correspond
  // à la prop color (comparée comme valeur CSS normalisée par jsdom).
  it('la couleur du texte correspond à la prop color', () => {
    fc.assert(
      fc.property(
        fc.string({ minLength: 1, maxLength: 10 }).filter((s) => s.trim() !== ''),
        fc.constantFrom('#10B981', '#3B82F6', '#F59E0B', '#EF4444'),
        (label, color) => {
          cleanup();
          const { container } = render(<Badge label={label} color={color} />);
          // jsdom normalise les couleurs hex en rgb/rgba
          const r = parseInt(color.slice(1, 3), 16);
          const g = parseInt(color.slice(3, 5), 16);
          const b = parseInt(color.slice(5, 7), 16);
          expect(container.firstChild.style.color).toBe(`rgb(${r}, ${g}, ${b})`);
        },
      ),
      RUNS,
    );
  });

  // Feature: paid-access-control, Property 10: si bg n'est pas fourni, le fond
  // est dérivé de color + '15' (opacité). jsdom normalise en rgba.
  it('bg non fourni → fond dérivé de color avec opacité', () => {
    fc.assert(
      fc.property(
        fc.string({ minLength: 1, maxLength: 10 }).filter((s) => s.trim() !== ''),
        fc.constantFrom('#10B981', '#3B82F6', '#F59E0B'),
        (label, color) => {
          cleanup();
          const { container } = render(<Badge label={label} color={color} />);
          const r = parseInt(color.slice(1, 3), 16);
          const g = parseInt(color.slice(3, 5), 16);
          const b = parseInt(color.slice(5, 7), 16);
          // #RRGGBB15 → rgba(r, g, b, 0.082) car 15/255 ≈ 0.082
          expect(container.firstChild.style.background).toBe(
            `rgba(${r}, ${g}, ${b}, 0.082)`,
          );
        },
      ),
      RUNS,
    );
  });

  // Feature: paid-access-control, Property 11: si bg est fourni, il est utilisé
  // tel quel (jsdom normalise les espaces dans rgba).
  it('bg fourni → utilisé tel quel (normalisé par jsdom)', () => {
    fc.assert(
      fc.property(
        fc.string({ minLength: 1, maxLength: 10 }).filter((s) => s.trim() !== ''),
        fc.constant('rgba(16,185,129,0.1)'),
        (label, bg) => {
          cleanup();
          const { container } = render(<Badge label={label} bg={bg} />);
          // jsdom normalise rgba(16,185,129,0.1) → rgba(16, 185, 129, 0.1)
          expect(container.firstChild.style.background).toBe(
            'rgba(16, 185, 129, 0.1)',
          );
        },
      ),
      RUNS,
    );
  });
});

// --- Property 6 : invariants de style ---------------------------------------

describe('Badge — Property 6 : invariants de style', () => {
  // Feature: paid-access-control, Property 12: le badge a toujours
  // borderRadius 999px, fontWeight 600, whiteSpace nowrap.
  it('invariants de style : borderRadius, fontWeight, whiteSpace', () => {
    fc.assert(
      fc.property(
        fc.string({ minLength: 1, maxLength: 10 }),
        anyColor,
        anySize,
        anyDot,
        (label, color, size, dot) => {
          cleanup();
          const { container } = render(
            <Badge label={label} color={color} size={size} dot={dot} />,
          );
          const el = container.firstChild;
          expect(el.style.borderRadius).toBe('999px');
          expect(el.style.fontWeight).toBe('600');
          expect(el.style.whiteSpace).toBe('nowrap');
        },
      ),
      RUNS,
    );
  });
});
