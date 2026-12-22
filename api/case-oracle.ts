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

interface OpenRouterResponse {
  choices?: { message?: { content?: string } }[];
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

async function fetchJson(url: string, init: RequestInit, timeoutMs = 20000): Promise<unknown | null> {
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

function sanitizeAnswer(raw: Record<string, unknown> | null, context: string, allowed: string[]): string | null {
  if (!raw || typeof raw.answer !== 'string') return null;
  const answer = raw.answer.trim().slice(0, 2200);
  if (answer.length < 40) return null;
  if (ungroundedYears(answer, context).length) return null;
  const cited = citations(answer);
  if (!cited.length || cited.some((id) => !allowed.includes(id))) return null;
  return answer;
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

async function askOpenRouter(key: string, prompt: string): Promise<string | null> {
  const model = process.env.OPENROUTER_MODEL || 'openrouter/auto';
  const data = (await fetchJson(
    'https://openrouter.ai/api/v1/chat/completions',
    {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` },
      body: JSON.stringify({
        model,
        temperature: 0.2,
        max_tokens: 700,
        messages: [{ role: 'user', content: prompt }],
      }),
    },
  )) as OpenRouterResponse | null;
  return data?.choices?.[0]?.message?.content ?? null;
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

  const geminiKey = process.env.GEMINI_API_KEY;
  const usableGeminiKey = geminiKey && geminiKey.length >= 20 && !geminiKey.startsWith('[') ? geminiKey : undefined;
  const openRouterKey = process.env.OPENROUTER_API_KEY;
  let raw: string | null = null;
  if (usableGeminiKey) raw = await askGemini(usableGeminiKey, prompt);
  if (!raw && openRouterKey) raw = await askOpenRouter(openRouterKey, prompt);

  const answer = raw ? sanitizeAnswer(extractJson(raw), context, allowed) : null;
  if (answer) {
    res.status(200).json({ source: 'oracle', answer });
    return;
  }
  res.status(200).json({
    source: 'archive',
    answer: null,
    note: 'No grounded oracle answer was available. The client\u2019s deterministic archive answer stands.',
  });
}
