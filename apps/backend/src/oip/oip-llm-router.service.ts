import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

/**
 * Routeur LLM hybride OIP — backend NestJS (Phase 2, pattern HQ `llm-router.ts`).
 *
 * Cascade de disponibilité (pattern S7 : DeepSeek primaire) :
 *   1. DeepSeek      → primaire   (DEEPSEEK_API_KEY)
 *   2. OpenRouter    → fallback   (OPENROUTER_API_KEY, sert deepseek/deepseek-r1)
 *   3. Ollama local  → on-premise (OLLAMA_URL)
 *   4. repli local   → 100% localhost, aucun provider cloud (heuristique déterministe)
 *
 * Sécurité :
 *  - aucune clé hardcodée : tout vient de ConfigService (env) ou `opts` (tests) ;
 *  - la valeur des clés n'est JAMAIS journalisée (seul le nom de variable l'est) ;
 *  - activable sous feature-flag `USE_LLM_ROUTER` (défaut : activé) ;
 *  - `fetch` natif (pas de dépendance réseau externe).
 */
export type LlmProvider = 'deepseek' | 'openrouter' | 'ollama' | 'openai';

export interface ResolvedModel {
  provider: LlmProvider;
  model: string;
  baseURL?: string;
  local: boolean;
  apiKeyRef?: string;
}

export interface LlmCompleteOpts {
  deepseekApiKey?: string;
  openrouterApiKey?: string;
  ollamaUrl?: string;
  fallbackModel?: string;
  temperature?: number;
  signal?: AbortSignal;
}

export const DEEPSEEK_MODEL = 'deepseek-r1';
export const OPENROUTER_MODEL = 'deepseek/deepseek-r1';
export const OLLAMA_MODEL = 'llama3';
export const DEFAULT_FALLBACK = 'gpt-4o-mini';
export const LLM_ROUTER_FLAG = 'USE_LLM_ROUTER';

export interface OipSkillIntent {
  /** Skill ciblée (id du catalogue) ou null si aucune correspondance. */
  skillId: string | null;
  /** Arguments extraits du message (peuvent être partiels). */
  args: Record<string, unknown>;
  /** Paramètres obligatoires manquants → slot-filling requis. */
  missing: string[];
  /** Question sémantique à renvoyer au marchand (clarification / slot-filling). */
  clarification: string | null;
}

@Injectable()
export class OipLlmRouterService {
  private readonly logger = new Logger(OipLlmRouterService.name);

  constructor(private readonly config: ConfigService) {}

  /** Feature-flag : activé par défaut (sauf USE_LLM_ROUTER='false'|'0'|''). */
  isEnabled(): boolean {
    const v = this.config.get<string>(LLM_ROUTER_FLAG);
    if (v === undefined) return true;
    return v !== 'false' && v !== '0' && v !== '';
  }

  /** Résout le provider/modèle selon la cascade de disponibilité. */
  resolveModel(opts: LlmCompleteOpts = {}): ResolvedModel {
    const deepseekKey =
      opts.deepseekApiKey ?? this.config.get<string>('DEEPSEEK_API_KEY');
    const openrouterKey =
      opts.openrouterApiKey ?? this.config.get<string>('OPENROUTER_API_KEY');
    const ollamaUrl = opts.ollamaUrl ?? this.config.get<string>('OLLAMA_URL');
    const fallback = opts.fallbackModel ?? DEFAULT_FALLBACK;

    if (deepseekKey) {
      return { provider: 'deepseek', model: DEEPSEEK_MODEL, local: false, apiKeyRef: 'DEEPSEEK_API_KEY' };
    }
    if (openrouterKey) {
      return {
        provider: 'openrouter',
        model: OPENROUTER_MODEL,
        baseURL: 'https://openrouter.ai/api/v1',
        local: false,
        apiKeyRef: 'OPENROUTER_API_KEY',
      };
    }
    if (ollamaUrl) {
      const base = ollamaUrl.replace(/\/+$/, '');
      return { provider: 'ollama', model: OLLAMA_MODEL, baseURL: `${base}/api`, local: true };
    }
    return { provider: 'openai', model: fallback, local: true };
  }

