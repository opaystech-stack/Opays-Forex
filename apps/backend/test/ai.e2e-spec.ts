import 'reflect-metadata';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';

describe('OpaysBiz backend — IA (OCR, vocal, assistant) (e2e)', () => {
  let app: INestApplication;
  let token: string;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
    );
    await app.init();

    const reg = await request(app.getHttpServer())
      .post('/auth/register')
      .send({ businessName: 'IA Co', name: 'Patron', phone: '+243781000001', password: 'motdepasse123' })
      .expect(201);
    token = reg.body.accessToken;
  });

  afterAll(async () => {
    await app.close();
  });

  const auth = () => ({ Authorization: `Bearer ${token}` });

  it('refuse l\'accès sans token (401)', async () => {
    await request(app.getHttpServer()).post('/ai/assistant/ask').send({ question: 'x' }).expect(401);
  });

  it('OCR facture : upload image → données structurées', async () => {
    const res = await request(app.getHttpServer())
      .post('/ai/ocr/invoice')
      .set(auth())
      .attach('file', Buffer.from('%PDF-fake-invoice-bytes'), 'facture.png')
      .expect(201);
    expect(res.body.currency).toBe('USD');
    expect(res.body.totalMinor).toBe(7500);
    expect(res.body.lines).toHaveLength(1);
  });

  it('OCR facture : sans fichier → 400', async () => {
    await request(app.getHttpServer()).post('/ai/ocr/invoice').set(auth()).expect(400);
  });

  it('Saisie vocale (texte) → brouillon de vente extrait', async () => {
    const res = await request(app.getHttpServer())
      .post('/ai/voice/sale')
      .set(auth())
      .field('text', "J'ai vendu trois robes rouges à vingt-cinq dollars")
      .expect(201);
    expect(res.body.parsed.action).toBe('vente');
    expect(res.body.parsed.quantity).toBe(3);
    expect(res.body.parsed.unitPriceMinor).toBe(2500);
  });

  it('Saisie vocale (audio) → brouillon déterministe via mock', async () => {
    const res = await request(app.getHttpServer())
      .post('/ai/voice/sale')
      .set(auth())
      .attach('file', Buffer.from('RIFF-fake-audio'), 'audio.wav')
      .expect(201);
    expect(res.body.parsed.quantity).toBe(3);
  });

  it('Assistant : répond sur le chiffre d\'affaires du jour (données du tenant)', async () => {
    // Préparer une vente de 7500.
    const product = (await request(app.getHttpServer())
      .post('/products')
      .set(auth())
      .send({ name: 'Robe', sellingPriceMinor: 2500, currency: 'USD' })
      .expect(201)).body;
    await request(app.getHttpServer())
      .post('/stock/movements')
      .set(auth())
      .send({ productId: product.id, type: 'IN', quantity: 10, unitCostMinor: 1000 })
      .expect(201);
    await request(app.getHttpServer())
      .post('/sales')
      .set(auth())
      .send({ currency: 'USD', lines: [{ productId: product.id, quantity: 3, unitPriceMinor: 2500 }] })
      .expect(201);

    const res = await request(app.getHttpServer())
      .post('/ai/assistant/ask')
      .set(auth())
      .send({ question: "Combien ai-je vendu aujourd'hui ?" })
      .expect(201);
    expect(res.body.answer).toContain('75.00 USD');
  });
});
