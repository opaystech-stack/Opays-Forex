import { describe, it, expect, vi } from 'vitest';
import fc from 'fast-check';
import { render, cleanup } from '@testing-library/react';
import {
  LoadingState,
  EmptyState,
  GlassCard,
  SkeletonCard,
  PageHeader,
} from './DesignSystem';

const RUNS = { numRuns: 100 };

// On neutralise framer-motion pour éviter les erreurs d'animation en test.
vi.mock('framer-motion', () => ({
  motion: {
    div: ({ children, ...props }) => {
      const { initial, animate, transition, whileHover, ...rest } = props;
      return <div {...rest}>{children}</div>;
    },
    span: ({ children, ...props }) => {
      const { initial, animate, transition, ...rest } = props;
      return <span {...rest}>{children}</span>;
    },
  },
}));

// On neutralise lucide-react pour éviter les dépendances d'icônes.
vi.mock('lucide-react', () => ({
  AlertCircle: () => <span data-testid="mock-alert-circle">AlertCircle</span>,
  RefreshCw: () => <span data-testid="mock-refresh-cw">RefreshCw</span>,
}));

// --- Générateurs partagés ---------------------------------------------------

const anyString = fc.string({ maxLength: 50 });
const anyNonEmptyString = fc.string({ minLength: 1, maxLength: 50 });

// --- LoadingState ------------------------------------------------------------

describe('DesignSystem — LoadingState', () => {
  // Feature: paid-access-control, Property 1: LoadingState rend toujours un
  // élément avec le message fourni.
  it('affiche le message fourni', () => {
    fc.assert(
      fc.property(anyNonEmptyString, (message) => {
        cleanup();
        const { container } = render(<LoadingState message={message} />);
        expect(container.textContent).toContain(message);
      }),
      RUNS,
    );
  });

  // Feature: paid-access-control, Property 2: LoadingState sans message utilise
  // le message par défaut 'Chargement…'.
  it('sans message → "Chargement…" par défaut', () => {
    cleanup();
    const { container } = render(<LoadingState />);
    expect(container.textContent).toContain('Chargement…');
  });

  // Feature: paid-access-control, Property 3: LoadingState contient l'icône
  // RefreshCw (spinner).
  it('contient l\'icône RefreshCw (spinner)', () => {
    cleanup();
    const { container } = render(<LoadingState />);
    const spinner = container.querySelector('[data-testid="mock-refresh-cw"]');
    expect(spinner).not.toBeNull();
  });

  // Feature: paid-access-control, Property 4: LoadingState a display flex
  // avec direction column.
  it('a display flex column', () => {
    cleanup();
    const { container } = render(<LoadingState />);
    const el = container.firstChild;
    expect(el.style.display).toBe('flex');
    expect(el.style.flexDirection).toBe('column');
  });
});

// --- EmptyState --------------------------------------------------------------

