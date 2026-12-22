declare const process: { env: Record<string, string | undefined> };

interface ApiRequest {
  method?: string;
  body?: unknown;
}

interface ApiResponse {
  setHeader(name: string, value: string): void;
  status(code: number): ApiResponse;
  json(body: unknown): void;
}

interface GeminiResponse {
  candidates?: { content?: { parts?: { text?: string }[] } }[];
}

interface ChatResponse {
  choices?: { message?: { content?: string } }[];
}

interface Provider {
  name: 'gemini' | 'openrouter' | 'openai' | 'mistral';
  call: (prompt: string) => Promise<string | null>;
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

async function fetchJson(url: string, init: RequestInit, timeoutMs = 12000): Promise<unknown | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...init, signal: controller.signal });
    if (!res.ok) return null;
    return (await res.json()) as unknown;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function extractJson(raw: string): Record<string, unknown> | null {
  const cleaned = raw.trim().replace(/^```(?:json)?/i, '').replace(/```$/, '').trim();
  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  try {
    const parsed = JSON.parse(cleaned.slice(start, end + 1)) as unknown;
    return typeof parsed === 'object' && parsed !== null ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

function citations(value: string): string[] {
  return [...value.matchAll(/\[CS:([a-z0-9-]+)\]/g)].map((match) => match[1]);
}

/** Reject an oracle answer that contains a year absent from the context. */
export function ungroundedYears(answer: string, context: string): string[] {
  // Match whole number tokens so "150,000" is never read as the years 150/0.
  const pattern = /(?<![\d,])(\d{1,3}(?:,\d{3})+|\d{3,4})(?!\d)\s*(BCE|CE|BC|AD)?/g;
  const numbers = (value: string) =>
    [...value.matchAll(pattern)]
      .filter((match) => !match[1].includes(','))
      .map((match) => ({ raw: match[0].trim(), value: Number(match[1]) }));
  const contextNumbers = new Set(numbers(context).map((claim) => claim.value));
  return numbers(answer)
    .filter((claim) => !contextNumbers.has(claim.value))
    .map((claim) => claim.raw);
}

export interface AnswerInspection {
  answer?: string;
  reason?: string;
}

export function inspectAnswer(
  raw: Record<string, unknown> | null,
  context: string,
  allowed: string[],
): AnswerInspection {
  if (!raw || typeof raw.answer !== 'string') return { reason: 'the response had no answer string' };
  const answer = raw.answer.trim().slice(0, 2200);
  if (answer.length < 40) return { reason: 'the answer was too short to be substantive' };
  const years = ungroundedYears(answer, context);
  if (years.length) return { reason: `ungrounded year(s) ${years.join(', ')}` };
  const cited = citations(answer);
  if (!cited.length) return { reason: 'the answer had no [CS:id] citation' };
  const unknown = cited.filter((id) => !allowed.includes(id));
  if (unknown.length) return { reason: `unknown citation(s) ${unknown.join(', ')}` };
  return { answer };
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

async function askGemini(key: string, prompt: string): Promise<string | null> {
  const data = (await fetchJson(
    `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${encodeURIComponent(key)}`,
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: { temperature: 0.2, responseMimeType: 'application/json' },
      }),
    },
  )) as GeminiResponse | null;
  return data?.candidates?.[0]?.content?.parts?.[0]?.text ?? null;
}

