/**
 * Map domain types to UPS Rate request body. Single place for UPS-specific shape.
 */
import type { RateRequest } from "../../domain/types.js";
import type { UpsRateRequestWrapper } from "./types.js";

const DEFAULT_SHIPPER_NAME = "Shipper";
const DEFAULT_ORIGIN_NAME = "Origin";
const DEFAULT_DEST_NAME = "Destination";

export function buildUpsRateRequest(req: RateRequest): UpsRateRequestWrapper {
  const origin = req.origin;
  const dest = req.destination;
  const pkg = req.package;

  const shipment = {
    Shipper: {
      Name: DEFAULT_SHIPPER_NAME,
      Address: toUpsAddress(origin),
    },
    ShipTo: {
      Name: dest.lines[0] ?? DEFAULT_DEST_NAME,
      Address: toUpsAddress(dest),
    },
    ShipFrom: {
      Name: origin.lines[0] ?? DEFAULT_ORIGIN_NAME,
      Address: toUpsAddress(origin),
    },
    PaymentDetails: {
      ShipmentCharge: [{ Type: "01", BillShipper: { AccountNumber: "" } }],
    },
    NumOfPieces: "1",
    Package: {
      PackagingType: { Code: "02", Description: "Package" },
      Dimensions: {
        UnitOfMeasurement: { Code: "IN", Description: "Inches" },
        Length: String(pkg.lengthInches),
        Width: String(pkg.widthInches),
        Height: String(pkg.heightInches),
      },
      PackageWeight: {
        UnitOfMeasurement: { Code: "LBS", Description: "Pounds" },
        Weight: String(pkg.weightLbs),
      },
    },
  };

  if (req.serviceLevel) {
    (shipment as { Service?: { Code: string; Description: string } }).Service = {
      Code: req.serviceLevel,
      Description: req.serviceLevel,
    };
  }

  return {
    RateRequest: {
      Request: { TransactionReference: { CustomerContext: "cybership-rate" } },
      Shipment: shipment as UpsRateRequestWrapper["RateRequest"]["Shipment"],
    },
  };
}

function toUpsAddress(addr: { lines: string[]; city: string; stateOrProvince?: string; postalCode: string; countryCode: string }): import("./types.js").UpsAddress {
  return {
    AddressLine: addr.lines,
    City: addr.city,
    StateProvinceCode: addr.stateOrProvince,
    PostalCode: addr.postalCode,
    CountryCode: addr.countryCode,
  };
}
