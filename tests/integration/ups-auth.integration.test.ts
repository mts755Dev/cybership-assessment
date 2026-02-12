/**
 * Integration tests: UPS OAuth token acquisition, caching, refresh on expiry.
 * Stubbed HTTP only.
 */
import { describe, it, expect } from "@jest/globals";
import type { HttpClient, HttpRequest } from "../../src/http/client.js";
import { UpsAuthClient } from "../../src/carriers/ups/auth.js";
import { CarrierError } from "../../src/errors.js";

function createStubHttp(
  responses: Array<{ status: number; body: unknown }>
): { stub: HttpClient; requests: HttpRequest[] } {
  const requests: HttpRequest[] = [];
  let idx = 0;
  const stub: HttpClient = {
    async fetch(req: HttpRequest) {
      requests.push(req);
      const r = responses[idx++] ?? { status: 500, body: {} };
      const bodyStr = typeof r.body === "string" ? r.body : JSON.stringify(r.body ?? {});
      return {
        ok: r.status >= 200 && r.status < 300,
        status: r.status,
        headers: new Headers(),
        json: async () => (typeof r.body === "object" ? r.body : JSON.parse(bodyStr)),
        text: async () => bodyStr,
      };
    },
  };
  return { stub, requests };
}

describe("UPS Auth integration", () => {
  it("acquires token and returns access_token", async () => {
    const { stub, requests } = createStubHttp([
      { status: 200, body: { access_token: "secret-token-123", expires_in: 3600 } },
    ]);
    const auth = new UpsAuthClient(
      { oauthUrl: "https://auth.ups.com/token", clientId: "cid", clientSecret: "csec", refreshBufferSec: 60 },
      stub
    );
    const token = await auth.getToken();
    expect(token).toBe("secret-token-123");
    expect(requests).toHaveLength(1);
    expect(requests[0].url).toBe("https://auth.ups.com/token");
    expect(requests[0].headers?.["x-merchant-id"]).toBe("cid");
    expect(requests[0].body).toContain("grant_type=client_credentials");
  });

  it("reuses cached token when not expired", async () => {
    const { stub, requests } = createStubHttp([
      { status: 200, body: { access_token: "cached", expires_in: 3600 } },
    ]);
    const auth = new UpsAuthClient(
      { oauthUrl: "https://a/t", clientId: "c", clientSecret: "s", refreshBufferSec: 60 },
      stub
    );
    const t1 = await auth.getToken();
    const t2 = await auth.getToken();
    expect(t1).toBe(t2);
    expect(requests).toHaveLength(1);
  });

  it("refreshes when within buffer of expiry", async () => {
    const { stub, requests } = createStubHttp([
      { status: 200, body: { access_token: "first", expires_in: 1 } },
      { status: 200, body: { access_token: "second", expires_in: 3600 } },
    ]);
    const auth = new UpsAuthClient(
      { oauthUrl: "https://a/t", clientId: "c", clientSecret: "s", refreshBufferSec: 60 },
      stub
    );
    const t1 = await auth.getToken();
    expect(t1).toBe("first");
    await new Promise((r) => setTimeout(r, 100));
    const t2 = await auth.getToken();
    expect(t2).toBe("second");
    expect(requests).toHaveLength(2);
  });

  it("throws CarrierError AUTH_FAILED on 401", async () => {
    const { stub } = createStubHttp([{ status: 401, body: "Unauthorized" }]);
    const auth = new UpsAuthClient(
      { oauthUrl: "https://a/t", clientId: "c", clientSecret: "s", refreshBufferSec: 0 },
      stub
    );
    const err = await auth.getToken().catch((e) => e);
    expect(err).toBeInstanceOf(CarrierError);
    expect((err as CarrierError).code).toBe("AUTH_FAILED");
    expect((err as CarrierError).statusCode).toBe(401);
  });

  it("throws INVALID_RESPONSE when response missing access_token", async () => {
    const { stub } = createStubHttp([{ status: 200, body: { token: "wrong-key" } }]);
    const auth = new UpsAuthClient(
      { oauthUrl: "https://a/t", clientId: "c", clientSecret: "s", refreshBufferSec: 0 },
      stub
    );
    await expect(auth.getToken()).rejects.toMatchObject({ code: "INVALID_RESPONSE" });
  });

  it("clearCache forces next getToken to re-acquire", async () => {
    const { stub, requests } = createStubHttp([
      { status: 200, body: { access_token: "a", expires_in: 3600 } },
      { status: 200, body: { access_token: "b", expires_in: 3600 } },
    ]);
    const auth = new UpsAuthClient(
      { oauthUrl: "https://a/t", clientId: "c", clientSecret: "s", refreshBufferSec: 60 },
      stub
    );
    await auth.getToken();
    auth.clearCache();
    await auth.getToken();
    expect(requests).toHaveLength(2);
    expect(requests[1].body).toContain("grant_type=client_credentials");
  });
});
