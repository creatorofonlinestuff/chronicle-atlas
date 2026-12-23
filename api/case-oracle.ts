/**
 * Grounded Case Oracle serverless handler.
 *
 * Self-contained on purpose: Vercel's function compiler only bundles modules
 * inside api/, so shared logic cannot live in src/. The pure pieces (grounding,
 * causal-direction checks, probe authorization, provider payload parsing,
 * retry policy, circuit breakers and header accounting) are exported and
 * covered by tests/api/case-oracle.test.ts.
 */
import { timingSafeEqual } from 'node:crypto';

declare const process: { env: Record<string, string | undefined> };

// ---------------------------------------------------------------------------
// HTTP shapes
// ---------------------------------------------------------------------------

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

// ---------------------------------------------------------------------------
// Provider adapters
// ---------------------------------------------------------------------------

export type ProviderName = 'gemini' | 'openai' | 'mistral' | 'openrouter';

export interface ProviderAdapter {
  name: ProviderName;
  endpoint: string;
  model: string;
  key: string;
}

const CHAT_ENDPOINTS: Record<Exclude<ProviderName, 'gemini'>, string> = {
  openai: 'https://api.openai.com/v1/chat/completions',
  mistral: 'https://api.mistral.ai/v1/chat/completions',
  openrouter: 'https://openrouter.ai/api/v1/chat/completions',
};

/** Deterministic provider order: Gemini -> OpenAI -> Mistral -> OpenRouter. */
export function providerAdapters(env: Record<string, string | undefined>): ProviderAdapter[] {
  const adapters: ProviderAdapter[] = [];
  const gemini = env.GEMINI_API_KEY;
  if (gemini && gemini.length >= 20 && !gemini.startsWith('[')) {
    adapters.push({
      name: 'gemini',
      endpoint: 'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent',
      model: 'gemini-2.0-flash',
      key: gemini,
    });
  }
  const openai = env.OPENAI_API_KEY;
  if (openai) adapters.push({ name: 'openai', endpoint: CHAT_ENDPOINTS.openai, model: env.OPENAI_MODEL || 'gpt-4o-mini', key: openai });
  const mistral = env.MISTRAL_API_KEY;
  if (mistral) {
    adapters.push({ name: 'mistral', endpoint: CHAT_ENDPOINTS.mistral, model: env.MISTRAL_MODEL || 'mistral-small-latest', key: mistral });
  }
  const openrouter = env.OPENROUTER_API_KEY;
  if (openrouter) {
    adapters.push({
      name: 'openrouter',
      endpoint: CHAT_ENDPOINTS.openrouter,
      model: env.OPENROUTER_MODEL || 'openrouter/auto',
      key: openrouter,
    });
  }
  return adapters;
}

