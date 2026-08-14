import { z } from 'zod';
import { parseTelecomSms } from '../lib/telecomSmsParser.js';

const parseSmsSchema = z.object({
  smsText: z.string().min(5, 'Texte du SMS requis'),
  sourceWalletId: z.string().uuid().optional().nullable(),
  destWalletId: z.string().uuid().optional().nullable(),
  autoSaveDraft: z.boolean().default(true),
});

const scanImageSchema = z.object({
  base64Data: z.string().min(10, 'Données image base64 requises'),
  mimeType: z.string().default('image/jpeg'),
  sourceWalletId: z.string().uuid().optional().nullable(),
  destWalletId: z.string().uuid().optional().nullable(),
});

export default async function smsOcrRoutes(app) {
  app.addHook('preHandler', app.authenticate);
  app.addHook('preHandler', app.requireAgency);
  app.addHook('preHandler', app.requireAccess);

  // 1. Analyse d'un SMS textuel et enregistrement automatique en BROUILLON (Draft)
  app.post('/parse', async (request, reply) => {
    const body = parseSmsSchema.parse(request.body);
    const parsed = parseTelecomSms(body.smsText);

    if (!parsed.success) {
      return reply.status(400).send({
        success: false,
        error: 'Impossible d\'extraire les informations financières du SMS',
        raw: parsed,
      });
    }

    // Recherche d'un portefeuille correspondant à la devise détectée
    const { rows: wallets } = await app.pg.query(
      'SELECT id, currency_code, name FROM wallets WHERE agency_id = $1 ORDER BY is_active DESC',
      [request.agencyId]
    );

    let matchedSourceWalletId = body.sourceWalletId;
    let matchedDestWalletId = body.destWalletId;

    if (!matchedSourceWalletId && wallets.length > 0) {
      const match = wallets.find((w) => w.currency_code === parsed.currency);
      matchedSourceWalletId = match ? match.id : wallets[0].id;
    }

    if (!matchedDestWalletId && wallets.length > 0) {
      const destMatch = wallets.find((w) => w.id !== matchedSourceWalletId);
      matchedDestWalletId = destMatch ? destMatch.id : wallets[0].id;
    }

    let draftId = null;

    // RÈGLE DE SÉCURITÉ ABSOLUE : Toujours insérer en statut 'draft'
    if (body.autoSaveDraft && matchedSourceWalletId && matchedDestWalletId) {
      const { rows: inserted } = await app.pg.query(
        `INSERT INTO transactions (
           agency_id, created_by, source_wallet_id, dest_wallet_id,
           source_amount, dest_amount, exchange_rate, fee,
           profit_usd, service_amount, type, status,
           transaction_id, receipt_text, note, metadata
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, 'draft', $12, $13, $14, $15)
         RETURNING id`,
        [
          request.agencyId,
          request.user.id,
          matchedSourceWalletId,
          matchedDestWalletId,
          parsed.amount,
          parsed.amount, // Sera recalculé à la confirmation
          1.0,
          0,
          0,
          0,
          'deposit',
          parsed.transactionId,
          body.smsText,
          `SMS Mobile Money (${parsed.provider.toUpperCase()}) - ${parsed.senderName}`,
          JSON.stringify({
            sms_source: true,
            provider: parsed.provider,
            sender_name: parsed.senderName,
            sender_phone: parsed.senderPhone,
            new_balance: parsed.newBalance,
            confidence: parsed.confidence,
            extracted_at: new Date().toISOString(),
          }),
        ]
      );
      draftId = inserted[0]?.id;
    }

    return reply.send({
      success: true,
      draftId,
      parsed,
      suggestedSourceWalletId: matchedSourceWalletId,
      suggestedDestWalletId: matchedDestWalletId,
    });
  });

  // 2. Scan d'image / capture d'écran via OCR Gemini et parsing automatique
  app.post('/scan-image', async (request, reply) => {
    const body = scanImageSchema.parse(request.body);
    const geminiApiKey = process.env.GEMINI_API_KEY;

    if (!geminiApiKey) {
      return reply.status(500).send({
        success: false,
        error: 'La clé API Gemini n\'est pas configurée sur le serveur pour l\'OCR',
      });
    }

    try {
      const ocrPrompt = `Analyse cette capture d'écran de transaction Mobile Money / SMS bancaire.
Extrais le texte brut exact visible dans le message. Réponds uniquement avec le texte brut sans formatage additionnel.`;

      const geminiRes = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Goog-Api-Key': geminiApiKey,
          },
          body: JSON.stringify({
            contents: [
              {
                parts: [
                  { text: ocrPrompt },
                  { inlineData: { mimeType: body.mimeType, data: body.base64Data } },
                ],
              },
            ],
          }),
          signal: AbortSignal.timeout(15000),
        }
      );

      if (!geminiRes.ok) {
        const err = await geminiRes.text();
        throw new Error(`Erreur Gemini OCR: ${err}`);
      }

      const geminiJson = await geminiRes.json();
      const extractedText = geminiJson.candidates?.[0]?.content?.parts?.[0]?.text || '';

      if (!extractedText) {
        return reply.status(400).send({
          success: false,
          error: 'Aucun texte n\'a pu être extrait de l\'image fournie',
        });
      }

      // Parser le texte extrait
      const parsed = parseTelecomSms(extractedText);

      return reply.send({
        success: true,
        extractedText,
        parsed,
      });
    } catch (err) {
      return reply.status(500).send({
        success: false,
        error: err.message || 'Erreur lors de l\'analyse OCR',
      });
    }
  });

  // 3. Liste des brouillons en attente de validation manuelle par le caissier
  app.get('/drafts', async (request) => {
    const { rows } = await app.pg.query(
      `SELECT t.*, 
              sw.currency_code as source_currency, sw.name as source_wallet_name,
              dw.currency_code as dest_currency, dw.name as dest_wallet_name
       FROM transactions t
       LEFT JOIN wallets sw ON t.source_wallet_id = sw.id
       LEFT JOIN wallets dw ON t.dest_wallet_id = dw.id
       WHERE t.agency_id = $1 AND t.status = 'draft'
       ORDER BY t.created_at DESC`,
      [request.agencyId]
    );

    return {
      success: true,
      data: rows,
    };
  });
}