  /**
   * Complétion LLM générique (texte). En mode 100% local (aucun provider cloud,
   * pas d'Ollama), lève une erreur : la détermination d'intention se fait alors
   * via `routeIntent` (heuristique locale), pas via `complete`.
   */
  async complete(system: string, user: string, opts: LlmCompleteOpts = {}): Promise<string> {
    if (!this.isEnabled()) {
      throw new Error('LLM_ROUTER_DISABLED');
    }
    const m = this.resolveModel(opts);
    if (m.local && m.provider === 'openai') {
      throw new Error('LLM_ROUTER_NO_PROVIDER');
    }

    const messages = [
      { role: 'system', content: system },
      { role: 'user', content: user },
    ];

    if (m.provider === 'ollama') {
      const res = await fetch(`${m.baseURL}/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: m.model, messages, format: 'json', stream: false }),
        signal: opts.signal,
      });
      if (!res.ok) throw new Error(`Ollama HTTP ${res.status}`);
      const json = (await res.json()) as { message?: { content?: string } };
      return json.message?.content ?? '';
    }

    const url = m.baseURL
      ? `${m.baseURL}/chat/completions`
      : m.provider === 'deepseek'
        ? 'https://api.deepseek.com/chat/completions'
        : 'https://openrouter.ai/api/v1/chat/completions';
    const apiKey =
      m.provider === 'deepseek'
        ? opts.deepseekApiKey ?? this.config.get<string>('DEEPSEEK_API_KEY')
        : opts.openrouterApiKey ?? this.config.get<string>('OPENROUTER_API_KEY');

    const res = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: m.model,
        messages,
        temperature: opts.temperature ?? 0.2,
      }),
      signal: opts.signal,
    });
    if (!res.ok) throw new Error(`${m.provider} HTTP ${res.status}`);
    const json = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
    return json.choices?.[0]?.message?.content ?? '';
  }

  /**
   * Routage sémantique : analyse `message` par rapport au catalogue de Skills
   * (et à l'historique) pour en extraire la Skill ciblée, ses arguments, et les
   * paramètres obligatoires manquants (slot-filling).
   *
   * - Provider configuré → appel LLM (JSON strict) ;
   * - mode 100% local → heuristique déterministe (même contrat de sortie).
   */
  async routeIntent(
    message: string,
    skills: { id: string; intent: string; sdk: string; params: { name: string; required: boolean }[] }[],
    opts: LlmCompleteOpts = {},
  ): Promise<OipSkillIntent> {
    if (!this.isEnabled()) {
      return this.localRoute(message, skills);
    }
    const m = this.resolveModel(opts);
    if (m.local && m.provider === 'openai') {
      return this.localRoute(message, skills);
    }

    const catalog = skills
      .map((s) => `- ${s.id} | intent: ${s.intent} | params: ${s.params.map((p) => `${p.name}${p.required ? '*' : ''}`).join(', ')}`)
      .join('\n');
    const system = [
      'Tu es le routeur sémantique OIP pour un marchand francophone (Afrique de l\'Ouest).',
      'Catalogue de compétences disponibles :',
      catalog,
      'Règles :',
      '1. Choisis la compétence (skillId) la plus proche de l\'intention du message.',
      '2. Extrait les arguments présents dans le message dans "args" (noms de paramètres EXACTS du catalogue).',
      '3. Si un paramètre marqué * (obligatoire) est absent du message, ajoute son nom dans "missing".',
      '4. Si "missing" n\'est pas vide, rédige dans "clarification" une question courte en français pour demander le/les paramètre(s) manquant(s).',
      '5. Si aucune compétence ne correspond, mets skillId=null et explique dans "clarification".',
      'Réponds STRICTEMENT en JSON (sans texte autour, sans bloc de code) :',
      '{"skillId": string|null, "args": object, "missing": string[], "clarification": string|null}',
    ].join('\n');

    const raw = await this.complete(system, message, opts);
    return parseIntentJson(raw, skills);
  }

  /** Heuristique locale déterministe (repli 100% localhost, aucun provider). */
  private localRoute(
    message: string,
    skills: { id: string; intent: string; sdk: string; params: { name: string; required: boolean }[] }[],
  ): OipSkillIntent {
    const q = message.toLowerCase();
    let best: (typeof skills)[number] | null = null;
    let bestScore = 0;
    for (const s of skills) {
      const words = s.intent.toLowerCase().split(/\s+/).filter((w) => w.length > 3);
      const score = words.filter((w) => q.includes(w)).length;
      if (score > bestScore) {
        bestScore = score;
        best = s;
      }
    }
    if (!best) {
      return {
        skillId: null,
        args: {},
        missing: [],
        clarification:
          'Je n\'ai pas compris. Pouvez-vous préciser votre demande (ex : "lister les clients", "consulter le stock", "enregistrer une vente") ?',
      };
    }
    const args: Record<string, unknown> = {};
    const missing: string[] = [];
    for (const p of best.params) {
      if (p.required && !args[p.name]) missing.push(p.name);
    }
    const clarification = missing.length
      ? `Pour « ${best.intent} », il me manque : ${missing.join(', ')}. Pouvez-vous compléter ?`
      : null;
    return { skillId: best.id, args, missing, clarification };
  }
}

/** Parse la réponse LLM en JSON d'intention, avec tolérance aux blocs de code. */
function parseIntentJson(raw: string, skills: { id: string }[]): OipSkillIntent {
  const cleaned = raw
    .replace(/```(?:json)?/gi, '')
    .replace(/```/g, '')
    .trim();
  let parsed: Partial<OipSkillIntent> = {};
  try {
    parsed = JSON.parse(cleaned);
  } catch {
    // fallback : recherche d'un objet JSON dans le texte.
    const match = cleaned.match(/\{[\s\S]*\}/);
    if (match) {
      try {
        parsed = JSON.parse(match[0]);
      } catch {
        parsed = {};
      }
    }
  }
  const skillId = typeof parsed.skillId === 'string' ? parsed.skillId : null;
  if (skillId && !skills.some((s) => s.id === skillId)) {
    return { skillId: null, args: {}, missing: [], clarification: 'Compétence inconnue.' };
  }
  return {
    skillId,
    args: (parsed.args as Record<string, unknown>) ?? {},
    missing: Array.isArray(parsed.missing) ? (parsed.missing as string[]) : [],
    clarification: typeof parsed.clarification === 'string' ? parsed.clarification : null,
  };
}
