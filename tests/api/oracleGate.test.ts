import { describe, expect, it, vi } from 'vitest';
import {
  bridgeInputFrom,
  CircuitBreakers,
  constantTimeEqual,
  enrichArchiveAnswer,
  estimateTokens,
  extractJson,
  inspectAnswer,
  invertedCausalClaims,
  normalizeYearClaims,
  oracleHeaders,
  probeAuthorized,
  probeTokenBudget,
  providerAdapters,
  providerRequest,
  providerText,
  repairCitations,
  requestProvider,
  retryDelayMs,
  shouldRetry,
  ungroundedYears,
  type ProviderAdapter,
} from '../../api/case-oracle';

const secret = 'x'.repeat(32);
const adapter: ProviderAdapter = {
  name: 'openai',
  endpoint: 'https://api.openai.com/v1/chat/completions',
  model: 'gpt-4o-mini',
  key: 'sk-test',
};

function response(status: number, body: string, headers: Record<string, string> = {}): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: (name: string) => headers[name.toLowerCase()] ?? null },
    text: async () => body,
  } as unknown as Response;
}

describe('provider adapters', () => {
  it('keeps the documented cascade order and validates the Gemini key', () => {
    const adapters = providerAdapters({
      GEMINI_API_KEY: 'g'.repeat(20),
      OPENAI_API_KEY: 'o',
      MISTRAL_API_KEY: 'm',
      OPENROUTER_API_KEY: 'r',
    });
    expect(adapters.map((entry) => entry.name)).toEqual(['gemini', 'openai', 'mistral', 'openrouter']);
    expect(providerAdapters({ GEMINI_API_KEY: '[placeholder]' })).toEqual([]);
    expect(providerAdapters({ GEMINI_API_KEY: 'short' })).toEqual([]);
    expect(providerAdapters({})).toEqual([]);
  });

  it('shapes Gemini and chat requests without leaking keys into headers', () => {
    const gemini = providerAdapters({ GEMINI_API_KEY: 'g'.repeat(20) })[0];
    const geminiRequest = providerRequest(gemini, 'hello');
    expect(geminiRequest.url).toContain('key=');
    expect(geminiRequest.url).not.toContain('g'.repeat(20) + '?');
    expect(JSON.parse(geminiRequest.init.body)).toMatchObject({ contents: [{ parts: [{ text: 'hello' }] }] });
    const chat = providerRequest(adapter, 'hello');
    expect(chat.url).toBe(adapter.endpoint);
    expect(chat.init.headers.authorization).toBe('Bearer sk-test');
    expect(JSON.parse(chat.init.body)).toMatchObject({ model: 'gpt-4o-mini', messages: [{ role: 'user', content: 'hello' }] });
  });

  it('retries only 429/503 with bounded backoff', () => {
    expect(shouldRetry(429)).toBe(true);
    expect(shouldRetry(503)).toBe(true);
    expect(shouldRetry(500)).toBe(false);
    expect(shouldRetry(400)).toBe(false);
    expect(retryDelayMs(0)).toBe(250);
    expect(retryDelayMs(3)).toBe(2000);
    expect(retryDelayMs(1, 1.5)).toBe(1500);
    expect(retryDelayMs(1, 99)).toBe(5000);
  });
});

describe('payload parsing and repair', () => {
  it('repairs fenced, prose-wrapped, trailing-comma and truncated JSON', () => {
    expect(extractJson('```json\n{"answer":"ok"}\n```')).toEqual({ answer: 'ok' });
    expect(extractJson('Here is the result: {"answer":"ok",}')).toEqual({ answer: 'ok' });
    expect(extractJson('prefix {"answer":"truncated')).toEqual({ answer: 'truncated' });
    expect(extractJson('prefix {"answer":"cut", "other": [1, 2')).toEqual({ answer: 'cut', other: [1, 2] });
    expect(extractJson('no json here')).toBeNull();
    expect(extractJson('{"broken": }')).toBeNull();
  });

  it('reads non-streaming Gemini and chat payloads', () => {
    expect(
      providerText('gemini', JSON.stringify({ candidates: [{ content: { parts: [{ text: 'gemini text' }] } }] })),
    ).toBe('gemini text');
    expect(providerText('chat', JSON.stringify({ choices: [{ message: { content: 'chat text' } }] }))).toBe('chat text');
    expect(providerText('chat', '')).toBeNull();
  });

  it('concatenates SSE deltas and drops a truncated final chunk', () => {
    const sse = [
      'data: {"choices":[{"delta":{"content":"Hello "}}]}',
      'data: {"choices":[{"delta":{"content":"world"}}]}',
      'data: {"choices":[{"delta":{"cont',
    ].join('\n');
    expect(providerText('chat', sse)).toBe('Hello world');
    const gemini = [
      'data: {"candidates":[{"content":{"parts":[{"text":"Monsoon "}]}}]}',
      'data: {"candidates":[{"content":{"parts":[{"text":"trade"}]}}]}',
      'data: [DONE]',
    ].join('\n');
    expect(providerText('gemini', gemini)).toBe('Monsoon trade');
  });
});

