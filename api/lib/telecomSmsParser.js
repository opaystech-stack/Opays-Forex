/**
 * Parseur spécialisé pour les SMS et notifications Mobile Money d'Afrique subsaharienne :
 * MTN Mobile Money, Airtel Money, M-Pesa (Safaricom/Vodacom), Orange Money, Wave.
 */

// Nettoyage des montants sous forme de chaîne (ex: "150,000.00" -> 150000)
function cleanAmount(raw) {
  if (!raw) return 0;
  const sanitized = String(raw).replace(/,/g, '').trim();
  const num = parseFloat(sanitized);
  return isNaN(num) ? 0 : num;
}

// Nettoyage des IDs de transaction (supprime les points ou espaces finaux)
function cleanTxId(raw) {
  if (!raw) return null;
  return String(raw).replace(/[.,;: ]+$/, '').trim();
}

// Normalisation des codes devises
function normalizeCurrency(raw) {
  if (!raw) return 'USD';
  const c = raw.toUpperCase().trim();
  if (c.includes('UGX') || c.includes('SHS') || c.includes('USH')) return 'UGX';
  if (c.includes('KES') || c.includes('KSH')) return 'KES';
  if (c.includes('FCFA') || c.includes('XOF') || c.includes('XAF') || c.includes('CFA')) return 'FCFA';
  if (c.includes('CDF') || c.includes('FC')) return 'CDF';
  if (c.includes('EUR')) return 'EUR';
  if (c.includes('USD') || c.includes('$')) return 'USD';
  if (c.includes('RWF')) return 'RWF';
  if (c.includes('TZS')) return 'TZS';
  return c;
}

/**
 * Analyse le texte d'un SMS ou extrait OCR et retourne les entités financières extraites.
 * @param {string} text
 * @returns {object}
 */
