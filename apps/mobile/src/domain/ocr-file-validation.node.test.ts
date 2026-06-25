/**
 * @jest-environment node
 *
 * Test de propriété (fast-check) — Property 47 : Validation format/taille de fichier OCR
 * (tâche 17.2).
 *
 * Feature: mobile-expo-rewrite, Property 47: Validation format/taille de fichier OCR — pour tout
 * fichier soumis, une entrée est ajoutée à la File_OCR si et seulement si son type est JPEG, PNG,
 * PDF ou Excel ET sa taille ≤ 10 Mo ; sinon la soumission est rejetée avec un message d'erreur et
 * aucune entrée n'est ajoutée.
 *
 * **Validates: Requirements 17.3, 17.4**
 *
 * Logique pure du domaine (`validateOcrFile`, src/domain/ocr.ts) — aucune I/O : un résultat
 * `{ valid: true }` correspond exactement à l'ajout d'une entrée à la File_OCR (couche Data),
 * un résultat `{ valid: false }` correspond à un rejet sans persistance. Le test tourne dans le
 * projet Jest « node » (convention `*.node.test.ts` + `@jest-environment node`).
 *
 * Convention PBT : fast-check, ≥ 100 itérations, une seule fonction de test par propriété.
 */
import { describe, it, expect } from '@jest/globals';
import fc from 'fast-check';

import {
  validateOcrFile,
  isOcrMimeType,
  MAX_OCR_FILE_BYTES,
  OCR_MIME_TYPES,
  type OcrFileInput,
} from './ocr';

/** ≥ 100 itérations imposées par la convention PBT du projet. */
const NUM_RUNS = 300;

/**
 * Génère une soumission OCR arbitraire couvrant largement l'espace d'entrée :
 *  - `uri` : toujours présente et non vide (isole l'iff format/taille de Property 47) ;
 *  - `mime` : soit un type autorisé, soit une chaîne quelconque (formats non conformes) ;
 *  - `sizeBytes` : entier réparti autour de la limite 10 Mo (en deçà, à la limite, au-delà),
 *    plus quelques valeurs dégénérées (0, négatif, non entier) pour sonder les bornes.
 */
const fileInputArb: fc.Arbitrary<OcrFileInput> = fc.record({
  uri: fc.constantFrom('file:///stock/facture.bin', 'content://ocr/recu', '   chemin   '),
  mime: fc.oneof(
    fc.constantFrom<string>(...OCR_MIME_TYPES),
    fc.string(),
    fc.constantFrom('image/gif', 'text/plain', 'application/zip', 'image/jpg'),
  ),
  sizeBytes: fc.oneof(
    fc.integer({ min: 1, max: MAX_OCR_FILE_BYTES }), // tailles conformes
    fc.integer({ min: MAX_OCR_FILE_BYTES + 1, max: MAX_OCR_FILE_BYTES * 4 }), // trop volumineux
    fc.constantFrom(0, -1, MAX_OCR_FILE_BYTES, MAX_OCR_FILE_BYTES + 1), // bornes exactes
    fc.double({ min: 1, max: 100, noNaN: true }), // non entier
  ),
});

describe('Property 47 — Validation format/taille de fichier OCR (Req. 17.3, 17.4)', () => {
  // Feature: mobile-expo-rewrite, Property 47: Validation format/taille de fichier OCR
  it('accepte une soumission (entrée File_OCR) ssi format JPEG/PNG/PDF/Excel ET taille ≤ 10 Mo, sinon rejet avec message et aucune entrée', () => {
    fc.assert(
      fc.property(fileInputArb, (input) => {
        const result = validateOcrFile(input);

        // Critère attendu de Property 47 : format autorisé ET taille entière dans (0, 10 Mo].
        const size = input.sizeBytes;
        const formatOk = isOcrMimeType(input.mime);
        const sizeOk =
          typeof size === 'number' &&
          Number.isInteger(size) &&
          size > 0 &&
          size <= MAX_OCR_FILE_BYTES;
        const expectedAccept = formatOk && sizeOk;

        // Biconditionnel : acceptation ⇔ (format ET taille conformes).
        expect(result.valid).toBe(expectedAccept);

        if (result.valid) {
          // Entrée ajoutée : soumission normalisée et conforme.
          expect(isOcrMimeType(result.value.mime)).toBe(true);
          expect(result.value.sizeBytes).toBeGreaterThan(0);
          expect(result.value.sizeBytes).toBeLessThanOrEqual(MAX_OCR_FILE_BYTES);
          expect(result.value.uri.length).toBeGreaterThan(0);
        } else {
          // Rejet : message d'erreur non vide (FR), cause format/taille, aucune entrée (pas de `value`).
          expect(typeof result.message).toBe('string');
          expect(result.message.length).toBeGreaterThan(0);
          expect(['format', 'taille', 'uri']).toContain(result.reason);
          expect(result).not.toHaveProperty('value');
        }
      }),
      { numRuns: NUM_RUNS },
    );
  });
});