describe('DesignSystem — EmptyState', () => {
  // Feature: paid-access-control, Property 5: EmptyState affiche le titre
  // quand fourni.
  it('affiche le titre quand fourni', () => {
    fc.assert(
      fc.property(anyNonEmptyString, (title) => {
        cleanup();
        const { container } = render(<EmptyState title={title} />);
        const h3 = container.querySelector('h3');
        expect(h3).not.toBeNull();
        expect(h3.textContent).toBe(title);
      }),
      RUNS,
    );
  });

  // Feature: paid-access-control, Property 6: EmptyState n'affiche pas de
  // titre si non fourni.
  it('n\'affiche pas de titre si non fourni', () => {
    cleanup();
    const { container } = render(<EmptyState />);
    expect(container.querySelector('h3')).toBeNull();
  });

  // Feature: paid-access-control, Property 7: EmptyState affiche la
  // description quand fournie.
  it('affiche la description quand fournie', () => {
    fc.assert(
      fc.property(anyNonEmptyString, (description) => {
        cleanup();
        const { container } = render(<EmptyState description={description} />);
        const p = container.querySelector('p');
        expect(p).not.toBeNull();
        expect(p.textContent).toBe(description);
      }),
      RUNS,
    );
  });

  // Feature: paid-access-control, Property 8: EmptyState n'affiche pas de
  // description si non fournie.
  it('n\'affiche pas de description si non fournie', () => {
    cleanup();
    const { container } = render(<EmptyState />);
    expect(container.querySelector('p')).toBeNull();
  });

  // Feature: paid-access-control, Property 9: EmptyState contient l'icône
  // AlertCircle par défaut.
  it('contient l\'icône AlertCircle par défaut', () => {
    cleanup();
    const { container } = render(<EmptyState />);
    const icon = container.querySelector('[data-testid="mock-alert-circle"]');
    expect(icon).not.toBeNull();
  });

  // Feature: paid-access-control, Property 10: EmptyState a display flex
  // column avec text-align center.
  it('a display flex column et text-align center', () => {
    cleanup();
    const { container } = render(<EmptyState />);
    const el = container.firstChild;
    expect(el.style.display).toBe('flex');
    expect(el.style.flexDirection).toBe('column');
    expect(el.style.textAlign).toBe('center');
  });

  // Feature: paid-access-control, Property 11: EmptyState rend l'action
  // quand fournie.
  it('rend l\'action quand fournie', () => {
    fc.assert(
      fc.property(anyNonEmptyString, (actionText) => {
        cleanup();
        const { container } = render(
          <EmptyState action={<button>{actionText}</button>} />,
        );
        const button = container.querySelector('button');
        expect(button).not.toBeNull();
        expect(button.textContent).toBe(actionText);
      }),
      RUNS,
    );
  });
});

// --- GlassCard ---------------------------------------------------------------

describe('DesignSystem — GlassCard', () => {
  // Feature: paid-access-control, Property 12: GlassCard rend ses enfants.
  it('rend ses enfants', () => {
    fc.assert(
      fc.property(anyNonEmptyString, (childText) => {
        cleanup();
        const { container } = render(
          <GlassCard><span>{childText}</span></GlassCard>,
        );
        expect(container.textContent).toContain(childText);
      }),
      RUNS,
    );
  });

  // Feature: paid-access-control, Property 13: GlassCard a borderRadius 16px.
  it('a borderRadius 16px', () => {
    cleanup();
    const { container } = render(<GlassCard>Content</GlassCard>);
    expect(container.firstChild.style.borderRadius).toBe('16px');
  });

  // Feature: paid-access-control, Property 14: GlassCard avec onClick →
  // cursor pointer.
  it('onClick → cursor pointer', () => {
    cleanup();
    const { container } = render(
      <GlassCard onClick={() => {}}>Content</GlassCard>,
    );
    expect(container.firstChild.style.cursor).toBe('pointer');
  });

  // Feature: paid-access-control, Property 15: GlassCard sans onClick →
  // pas de cursor défini.
  it('sans onClick → pas de cursor', () => {
    cleanup();
    const { container } = render(<GlassCard>Content</GlassCard>);
    expect(container.firstChild.style.cursor).toBe('');
  });

  // Feature: paid-access-control, Property 16: GlassCard applique le style
  // supplémentaire passé en prop.
  it('applique le style supplémentaire', () => {
    fc.assert(
      fc.property(
        fc.constantFrom(
          { marginTop: '20px' },
          { padding: '40px' },
          { backgroundColor: 'red' },
          { opacity: 0.5 },
        ),
        (extraStyle) => {
          cleanup();
          const { container } = render(
            <GlassCard style={extraStyle}>Content</GlassCard>,
          );
          const el = container.firstChild;
          for (const [key, value] of Object.entries(extraStyle)) {
            expect(el.style[key]).toBe(String(value));
          }
        },
      ),
      RUNS,
    );
  });
});

// --- SkeletonCard ------------------------------------------------------------