export function parseTelecomSms(text) {
  if (!text || typeof text !== 'string') {
    return { success: false, error: 'Texte vide' };
  }

  const clean = text.replace(/\r\n/g, ' ').replace(/\n/g, ' ').trim();
  let provider = 'other';
  let transactionId = null;
  let amount = 0;
  let currency = 'USD';
  let senderName = null;
  let senderPhone = null;
  let newBalance = null;
  let confidence = 0.5;

  // 1. Détection MTN Mobile Money
  if (/yello|mtn|financial transaction id|ref transaction/i.test(clean)) {
    provider = 'mtn';

    // Pattern MTN Anglais : "You have received 150,000 UGX from JOHN DOE (256771234567). Financial Transaction Id: 18294719283."
    const mtnEnMatch = clean.match(/(?:received|recu)\s+([\d,.]+)\s*([A-Z]{3,4}|FCFA|USD|UGX|KES|CDF)?\s+from\s+([^()]+)(?:\(([\d+]+)\))?/i);
    if (mtnEnMatch) {
      amount = cleanAmount(mtnEnMatch[1]);
      if (mtnEnMatch[2]) currency = normalizeCurrency(mtnEnMatch[2]);
      senderName = mtnEnMatch[3]?.trim();
      senderPhone = mtnEnMatch[4]?.trim() || null;
      confidence = 0.9;
    }

    // Pattern MTN Français : "Vous avez recu 50000 FCFA de KOUASSI JEAN (07000000)."
    const mtnFrMatch = clean.match(/vous avez re[cç]u\s+([\d,.]+)\s*([A-Z]{3,4}|FCFA|USD|CDF)?\s+de\s+([^()]+)(?:\(([\d+]+)\))?/i);
    if (mtnFrMatch) {
      amount = cleanAmount(mtnFrMatch[1]);
      if (mtnFrMatch[2]) currency = normalizeCurrency(mtnFrMatch[2]);
      senderName = mtnFrMatch[3]?.trim();
      senderPhone = mtnFrMatch[4]?.trim() || null;
      confidence = 0.9;
    }

    // Transaction ID MTN
    const idMatch = clean.match(/(?:Financial Transaction Id|Id de transaction|Ref(?:\s*Transaction)?|TxId|ID)\s*[:.]?\s*([A-Z0-9.]+)/i);
    if (idMatch) transactionId = cleanTxId(idMatch[1]);

    // Solde après opération
    const balMatch = clean.match(/(?:new balance|nouveau solde|solde actuel)\s*(?:is|est)?\s*[:.]?\s*([\d,.]+)\s*([A-Z]{3,4}|FCFA|USD)?/i);
    if (balMatch) newBalance = cleanAmount(balMatch[1]);
  }

  // 2. Détection Airtel Money
  else if (/airtel|trans id|transid/i.test(clean)) {
    provider = 'airtel';

    // Pattern Airtel : "Trans ID: MP260814.1120.A00123. You have received UGX 200,000 from ALICE SMITH 256701234567"
    const airtelMatch = clean.match(/(?:received|re[cç]u)\s*([A-Z]{3,4}|FCFA|USD)?\s*([\d,.]+)\s*(?:from|de)\s+([A-Za-z\s]+?)(?:\s+([\d+]{8,15}))?(?:\s+on|\.|$)/i);
    if (airtelMatch) {
      if (airtelMatch[1]) currency = normalizeCurrency(airtelMatch[1]);
      amount = cleanAmount(airtelMatch[2]);
      senderName = airtelMatch[3]?.trim();
      senderPhone = airtelMatch[4]?.trim() || null;
      confidence = 0.9;
    }

    // Transaction ID Airtel
    const idMatch = clean.match(/(?:Trans ID|Transaction ID|Id Transaction|Txn ID)\s*[:.]?\s*([A-Z0-9.]+)/i);
    if (idMatch) transactionId = cleanTxId(idMatch[1]);

    // Solde
    const balMatch = clean.match(/(?:New balance|Nouveau solde)\s*[:.]?\s*([A-Z]{3,4}|FCFA|USD)?\s*([\d,.]+)/i);
    if (balMatch) newBalance = cleanAmount(balMatch[2]);
  }

  // 3. Détection M-Pesa (Safaricom / Vodacom)
  else if (/m-pesa|mpesa|safaricom|vodacom/i.test(clean)) {
    provider = 'mpesa';

    // Pattern M-Pesa : "QA8291029 Confirmed. You have received Ksh 15,000 from KEVIN OMONDI 254712345678"
    const mpesaMatch = clean.match(/^([A-Z0-9]+)\s+Confirmed\.\s+You have received\s+([A-Za-z]+)?\s*([\d,.]+)\s+from\s+([A-Za-z\s]+?)(?:\s+([\d+]{8,15}))?\s+on/i);
    if (mpesaMatch) {
      transactionId = cleanTxId(mpesaMatch[1]);
      currency = normalizeCurrency(mpesaMatch[2] || 'KES');
      amount = cleanAmount(mpesaMatch[3]);
      senderName = mpesaMatch[4]?.trim();
      senderPhone = mpesaMatch[5]?.trim() || null;
      confidence = 0.95;
    }

    const balMatch = clean.match(/New M-PESA balance is\s+([A-Za-z]+)?\s*([\d,.]+)/i);
    if (balMatch) newBalance = cleanAmount(balMatch[2]);
  }

  // 4. Détection Orange Money / Wave
  else if (/orange|wave|paiement recu|paiement reçu/i.test(clean)) {
    provider = /wave/i.test(clean) ? 'wave' : 'orange';

    const genMatch = clean.match(/(?:paiement re[cç]u de|re[cç]u de|transfert de|re[cç]u)\s+([\d,.]+)\s*([A-Z]{3,4}|FCFA|USD)?\s*(?:de|par)\s+([A-Za-z\s]+?)(?:\.|$)/i);
    if (genMatch) {
      amount = cleanAmount(genMatch[1]);
      if (genMatch[2]) currency = normalizeCurrency(genMatch[2]);
      senderName = genMatch[3]?.trim();
      confidence = 0.85;
    }

    const idMatch = clean.match(/(?:ID|Ref|Transaction)\s*[:.]?\s*([A-Z0-9.]+)/i);
    if (idMatch) transactionId = cleanTxId(idMatch[1]);

    const balMatch = clean.match(/(?:solde|nouveau solde)\s*[:.]?\s*([\d,.]+)\s*([A-Z]{3,4}|FCFA|USD)?/i);
    if (balMatch) newBalance = cleanAmount(balMatch[1]);
  }

  // 5. Fallback générique par motifs réguliers
  if (amount === 0) {
    const genericAmount = clean.match(/(?:re[cç]u|received|amount|montant)\s*[:.]?\s*([A-Z]{3,4}|FCFA|USD)?\s*([\d,.]+)/i);
    if (genericAmount) {
      if (genericAmount[1]) currency = normalizeCurrency(genericAmount[1]);
      amount = cleanAmount(genericAmount[2]);
      confidence = 0.6;
    }
  }

  if (!transactionId) {
    const genericId = clean.match(/(?:ref|id|code|txid|transaction)\s*[:#.]?\s*([A-Z0-9.-]{6,30})/i);
    if (genericId) transactionId = cleanTxId(genericId[1]);
  }

  return {
    success: amount > 0,
    provider,
    transactionId: transactionId || `SMS-${Date.now().toString().slice(-6)}`,
    amount,
    currency,
    senderName: senderName || 'Client Mobile Money',
    senderPhone: senderPhone || null,
    newBalance,
    confidence,
    rawText: clean,
  };
}
