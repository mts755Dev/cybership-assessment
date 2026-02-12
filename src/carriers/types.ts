/**
 * Carrier integration contracts. New carriers (FedEx, USPS, DHL) implement these;
 * new operations (label, tracking, address validation) add new methods/interfaces
 * without touching existing code.
 */
import type { RateRequest, RateQuotesResponse } from "../domain/types.js";

/** Any carrier that can return rate quotes */
export interface RateProvider {
  readonly carrierId: string;
  getRates(request: RateRequest): Promise<RateQuotesResponse>;
}

/**
 * Registry / factory for carriers. In production you'd wire this from config
 * and dependency injection. Adding FedEx = new FedExRateProvider(...) and register.
 */
export type CarrierRegistry = Map<string, RateProvider>;
