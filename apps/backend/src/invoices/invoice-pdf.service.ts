import { Injectable } from '@nestjs/common';
import PDFDocument from 'pdfkit';

export interface InvoicePdfLine {
  label: string;
  quantity: number;
  unitPriceMinor: number;
  lineTotalMinor: number;
}

export interface InvoicePdfData {
  number: string;
  issuedAt: Date;
  businessName: string;
  customerName?: string | null;
  currency: string;
  lines: InvoicePdfLine[];
  subtotalMinor: number;
  discountMinor: number;
  totalMinor: number;
}

@Injectable()
export class InvoicePdfService {
  private money(minor: number, currency: string): string {
    return `${(minor / 100).toFixed(2)} ${currency}`;
  }

  generate(data: InvoicePdfData): Promise<Buffer> {
    return new Promise((resolve, reject) => {
      const doc = new PDFDocument({ size: 'A4', margin: 50 });
      const chunks: Buffer[] = [];
      doc.on('data', (chunk: Buffer) => chunks.push(chunk));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);

      // Entête
      doc.fontSize(22).text('OpaysBiz', { align: 'left' });
      doc.fontSize(10).fillColor('#555').text('Votre gestion commerciale, simplifiée');
      doc.moveDown();

      doc.fillColor('#000').fontSize(16).text(`Facture ${data.number}`);
      doc.fontSize(10).text(`Date : ${data.issuedAt.toISOString().slice(0, 10)}`);
      doc.text(`Émetteur : ${data.businessName}`);
      if (data.customerName) {
        doc.text(`Client : ${data.customerName}`);
      }
      doc.moveDown();

      // Lignes
      doc.fontSize(12).text('Détail', { underline: true });
      doc.moveDown(0.5);
      doc.fontSize(10);
      data.lines.forEach((line) => {
        doc.text(
          `${line.label}  —  ${line.quantity} × ${this.money(line.unitPriceMinor, data.currency)}  =  ${this.money(line.lineTotalMinor, data.currency)}`,
        );
      });
      doc.moveDown();

      // Totaux
      doc.text(`Sous-total : ${this.money(data.subtotalMinor, data.currency)}`);
      doc.text(`Remise : ${this.money(data.discountMinor, data.currency)}`);
      doc.fontSize(13).text(`Total : ${this.money(data.totalMinor, data.currency)}`);

      doc.moveDown(2);
      doc.fontSize(8).fillColor('#888').text('OpaysBiz — Parlez. Vendez. Gérez.', {
        align: 'center',
      });

      doc.end();
    });
  }
}
