import { InvoicePdfService } from './invoice-pdf.service';

describe('InvoicePdfService', () => {
  const service = new InvoicePdfService();

  it('génère un buffer PDF valide', async () => {
    const buffer = await service.generate({
      number: 'INV-2025-000001',
      issuedAt: new Date('2025-06-01T00:00:00Z'),
      businessName: 'Boutique Marie',
      customerName: 'Jean Kabongo',
      currency: 'USD',
      lines: [
        { label: 'Robe rouge M', quantity: 3, unitPriceMinor: 2500, lineTotalMinor: 7500 },
      ],
      subtotalMinor: 7500,
      discountMinor: 0,
      totalMinor: 7500,
    });

    expect(Buffer.isBuffer(buffer)).toBe(true);
    expect(buffer.length).toBeGreaterThan(100);
    // Entête PDF
    expect(buffer.slice(0, 4).toString('latin1')).toBe('%PDF');
  });
});
