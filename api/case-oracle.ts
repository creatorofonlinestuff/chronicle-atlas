/**
 * Grounded Case Oracle serverless entry point.
 *
 * The handler logic lives in src/lib/oracleHandler.ts so it can be tested
 * offline; this wrapper supplies the Node runtime: environment variables,
 * global fetch and crypto.timingSafeEqual for the stealth probe.
 */
import { timingSafeEqual } from 'node:crypto';
import { handleOracle } from '../src/lib/oracleHandler';

declare const process: { env: Record<string, string | undefined> };

interface ApiRequest {
  method?: string;
  body?: unknown;
  headers?: Record<string, string | string[] | undefined>;
}

interface ApiResponse {
  setHeader(name: string, value: string): void;
  status(code: number): ApiResponse;
  json(body: unknown): void;
}

function secureEqual(a: string, b: string): boolean {
  const encoder = new TextEncoder();
  const left = encoder.encode(a);
  const right = encoder.encode(b);
  if (left.length !== right.length) return false;
  return timingSafeEqual(left, right);
}

export default async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  return handleOracle(req, res, {
    env: process.env,
    fetchImpl: fetch,
    equals: secureEqual,
  });
}
