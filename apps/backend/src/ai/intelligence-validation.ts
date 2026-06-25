/**
 * Helpers de (dé)sérialisation typée et robuste des charges utiles des providers IA.
 *
 * Objectif (R18.2) : valider la forme des réponses du microservice `services/ai` AVANT de les
 * exposer au reste du Backend — aucun cast non vérifié (`as any`), des erreurs explicites en
 * français en cas de forme inattendue.
 */

/** Indique si une valeur est un objet indexable (non nul, non tableau). */
export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Récupère une chaîne obligatoire, en levant si absente ou de mauvais type. */
export function requireString(source: Record<string, unknown>, key: string, context: string): string {
  const value = source[key];
  if (typeof value !== 'string') {
    throw new Error(`Réponse ${context} invalide : champ « ${key} » texte attendu`);
  }
  return value;
}

/** Récupère une chaîne optionnelle (undefined si absente/nulle), en levant si mauvais type. */
export function optionalString(
  source: Record<string, unknown>,
  key: string,
  context: string,
): string | undefined {
  const value = source[key];
  if (value === undefined || value === null) {
    return undefined;
  }
  if (typeof value !== 'string') {
    throw new Error(`Réponse ${context} invalide : champ « ${key} » texte attendu`);
  }
  return value;
}

/** Récupère un nombre fini obligatoire, en levant sinon. */
export function requireNumber(source: Record<string, unknown>, key: string, context: string): number {
  const value = source[key];
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new Error(`Réponse ${context} invalide : champ « ${key} » nombre attendu`);
  }
  return value;
}

/** Valide un vecteur d'embedding : tableau non vide de nombres finis. */
export function parseVector(value: unknown, context: string): number[] {
  if (!Array.isArray(value) || value.length === 0) {
    throw new Error(`Réponse ${context} invalide : vecteur d'embedding non vide attendu`);
  }
  for (const component of value) {
    if (typeof component !== 'number' || !Number.isFinite(component)) {
      throw new Error(`Réponse ${context} invalide : composantes numériques attendues`);
    }
  }
  return value as number[];
}

/** Valide une liste de vecteurs d'embedding. */
export function parseVectors(value: unknown, context: string): number[][] {
  if (!Array.isArray(value)) {
    throw new Error(`Réponse ${context} invalide : liste de vecteurs attendue`);
  }
  return value.map((vector) => parseVector(vector, context));
}
