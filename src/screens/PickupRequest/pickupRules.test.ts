import { describe, expect, it } from "vitest";
import { DEFAULT_PRICE_TABLE } from "../../utils/deliveryPricing";
import { ghPhoneInput, samePlace, tripKm, tripQuote } from "./pickupRules";

const legon = { lat: 5.6508, lng: -0.1869 };
const mall = { lat: 5.6221, lng: -0.1733 };
const station = { lat: 5.55, lng: -0.2 };

describe("pickup requests are point to point", () => {
    it("measures the trip from the pickup pin to the delivery pin, not from the station", () => {
        const km = tripKm(legon, mall)!;
        expect(km).toBeGreaterThan(3);
        expect(km).toBeLessThan(6);
        expect(tripKm(station, mall)).not.toBe(km);
        expect(tripKm(legon, null)).toBeNull();
    });

    it("prices the trip with the station's table over that distance", () => {
        const q = tripQuote(DEFAULT_PRICE_TABLE, legon, mall)!;
        expect(q.distanceKm).toBe(tripKm(legon, mall));
        expect(q.distanceSource).toBe("ESTIMATE");
        expect(q.price).toBeGreaterThan(0);
        expect(tripQuote(null, legon, mall)).toBeNull();
        expect(tripQuote(DEFAULT_PRICE_TABLE, null, mall)).toBeNull();
    });

    it("spots a pickup and delivery at the same place", () => {
        expect(samePlace(legon, { lat: legon.lat + 0.0002, lng: legon.lng })).toBe(true); // ~22 m
        expect(samePlace(legon, mall)).toBe(false);
        expect(samePlace(legon, null)).toBe(false);
    });
});

describe("phone numbers as typed or pasted", () => {
    it.each([
        ["0241234567", "+233241234567"],
        ["241234567", "+233241234567"],
        ["+233 24 123 4567", "+233241234567"],
        ["233241234567", "+233241234567"],
        ["024 123 4567", "+233241234567"],
        ["0", ""],
        ["", ""],
        ["24", "+23324"],
    ])("%s → %s", (raw, want) => expect(ghPhoneInput(raw)).toBe(want));
});
