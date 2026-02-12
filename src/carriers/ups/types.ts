/**
 * UPS API request/response shapes (from Rating API docs). Internal to this carrier only.
 */

// --- Request (RATERequestWrapper) ---
export interface UpsAddress {
  AddressLine: string[];
  City: string;
  StateProvinceCode?: string;
  PostalCode: string;
  CountryCode: string;
  ResidentialAddressIndicator?: "Y" | "N";
}

export interface UpsShipmentAddress {
  Name: string;
  Address: UpsAddress;
  ShipperNumber?: string;
}

export interface UpsDimensions {
  UnitOfMeasurement: { Code: string; Description: string };
  Length: string;
  Width: string;
  Height: string;
}

export interface UpsPackageWeight {
  UnitOfMeasurement: { Code: string; Description: string };
  Weight: string;
}

export interface UpsPackage {
  PackagingType: { Code: string; Description: string };
  Dimensions: UpsDimensions;
  PackageWeight: UpsPackageWeight;
}

export interface UpsRateRequestShipment {
  Shipper: UpsShipmentAddress;
  ShipTo: { Name: string; Address: UpsAddress };
  ShipFrom: UpsShipmentAddress;
  PaymentDetails: {
    ShipmentCharge: Array<{
      Type: string;
      BillShipper?: { AccountNumber: string };
    }>;
  };
  Service?: { Code: string; Description: string };
  NumOfPieces: string;
  Package: UpsPackage;
}

export interface UpsRateRequestWrapper {
  RateRequest: {
    Request?: { TransactionReference?: { CustomerContext?: string } };
    Shipment: UpsRateRequestShipment;
  };
}

// --- Response (RATEResponseWrapper) ---
export interface UpsRatedShipmentItem {
  Service?: { Code?: string; Description?: string };
  TotalCharges?: { CurrencyCode?: string; MonetaryValue?: string };
  NegotiatedRateCharges?: {
    TotalCharge?: { CurrencyCode?: string; MonetaryValue?: string };
  };
}

export interface UpsRateResponseWrapper {
  RateResponse?: {
    RatedShipment?: UpsRatedShipmentItem | UpsRatedShipmentItem[];
  };
}

/** Normalize response to array of { serviceCode, serviceName, amount, currency }. */
export function getRatedShipmentsFromResponse(
  res: UpsRateResponseWrapper
): Array<{ serviceCode: string; serviceName: string; amount: number; currency: string }> {
  const rated = res.RateResponse?.RatedShipment;
  if (!rated) return [];
  const list = Array.isArray(rated) ? rated : [rated];
  return list.map((r) => {
    const svc = r.Service;
    const total = r.NegotiatedRateCharges?.TotalCharge ?? r.TotalCharges;
    const monetary = total?.MonetaryValue ?? "0";
    const amount = parseFloat(monetary);
    return {
      serviceCode: svc?.Code ?? "",
      serviceName: svc?.Description ?? "",
      amount: Number.isFinite(amount) ? amount : 0,
      currency: total?.CurrencyCode ?? "USD",
    };
  });
}
