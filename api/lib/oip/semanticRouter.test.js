import { describe, it, expect } from 'vitest';
import {
  TOOLS,
  TOOL_NAMES,
  getTool,
  extractToolCall,
  resolveKeyword,
  buildToolsRequest,
} from './semanticRouter.js';

describe('semanticRouter (function calling)', () => {
  it('expose un catalogue de tools incluant find_exchanger_nearby', () => {
    expect(TOOL_NAMES).toContain('find_exchanger_nearby');
    expect(TOOL_NAMES).toContain('create_customer');
    const t = getTool('find_exchanger_nearby');
    expect(t.function.parameters.required).toContain('lat');
    expect(t.function.parameters.required).toContain('lng');
  });

  it('extractToolCall gère le format OpenAI/Nara/Kimi', () => {
    const payload = {
      choices: [{ message: { tool_calls: [{ type: 'function', function: { name: 'find_exchanger_nearby', arguments: '{"lat":0.3,"lng":32.5,"radius_km":10}' } }] } }],
    };
    const call = extractToolCall(payload);
    expect(call.name).toBe('find_exchanger_nearby');
    expect(call.arguments.lat).toBe(0.3);
    expect(call.arguments.radius_km).toBe(10);
  });

  it('extractToolCall gère le format Gemini', () => {
    const payload = {
      candidates: [{ content: { parts: [{ functionCall: { name: 'navigate_to', args: { target: 'wallets' } } }] } }],
    };
    const call = extractToolCall(payload);
    expect(call.name).toBe('navigate_to');
    expect(call.arguments.target).toBe('wallets');
  });

  it('extractToolCall renvoie null sans appel', () => {
    expect(extractToolCall({ choices: [{ message: {} }] })).toBeNull();
    expect(extractToolCall(null)).toBeNull();
  });

  it('resolveKeyword détecte une recherche de changeur', () => {
    const c = resolveKeyword("Trouve un changeur Forex près de Kampala");
    expect(c.name).toBe('find_exchanger_nearby');
  });

  it('resolveKeyword détecte la création client', () => {
    const c = resolveKeyword('Crée un client Modeste');
    expect(c.name).toBe('create_customer');
    expect(c.arguments.name).toContain('modeste');
  });

  it('resolveKeyword renvoie null pour une demande hors scope', () => {
    expect(resolveKeyword('Bonjour, comment ça va ?')).toBeNull();
  });

  it('buildToolsRequest assemble un payload tools complet', () => {
    const req = buildToolsRequest({ systemPrompt: 'x', message: 'y', history: [{ role: 'user', content: 'z' }] });
    expect(req.tools).toBe(TOOLS);
    expect(req.tool_choice).toBe('auto');
    expect(req.messages[req.messages.length - 1].role).toBe('user');
  });
});
