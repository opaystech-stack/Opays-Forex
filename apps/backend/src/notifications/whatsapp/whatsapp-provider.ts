export interface OutboundMessage {
  to: string;
  body: string;
}

export interface WhatsAppProvider {
  send(message: OutboundMessage): Promise<{ providerId?: string }>;
}

/** Jeton d'injection du provider WhatsApp (sélectionné selon WHATSAPP_PROVIDER). */
export const WHATSAPP_PROVIDER = 'WHATSAPP_PROVIDER';
