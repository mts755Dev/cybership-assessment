/**
 * Integration tests: UPS rating flow with stubbed HTTP. Verifies request building,
 * response parsing, normalization, and error paths. No live API calls.
 */
import { describe, it, expect } from "@jest/globals";
import type { HttpClient, HttpRequest, HttpResponse } from "../../src/http/client.js";
import { UpsAuthClient } from "../../src/carriers/ups/auth.js";
import { UpsRatingService } from "../../src/carriers/ups/rating.js";
import { buildUpsRateRequest } from "../../src/carriers/ups/index.js";
import { getRatedShipmentsFromResponse } from "../../src/carriers/ups/types.js";
import type { RateRequest } from "../../src/domain/types.js";
import { CarrierError, isCarrierError } from "../../src/errors.js";

/** Stub that records calls and returns configured responses. */
function createStubHttp(
  responses: Array<{ status: number; body: unknown; ok?: boolean }>
): { stub: HttpClient; requests: HttpRequest[] } {
  const requests: HttpRequest[] = [];
  let idx = 0;
  const stub: HttpClient = {
    async fetch(req: HttpRequest): Promise<HttpResponse> {
      requests.push(req);
      const r = responses[idx++] ?? { status: 500, body: {} };
      const ok = r.ok ?? (r.status >= 200 && r.status < 300);
      const bodyStr = typeof r.body === "string" ? r.body : JSON.stringify(r.body ?? {});
      return {
        ok,
        status: r.status,
        headers: new Headers(),
        json: async () => (typeof r.body === "object" ? r.body : JSON.parse(bodyStr)),
        text: async () => bodyStr,
      };
    },
  };
  return { stub, requests };
}

