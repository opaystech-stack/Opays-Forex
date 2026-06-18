/** Parsing & rapprochement de commandes WhatsApp (logique pure, testable). */

const FR_NUMBERS: Record<string, number> = {
  un: 1, une: 1, deux: 2, trois: 3, quatre: 4, cinq: 5,
  six: 6, sept: 7, huit: 8, neuf: 9, dix: 10,
};

const NOISE = /\b(bonjour|salut|je\s+veux|je\s+voudrais|svp|s'il\s+vous\s+pla[iî]t|merci)\b/g;

export interface ParsedItem {
  quantity: number;
  query: string;
}

/** Normalise un mot (minuscule, sans pluriel simple). */
function normWord(w: string): string {
  return w.toLowerCase().replace(/s$/, '');
}

export function parseOrderItems(message: string): ParsedItem[] {
  const cleaned = message.toLowerCase().replace(NOISE, ' ');
  const segments = cleaned
    .split(/\bet\b|,|\+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const items: ParsedItem[] = [];
  for (const seg of segments) {
    const tokens = seg.split(/\s+/).filter(Boolean);
    if (tokens.length === 0) continue;

    let quantity = 1;
    let rest = tokens;
    const first = tokens[0];
    if (/^\d+$/.test(first)) {
      quantity = parseInt(first, 10);
      rest = tokens.slice(1);
    } else if (FR_NUMBERS[first] !== undefined) {
      quantity = FR_NUMBERS[first];
      rest = tokens.slice(1);
    }

    const query = rest.join(' ').trim();
    if (query) {
      items.push({ quantity: Math.max(1, quantity), query });
    }
  }
  return items;
}

export interface CatalogProduct {
  id: string;
  name: string;
  sellingPriceMinor: number;
  currency: string;
}

export interface MatchedItem {
  productId?: string;
  productName: string;
  quantity: number;
  unitPriceMinor: number;
  matched: boolean;
}

export interface MatchResult {
  items: MatchedItem[];
  allMatched: boolean;
}

/** Rapproche chaque libellé du meilleur produit (recouvrement de mots normalisés). */
export function matchItems(parsed: ParsedItem[], products: CatalogProduct[]): MatchResult {
  const items: MatchedItem[] = parsed.map((p) => {
    const queryWords = p.query.split(/\s+/).map(normWord).filter(Boolean);
    let best: CatalogProduct | undefined;
    let bestScore = 0;
    for (const prod of products) {
      const nameWords = prod.name.split(/\s+/).map(normWord).filter(Boolean);
      const overlap = queryWords.filter((w) => nameWords.includes(w)).length;
      if (overlap > bestScore) {
        bestScore = overlap;
        best = prod;
      }
    }
    if (best && bestScore > 0) {
      return {
        productId: best.id,
        productName: best.name,
        quantity: p.quantity,
        unitPriceMinor: best.sellingPriceMinor,
        matched: true,
      };
    }
    return {
      productName: p.query,
      quantity: p.quantity,
      unitPriceMinor: 0,
      matched: false,
    };
  });

  return { items, allMatched: items.length > 0 && items.every((i) => i.matched) };
}
