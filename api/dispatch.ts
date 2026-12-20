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

interface DispatchShape {
  headline: string;
  subhead: string;
  paragraphs: string[];
  telegraph: string[];
  cable: string;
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

function texts(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : [];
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

async function fetchJson(url: string, init: RequestInit, timeoutMs = 8000): Promise<unknown | null> {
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

function sanitize(raw: Record<string, unknown> | null): Partial<DispatchShape> | null {
  if (!raw) return null;
  const article: Partial<DispatchShape> = {};
  if (typeof raw.headline === 'string') article.headline = raw.headline.slice(0, 220);
  if (typeof raw.subhead === 'string') article.subhead = raw.subhead.slice(0, 320);
  const paragraphs = texts(raw.paragraphs).slice(0, 6);
  if (paragraphs.length) article.paragraphs = paragraphs;
  const telegraph = texts(raw.telegraph).slice(0, 5);
  if (telegraph.length) article.telegraph = telegraph;
  if (typeof raw.cable === 'string') article.cable = raw.cable.slice(0, 2400);
  return Object.keys(article).length ? article : null;
}

function buildPrompt(body: Record<string, unknown>, masthead: string, year: number): string {
  const paragraphs = texts(body.paragraphs).join(' ');
  const cable = text(body.cable);
  const modelBrief = texts(body.modelBrief);
  return [
    `You are the archival editor of ${masthead}, a period newspaper covering a counterfactual history of the Indian subcontinent.`,
    `Rewrite the front page for the year ${year} in an authentic period voice.`,
    'Rules: never mention simulations, models, AI, or the present day unless the year is modern; invent no explicit slurs; keep it vivid but sober.',
    `Existing headline: ${text(body.headline)}`,
    `Existing subhead: ${text(body.subhead)}`,
    `Existing copy: ${paragraphs}`,
    `Existing cable: ${cable}`,
    modelBrief.length
      ? `Sharpest mathematical divergences on this branch: ${modelBrief.join('; ')}. Ground the narrative in these divergences where they fit (do not name the models mechanically).`
      : '',
    'Return strict JSON with keys: headline (string), subhead (string), paragraphs (array of 3 short strings), telegraph (array of 3 strings), cable (a secret diplomatic cable, string with line breaks).',
  ]
    .filter(Boolean)
    .join('\n');
}

async function askGemini(key: string, prompt: string): Promise<string | null> {
  const data = (await fetchJson(
    `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${encodeURIComponent(key)}`,
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: { temperature: 0.85, responseMimeType: 'application/json' },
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
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${key}`,
      },
      body: JSON.stringify({
        model,
        temperature: 0.85,
        max_tokens: 900,
        reasoning: { max_tokens: 200 },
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
  const masthead = text(body.masthead, 'THE ATLAS CHRONICLE');
  const year = typeof body.year === 'number' && Number.isFinite(body.year) ? Math.round(body.year) : 0;
  const prompt = buildPrompt(body, masthead, year);

  const geminiKey = process.env.GEMINI_API_KEY;
  const usableGeminiKey =
    geminiKey && geminiKey.length >= 20 && !geminiKey.startsWith('[') ? geminiKey : undefined;
  const openRouterKey = process.env.OPENROUTER_API_KEY;
  let raw: string | null = null;
  if (usableGeminiKey) raw = await askGemini(usableGeminiKey, prompt);
  if (!raw && openRouterKey) raw = await askOpenRouter(openRouterKey, prompt);

  const article = raw ? sanitize(extractJson(raw)) : null;
  if (article) {
    res.status(200).json({ source: 'oracle', article });
    return;
  }

  const archive: DispatchShape = {
    headline: text(body.headline, 'THE ATLAS TURNS'),
    subhead: text(body.subhead, 'A dispatch from the Chronicle archive.'),
    paragraphs: texts(body.paragraphs).length
      ? texts(body.paragraphs).slice(0, 5)
      : ['No proceedings are recorded for this branch beyond the survey ledger.'],
    telegraph: texts(body.telegraph).slice(0, 4),
    cable: text(
      body.cable,
      'CYPHER TELEGRAM · SECRET\nFROM: The Atlas Office\nTO: All stations\n\n1. Archive edition stands. No oracle key is configured.\n2. Burn after reading.',
    ),
  };
  res.status(200).json({
    source: 'archive',
    article: null,
    archive,
    note: 'Set GEMINI_API_KEY or OPENROUTER_API_KEY to enable the AI oracle; the deterministic archive edition is always available.',
  });
}
