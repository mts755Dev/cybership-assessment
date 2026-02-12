/**
 * Public API: domain types, carrier interface, and a pre-wired UPS rate provider.
 * Callers use getRates(request) and never see UPS request/response shapes.
 */
export * from "./domain/types.js";
export type { RateProvider, CarrierRegistry } from "./carriers/types.js";
export { CarrierError, isCarrierError } from "./errors.js";
export { loadConfig, getConfig, resetConfig } from "./config/index.js";
export type { Config } from "./config/index.js";

export {
  UpsRateProvider,
  UpsAuthClient,
  UpsRatingService,
  buildUpsRateRequest,
  getRatedShipmentsFromResponse,
} from "./carriers/ups/index.js";
export type { UpsAuthConfig, UpsRatingConfig } from "./carriers/ups/index.js";

import { createHttpClient } from "./http/client.js";
import { loadConfig } from "./config/index.js";
import { UpsAuthClient } from "./carriers/ups/auth.js";
import { UpsRatingService } from "./carriers/ups/rating.js";
import { UpsRateProvider } from "./carriers/ups/index.js";
import type { RateProvider } from "./carriers/types.js";

/**
 * Create a UPS rate provider with auth and HTTP from config. Requires
 * UPS_CLIENT_ID and UPS_CLIENT_SECRET in env (or pass env explicitly to loadConfig).
 */
export function createUpsRateProvider(env?: NodeJS.ProcessEnv): RateProvider {
  const config = loadConfig(env ?? process.env);
  if (!config.UPS_CLIENT_ID || !config.UPS_CLIENT_SECRET) {
    throw new Error("UPS_CLIENT_ID and UPS_CLIENT_SECRET are required");
  }
  const http = createHttpClient(config.REQUEST_TIMEOUT_MS);
  const auth = new UpsAuthClient(
    {
      oauthUrl: config.UPS_OAUTH_URL,
      clientId: config.UPS_CLIENT_ID,
      clientSecret: config.UPS_CLIENT_SECRET,
      refreshBufferSec: config.UPS_TOKEN_REFRESH_BUFFER_SEC,
    },
    http
  );
  const rating = new UpsRatingService(
    { apiBaseUrl: config.UPS_API_BASE_URL },
    auth,
    http
  );
  return new UpsRateProvider(rating);
}