describe("UPS Rating integration", () => {
  const validRateRequest: RateRequest = {
    origin: {
      lines: ["123 Origin St"],
      city: "Timonium",
      stateOrProvince: "MD",
      postalCode: "21093",
      countryCode: "US",
    },
    destination: {
      lines: ["456 Dest Ave"],
      city: "Alpharetta",
      stateOrProvince: "GA",
      postalCode: "30005",
      countryCode: "US",
    },
    package: {
      weightLbs: 5,
      lengthInches: 10,
      widthInches: 8,
      heightInches: 6,
    },
  };

  describe("request payload building", () => {
    it("builds UPS RateRequest from domain RateRequest", () => {
      const body = buildUpsRateRequest(validRateRequest);
      expect(body.RateRequest).toBeDefined();
      expect(body.RateRequest.Shipment.ShipFrom.Address.PostalCode).toBe("21093");
      expect(body.RateRequest.Shipment.ShipTo.Address.PostalCode).toBe("30005");
      expect(body.RateRequest.Shipment.Package.Dimensions.Length).toBe("10");
      expect(body.RateRequest.Shipment.Package.PackageWeight.Weight).toBe("5");
    });

    it("includes optional Service when serviceLevel provided", () => {
      const withService = buildUpsRateRequest({
        ...validRateRequest,
        serviceLevel: "03",
      });
      expect((withService.RateRequest.Shipment as { Service?: { Code: string } }).Service?.Code).toBe("03");
    });
  });

  describe("successful response parsing and normalization", () => {
    it("parses 200 with single RatedShipment into normalized quotes", async () => {
      const upsSuccess = {
        RateResponse: {
          RatedShipment: [
            {
              Service: { Code: "03", Description: "Ground" },
              TotalCharges: { CurrencyCode: "USD", MonetaryValue: "24.50" },
            },
          ],
        },
      };
      const { stub, requests } = createStubHttp([
        { status: 200, body: { access_token: "tok", expires_in: 3600 } },
        { status: 200, body: upsSuccess },
      ]);
      const auth = new UpsAuthClient(
        { oauthUrl: "https://auth.example/token", clientId: "cid", clientSecret: "csec", refreshBufferSec: 60 },
        stub
      );
      const rating = new UpsRatingService(
        { apiBaseUrl: "https://api.example" },
        auth,
        stub
      );
      const result = await rating.getRates(validRateRequest);
      expect(result.quotes).toHaveLength(1);
      expect(result.quotes[0]).toMatchObject({
        carrier: "UPS",
        serviceCode: "03",
        serviceName: "Ground",
        amount: 24.5,
        currency: "USD",
      });
      expect(requests).toHaveLength(2); // token then rate
    });

    it("parses Shop response with multiple RatedShipments", async () => {
      const shopResponse = {
        RateResponse: {
          RatedShipment: [
            { Service: { Code: "01", Description: "Next Day Air" }, TotalCharges: { CurrencyCode: "USD", MonetaryValue: "45.00" } },
            { Service: { Code: "03", Description: "Ground" }, TotalCharges: { CurrencyCode: "USD", MonetaryValue: "22.00" } },
          ],
        },
      };
      const { stub } = createStubHttp([
        { status: 200, body: { access_token: "t", expires_in: 3600 } },
        { status: 200, body: shopResponse },
      ]);
      const auth = new UpsAuthClient(
        { oauthUrl: "https://a/t", clientId: "c", clientSecret: "s", refreshBufferSec: 0 },
        stub
      );
      const rating = new UpsRatingService({ apiBaseUrl: "https://api" }, auth, stub);
      const result = await rating.getRates(validRateRequest);
      expect(result.quotes).toHaveLength(2);
      expect(result.quotes[0].serviceCode).toBe("01");
      expect(result.quotes[1].serviceCode).toBe("03");
    });

    it("uses NegotiatedRateCharges when present", () => {
      const res = getRatedShipmentsFromResponse({
        RateResponse: {
          RatedShipment: [
            {
              Service: { Code: "03", Description: "Ground" },
              TotalCharges: { CurrencyCode: "USD", MonetaryValue: "30.00" },
              NegotiatedRateCharges: { TotalCharge: { CurrencyCode: "USD", MonetaryValue: "26.00" } },
            },
          ],
        },
      });
      expect(res[0].amount).toBe(26);
      expect(res[0].currency).toBe("USD");
    });
  });

  describe("auth token lifecycle", () => {
    it("acquires token on first call and reuses on second", async () => {
      const tokenBody = { access_token: "first-token", expires_in: 3600 };
      const rateBody1 = { RateResponse: { RatedShipment: [{ Service: { Code: "03", Description: "G" }, TotalCharges: { CurrencyCode: "USD", MonetaryValue: "10" } }] } };
      const rateBody2 = { RateResponse: { RatedShipment: [{ Service: { Code: "03", Description: "G" }, TotalCharges: { CurrencyCode: "USD", MonetaryValue: "12" } }] } };
      const { stub, requests } = createStubHttp([
        { status: 200, body: tokenBody },
        { status: 200, body: rateBody1 },
        { status: 200, body: rateBody2 },
      ]);
      const auth = new UpsAuthClient(
        { oauthUrl: "https://auth/t", clientId: "c", clientSecret: "s", refreshBufferSec: 60 },
        stub
      );
      const rating = new UpsRatingService({ apiBaseUrl: "https://api" }, auth, stub);
      await rating.getRates(validRateRequest);
      await rating.getRates(validRateRequest);
      expect(requests).toHaveLength(3); // 1 token + 2 rate (same token reused)
      expect(requests[1].headers?.Authorization).toBe("Bearer first-token");
      expect(requests[2].headers?.Authorization).toBe("Bearer first-token");
    });

    it("clears cache and throws on 401", async () => {
      const { stub, requests } = createStubHttp([
        { status: 200, body: { access_token: "t", expires_in: 3600 } },
        { status: 401, body: { message: "Unauthorized" } },
      ]);
      const auth = new UpsAuthClient(
        { oauthUrl: "https://a/t", clientId: "c", clientSecret: "s", refreshBufferSec: 0 },
        stub
      );
      const rating = new UpsRatingService({ apiBaseUrl: "https://api" }, auth, stub);
      await expect(rating.getRates(validRateRequest)).rejects.toMatchObject({
        code: "AUTH_FAILED",
        statusCode: 401,
      });
      auth.clearCache();
      expect(requests).toHaveLength(2);
    });
  });

  describe("error handling", () => {
    it("returns structured error on 4xx", async () => {
      const errBody = { response: { errors: [{ code: "123", message: "Bad request" }] } };
      const { stub } = createStubHttp([
        { status: 200, body: { access_token: "t", expires_in: 3600 } },
        { status: 400, body: errBody },
      ]);
      const auth = new UpsAuthClient(
        { oauthUrl: "https://a/t", clientId: "c", clientSecret: "s", refreshBufferSec: 0 },
        stub
      );
      const rating = new UpsRatingService({ apiBaseUrl: "https://api" }, auth, stub);
      const err = await rating.getRates(validRateRequest).catch((e) => e);
      expect(isCarrierError(err)).toBe(true);
      expect((err as CarrierError).code).toBe("RATE_REQUEST_FAILED");
      expect((err as CarrierError).statusCode).toBe(400);
    });

    it("returns structured error on 5xx", async () => {
      const { stub } = createStubHttp([
        { status: 200, body: { access_token: "t", expires_in: 3600 } },
        { status: 503, body: "Service Unavailable" },
      ]);
      const auth = new UpsAuthClient(
        { oauthUrl: "https://a/t", clientId: "c", clientSecret: "s", refreshBufferSec: 0 },
        stub
      );
      const rating = new UpsRatingService({ apiBaseUrl: "https://api" }, auth, stub);
      await expect(rating.getRates(validRateRequest)).rejects.toMatchObject({
        code: "RATE_REQUEST_FAILED",
        statusCode: 503,
      });
    });

    it("returns RATE_LIMITED on 429", async () => {
      const { stub } = createStubHttp([
        { status: 200, body: { access_token: "t", expires_in: 3600 } },
        { status: 429, body: {} },
      ]);
      const auth = new UpsAuthClient(
        { oauthUrl: "https://a/t", clientId: "c", clientSecret: "s", refreshBufferSec: 0 },
        stub
      );
      const rating = new UpsRatingService({ apiBaseUrl: "https://api" }, auth, stub);
      await expect(rating.getRates(validRateRequest)).rejects.toMatchObject({
        code: "RATE_LIMITED",
        statusCode: 429,
      });
    });

    it("returns INVALID_RESPONSE when response has no RatedShipment", async () => {
      const { stub } = createStubHttp([
        { status: 200, body: { access_token: "t", expires_in: 3600 } },
        { status: 200, body: { RateResponse: {} } },
      ]);
      const auth = new UpsAuthClient(
        { oauthUrl: "https://a/t", clientId: "c", clientSecret: "s", refreshBufferSec: 0 },
        stub
      );
      const rating = new UpsRatingService({ apiBaseUrl: "https://api" }, auth, stub);
      await expect(rating.getRates(validRateRequest)).rejects.toMatchObject({
        code: "INVALID_RESPONSE",
      });
    });

    it("propagates timeout as structured error when client throws TIMEOUT", async () => {
      const timeoutError = new CarrierError("Request timed out", "TIMEOUT");
      const stub: HttpClient = {
        fetch: async () => {
          throw timeoutError;
        },
      };
      const auth = new UpsAuthClient(
        { oauthUrl: "https://a/t", clientId: "c", clientSecret: "s", refreshBufferSec: 0 },
        stub
      );
      const rating = new UpsRatingService({ apiBaseUrl: "https://api" }, auth, stub);
      const err = await rating.getRates(validRateRequest).catch((e) => e);
      expect(isCarrierError(err)).toBe(true);
      expect((err as CarrierError).code).toBe("TIMEOUT");
    });

    it("validates rate request before calling API", async () => {
      const { stub, requests } = createStubHttp([]);
      const auth = new UpsAuthClient(
        { oauthUrl: "https://a/t", clientId: "c", clientSecret: "s", refreshBufferSec: 0 },
        stub
      );
      const rating = new UpsRatingService({ apiBaseUrl: "https://api" }, auth, stub);
      await expect(
        rating.getRates({
          ...validRateRequest,
          origin: { ...validRateRequest.origin, countryCode: "INVALID" },
        })
      ).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
      expect(requests).toHaveLength(0);
    });
  });
});