describe('DesignSystem — SkeletonCard', () => {
  // Feature: paid-access-control, Property 17: SkeletonCard rend un élément
  // avec borderRadius 16px.
  it('a borderRadius 16px', () => {
    cleanup();
    const { container } = render(<SkeletonCard />);
    expect(container.firstChild.style.borderRadius).toBe('16px');
  });

  // Feature: paid-access-control, Property 18: SkeletonCard contient deux
  // divs internes (les barres de shimmer).
  it('contient deux barres de shimmer', () => {
    cleanup();
    const { container } = render(<SkeletonCard />);
    const innerDivs = container.firstChild.querySelectorAll('div');
    expect(innerDivs.length).toBe(2);
  });

  // Feature: paid-access-control, Property 19: la première barre est plus
  // large (60%) que la seconde (40%).
  it('la première barre est plus large que la seconde', () => {
    cleanup();
    const { container } = render(<SkeletonCard />);
    const innerDivs = container.firstChild.querySelectorAll('div');
    expect(innerDivs[0].style.width).toBe('60%');
    expect(innerDivs[1].style.width).toBe('40%');
  });

  // Feature: paid-access-control, Property 20: les deux barres ont un
  // background avec gradient (shimmer).
  it('les barres ont un background gradient (shimmer)', () => {
    cleanup();
    const { container } = render(<SkeletonCard />);
    const innerDivs = container.firstChild.querySelectorAll('div');
    for (const div of innerDivs) {
      expect(div.style.background).toContain('linear-gradient');
    }
  });
});

// --- PageHeader --------------------------------------------------------------

describe('DesignSystem — PageHeader', () => {
  // Feature: paid-access-control, Property 21: PageHeader affiche le titre
  // dans un h1.
  it('affiche le titre dans un h1', () => {
    fc.assert(
      fc.property(anyNonEmptyString, (title) => {
        cleanup();
        const { container } = render(<PageHeader title={title} />);
        const h1 = container.querySelector('h1');
        expect(h1).not.toBeNull();
        expect(h1.textContent).toBe(title);
      }),
      RUNS,
    );
  });

  // Feature: paid-access-control, Property 22: PageHeader affiche le
  // sous-titre quand fourni.
  it('affiche le sous-titre quand fourni', () => {
    fc.assert(
      fc.property(anyNonEmptyString, anyNonEmptyString, (title, subtitle) => {
        cleanup();
        const { container } = render(
          <PageHeader title={title} subtitle={subtitle} />,
        );
        const p = container.querySelector('p');
        expect(p).not.toBeNull();
        expect(p.textContent).toBe(subtitle);
      }),
      RUNS,
    );
  });

  // Feature: paid-access-control, Property 23: PageHeader n'affiche pas de
  // sous-titre si non fourni.
  it('n\'affiche pas de sous-titre si non fourni', () => {
    cleanup();
    const { container } = render(<PageHeader title="Title" />);
    expect(container.querySelector('p')).toBeNull();
  });

  // Feature: paid-access-control, Property 24: PageHeader rend les actions
  // quand fournies.
  it('rend les actions quand fournies', () => {
    fc.assert(
      fc.property(anyNonEmptyString, anyNonEmptyString, (title, actionText) => {
        cleanup();
        const { container } = render(
          <PageHeader title={title} actions={<button>{actionText}</button>} />,
        );
        const button = container.querySelector('button');
        expect(button).not.toBeNull();
        expect(button.textContent).toBe(actionText);
      }),
      RUNS,
    );
  });

  // Feature: paid-access-control, Property 25: PageHeader a display flex
  // avec justify-content space-between.
  it('a display flex avec justify-content space-between', () => {
    cleanup();
    const { container } = render(<PageHeader title="Title" />);
    const el = container.firstChild;
    expect(el.style.display).toBe('flex');
    expect(el.style.justifyContent).toBe('space-between');
  });

  // Feature: paid-access-control, Property 26: le h1 a fontWeight 700 et
  // letterSpacing négatif.
  it('le h1 a fontWeight 700 et letterSpacing négatif', () => {
    cleanup();
    const { container } = render(<PageHeader title="Title" />);
    const h1 = container.querySelector('h1');
    expect(h1.style.fontWeight).toBe('700');
    expect(h1.style.letterSpacing).toBe('-0.3px');
  });
});
