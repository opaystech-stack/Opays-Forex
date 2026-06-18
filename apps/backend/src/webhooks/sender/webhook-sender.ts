export interface WebhookSender {
  /** Émet le payload vers l'URL. Doit lever une erreur en cas d'échec. */
  send(url: string, payload: Record<string, unknown>): Promise<void>;
}

export const WEBHOOK_SENDER = 'WEBHOOK_SENDER';