/** Request URL and JSON body for one adapter (never logs the key). */
export function providerRequest(
  adapter: ProviderAdapter,
  prompt: string,
): { url: string; init: { method: 'POST'; headers: Record<string, string>; body: string } } {
  if (adapter.name === 'gemini') {
    return {
      url: `${adapter.endpoint}?key=${encodeURIComponent(adapter.key)}`,
      init: {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: { temperature: 0.2, responseMimeType: 'application/json' },
        }),
      },
    };
  }
  return {
    url: adapter.endpoint,
    init: {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${adapter.key}` },
      body: JSON.stringify({
        model: adapter.model,
        temperature: 0.2,
        max_tokens: 700,
        messages: [{ role: 'user', content: prompt }],
      }),
    },
  };
}

/** 429 and 503 are retried; everything else cascades to the next provider. */
export function shouldRetry(status: number): boolean {
  return status === 429 || status === 503;
}

/** Retry-After wins when present; otherwise exponential backoff capped at 2 s. */
export function retryDelayMs(attempt: number, retryAfterSeconds?: number): number {
  if (retryAfterSeconds !== undefined && Number.isFinite(retryAfterSeconds)) {
    return Math.min(5000, Math.max(0, Math.round(retryAfterSeconds * 1000)));
  }
  return Math.min(2000, 250 * 2 ** Math.max(0, attempt));
}

function object(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : null;
}

/**
 * Extract and repair a JSON object from a model response: strips markdown
 * fences and prose, removes trailing commas, and closes truncated structures
 * (a partial stream often ends mid-object).
 */
export function extractJson(raw: string): Record<string, unknown> | null {
  const cleaned = raw.trim().replace(/^```(?:json)?/i, '').replace(/```$/, '').trim();
  const start = cleaned.indexOf('{');
  if (start < 0) return null;
  const body = cleaned.slice(start);
  const candidates = [body];
  const repaired = body.replace(/,\s*([}\]])/g, '$1');
  if (repaired !== body) candidates.push(repaired);
  const closed = closeJson(repaired);
  if (closed && closed !== repaired) candidates.push(closed);
  for (const candidate of candidates) {
    try {
      const parsed = JSON.parse(candidate) as unknown;
      const record = object(parsed);
      if (record) return record;
    } catch {
      // Try the next repair.
    }
  }
  return null;
}

/** Close unbalanced braces/brackets outside strings, dropping a partial tail. */
function closeJson(text: string): string | null {
  const stack: string[] = [];
  let inString = false;
  let escaped = false;
  let lastComplete = -1;
  for (let index = 0; index < text.length; index += 1) {
    const character = text[index];
    if (inString) {
      if (escaped) escaped = false;
      else if (character === '\\') escaped = true;
      else if (character === '"') inString = false;
      continue;
    }
    if (character === '"') inString = true;
    else if (character === '{' || character === '[') stack.push(character);
    else if (character === '}' || character === ']') {
      stack.pop();
      if (stack.length === 0) lastComplete = index;
    }
  }
  if (lastComplete >= 0) return text.slice(0, lastComplete + 1);
  if (!stack.length) return null;
  let out = text;
  if (inString) out += '"';
  for (let index = stack.length - 1; index >= 0; index -= 1) out += stack[index] === '{' ? '}' : ']';
  return out;
}

/** Concatenate provider text from non-streaming JSON or SSE chunks. */
export function providerText(kind: 'gemini' | 'chat', raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  let text = '';
  let sawChunk = false;
  if (trimmed.includes('data:')) {
    for (const line of trimmed.split(/\r?\n/)) {
      const payload = line.trim().replace(/^data:\s*/, '');
      if (!payload || payload === '[DONE]' || !line.trim().startsWith('data:')) continue;
      const parsed = object(safeParse(payload));
      if (!parsed) continue; // A truncated final chunk is dropped, not fatal.
      sawChunk = true;
      text += deltaText(kind, parsed);
    }
  }
  if (!sawChunk) {
    const parsed = extractJson(trimmed);
    if (!parsed) return null;
    text = messageText(kind, parsed);
  }
  const clean = text.trim();
  return clean ? clean : null;
}

function safeParse(raw: string): unknown {
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    return null;
  }
}

function deltaText(kind: 'gemini' | 'chat', chunk: Record<string, unknown>): string {
  if (kind === 'gemini') {
    const candidates = Array.isArray(chunk.candidates) ? chunk.candidates : [];
    for (const candidate of candidates) {
      const content = object(candidate)?.content;
      const list = object(content)?.parts;
      if (!Array.isArray(list)) continue;
      return list.map((part) => (typeof object(part)?.text === 'string' ? String(object(part)?.text) : '')).join('');
    }
    return '';
  }
  const choices = Array.isArray(chunk.choices) ? chunk.choices : [];
  const first = object(choices[0]);
  const delta = object(first?.delta);
  if (typeof delta?.content === 'string') return delta.content;
  const message = object(first?.message);
  return typeof message?.content === 'string' ? message.content : '';
}

function messageText(kind: 'gemini' | 'chat', payload: Record<string, unknown>): string {
  if (kind === 'gemini') {
    const candidates = Array.isArray(payload.candidates) ? payload.candidates : [];
    const parts = object(object(candidates[0])?.content)?.parts;
    return Array.isArray(parts)
      ? parts.map((part) => (typeof object(part)?.text === 'string' ? String(object(part)?.text) : '')).join('')
      : '';
  }
  const choices = Array.isArray(payload.choices) ? payload.choices : [];
  const first = object(choices[0]);
  const message = object(first?.message);
  if (typeof message?.content === 'string') return message.content;
  const delta = object(first?.delta);
  return typeof delta?.content === 'string' ? delta.content : '';
}

/**
 * One provider call: retries 429/503, parses streaming or non-streaming
 * payloads, and never throws. Returns the parsed text (or null) plus the last
 * HTTP status so the caller can cascade or trip a breaker.
 */
export async function requestProvider(options: {
  adapter: ProviderAdapter;
  prompt: string;
  fetchImpl: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
  maxAttempts?: number;
  timeoutMs?: number;
  signal?: AbortSignal;
}): Promise<{ text: string | null; status: number; attempts: number }> {
  const sleep = options.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  const maxAttempts = Math.max(1, options.maxAttempts ?? 2);
  const { url, init } = providerRequest(options.adapter, options.prompt);
  let status = 0;
  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    const controller = new AbortController();
    const timer = options.timeoutMs ? setTimeout(() => controller.abort(), options.timeoutMs) : undefined;
    try {
      const response = await options.fetchImpl(url, {
        ...init,
        signal: options.signal ?? controller.signal,
      } as RequestInit);
      status = response.status;
      if (!response.ok) {
        if (shouldRetry(status) && attempt + 1 < maxAttempts) {
          const retryAfter = Number(response.headers?.get?.('retry-after') ?? Number.NaN);
          await sleep(retryDelayMs(attempt, Number.isFinite(retryAfter) ? retryAfter : undefined));
          continue;
        }
        return { text: null, status, attempts: attempt + 1 };
      }
      const raw = await response.text();
      return { text: providerText(options.adapter.name === 'gemini' ? 'gemini' : 'chat', raw), status, attempts: attempt + 1 };
    } catch {
      status = 0;
      if (attempt + 1 < maxAttempts) {
        await sleep(retryDelayMs(attempt));
        continue;
      }
    } finally {
      if (timer !== undefined) clearTimeout(timer);
    }
  }
  return { text: null, status, attempts: maxAttempts };
}

// ---------------------------------------------------------------------------
// Circuit breakers
// ---------------------------------------------------------------------------

export const BREAKER_THRESHOLD = 2;
export const BREAKER_COOLDOWN_MS = 5 * 60 * 1000;

export class CircuitBreakers {
  private readonly states = new Map<string, { failures: number; openUntil: number }>();

  constructor(
    private readonly threshold = BREAKER_THRESHOLD,
    private readonly cooldownMs = BREAKER_COOLDOWN_MS,
  ) {}

  isOpen(name: string, now = Date.now()): boolean {
    const state = this.states.get(name);
    return Boolean(state && state.openUntil > now);
  }

  openNames(names: readonly string[], now = Date.now()): string[] {
    return names.filter((name) => this.isOpen(name, now));
  }

  recordFailure(name: string, now = Date.now()): void {
    const state = this.states.get(name) ?? { failures: 0, openUntil: 0 };
    state.failures += 1;
    if (state.failures >= this.threshold) state.openUntil = now + this.cooldownMs;
    this.states.set(name, state);
  }

  /** Success closes the breaker (also the half-open recovery path). */
  recordSuccess(name: string): void {
    this.states.delete(name);
  }
}

// ---------------------------------------------------------------------------
// Stealth probe
// ---------------------------------------------------------------------------

export const PROBE_TOKEN_LIMIT = 256;
export const PROBE_SECRET_MIN_LENGTH = 32;

/** Rough token estimate (4 characters per token) for the probe budget. */
export function estimateTokens(text: string): number {
  return Math.ceil(text.length / 4);
}

export function probeTokenBudget(question: string, context: string): { tokens: number; ok: boolean } {
  const tokens = estimateTokens(`${question} ${context}`);
  return { tokens, ok: tokens < PROBE_TOKEN_LIMIT };
}

/** Constant-time string comparison (XOR accumulator, no early exit). */
export function constantTimeEqual(a: string, b: string): boolean {
  const left = new TextEncoder().encode(a);
  const right = new TextEncoder().encode(b);
  let difference = left.length ^ right.length;
  const length = Math.max(left.length, right.length);
  for (let index = 0; index < length; index += 1) {
    difference |= (left[index] ?? 0) ^ (right[index] ?? 0);
  }
  return difference === 0;
}

/**
 * Probe authorization policy. The capability is stealth-hidden: an absent,
 * short or wrong secret returns false and the handler answers 404.
 */
export function probeAuthorized(
  headers: Record<string, string | string[] | undefined> | undefined,
  secret: string | undefined,
  equals: (a: string, b: string) => boolean = constantTimeEqual,
): boolean {
  if (!secret || secret.length < PROBE_SECRET_MIN_LENGTH) return false;
  if (!headers) return false;
  let raw: string | string[] | undefined;
  for (const [key, value] of Object.entries(headers)) {
    if (key.toLowerCase() === 'x-oracle-probe') raw = value;
  }
  const supplied = Array.isArray(raw) ? raw[0] : raw;
  if (typeof supplied !== 'string' || supplied.length === 0) return false;
  return equals(supplied, secret);
}

// ---------------------------------------------------------------------------
// Grounding
// ---------------------------------------------------------------------------

export interface CausalEdgeClaim {
  from: string;
  to: string;
}

export interface AnswerInspection {
  answer?: string;
  reason?: string;
  /** Answer after citation normalisation, present even when rejected. */
  repairedAnswer?: string;
  /** Citation ids rewritten into canonical form. */
  repaired?: string[];
}

const CITATION_PATTERN = /\[CS:([a-z0-9-]+)\]/g;
const CITATION_TOKEN = /\[\s*cs\s*[:：]\s*([^\]]{1,80})\]/gi;
const YEAR_PATTERN = /(?<![\d,])(\d{1,3}(?:,\d{3})+|\d{3,4})(?!\d)\s*(BCE|CE|BC|AD)?/g;
const YEAR_ZERO_PATTERN = /\b0\s*(?:BCE|CE|BC|AD)\b|\byear\s+0\b/gi;
const YEAR_RANGE_PATTERN = /(?<![\d,])(\d{3,4})\s*[–-]\s*(\d{3,4})(?![\d,])/g;
const COMMA_YEAR_PATTERN = /(?<![\d,])(\d{1,3},\d{3})\s*(BCE|CE|BC|AD)\b/gi;

export function citationsIn(answer: string): string[] {
  return [...answer.matchAll(CITATION_PATTERN)].map((match) => match[1]);
}

export interface CitationRepair {
  answer: string;
  /** Citation ids that were rewritten into their canonical form. */
  repaired: string[];
}

/**
 * Normalise citation drift before anything is pruned: case, whitespace,
 * underscores, full-width colons and stray punctuation are folded into the
 * canonical `[CS:id]` form whenever the result is an allowed id. Tokens that
 * do not resolve are left untouched so the strict grounder still rejects them.
 */
export function repairCitations(answer: string, allowed: readonly string[]): CitationRepair {
  const allow = new Set(allowed);
  const repaired: string[] = [];
  const normalized = answer.replace(CITATION_TOKEN, (match, inner: string) => {
    const id = String(inner)
      .trim()
      .toLowerCase()
      .replace(/[\s_]+/g, '-')
      .replace(/[^a-z0-9-]/g, '')
      .replace(/-+/g, '-')
      .replace(/^-|-$/g, '');
    if (!id || !allow.has(id)) return match;
    const canonical = `[CS:${id}]`;
    if (canonical !== match) repaired.push(id);
    return canonical;
  });
  return { answer: normalized, repaired };
}

/**
 * Canonicalise year-like claims without inventing or hiding dates:
 * reversed ranges are reordered, thousands separators are expanded only when
 * an era suffix makes the token unambiguous, and year zero is preserved so the
 * rejector can still see it.
 */
export function normalizeYearClaims(answer: string): string {
  return answer
    .replace(YEAR_RANGE_PATTERN, (match, left: string, right: string) => {
      const a = Number(left);
      const b = Number(right);
      if (a === 0 || b === 0) return match;
      return a <= b ? `${a} ${b}` : `${b} ${a}`;
    })
    .replace(COMMA_YEAR_PATTERN, (_, value: string, suffix: string) => `${Number(value.replace(',', ''))} ${suffix}`);
}

export function unknownCitations(answer: string, allowed: readonly string[]): string[] {
  return citationsIn(answer).filter((id) => !allowed.includes(id));
}

/**
 * Year-like claims that cannot be traced to the context. Year 0 is always
 * rejected (historical numbering has no year zero), as is any unattested year,
 * which subsumes the out-of-event-bounds check.
 */
export function ungroundedYears(answer: string, context: string): string[] {
  const numbers = (value: string) =>
    [...value.matchAll(YEAR_PATTERN)]
      .filter((match) => !match[1].includes(','))
      .map((match) => ({ raw: match[0].trim(), value: Number(match[1]) }));
  const contextNumbers = new Set(numbers(normalizeYearClaims(context)).map((claim) => claim.value));
  const zero = [...answer.matchAll(YEAR_ZERO_PATTERN)].map((match) => match[0].trim());
  return [
    ...zero,
    ...numbers(normalizeYearClaims(answer))
      .filter((claim) => claim.value === 0 || !contextNumbers.has(claim.value))
      .map((claim) => claim.raw),
  ];
}

/**
 * Causal claims whose direction contradicts the supplied edge set:
 * an answer saying `B TRIGGERED A` when only `A -> B` is recorded.
 */
export function invertedCausalClaims(answer: string, edges: readonly CausalEdgeClaim[]): string[] {
  if (!edges.length) return [];
  const known = new Set(edges.map((edge) => `${edge.from}->${edge.to}`));
  const token = String.raw`(?:\[cs:([a-z0-9-]+)\]|([a-z0-9]+(?:-[a-z0-9]+)+))`;
  const pattern = new RegExp(`${token}[^.\\n]{0,80}?\\btriggered\\b[^.\\n]{0,80}?${token}`, 'gi');
  const inverted: string[] = [];
  for (const match of answer.matchAll(pattern)) {
    const from = (match[1] ?? match[2] ?? '').toLowerCase();
    const to = (match[3] ?? match[4] ?? '').toLowerCase();
    if (!from || !to || from === to) continue;
    if (known.has(`${from}->${to}`)) continue;
    if (known.has(`${to}->${from}`)) inverted.push(`${from} TRIGGERED ${to}`);
  }
  return inverted;
}

export function inspectAnswer(
  raw: Record<string, unknown> | null,
  context: string,
  allowed: readonly string[],
  options: { causalEdges?: readonly CausalEdgeClaim[] } = {},
): AnswerInspection {
  if (!raw || typeof raw.answer !== 'string') return { reason: 'the response had no answer string' };
  const repair = repairCitations(raw.answer.trim().slice(0, 2200), allowed);
  const answer = repair.answer;
  const repaired = repair.repaired;
  const reject = (reason: string): AnswerInspection => ({
    reason,
    repairedAnswer: answer,
    repaired,
  });
  if (answer.length < 40) return reject('the answer was too short to be substantive');
  const years = ungroundedYears(answer, context);
  if (years.length) return reject(`ungrounded year(s) ${years.join(', ')}`);
  const cited = citationsIn(answer);
  if (!cited.length) return reject('the answer had no [CS:id] citation');
  const unknown = unknownCitations(answer, allowed);
  if (unknown.length) return reject(`unknown citation(s) ${unknown.join(', ')}`);
  const inverted = invertedCausalClaims(answer, options.causalEdges ?? []);
  if (inverted.length) return reject(`inverted causal direction(s) ${inverted.join(', ')}`);
  return repaired.length ? { answer, repairedAnswer: answer, repaired } : { answer };
}

// ---------------------------------------------------------------------------
// Deterministic archive enrichment
// ---------------------------------------------------------------------------

export interface ArchiveBridgeInput {
  from?: string;
  to?: string;
  bridges?: { path: string[]; type?: string }[];
  shockwave?: { id: string; year: number; amplitude: number }[];
  bottleneck?: number;
  chokepoints?: string[];
}

const CASE_ID = /^[a-z0-9-]{1,80}$/;
const SEVERED_KEY = /^[A-Z_]+:[a-z0-9-]+->[a-z0-9-]+$/;

/**
 * High-signal, fully deterministic summary appended to the archive fallback:
 * exact bridge paths, bottleneck capacity, choke points and shockwave
 * arrivals supplied by the client's local graph. It never invents a value -
 * every number is echoed from the validated request.
 */
export function enrichArchiveAnswer(input: ArchiveBridgeInput): string | null {
  const id = (value: unknown): string | undefined =>
    typeof value === 'string' && CASE_ID.test(value) ? value : undefined;
  const parts: string[] = [];
  const from = id(input.from);
  const to = id(input.to);
  if (from && to && from !== to) parts.push(`Bridge ${from} → ${to}.`);
  for (const bridge of (input.bridges ?? []).slice(0, 3)) {
    const path = (bridge.path ?? []).map(id).filter((node): node is string => Boolean(node)).slice(0, 12);
    if (path.length < 2) continue;
    parts.push(`Causal path: ${path.join(' → ')}${bridge.type ? ` (${bridge.type})` : ''}.`);
  }
  if (typeof input.bottleneck === 'number' && Number.isFinite(input.bottleneck)) {
    parts.push(`Trade bottleneck: ${Math.max(0, input.bottleneck).toFixed(2)}.`);
  }
  const chokepoints = (input.chokepoints ?? [])
    .filter((key) => typeof key === 'string' && SEVERED_KEY.test(key))
    .slice(0, 3);
  if (chokepoints.length) parts.push(`Choke points: ${chokepoints.join(', ')}.`);
  const arrivals = (input.shockwave ?? [])
    .filter((arrival) => id(arrival.id) && Number.isFinite(arrival.year) && Number.isFinite(arrival.amplitude))
    .slice(0, 5);
  if (arrivals.length) {
    parts.push(
      `Shockwave arrivals: ${arrivals
        .map((arrival) => `${arrival.id} ${arrival.year} (${Math.min(1, Math.max(0, arrival.amplitude)).toFixed(2)})`)
        .join(', ')}.`,
    );
  }
  return parts.length ? parts.join(' ') : null;
}

/** Validate and bound the optional enrichment fields from the request body. */
export function bridgeInputFrom(body: Record<string, unknown>): ArchiveBridgeInput {
  const input: ArchiveBridgeInput = {};
  const bridge = object(body.bridge);
  if (bridge) {
    if (typeof bridge.from === 'string') input.from = bridge.from;
    if (typeof bridge.to === 'string') input.to = bridge.to;
    if (Array.isArray(bridge.paths)) {
      input.bridges = bridge.paths
        .flatMap((entry) => {
          const record = object(entry);
          if (!record) return [];
          const path = Array.isArray(record.path)
            ? record.path.filter((node): node is string => typeof node === 'string').slice(0, 12)
            : [];
          if (path.length < 2) return [];
          return [
            {
              path,
              type: typeof record.type === 'string' ? record.type.slice(0, 40) : undefined,
            },
          ];
        })
        .slice(0, 3);
    }
  }
  if (typeof body.bottleneck === 'number' && Number.isFinite(body.bottleneck)) {
    input.bottleneck = body.bottleneck;
  }
  if (Array.isArray(body.chokepoints)) {
    input.chokepoints = body.chokepoints
      .filter((key): key is string => typeof key === 'string')
      .slice(0, 6);
  }
  if (Array.isArray(body.shockwave)) {
    input.shockwave = body.shockwave
      .flatMap((entry) => {
        const record = object(entry);
        if (!record || typeof record.id !== 'string') return [];
        const year = record.year;
        const amplitude = record.amplitude;
        if (typeof year !== 'number' || !Number.isFinite(year)) return [];
        if (typeof amplitude !== 'number' || !Number.isFinite(amplitude)) return [];
        return [{ id: record.id, year, amplitude }];
      })
      .slice(0, 8);
  }
  return input;
}

// ---------------------------------------------------------------------------
// Header accounting
// ---------------------------------------------------------------------------

export interface OracleHeaderState {
  providers: readonly string[];
  openBreakers: readonly string[];
  source: 'oracle' | 'archive' | 'probe';
  citationsPruned: number;
}

/** The four diagnostic headers, emitted identically on every code path. */
export function oracleHeaders(state: OracleHeaderState): Record<string, string> {
  return {
    'X-Oracle-Providers': state.providers.join(',') || 'none',
    'X-Oracle-Open-Breakers': state.openBreakers.join(',') || 'none',
    'X-Oracle-Source': state.source,
    'X-Oracle-Citations-Pruned': String(Math.max(0, Math.round(state.citationsPruned))),
  };
}

// ---------------------------------------------------------------------------
// Handler
// ---------------------------------------------------------------------------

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

const PROVIDER_LOCALE_NAMES: Record<string, string> = {
  en: 'English',
  hi: 'Hindi (Devanagari)',
  es: 'Spanish',
  fr: 'French',
  ar: 'Arabic',
};

function localeName(value: unknown): string {
  return typeof value === 'string' && value in PROVIDER_LOCALE_NAMES
    ? PROVIDER_LOCALE_NAMES[value]
    : PROVIDER_LOCALE_NAMES.en;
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
    `- Write the answer in ${localeName(body.locale)}; keep [CS:id] citation tokens unchanged.`,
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
      citationsPruned += unknownCitations(inspection.repairedAnswer ?? call.text, allowed).length;
      lastReason = inspection.reason ?? 'rejected by grounding';
      correction = `\n\nCORRECTION: the previous answer was rejected because ${lastReason}. Rewrite it using only years and [CS:id] citations that appear in CONTEXT.`;
    }
    if (expired) break;
  }
  if (expired) lastReason = `${lastReason} (the 45 second oracle budget expired)`;
  const enrichment = enrichArchiveAnswer(bridgeInputFrom(body));
  emit('archive', citationsPruned);
  res.status(200).json({
    source: 'archive',
    answer: null,
    enrichment,
    note: `No grounded oracle answer was available (${lastReason}). The client's deterministic archive answer stands.`,
  });
}

/** Node's constant-time comparison for the production stealth probe. */
function secureEqual(a: string, b: string): boolean {
  const encoder = new TextEncoder();
  const left = encoder.encode(a);
  const right = encoder.encode(b);
  if (left.length !== right.length) return false;
  return timingSafeEqual(left, right);
}

export default async function handler(req: OracleRequest, res: OracleResponse): Promise<void> {
  return handleOracle(req, res, {
    env: process.env,
    fetchImpl: fetch,
    equals: secureEqual,
  });
}
