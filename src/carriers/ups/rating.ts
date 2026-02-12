/**
 * UPS Rating API: get rates (single service or shop). Uses auth for token, builds
 * request from domain, parses response into normalized quotes.
 */
import type { RateRequest, RateQuotesResponse } from "../../domain/types.js";
import { rateRequestSchema } from "../../domain/types.js";
import { CarrierError } from "../../errors.js";
import type { HttpClient } from "../../http/client.js";
import type { UpsAuthClient } from "./auth.js";
import { buildUpsRateRequest } from "./mapper.js";
import { getRatedShipmentsFromResponse, type UpsRateResponseWrapper } from "./types.js";

const RATING_VERSION = "v2409";
const RATE_OPTION = "Rate";
const SHOP_OPTION = "Shop";

export interface UpsRatingConfig {
  apiBaseUrl: string;
}

export class UpsRatingService {
  constructor(
    private readonly config: UpsRatingConfig,
    private readonly auth: UpsAuthClient,
    private readonly http: HttpClient
  ) {}

  async getRates(request: RateRequest): Promise<RateQuotesResponse> {
    const parsed = rateRequestSchema.safeParse(request);
    if (!parsed.success) {
      throw new CarrierError(
        `Invalid rate request: ${parsed.error.message}`,
        "VALIDATION_ERROR",
        undefined,
        parsed.error.flatten()
      );
    }
    const req = parsed.data;

    const requestOption = req.serviceLevel ? RATE_OPTION : SHOP_OPTION;
    const url = `${this.config.apiBaseUrl.replace(/\/?$/, "")}/rating/${RATING_VERSION}/${requestOption}`;
    const body = buildUpsRateRequest(req);
    const token = await this.auth.getToken();

    const res = await this.http.fetch({
      method: "POST",
      url,
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
        transId: generateTransId(),
        transactionSrc: "cybership",
      },
      body: JSON.stringify(body),
    });

    if (res.status === 401) {
      this.auth.clearCache();
      throw new CarrierError(
        "UPS authentication expired or invalid",
        "AUTH_FAILED",
        401
      );
    }

    if (res.status === 429) {
      throw new CarrierError(
        "UPS rate limit exceeded",
        "RATE_LIMITED",
        429
      );
    }

    if (res.status >= 400) {
      const text = await res.text();
      let details: unknown = text;
      try {
        details = JSON.parse(text);
      } catch {
        // leave as text
      }
      throw new CarrierError(
        `UPS rate request failed: ${res.status}`,
        "RATE_REQUEST_FAILED",
        res.status,
        details
      );
    }

    let data: unknown;
    try {
      data = await res.json();
    } catch (e) {
      throw new CarrierError(
        "UPS returned invalid JSON",
        "INVALID_RESPONSE",
        res.status,
        e
      );
    }

    const typed = data as UpsRateResponseWrapper;
    const items = getRatedShipmentsFromResponse(typed);
    if (items.length === 0) {
      throw new CarrierError(
        "UPS response contained no rated shipments",
        "INVALID_RESPONSE",
        undefined,
        data
      );
    }

    const quotes = items.map((item) => ({
      carrier: "UPS",
      serviceCode: item.serviceCode,
      serviceName: item.serviceName,
      amount: item.amount,
      currency: item.currency,
    }));

    return { quotes };
  }
}

function generateTransId(): string {
  return `cybership-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`.slice(0, 32);
}
