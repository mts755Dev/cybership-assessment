#!/usr/bin/env node
/**
 * Minimal CLI to demonstrate rate shopping. Requires UPS_CLIENT_ID and UPS_CLIENT_SECRET.
 * Example: npx ts-node src/cli.ts  (or node dist/cli.js after build)
 */
import { createUpsRateProvider, loadConfig, CarrierError } from "./index.js";

async function main(): Promise<void> {
  try {
    loadConfig();
  } catch (e) {
    console.error("Config error (set UPS_CLIENT_ID and UPS_CLIENT_SECRET):", (e as Error).message);
    process.exit(1);
  }

  const provider = createUpsRateProvider();
  const result = await provider.getRates({
    origin: {
      lines: ["123 Shipper St"],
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
    package: { weightLbs: 5, lengthInches: 10, widthInches: 8, heightInches: 6 },
  });

  console.log(JSON.stringify(result, null, 2));
}

main().catch((e) => {
  if (e instanceof CarrierError) {
    console.error("CarrierError:", e.code, e.message, e.statusCode ?? "", e.details ?? "");
  } else {
    console.error(e);
  }
  process.exit(1);
});
