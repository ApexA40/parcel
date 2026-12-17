import { describe, expect, it } from "vitest";
import { homePathFor } from "./homePath";

describe("homePathFor", () => {
    it("sends storage-only organisations to Storage Hub", () => {
        expect(homePathFor("ADMIN", { products: ["STORAGE"] })).toBe("/storage/dashboard");
        expect(homePathFor("STORAGE", { products: ["STORAGE"] })).toBe("/storage/dashboard");
        expect(homePathFor("ADMIN", { products: ["PARCEL", "STORAGE"] })).toBe("/admin/dashboard");
        expect(homePathFor("ADMIN", undefined)).toBe("/admin/dashboard");
    });
    it("keeps the existing homes", () => {
        expect(homePathFor("MANAGER")).toBe("/delivery/search");
        expect(homePathFor("CALLER", null, true)).toBe("/cc/workspace");
        expect(homePathFor("CALLER")).toBe("/delivery/call-center");
    });
    it("sends people to a module they were given, never one they weren't", () => {
        expect(homePathFor("MANAGER", { products: ["PARCEL", "HR"], modules: ["HR"] })).toBe("/hr/dashboard");
        expect(homePathFor("CALLER", { products: ["PARCEL", "CONTACT_CENTRE"], modules: ["PARCEL"] }, true)).toBe("/delivery/call-center");
        expect(homePathFor("ADMIN", { products: ["HR"] })).toBe("/hr/dashboard");
        expect(homePathFor("RIDER", { products: ["STORAGE"] })).toBe("/no-access");
    });

    it("sends Ticketing Hub staff to their own ticketing page", () => {
        expect(homePathFor("STATION_MASTER", { products: ["PARCEL"], modules: ["PARCEL"] })).toBe("/ticketing/trips");
        expect(homePathFor("TICKET_OFFICER", { roles: ["BOARDING_OFFICER"] } as never)).toBe("/ticketing/overview");
        expect(homePathFor("BOARDING_OFFICER", null)).toBe("/ticketing/boarding");
    });
});