describe('requestProvider resilience', () => {
  it('retries a 429 and then succeeds', async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(response(429, ''))
      .mockResolvedValueOnce(response(200, JSON.stringify({ choices: [{ message: { content: 'ok' } }] })));
    const sleeps: number[] = [];
    const result = await requestProvider({
      adapter,
      prompt: 'x',
      fetchImpl: fetchImpl as unknown as typeof fetch,
      sleep: async (ms) => {
        sleeps.push(ms);
      },
    });
    expect(result).toEqual({ text: 'ok', status: 200, attempts: 2 });
    expect(sleeps).toEqual([250]);
  });

  it('honours Retry-After on a 503', async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(response(503, '', { 'retry-after': '1' }))
      .mockResolvedValueOnce(response(200, JSON.stringify({ choices: [{ message: { content: 'ok' } }] })));
    const sleeps: number[] = [];
    await requestProvider({
      adapter,
      prompt: 'x',
      fetchImpl: fetchImpl as unknown as typeof fetch,
      sleep: async (ms) => {
        sleeps.push(ms);
      },
    });
    expect(sleeps).toEqual([1000]);
  });

  it('does not retry a 400 and reports the status', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(response(400, ''));
    const result = await requestProvider({ adapter, prompt: 'x', fetchImpl: fetchImpl as unknown as typeof fetch });
    expect(result).toEqual({ text: null, status: 400, attempts: 1 });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('retries a network error and repairs a malformed payload', async () => {
    const fetchImpl = vi
      .fn()
      .mockRejectedValueOnce(new Error('reset'))
      .mockResolvedValueOnce(response(200, 'prefix {"choices":[{"message":{"content":"repaired"}}]}'));
    const result = await requestProvider({
      adapter,
      prompt: 'x',
      fetchImpl: fetchImpl as unknown as typeof fetch,
      sleep: async () => {},
    });
    expect(result.text).toBe('repaired');
    expect(result.attempts).toBe(2);
  });
});

describe('circuit breakers', () => {
  it('opens after the threshold and half-opens after the cooldown', () => {
    const breakers = new CircuitBreakers(2, 1000);
    expect(breakers.isOpen('openai', 0)).toBe(false);
    breakers.recordFailure('openai', 0);
    expect(breakers.isOpen('openai', 0)).toBe(false);
    breakers.recordFailure('openai', 0);
    expect(breakers.isOpen('openai', 0)).toBe(true);
    expect(breakers.openNames(['openai', 'mistral'], 0)).toEqual(['openai']);
    expect(breakers.isOpen('openai', 1001)).toBe(false);
    breakers.recordSuccess('openai');
    expect(breakers.isOpen('openai', 0)).toBe(false);
  });
});

