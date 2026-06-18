import { createHash, randomBytes } from 'node:crypto';

/** Hash SHA-256 d'une clé d'API (on ne stocke jamais le secret en clair). */
export function hashApiKey(plain: string): string {
  return createHash('sha256').update(plain).digest('hex');
}

export interface GeneratedApiKey {
  plain: string;
  hash: string;
  prefix: string;
}

/** Génère une clé d'API `opb_<aléatoire>` avec son hash et un préfixe d'affichage. */
export function generateApiKey(): GeneratedApiKey {
  const secret = randomBytes(24).toString('hex');
  const plain = `opb_${secret}`;
  return { plain, hash: hashApiKey(plain), prefix: plain.slice(0, 12) };
}
