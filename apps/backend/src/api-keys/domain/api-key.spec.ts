import { generateApiKey, hashApiKey } from './api-key';

describe('api-key domain', () => {
  it('hashApiKey est déterministe (SHA-256 hex)', () => {
    expect(hashApiKey('opb_test')).toBe(hashApiKey('opb_test'));
    expect(hashApiKey('opb_test')).toMatch(/^[0-9a-f]{64}$/);
    expect(hashApiKey('a')).not.toBe(hashApiKey('b'));
  });

  it('generateApiKey produit un secret préfixé et son hash', () => {
    const k = generateApiKey();
    expect(k.plain.startsWith('opb_')).toBe(true);
    expect(k.prefix).toBe(k.plain.slice(0, 12));
    expect(k.hash).toBe(hashApiKey(k.plain));
    // unicité
    expect(generateApiKey().plain).not.toBe(k.plain);
  });
});
