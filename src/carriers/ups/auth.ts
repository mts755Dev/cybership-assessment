/**
 * UPS OAuth 2.0 client-credentials: get token, cache it, refresh when expired.
 * Callers just call getToken() and get a valid token (or throw).
 */
import type { HttpClient } from "../../http/client.js";
import { CarrierError } from "../../errors.js";

export interface UpsAuthConfig {
  oauthUrl: string;
  clientId: string;
  clientSecret: string;
  refreshBufferSec: number;
}

export interface CachedToken {
  accessToken: string;
  expiresAt: number; // epoch ms
}

export class UpsAuthClient {
  private cached: CachedToken | null = null;

  constructor(
    private readonly config: UpsAuthConfig,
    private readonly http: HttpClient
  ) {}

  /** Returns a valid token, from cache or by refreshing. */
  async getToken(): Promise<string> {
    if (this.isValid(this.cached)) {
      return this.cached!.accessToken;
    }
    const token = await this.acquireToken();
    this.cached = token;
    return token.accessToken;
  }

  /** Force clear cache (e.g. after 401 to retry with fresh token). */
  clearCache(): void {
    this.cached = null;
  }

  private isValid(c: CachedToken | null): boolean {
    if (!c) return false;
    const bufferMs = this.config.refreshBufferSec * 1000;
    return Date.now() < c.expiresAt - bufferMs;
  }

  private async acquireToken(): Promise<CachedToken> {
    // UPS: x-merchant-id = client id, Basic auth = client_id:client_secret per OAuth client-credentials
    const basic = Buffer.from(
      `${this.config.clientId}:${this.config.clientSecret}`,
      "utf8"
    ).toString("base64");

    const res = await this.http.fetch({
      method: "POST",
      url: this.config.oauthUrl,
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        "x-merchant-id": this.config.clientId,
        Authorization: `Basic ${basic}`,
      },
      body: "grant_type=client_credentials",
    });

    if (!res.ok) {
      const body = await res.text();
      throw new CarrierError(
        `UPS auth failed: ${res.status} ${body}`,
        "AUTH_FAILED",
        res.status,
        body
      );
    }

    const data = (await res.json()) as unknown;
    if (
      !data ||
      typeof (data as { access_token?: string }).access_token !== "string"
    ) {
      throw new CarrierError(
        "UPS auth response missing access_token",
        "INVALID_RESPONSE",
        undefined,
        data
      );
    }

    const payload = data as { access_token: string; expires_in?: number };
    const expiresInSec = typeof payload.expires_in === "number" ? payload.expires_in : 3600;
    return {
      accessToken: payload.access_token,
      expiresAt: Date.now() + expiresInSec * 1000,
    };
  }
}
