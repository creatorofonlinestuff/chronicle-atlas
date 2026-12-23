/**
 * Case Oracle request handler, independent of the serverless runtime.
 *
 * `api/case-oracle.ts` supplies the environment, the global fetch and Node's
 * constant-time comparison; tests supply fakes. Every response path emits the
 * four X-Oracle-* diagnostic headers.
 */
import {
  CircuitBreakers,
  PROBE_TOKEN_LIMIT,
  constantTimeEqual,
  extractJson,
  inspectAnswer,
  oracleHeaders,
  probeAuthorized,
  probeTokenBudget,
  providerAdapters,
  requestProvider,
  unknownCitations,
  type CausalEdgeClaim,
} from './oracleGate';

export interface OracleRequest {
  method?: string;
  body?: unknown;
  headers?: Record<string, string | string[] | undefined>;
}

export interface OracleResponse {
  setHeader(name: string, value: string): void;
  status(code: number): OracleResponse;
  json(body: unknown): void;
}

export interface OracleDeps {
  env: Record<string, string | undefined>;
  fetchImpl?: typeof fetch;
  now?: () => number;
  breakers?: CircuitBreakers;
  equals?: (a: string, b: string) => boolean;
  sleep?: (ms: number) => Promise<void>;
  deadlineMs?: number;
  timeoutMs?: number;
}

function text(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value : fallback;
}

function parseBody(body: unknown): Record<string, unknown> {
  if (typeof body === 'string') {
    try {
      const parsed = JSON.parse(body) as unknown;
      return typeof parsed === 'object' && parsed !== null ? (parsed as Record<string, unknown>) : {};
    } catch {
      return {};
    }
  }
  return typeof body === 'object' && body !== null ? (body as Record<string, unknown>) : {};
}

function headerValue(headers: OracleRequest['headers'], name: string): string | undefined {
  if (!headers) return undefined;
  for (const [key, value] of Object.entries(headers)) {
    if (key.toLowerCase() !== name.toLowerCase()) continue;
    return Array.isArray(value) ? value[0] : value;
  }
  return undefined;
}

function buildPrompt(body: Record<string, unknown>, context: string, allowed: string[]): string {
  const question = text(body.question).slice(0, 500);
  return [
    'You are the grounded historian inside Chronicle Atlas, an archival world-history atlas.',
    'Answer the reader\u2019s question using ONLY the CONTEXT below. You have no other knowledge.',
    'Hard rules:',
    '- Never invent a date, number, person, place, quote or source. Every year-like number must appear verbatim in CONTEXT.',
    '- Cite every substantive claim with [CS:<case-study-id>] using only the allowed ids.',
    '- Distinguish evidence from interpretation; name competing historiographical readings when they exist.',
    '- For counterfactuals, be explicit that you are offering a bounded interpretation, not a prediction.',
    '- If CONTEXT cannot answer the question, say exactly what is missing instead of guessing.',
    `Allowed citations: ${allowed.join(', ')}`,
    'Return strict JSON: {"answer": "<3-6 sentences with citations>"}.',
    '',
    'CONTEXT:',
    context,
    '',
    `QUESTION: ${question}`,
  ].join('\n');
}

