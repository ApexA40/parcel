/**
 * Pickup requests go from one point to another: where the rider collects the parcel to where it is
 * delivered. The station only owns the request; its location plays no part in where or how far.
 */
import { estimateRoadKm, quoteFromTable, straightLineKm, type DeliveryPriceTable, type PriceQuote } from "../../utils/deliveryPricing";

type Pin = { lat: number; lng: number };

/** Pins closer than this are the same place. */
export const SAME_PLACE_M = 50;

/** True when the pickup and delivery pins are (almost) the same spot. */
export const samePlace = (a: Pin | null | undefined, b: Pin | null | undefined) =>
    !!a && !!b && straightLineKm(a, b) * 1000 < SAME_PLACE_M;

/** Estimated road km from the pickup point to the delivery point, or null until both are pinned. */
export const tripKm = (pickup: Pin | null | undefined, delivery: Pin | null | undefined) =>
    pickup && delivery ? estimateRoadKm(pickup, delivery) : null;

/** Suggested delivery price for the trip, from the station's price table but over the pickup → delivery distance. */
export const tripQuote = (
    table: DeliveryPriceTable | null | undefined,
    pickup: Pin | null | undefined,
    delivery: Pin | null | undefined,
): PriceQuote | null => {
    const km = tripKm(pickup, delivery);
    if (!table || km == null) return null;
    return quoteFromTable(table, km, { distanceSource: "ESTIMATE", pin: delivery });
};

/**
 * A Ghana phone number as typed or pasted, kept as +233 and 9 digits. Handles 0241234567,
 * 241234567, +233 24 123 4567 and 233241234567. Returns "" for an empty box.
 */
export const ghPhoneInput = (raw: string): string => {
    let d = raw.replace(/\D/g, "");
    if (!d) return "";
    if (d.startsWith("233") && d.length > 9) d = d.slice(3);
    if (d.startsWith("0")) d = d.slice(1);
    return d ? `+233${d.slice(0, 9)}` : "";
};
