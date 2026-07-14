// Configuration drizzle-kit pour la base locale Expo_SQLite (offline-first).
//
// Feature: mobile-expo-rewrite — câblage du mécanisme de migration.
//
// - dialect `sqlite` + driver `expo` : génère un bundle de migrations consommable par
//   `drizzle-orm/expo-sqlite/migrator` (voir `src/data/migrations.ts`).
// - `schema` pointe vers la source unique du schéma (`src/data/schema.ts`).
// - `out` : dossier des migrations générées, embarquées dans le bundle JS de l'app.
//
// Génération : `npm run db:generate` (alias de `drizzle-kit generate`).

import { defineConfig } from 'drizzle-kit';

export default defineConfig({
  dialect: 'sqlite',
  driver: 'expo',
  schema: './src/data/schema.ts',
  out: './drizzle',
});
