import { mergeRecords } from './merge';

interface Prod {
  id: string;
  name: string;
  sellingPriceMinor: number;
  category: string | null;
}

const fields: (keyof Prod)[] = ['name', 'sellingPriceMinor', 'category'];

describe('mergeRecords', () => {
  const server: Prod = { id: 'p1', name: 'Robe', sellingPriceMinor: 2500, category: 'Vetements' };

  it('l\'entrant plus récent l\'emporte et remonte les champs divergents', () => {
    const incoming: Partial<Prod> = { name: 'Robe rouge', sellingPriceMinor: 3000, category: 'Vetements' };
    const out = mergeRecords(
      server,
      incoming,
      fields,
      new Date('2025-06-01T10:00:00Z'),
      new Date('2025-06-01T11:00:00Z'),
    );
    expect(out.winner).toBe('incoming');
    expect(out.merged.name).toBe('Robe rouge');
    expect(out.merged.sellingPriceMinor).toBe(3000);
    expect(out.conflictedFields.sort()).toEqual(['name', 'sellingPriceMinor']);
  });

  it('le serveur plus récent conserve ses valeurs, divergences signalées', () => {
    const incoming: Partial<Prod> = { name: 'Ancien nom', sellingPriceMinor: 2500, category: 'Vetements' };
    const out = mergeRecords(
      server,
      incoming,
      fields,
      new Date('2025-06-01T12:00:00Z'),
      new Date('2025-06-01T09:00:00Z'),
    );
    expect(out.winner).toBe('server');
    expect(out.merged.name).toBe('Robe'); // serveur conservé
    expect(out.conflictedFields).toEqual(['name']);
  });

  it('aucune divergence → aucun conflit', () => {
    const incoming: Partial<Prod> = { name: 'Robe', sellingPriceMinor: 2500, category: 'Vetements' };
    const out = mergeRecords(
      server,
      incoming,
      fields,
      new Date('2025-06-01T10:00:00Z'),
      new Date('2025-06-01T11:00:00Z'),
    );
    expect(out.conflictedFields).toEqual([]);
    expect(out.merged).toEqual(server);
  });

  it('en cas d\'égalité de timestamp, l\'entrant l\'emporte', () => {
    const t = new Date('2025-06-01T10:00:00Z');
    const incoming: Partial<Prod> = { name: 'Nouveau' };
    const out = mergeRecords(server, incoming, fields, t, t);
    expect(out.winner).toBe('incoming');
    expect(out.merged.name).toBe('Nouveau');
  });
});
