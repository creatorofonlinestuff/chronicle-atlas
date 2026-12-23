import { describe, expect, it, vi } from 'vitest';
import { CircuitBreakers } from '../../api/case-oracle';
import { handleOracle, type OracleRequest, type OracleResponse } from '../../api/case-oracle';

const SECRET = 's'.repeat(32);
const ENV = {
  GEMINI_API_KEY: 'g'.repeat(20),
  OPENAI_API_KEY: 'openai-key',
  MISTRAL_API_KEY: 'mistral-key',
  OPENROUTER_API_KEY: 'openrouter-key',
};

function capture(): { res: OracleResponse; state: { headers: Record<string, string>; status: number; body: unknown } } {
  const state: { headers: Record<string, string>; status: number; body: unknown } = {
    headers: {},
    status: 0,
    body: undefined,
  };
  const res: OracleResponse = {
    setHeader(name, value) {
      state.headers[name] = value;
    },
    status(code) {
      state.status = code;
      return res;
    },
    json(body) {
      state.body = body;
    },
  };
  return { res, state };
}

function fetchResponse(status: number, body: string, headers: Record<string, string> = {}): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: (name: string) => headers[name.toLowerCase()] ?? null },
    text: async () => body,
  } as unknown as Response;
}

function chatPayload(answer: string): string {
  return JSON.stringify({ choices: [{ message: { content: JSON.stringify({ answer }) } }] });
}

function geminiPayload(answer: string): string {
  return JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify({ answer }) }] } }] });
}

const CONTEXT = 'Indus cities declined around 1900 BCE amid monsoon change.';
const ALLOWED = ['indus-urbanism'];
const VALID_ANSWER = 'The cities declined after 1900 BCE amid monsoon and river change. [CS:indus-urbanism]';

function post(body: Record<string, unknown>, headers?: OracleRequest['headers']): OracleRequest {
  return { method: 'POST', body, headers };
}

