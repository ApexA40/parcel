import { describe, expect, it } from "vitest";
import { homePathFor } from "./homePath";

describe("homePathFor", () => {
    it("sends storage-only organisations to Storage Hub", () => {
        expect(homePathFor("ADMIN", ["STORAGE"])).toBe("/storage/dashboard");
        expect(homePathFor("STORAGE", undefined)).toBe("/storage/dashboard");
        expect(homePathFor("ADMIN", ["PARCEL", "STORAGE"])).toBe("/admin/dashboard");
        expect(homePathFor("ADMIN", undefined)).toBe("/admin/dashboard");
    });
    it("keeps the existing homes", () => {
        expect(homePathFor("MANAGER")).toBe("/delivery/search");
        expect(homePathFor("CALLER", null, true)).toBe("/cc/workspace");
        expect(homePathFor("CALLER")).toBe("/delivery/call-center");
        expect(homePathFor("RIDER", ["STORAGE"])).toBe("/rider/dashboard");
    });
});
