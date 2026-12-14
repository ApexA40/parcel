import { describe, it, expect, vi } from "vitest";

const fresh = vi.fn();
vi.mock("../services/locationService", () => ({ default: { getStationFresh: (id: string) => fresh(id) } }));
import { verifyStationCharges } from "./verifyStationSave";

describe("verifyStationCharges", () => {
    it("passes when the server returns what was saved", async () => {
        fresh.mockResolvedValueOnce({ id: "s1", pickupChargeEnabled: true, pickupChargeAmount: 10, driverPayPolicy: "ON_COLLECTION" });
        expect(await verifyStationCharges("s1", "Accra", { pickupChargeEnabled: true, pickupChargeAmount: 10, driverPayPolicy: "ON_COLLECTION" })).toBeNull();
    });
    it("says what the server still returns when the save didn't stick", async () => {
        fresh.mockResolvedValueOnce({ id: "s1", pickupChargeEnabled: false, pickupChargeAmount: null });
        const msg = await verifyStationCharges("s1", "Accra", { pickupChargeEnabled: true, pickupChargeAmount: 10 });
        expect(msg).toContain("still returns pickup charge OFF for Accra (you set pickup charge ON, GHC 10.00)");
    });
    it("reports a station missing from the list", async () => {
        fresh.mockResolvedValueOnce(null);
        expect(await verifyStationCharges("s9", "Tema", { pickupChargeEnabled: true, pickupChargeAmount: 5 })).toContain("isn't in the station list");
    });
});
