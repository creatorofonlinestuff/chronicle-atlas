export interface JsonResponse<T> {
  data: T | null;
  status: number;
  /** Lower-cased response headers from the last attempt. */
  headers: Record<string, string>;
}

/**
 * POST JSON and keep the response metadata. The oracle uses this to surface
 * X-Oracle-* provenance without changing the deterministic fallback contract.
 */
export async function callJsonWithMeta<T>(
  url: string,
  body: unknown,
  timeoutMs = 1200,
): Promise<JsonResponse<T>> {
  if (typeof fetch !== 'function') return { data: null, status: 0, headers: {} };
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    const headers: Record<string, string> = {};
    res.headers?.forEach?.((value, key) => {
      headers[key.toLowerCase()] = value;
    });
    if (!res.ok) return { data: null, status: res.status, headers };
    return { data: (await res.json()) as T, status: res.status, headers };
  } catch {
    return { data: null, status: 0, headers: {} };
  } finally {
    clearTimeout(timer);
  }
}

export async function callJson<T>(url: string, body: unknown, timeoutMs = 1200): Promise<T | null> {
  return (await callJsonWithMeta<T>(url, body, timeoutMs)).data;
}
