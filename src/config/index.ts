/**
 * Configuration loaded from environment. No hardcoded secrets.
 */
import { z } from "zod";

const configSchema = z.object({
  /** UPS OAuth token URL (e.g. https://wwwcie.ups.com/security/v1/oauth/token for CIE) */
  UPS_OAUTH_URL: z.string().url().optional().default("https://wwwcie.ups.com/security/v1/oauth/token"),
  /** UPS API base URL (e.g. https://wwwcie.ups.com/api for CIE) */
  UPS_API_BASE_URL: z.string().url().optional().default("https://wwwcie.ups.com/api"),
  /** UPS client ID (x-merchant-id / OAuth client id) */
  UPS_CLIENT_ID: z.string().min(1).optional(),
  /** UPS client secret (for Basic auth on token request) */
  UPS_CLIENT_SECRET: z.string().optional(),
  /** Request timeout in ms */
  REQUEST_TIMEOUT_MS: z.coerce.number().int().positive().optional().default(30_000),
  /** Token buffer: refresh if expiring within this many seconds */
  UPS_TOKEN_REFRESH_BUFFER_SEC: z.coerce.number().int().min(0).optional().default(60),
});

export type Config = z.infer<typeof configSchema>;

let cached: Config | null = null;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  if (cached) return cached;
  const parsed = configSchema.safeParse(env);
  if (!parsed.success) {
    throw new Error(`Invalid config: ${parsed.error.message}`);
  }
  cached = parsed.data;
  return cached;
}

export function getConfig(): Config {
  if (!cached) return loadConfig();
  return cached;
}

/** Reset cached config (for tests). */
export function resetConfig(): void {
  cached = null;
}
