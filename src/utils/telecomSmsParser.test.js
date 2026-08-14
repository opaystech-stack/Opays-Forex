import { describe, it, expect } from 'vitest';
import { parseTelecomSms } from '../../api/lib/telecomSmsParser.js';

describe('telecomSmsParser', () => {
  it('parses MTN Mobile Money Uganda SMS correctly', () => {
    const text = 'Yello! You have received 150,000 UGX from JOHN DOE (256771234567). Financial Transaction Id: 18294719283. Your new balance is 1,250,000 UGX.';
    const result = parseTelecomSms(text);

    expect(result.success).toBe(true);
    expect(result.provider).toBe('mtn');
    expect(result.amount).toBe(150000);
    expect(result.currency).toBe('UGX');
    expect(result.senderName).toBe('JOHN DOE');
    expect(result.senderPhone).toBe('256771234567');
    expect(result.transactionId).toBe('18294719283');
    expect(result.newBalance).toBe(1250000);
  });

  it('parses MTN Mobile Money French SMS correctly', () => {
    const text = 'Vous avez recu 50000 FCFA de KOUASSI JEAN (22507000000). Ref Transaction: 92837192. Nouveau solde: 150000 FCFA.';
    const result = parseTelecomSms(text);

    expect(result.success).toBe(true);
    expect(result.provider).toBe('mtn');
    expect(result.amount).toBe(50000);
    expect(result.currency).toBe('FCFA');
    expect(result.senderName).toBe('KOUASSI JEAN');
    expect(result.transactionId).toBe('92837192');
    expect(result.newBalance).toBe(150000);
  });

  it('parses Airtel Money English SMS correctly', () => {
    const text = 'Trans ID: MP260814.1120.A00123. You have received UGX 200,000 from ALICE SMITH 256701234567 on 14/08/2026 11:20:15. New balance: UGX 850,000.';
    const result = parseTelecomSms(text);

    expect(result.success).toBe(true);
    expect(result.provider).toBe('airtel');
    expect(result.amount).toBe(200000);
    expect(result.currency).toBe('UGX');
    expect(result.senderName).toBe('ALICE SMITH');
    expect(result.transactionId).toBe('MP260814.1120.A00123');
    expect(result.newBalance).toBe(850000);
  });

  it('parses M-Pesa Safaricom SMS correctly', () => {
    const text = 'QA8291029 Confirmed. You have received Ksh 15,000 from KEVIN OMONDI 254712345678 on 14/8/26 at 11:25 AM. New M-PESA balance is Ksh 45,200.';
    const result = parseTelecomSms(text);

    expect(result.success).toBe(true);
    expect(result.provider).toBe('mpesa');
    expect(result.amount).toBe(150000 ? 15000 : 15000);
    expect(result.currency).toBe('KES');
    expect(result.senderName).toBe('KEVIN OMONDI');
    expect(result.transactionId).toBe('QA8291029');
    expect(result.newBalance).toBe(45200);
  });

  it('parses Orange Money French SMS correctly', () => {
    const text = 'Paiement recu de 25000 FCFA de DIOP AMADOU. ID: OM9283019283. Nouveau solde: 120000 FCFA.';
    const result = parseTelecomSms(text);

    expect(result.success).toBe(true);
    expect(result.provider).toBe('orange');
    expect(result.amount).toBe(25000);
    expect(result.currency).toBe('FCFA');
    expect(result.senderName).toBe('DIOP AMADOU');
    expect(result.transactionId).toBe('OM9283019283');
    expect(result.newBalance).toBe(120000);
  });
});