export async function handleOracle(
  req: OracleRequest,
  res: OracleResponse,
  deps: OracleDeps,
): Promise<void> {
  const now = deps.now ?? Date.now;
  const breakers = deps.breakers ?? new CircuitBreakers();
  const equals = deps.equals ?? constantTimeEqual;
  const fetchImpl = deps.fetchImpl ?? fetch;
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'POST only' });
    return;
  }
  const body = parseBody(req.body);
  const adapters = providerAdapters(deps.env);
  const providerNames = adapters.map((adapter) => adapter.name);
  const emit = (
    source: 'oracle' | 'archive' | 'probe',
    citationsPruned: number,
    provider?: string,
  ): void => {
    const headers = oracleHeaders({
      providers: providerNames,
      openBreakers: breakers.openNames(providerNames, now()),
      source,
      citationsPruned,
    });
    for (const [name, value] of Object.entries(headers)) res.setHeader(name, value);
    res.setHeader('X-Oracle-Provider', provider ?? 'none');
  };

  // Stealth probe: an absent header keeps normal oracle behaviour; a present
  // but invalid header is indistinguishable from a missing route (404).
  const probeHeader = headerValue(req.headers, 'x-oracle-probe');
  if (probeHeader !== undefined) {
    emit('probe', 0);
    const question = text(body.question).slice(0, 500);
    const context = text(body.context).slice(0, 12000);
    if (!probeAuthorized(req.headers, deps.env.ORACLE_PROBE_SECRET, equals)) {
      res.status(404).json({ error: 'not found' });
      return;
    }
    const budget = probeTokenBudget(question, context);
    if (!budget.ok) {
      res.status(400).json({ error: `probe prompt must stay below ${PROBE_TOKEN_LIMIT} tokens`, budget });
      return;
    }
    res.status(200).json({
      source: 'probe',
      providers: providerNames,
      openBreakers: breakers.openNames(providerNames, now()),
      adapters: adapters.map((adapter) => ({ name: adapter.name, model: adapter.model, streaming: true })),
      budget,
    });
    return;
  }

  const context = text(body.context).slice(0, 12000);
  const allowed = Array.isArray(body.allowedCitations)
    ? body.allowedCitations
        .filter((id): id is string => typeof id === 'string' && /^[a-z0-9-]+$/.test(id))
        .slice(0, 12)
    : [];
  const causalEdges: CausalEdgeClaim[] = Array.isArray(body.causalEdges)
    ? body.causalEdges
        .flatMap((entry) => {
          if (typeof entry !== 'object' || entry === null) return [];
          const record = entry as Record<string, unknown>;
          const from = record.from;
          const to = record.to;
          if (typeof from !== 'string' || typeof to !== 'string') return [];
          if (!/^[a-z0-9-]+$/.test(from) || !/^[a-z0-9-]+$/.test(to) || from === to) return [];
          return [{ from, to }];
        })
        .slice(0, 24)
    : [];
  if (!context || !allowed.length) {
    emit('archive', 0);
    res.status(400).json({ error: 'context and allowedCitations are required' });
    return;
  }

  const prompt = buildPrompt(body, context, allowed);
  let citationsPruned = 0;
  let lastReason = adapters.length ? 'no grounded answer' : 'no provider key is configured';
  const startedAt = now();
  const deadlineMs = deps.deadlineMs ?? 45000;
  let expired = false;
  for (const adapter of adapters) {
    if (breakers.isOpen(adapter.name, now())) continue;
    let correction = '';
    // One corrective retry per provider, then cascade to the next provider.
    for (let attempt = 0; attempt < 2; attempt += 1) {
      if (now() - startedAt > deadlineMs) {
        expired = true;
        break;
      }
      const call = await requestProvider({
        adapter,
        prompt: prompt + correction,
        fetchImpl,
        sleep: deps.sleep,
        timeoutMs: deps.timeoutMs,
      });
      if (!call.text) {
        lastReason = `${adapter.name} returned no response (HTTP ${call.status || 'network error'})`;
        breakers.recordFailure(adapter.name, now());
        break;
      }
      const inspection = inspectAnswer(extractJson(call.text), context, allowed, { causalEdges });
      if (inspection.answer) {
        breakers.recordSuccess(adapter.name);
        emit('oracle', citationsPruned, adapter.name);
        res.status(200).json({ source: 'oracle', provider: adapter.name, answer: inspection.answer });
        return;
      }
      citationsPruned += unknownCitations(call.text, allowed).length;
      lastReason = inspection.reason ?? 'rejected by grounding';
      correction = `\n\nCORRECTION: the previous answer was rejected because ${lastReason}. Rewrite it using only years and [CS:id] citations that appear in CONTEXT.`;
    }
    if (expired) break;
  }
  if (expired) lastReason = `${lastReason} (the 45 second oracle budget expired)`;
  emit('archive', citationsPruned);
  res.status(200).json({
    source: 'archive',
    answer: null,
    note: `No grounded oracle answer was available (${lastReason}). The client's deterministic archive answer stands.`,
  });
}
