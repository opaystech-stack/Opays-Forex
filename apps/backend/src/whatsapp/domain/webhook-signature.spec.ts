import {
  computeWebhookSignature,
  verifyWebhookSignature,
} from './webhook-signature';

describe('webhook-signature (R13.1)', () => {
  const secret = 's3cr3t';
  const body = JSON.stringify({ messageId: 'm1', from: '+243111' });

  it('accepte une signature HMAC-SHA256 valide', () => {
    const sig = computeWebhookSignature(body, secret);
    expect(sig.startsWith('sha256=')).toBe(true);
    expect(verifyWebhookSignature(body, sig, secret)).toBe(true);
  });

  it('rejette une signature calculée avec un autre secret', () => {
    const wrong = computeWebhookSignature(body, 'autre');
    expect(verifyWebhookSignature(body, wrong, secret)).toBe(false);
  });

  it('rejette si le corps brut diffère', () => {
    const sig = computeWebhookSignature(body, secret);
    expect(verifyWebhookSignature(body + ' ', sig, secret)).toBe(false);
  });

  it('fail-closed : secret vide ⇒ rejet', () => {
    const sig = computeWebhookSignature(body, '');
    expect(verifyWebhookSignature(body, sig, '')).toBe(false);
  });

  it('rejette une signature absente ou mal préfixée', () => {
    expect(verifyWebhookSignature(body, undefined, secret)).toBe(false);
    expect(verifyWebhookSignature(body, '', secret)).toBe(false);
    expect(verifyWebhookSignature(body, 'deadbeef', secret)).toBe(false);
  });

  it('rejette une signature de longueur différente (pas de throw)', () => {
    expect(verifyWebhookSignature(body, 'sha256=abc', secret)).toBe(false);
  });
});
