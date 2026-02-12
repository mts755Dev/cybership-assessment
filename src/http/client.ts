/**
 * HTTP client abstraction so we can stub it in tests. Real impl uses fetch.
 */
import { CarrierError } from "../errors.js";

export interface HttpResponse {
  ok: boolean;
  status: number;
  headers: Headers;
  json(): Promise<unknown>;
  text(): Promise<string>;
}

export interface HttpRequest {
  method: string;
  url: string;
  headers?: Record<string, string>;
  body?: string;
  signal?: AbortSignal;
}

export interface HttpClient {
  fetch(req: HttpRequest): Promise<HttpResponse>;
}

/** Default implementation using global fetch. Timeout via AbortController; maps AbortError to a structured timeout. */
export function createHttpClient(timeoutMs: number): HttpClient {
  return {
    async fetch(req: HttpRequest): Promise<HttpResponse> {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
      try {
        const res = await fetch(req.url, {
          method: req.method,
          headers: req.headers,
          body: req.body,
          signal: req.signal ?? controller.signal,
        });
        return {
          ok: res.ok,
          status: res.status,
          headers: res.headers,
          json: () => res.json(),
          text: () => res.text(),
        };
      } catch (e) {
        const err = e as { name?: string };
        if (err?.name === "AbortError") {
          throw new CarrierError("Request timed out", "TIMEOUT", undefined, e);
        }
        throw e;
      } finally {
        clearTimeout(timeoutId);
      }
    },
  };
}
