/**
 * UPS carrier: rate shopping. Other operations (labels, tracking) would live in
 * separate modules and implement their own interfaces; this file only exports
 * the rate provider.
 */
import type { RateProvider } from "../types.js";
import type { UpsRatingService } from "./rating.js";

export { UpsAuthClient } from "./auth.js";
export { UpsRatingService } from "./rating.js";
export { buildUpsRateRequest } from "./mapper.js";
export type { UpsAuthConfig, CachedToken } from "./auth.js";
export type { UpsRatingConfig } from "./rating.js";
export type { UpsRateRequestWrapper, UpsRateResponseWrapper } from "./types.js";
export { getRatedShipmentsFromResponse } from "./types.js";

/** UPS implementation of RateProvider. */
export class UpsRateProvider implements RateProvider {
  readonly carrierId = "UPS";

  constructor(private readonly rating: UpsRatingService) {}

  getRates(request: import("../../domain/types.js").RateRequest): Promise<import("../../domain/types.js").RateQuotesResponse> {
    return this.rating.getRates(request);
  }
}
