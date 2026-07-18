// PX (Prompt Experience / Observabilité) — tracer léger des appels LLM.
// Aucune dépendance externe : stockage en mémoire (ring buffer) + persistance
// JSONL locale optionnelle + export OTLP/HTTP best-effort vers Phoenix si
// configuré (équivalent léger OpenTelemetry, sans SDK lourd).
import { appendFileSync, existsSync, readFileSync } from 'fs';
import { randomUUID } from 'crypto';

export function createTracer(opts = {}) {
  const MAX = opts.max ?? Number(process.env.PX_MAX_TRACES || 500);
  const persistPath = opts.persistPath ?? (process.env.PX_PERSIST_PATH || null);
  const otlpEndpoint =
    opts.otlpEndpoint ??
    (process.env.OTEL_EXPORTER_OTLP_ENDPOINT || process.env.PHOENIX_COLLECTOR_ENDPOINT || null);
  const otlpHeaders = opts.otlpHeaders ?? parseHeaders(process.env.OTEL_EXPORTER_OTLP_HEADERS);
  const failureThreshold = opts.failureThreshold ?? 0.25; // taux d'échec anormal
  const latencyThresholdMs = opts.latencyThresholdMs ?? 8000;

  let traces = loadPersisted(persistPath);

  function record(trace) {
    const entry = {
      traceId: trace.traceId || randomUUID(),
      timestamp: trace.timestamp || new Date().toISOString(),
      intent: trace.intent ?? null,
      model: trace.model || null,
      input: trace.input ?? null,
      systemPrompt: trace.systemPrompt ?? null,
      output: trace.output ?? null,
      actions: trace.actions ?? null,
      tokenUsage: trace.tokenUsage ?? null,
      status: trace.status === 'success' ? 'success' : 'failure',
      error: trace.error ?? null,
      durationMs: typeof trace.durationMs === 'number' ? trace.durationMs : null,
    };
    traces.unshift(entry);
    if (traces.length > MAX) traces.length = MAX;
    if (persistPath) {
      try {
        appendFileSync(persistPath, JSON.stringify(entry) + '\n', 'utf8');
      } catch {
        /* best-effort */
      }
    }
    if (otlpEndpoint) exportOtlp(otlpEndpoint, otlpHeaders, entry).catch(() => {});
    return entry;
  }

  function list(limit = 50) {
    return traces.slice(0, limit);
  }

  function stats() {
    const n = traces.length;
    if (n === 0) {
      return { count: 0, successRate: null, avgDurationMs: null, failureRate: 0, anomaly: false, intentBreakdown: {} };
    }
    const failures = traces.filter((t) => t.status === 'failure').length;
    const durations = traces.map((t) => t.durationMs).filter((d) => typeof d === 'number');
    const avgDuration = durations.length ? durations.reduce((a, b) => a + b, 0) / durations.length : null;
    const intentBreakdown = {};
    for (const t of traces) {
      const k = t.intent || '(aucun)';
      intentBreakdown[k] = (intentBreakdown[k] || 0) + 1;
    }
    const failureRate = failures / n;
    const anomaly =
      failureRate > failureThreshold ||
      (avgDuration !== null && avgDuration > latencyThresholdMs) ||
      // dérive de prompt : trop d'appels sans intention ni actions pertinentes
      traces.slice(0, Math.min(20, n)).filter((t) => !t.intent && (!t.actions || t.actions.length === 0)).length >= 10;
    return {
      count: n,
      successRate: 1 - failureRate,
      failureRate,
      avgDurationMs: avgDuration,
      anomaly,
      intentBreakdown,
    };
  }

  function reset() {
    traces = [];
  }

  return { record, list, stats, reset, _state: () => traces };
}

function parseHeaders(raw) {
  if (!raw) return {};
  const out = {};
  for (const pair of raw.split(',')) {
    const idx = pair.indexOf('=');
    if (idx > 0) out[pair.slice(0, idx).trim()] = pair.slice(idx + 1).trim();
  }
  return out;
}

function loadPersisted(persistPath) {
  if (!persistPath || !existsSync(persistPath)) return [];
  try {
    return readFileSync(persistPath, 'utf8')
      .split('\n')
      .filter(Boolean)
      .map((l) => JSON.parse(l));
  } catch {
    return [];
  }
}

async function exportOtlp(endpoint, headers, entry) {
  const url = endpoint.replace(/\/$/, '') + '/v1/traces';
  const span = {
    name: 'agent.chat',
    traceId: entry.traceId.replace(/-/g, ''),
    spanId: randomUUID().replace(/-/g, '').slice(0, 16),
    startTimeUnixNano: String(Date.parse(entry.timestamp) * 1e6),
    attributes: [
      { key: 'oip.intent', value: { stringValue: String(entry.intent) } },
      { key: 'llm.model', value: { stringValue: String(entry.model) } },
      { key: 'oip.status', value: { stringValue: entry.status } },
      { key: 'llm.input', value: { stringValue: String(entry.input) } },
      { key: 'llm.output', value: { stringValue: JSON.stringify(entry.output) } },
    ],
  };
  await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify({ resourceSpans: [{ scopes: [{ spans: [span] }] }] }),
  });
}

// Singleton utilisé par l'application (agent.js).
export const tracer = createTracer();
export const recordTrace = (t) => tracer.record(t);
export const listTraces = (l) => tracer.list(l);
export const getTraceStats = () => tracer.stats();