describe('stealth probe', () => {
  it('requires a long configured secret and the exact header', () => {
    expect(probeAuthorized({ 'x-oracle-probe': secret }, secret)).toBe(true);
    expect(probeAuthorized({ 'X-Oracle-Probe': secret }, secret)).toBe(true);
    expect(probeAuthorized({ 'x-oracle-probe': [secret] }, secret)).toBe(true);
    expect(probeAuthorized({ 'x-oracle-probe': 'y'.repeat(32) }, secret)).toBe(false);
    expect(probeAuthorized({}, secret)).toBe(false);
    expect(probeAuthorized({ 'x-oracle-probe': secret }, undefined)).toBe(false);
    expect(probeAuthorized({ 'x-oracle-probe': secret }, 'too-short')).toBe(false);
  });

  it('uses the supplied constant-time comparator', () => {
    const equals = vi.fn(() => false);
    expect(probeAuthorized({ 'x-oracle-probe': secret }, secret, equals)).toBe(false);
    expect(equals).toHaveBeenCalledOnce();
  });

  it('is constant-time across equal and differing inputs', () => {
    expect(constantTimeEqual('abc', 'abc')).toBe(true);
    expect(constantTimeEqual('abc', 'abd')).toBe(false);
    expect(constantTimeEqual('abc', 'ab')).toBe(false);
    expect(constantTimeEqual('', '')).toBe(true);
  });

  it('caps the probe prompt below 256 tokens', () => {
    expect(estimateTokens('a'.repeat(400))).toBe(100);
    expect(probeTokenBudget('short', 'a'.repeat(900)).ok).toBe(true);
    expect(probeTokenBudget('a'.repeat(400), 'a'.repeat(700))).toEqual({ tokens: 276, ok: false });
  });
});