async function askChat(
  endpoint: string,
  key: string,
  model: string,
  prompt: string,
): Promise<string | null> {
  const data = (await fetchJson(endpoint, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` },
    body: JSON.stringify({
      model,
      temperature: 0.2,
      max_tokens: 700,
      messages: [{ role: 'user', content: prompt }],
    }),
  })) as ChatResponse | null;
  return data?.choices?.[0]?.message?.content ?? null;
}

function providers(): Provider[] {
  const list: Provider[] = [];
  const gemini = process.env.GEMINI_API_KEY;
  if (gemini && gemini.length >= 20 && !gemini.startsWith('[')) {
    list.push({ name: 'gemini', call: (prompt) => askGemini(gemini, prompt) });
  }
  const openai = process.env.OPENAI_API_KEY;
  if (openai) {
    const model = process.env.OPENAI_MODEL || 'gpt-4o-mini';
    list.push({
      name: 'openai',
      call: (prompt) => askChat('https://api.openai.com/v1/chat/completions', openai, model, prompt),
    });
  }
  const mistral = process.env.MISTRAL_API_KEY;
  if (mistral) {
    const model = process.env.MISTRAL_MODEL || 'mistral-small-latest';
    list.push({
      name: 'mistral',
      call: (prompt) => askChat('https://api.mistral.ai/v1/chat/completions', mistral, model, prompt),
    });
  }
  const openrouter = process.env.OPENROUTER_API_KEY;
  if (openrouter) {
    const model = process.env.OPENROUTER_MODEL || 'openrouter/auto';
    list.push({
      name: 'openrouter',
      call: (prompt) => askChat('https://openrouter.ai/api/v1/chat/completions', openrouter, model, prompt),
    });
  }
  return list;
}

interface Breaker {
  failures: number;
  openUntil: number;
}

// Best-effort circuit breaker. Serverless instances are ephemeral, so this
// protects warm invocations rather than pretending to be global state.
const breakers = new Map<string, Breaker>();
const BREAKER_THRESHOLD = 2;
const BREAKER_COOLDOWN_MS = 5 * 60 * 1000;

function breakerOpen(name: string, now = Date.now()): boolean {
  const breaker = breakers.get(name);
  return Boolean(breaker && breaker.openUntil > now);
}

function recordProviderFailure(name: string, now = Date.now()): void {
  const breaker = breakers.get(name) ?? { failures: 0, openUntil: 0 };
  breaker.failures += 1;
  if (breaker.failures >= BREAKER_THRESHOLD) breaker.openUntil = now + BREAKER_COOLDOWN_MS;
  breakers.set(name, breaker);
}

function recordProviderSuccess(name: string): void {
  breakers.delete(name);
}

export default async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'POST only' });
    return;
  }
  const body = parseBody(req.body);
  const context = text(body.context).slice(0, 12000);
  const allowed = Array.isArray(body.allowedCitations)
    ? body.allowedCitations.filter((id): id is string => typeof id === 'string' && /^[a-z0-9-]+$/.test(id)).slice(0, 12)
    : [];
  if (!context || !allowed.length) {
    res.status(400).json({ error: 'context and allowedCitations are required' });
    return;
  }
  const prompt = buildPrompt(body, context, allowed);
  const configured = providers();
  const available = configured.filter((provider) => !breakerOpen(provider.name));
  res.setHeader('X-Oracle-Providers', configured.map((provider) => provider.name).join(',') || 'none');
  res.setHeader('X-Oracle-Open-Breakers', configured.filter((p) => breakerOpen(p.name)).map((p) => p.name).join(',') || 'none');
  let lastReason = available.length
    ? 'no grounded answer'
    : configured.length
      ? 'every provider circuit breaker is open'
      : 'no provider key is configured';
  const startedAt = Date.now();
  const deadlineMs = 45000;
  let expired = false;
  let answeredBy: string | null = null;
  for (const provider of available) {
    let correction = '';
    // One corrective retry per provider, then cascade to the next provider.
    for (let attempt = 0; attempt < 2; attempt += 1) {
      if (Date.now() - startedAt > deadlineMs) {
        expired = true;
        break;
      }
      const raw = await provider.call(prompt + correction);
      if (!raw) {
        lastReason = `${provider.name} returned no response (rate limit, credits or model availability)`;
        recordProviderFailure(provider.name);
        break;
      }
      const inspection = inspectAnswer(extractJson(raw), context, allowed);
      if (inspection.answer) {
        recordProviderSuccess(provider.name);
        answeredBy = provider.name;
        res.setHeader('X-Oracle-Source', 'oracle');
        res.setHeader('X-Oracle-Provider', answeredBy);
        res.status(200).json({ source: 'oracle', provider: provider.name, answer: inspection.answer });
        return;
      }
      lastReason = inspection.reason ?? 'rejected by grounding';
      correction = `\n\nCORRECTION: the previous answer was rejected because ${lastReason}. Rewrite it using only years and [CS:id] citations that appear in CONTEXT.`;
    }
    if (expired) break;
  }
  if (expired) lastReason = `${lastReason} (the 45 second oracle budget expired)`;
  res.setHeader('X-Oracle-Source', 'archive');
  res.setHeader('X-Oracle-Provider', answeredBy ?? 'none');
  res.status(200).json({
    source: 'archive',
    answer: null,
    note: `No grounded oracle answer was available (${lastReason}). The client's deterministic archive answer stands.`,
  });
}
