/**
 * Domain types for rate requests and quotes. Carrier-agnostic; callers never see UPS-specific shapes.
 */
import { z } from "zod";

// --- Address ---
export const addressSchema = z.object({
  lines: z.array(z.string().min(1)).min(1).max(5),
  city: z.string().min(1).max(35),
  stateOrProvince: z.string().max(35).optional(),
  postalCode: z.string().min(1).max(15),
  countryCode: z.string().length(2),
});
export type Address = z.infer<typeof addressSchema>;

// --- Package ---
export const packageSchema = z.object({
  weightLbs: z.number().positive(),
  lengthInches: z.number().positive(),
  widthInches: z.number().positive(),
  heightInches: z.number().positive(),
});
export type Package = z.infer<typeof packageSchema>;

// --- Rate request (what the caller sends) ---
export const rateRequestSchema = z.object({
  origin: addressSchema,
  destination: addressSchema,
  package: packageSchema,
  /** Optional: get rate for a single service; omit to shop all services */
  serviceLevel: z.string().optional(),
});
export type RateRequest = z.infer<typeof rateRequestSchema>;

// --- Normalized rate quote (what we return) ---
export const rateQuoteSchema = z.object({
  carrier: z.string(),
  serviceCode: z.string(),
  serviceName: z.string(),
  amount: z.number().nonnegative(),
  currency: z.string().length(3),
});
export type RateQuote = z.infer<typeof rateQuoteSchema>;

export const rateQuotesResponseSchema = z.object({
  quotes: z.array(rateQuoteSchema),
});
export type RateQuotesResponse = z.infer<typeof rateQuotesResponseSchema>;