describe('strict grounding', () => {
  const context = 'The Battle of Plassey (1757) preceded Partition (1947).';

  it('rejects year zero and unattested years', () => {
    expect(ungroundedYears('In 1757 the company won.', context)).toEqual([]);
    expect(ungroundedYears('In 1492 the company won.', context)).toEqual(['1492']);
    expect(ungroundedYears('In 0 CE the company won.', context)).toEqual(['0 CE']);
    expect(ungroundedYears('In year 0 the company won.', context)).toEqual(['year 0']);
  });

  it('rejects inverted causal directions against the supplied edges', () => {
    const edges = [{ from: 'plassey', to: 'partition-1947' }];
    expect(invertedCausalClaims('[CS:plassey] TRIGGERED [CS:partition-1947]', edges)).toEqual([]);
    expect(invertedCausalClaims('[CS:partition-1947] TRIGGERED [CS:plassey]', edges)).toEqual([
      'partition-1947 TRIGGERED plassey',
    ]);
    expect(invertedCausalClaims('plassey triggered partition-1947', edges)).toEqual([]);
    expect(invertedCausalClaims('[CS:partition-1947] TRIGGERED [CS:plassey]', [])).toEqual([]);
  });

  it('auto-repairs citation formatting drift before pruning', () => {
    expect(repairCitations('[CS: Plassey ]', ['plassey'])).toEqual({
      answer: '[CS:plassey]',
      repaired: ['plassey'],
    });
    expect(repairCitations('[cs:partition_1947]', ['partition-1947']).answer).toBe(
      '[CS:partition-1947]',
    );
    expect(repairCitations('[CS：Muziris Trade]', ['muziris-trade']).answer).toBe(
      '[CS:muziris-trade]',
    );
    // A citation that cannot be resolved is left for the strict grounder.
    expect(repairCitations('[CS:atlantis]', ['plassey'])).toEqual({
      answer: '[CS:atlantis]',
      repaired: [],
    });
    const drifted =
      'The trade network shifted after 1757 [CS: Plassey ], which reshaped Bengal.';
    expect(inspectAnswer({ answer: drifted }, context, ['plassey'])).toMatchObject({
      answer: 'The trade network shifted after 1757 [CS:plassey], which reshaped Bengal.',
      repaired: ['plassey'],
    });
  });

  it('normalises year ranges but still rejects year zero and unattested years', () => {
    expect(normalizeYearClaims('between 1947–1757 and 1,600 CE')).toBe('between 1757 1947 and 1600 CE');
    expect(ungroundedYears('The span 1757–1947 is attested.', context)).toEqual([]);
    expect(ungroundedYears('The span 1757–1492 is attested.', context)).toEqual(['1492']);
    expect(ungroundedYears('In 0 CE the company won.', context)).toEqual(['0 CE']);
    expect(ungroundedYears('The year 0 boundary is invalid.', context)).toEqual(['year 0']);
    // A repaired citation does not excuse an inverted causal direction.
    expect(
      inspectAnswer(
        { answer: '[CS: Partition-1947 ] TRIGGERED [CS:Plassey] according to this reading.' },
        context,
        ['plassey', 'partition-1947'],
        { causalEdges: [{ from: 'plassey', to: 'partition-1947' }] },
      ).reason,
    ).toContain('inverted causal direction');
  });

  it('enriches the archive fallback deterministically from validated local data', () => {
    const enrichment = enrichArchiveAnswer({
      from: 'plassey',
      to: 'partition-1947',
      bridges: [{ path: ['plassey', 'partition-1947'], type: 'SUZERAINTY_SHIFT' }],
      bottleneck: 0.8,
      chokepoints: ['TRADE_LINKED:zhang-qian->kushan-gandhara'],
      shockwave: [{ id: 'plassey', year: 1757, amplitude: 1 }],
    });
    expect(enrichment).toBe(
      'Bridge plassey → partition-1947. Causal path: plassey → partition-1947 (SUZERAINTY_SHIFT). Trade bottleneck: 0.80. Choke points: TRADE_LINKED:zhang-qian->kushan-gandhara. Shockwave arrivals: plassey 1757 (1.00).',
    );
    expect(
      enrichArchiveAnswer({
        from: 'bad id!',
        bridges: [{ path: ['only-one'] }],
        chokepoints: ['not a key'],
        shockwave: [{ id: 'ok', year: Number.NaN, amplitude: 1 }],
      }),
    ).toBeNull();
    const parsed = bridgeInputFrom({
      bridge: { from: 'a', to: 'b', paths: [{ path: ['a', 'b'], type: 'TRIGGERED' }, { path: ['x'] }] },
      bottleneck: 2,
      chokepoints: ['TRIGGERED:a->b', 42],
      shockwave: [{ id: 'a', year: 10, amplitude: 0.5 }, { id: 'b', year: 'x' }],
    });
    expect(parsed).toEqual({
      from: 'a',
      to: 'b',
      bridges: [{ path: ['a', 'b'], type: 'TRIGGERED' }],
      bottleneck: 2,
      chokepoints: ['TRIGGERED:a->b'],
      shockwave: [{ id: 'a', year: 10, amplitude: 0.5 }],
    });
    expect(enrichArchiveAnswer(bridgeInputFrom({}))).toBeNull();
  });

  it('accepts only substantive, cited, grounded, correctly directed answers', () => {
    const valid =
      'The trade network shifted after 1757 when the company took Bengal [CS:plassey].';
    expect(inspectAnswer({ answer: valid }, context, ['plassey'])).toEqual({ answer: valid });
    expect(inspectAnswer(null, context, ['plassey']).reason).toContain('no answer');
    expect(inspectAnswer({ answer: 'too short' }, context, ['plassey']).reason).toContain('too short');
    expect(
      inspectAnswer({ answer: 'The trade network shifted after 1492 [CS:plassey].' }, context, ['plassey']).reason,
    ).toContain('ungrounded year');
    expect(
      inspectAnswer({ answer: 'The trade network shifted after 1757 [CS:atlantis].' }, context, ['plassey']).reason,
    ).toContain('unknown citation');
    expect(
      inspectAnswer({ answer: 'The trade network shifted after 1757 without a citation.' }, context, ['plassey'])
        .reason,
    ).toContain('no [CS:id] citation');
    expect(
      inspectAnswer(
        { answer: '[CS:partition-1947] TRIGGERED [CS:plassey] according to this reading.' },
        context,
        ['plassey', 'partition-1947'],
        { causalEdges: [{ from: 'plassey', to: 'partition-1947' }] },
      ).reason,
    ).toContain('inverted causal direction');
  });
});

describe('diagnostic headers', () => {
  it('emits all four headers on every path with explicit defaults', () => {
    expect(
      oracleHeaders({ providers: ['gemini', 'openrouter'], openBreakers: ['openai'], source: 'oracle', citationsPruned: 2 }),
    ).toEqual({
      'X-Oracle-Providers': 'gemini,openrouter',
      'X-Oracle-Open-Breakers': 'openai',
      'X-Oracle-Source': 'oracle',
      'X-Oracle-Citations-Pruned': '2',
    });
    expect(oracleHeaders({ providers: [], openBreakers: [], source: 'archive', citationsPruned: -1 })).toEqual({
      'X-Oracle-Providers': 'none',
      'X-Oracle-Open-Breakers': 'none',
      'X-Oracle-Source': 'archive',
      'X-Oracle-Citations-Pruned': '0',
    });
  });
});