describe('case oracle handler', () => {
  it('rejects non-POST requests', async () => {
    const { res, state } = capture();
    await handleOracle({ method: 'GET' }, res, { env: ENV });
    expect(state.status).toBe(405);
  });

  it('emits all four headers on validation failure', async () => {
    const { res, state } = capture();
    await handleOracle(post({}), res, { env: ENV });
    expect(state.status).toBe(400);
    expect(state.headers['X-Oracle-Providers']).toBe('gemini,openai,mistral,openrouter');
    expect(state.headers['X-Oracle-Open-Breakers']).toBe('none');
    expect(state.headers['X-Oracle-Source']).toBe('archive');
    expect(state.headers['X-Oracle-Citations-Pruned']).toBe('0');
  });

  it('hides the probe behind 404 when unauthorized', async () => {
    const { res, state } = capture();
    await handleOracle(post({}, { 'x-oracle-probe': SECRET }), res, { env: ENV });
    expect(state.status).toBe(404);
    expect(state.body).toEqual({ error: 'not found' });
    expect(state.headers['X-Oracle-Source']).toBe('probe');

    const wrong = capture();
    await handleOracle(post({}, { 'X-Oracle-Probe': 'w'.repeat(32) }), wrong.res, {
      env: { ...ENV, ORACLE_PROBE_SECRET: SECRET },
    });
    expect(wrong.state.status).toBe(404);
  });

  it('answers an authorized probe and enforces the token budget', async () => {
    const env = { ...ENV, ORACLE_PROBE_SECRET: SECRET };
    const { res, state } = capture();
    await handleOracle(
      post({ question: 'Where?', context: 'Plassey 1757' }, { 'X-Oracle-Probe': SECRET }),
      res,
      { env, fetchImpl: (() => Promise.reject(new Error('probe must not call providers'))) as unknown as typeof fetch },
    );
    expect(state.status).toBe(200);
    expect(state.body).toMatchObject({
      source: 'probe',
      providers: ['gemini', 'openai', 'mistral', 'openrouter'],
      budget: { ok: true },
    });
    const over = capture();
    await handleOracle(
      post({ question: 'a'.repeat(400), context: 'a'.repeat(700) }, { 'X-Oracle-Probe': SECRET }),
      over.res,
      { env },
    );
    expect(over.state.status).toBe(400);
    expect(over.state.body).toMatchObject({ budget: { ok: false } });
  });

  it('returns a grounded live answer with oracle headers', async () => {
    const fetchImpl = vi.fn(async () => fetchResponse(200, geminiPayload(VALID_ANSWER)));
    const { res, state } = capture();
    await handleOracle(
      post({ context: CONTEXT, allowedCitations: ALLOWED, question: 'Why did the cities decline?' }),
      res,
      { env: ENV, fetchImpl: fetchImpl as unknown as typeof fetch },
    );
    expect(state.status).toBe(200);
    expect(state.body).toMatchObject({ source: 'oracle', provider: 'gemini', answer: VALID_ANSWER });
    expect(state.headers['X-Oracle-Source']).toBe('oracle');
    expect(state.headers['X-Oracle-Provider']).toBe('gemini');
    expect(state.headers['X-Oracle-Citations-Pruned']).toBe('0');
  });

  it('counts pruned citations across a corrective retry', async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(fetchResponse(200, geminiPayload('The cities declined after 1900 BCE. [CS:atlantis]')))
      .mockResolvedValueOnce(fetchResponse(200, geminiPayload(VALID_ANSWER)));
    const { res, state } = capture();
    await handleOracle(post({ context: CONTEXT, allowedCitations: ALLOWED }), res, {
      env: ENV,
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    expect(state.body).toMatchObject({ source: 'oracle', answer: VALID_ANSWER });
    expect(state.headers['X-Oracle-Citations-Pruned']).toBe('1');
    const prompts = fetchImpl.mock.calls.map((call) => {
      const init = (call as unknown[])[1] as { body?: string };
      const parsed = JSON.parse(init.body ?? '{}') as { contents?: { parts?: { text?: string }[] }[] };
      return parsed.contents?.[0]?.parts?.[0]?.text ?? '';
    });
    expect(prompts[1]).toContain('CORRECTION');
  });

  it('skips an open breaker and reports it', async () => {
    const breakers = new CircuitBreakers(2, 60_000);
    breakers.recordFailure('gemini');
    breakers.recordFailure('gemini');
    const fetchImpl = vi.fn(async () => fetchResponse(200, chatPayload(VALID_ANSWER)));
    const { res, state } = capture();
    await handleOracle(post({ context: CONTEXT, allowedCitations: ALLOWED }), res, {
      env: ENV,
      fetchImpl: fetchImpl as unknown as typeof fetch,
      breakers,
    });
    expect(state.body).toMatchObject({ source: 'oracle', provider: 'openai' });
    expect(state.headers['X-Oracle-Open-Breakers']).toBe('gemini');
    expect(state.headers['X-Oracle-Providers']).toBe('gemini,openai,mistral,openrouter');
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('falls back to the archive when every provider fails', async () => {
    const breakers = new CircuitBreakers(2, 60_000);
    breakers.recordFailure('mistral');
    breakers.recordFailure('mistral');
    const fetchImpl = vi.fn(async () => fetchResponse(500, ''));
    const { res, state } = capture();
    await handleOracle(post({ context: CONTEXT, allowedCitations: ALLOWED }), res, {
      env: ENV,
      fetchImpl: fetchImpl as unknown as typeof fetch,
      breakers,
    });
    expect(state.status).toBe(200);
    expect(state.body).toMatchObject({ source: 'archive', answer: null });
    expect(String((state.body as { note: string }).note)).toContain('No grounded oracle answer');
    expect(state.headers['X-Oracle-Source']).toBe('archive');
    expect(state.headers['X-Oracle-Open-Breakers']).toBe('mistral');
    expect(state.headers['X-Oracle-Provider']).toBe('none');
  });

  it('rejects an inverted causal direction', async () => {
    const answer = '[CS:partition-1947] TRIGGERED [CS:plassey] according to this reading.';
    const fetchImpl = vi.fn(async () => fetchResponse(200, chatPayload(answer)));
    const { res, state } = capture();
    await handleOracle(
      post({
        context: 'Plassey 1757 preceded Partition 1947.',
        allowedCitations: ['plassey', 'partition-1947'],
        causalEdges: [{ from: 'plassey', to: 'partition-1947' }],
      }),
      res,
      { env: { OPENAI_API_KEY: 'openai-key' }, fetchImpl: fetchImpl as unknown as typeof fetch },
    );
    expect(state.body).toMatchObject({ source: 'archive' });
    expect(String((state.body as { note: string }).note)).toContain('inverted causal direction');
  });

  it('rejects year zero', async () => {
    const answer = 'In 0 CE the cities declined amid monsoon change. [CS:indus-urbanism]';
    const fetchImpl = vi.fn(async () => fetchResponse(200, geminiPayload(answer)));
    const { res, state } = capture();
    await handleOracle(post({ context: CONTEXT, allowedCitations: ALLOWED }), res, {
      env: { GEMINI_API_KEY: 'g'.repeat(20) },
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    expect(state.body).toMatchObject({ source: 'archive' });
    expect(String((state.body as { note: string }).note)).toContain('ungrounded year');
  });

  it('reports the expired oracle budget', async () => {
    let calls = 0;
    const now = () => (calls++ === 0 ? 0 : 50_000);
    const { res, state } = capture();
    await handleOracle(post({ context: CONTEXT, allowedCitations: ALLOWED }), res, {
      env: ENV,
      now,
      fetchImpl: (() => Promise.reject(new Error('must not be called'))) as unknown as typeof fetch,
    });
    expect(state.body).toMatchObject({ source: 'archive' });
    expect(String((state.body as { note: string }).note)).toContain('45 second oracle budget expired');
  });

  it('passes the active locale into the prompt and sanitises unknown locales', async () => {
    const promptFor = async (locale: string): Promise<string> => {
      const fetchImpl = vi.fn(async () => fetchResponse(200, geminiPayload(VALID_ANSWER)));
      const { res } = capture();
      await handleOracle(post({ context: CONTEXT, allowedCitations: ALLOWED, locale }), res, {
        env: { GEMINI_API_KEY: 'g'.repeat(20) },
        fetchImpl: fetchImpl as unknown as typeof fetch,
      });
      const init = (fetchImpl.mock.calls[0] as unknown[])[1] as { body: string };
      return (JSON.parse(init.body) as { contents: { parts: { text: string }[] }[] }).contents[0].parts[0].text;
    };
    expect(await promptFor('hi')).toContain('Write the answer in Hindi');
    expect(await promptFor('ar')).toContain('Write the answer in Arabic');
    expect(await promptFor('fr')).toContain('Write the answer in French');
    expect(await promptFor('de')).toContain('Write the answer in English');
  });

  it('retries a 429 inside the provider adapter', async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(fetchResponse(429, ''))
      .mockResolvedValueOnce(fetchResponse(200, chatPayload(VALID_ANSWER)));
    const sleeps: number[] = [];
    const { res, state } = capture();
    await handleOracle(post({ context: CONTEXT, allowedCitations: ALLOWED }), res, {
      env: { OPENAI_API_KEY: 'openai-key' },
      fetchImpl: fetchImpl as unknown as typeof fetch,
      sleep: async (ms) => {
        sleeps.push(ms);
      },
    });
    expect(state.body).toMatchObject({ source: 'oracle', provider: 'openai' });
    expect(sleeps).toEqual([250]);
  });
});

