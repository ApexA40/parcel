import { describe, expect, it } from "vitest";
import { canOpen, companyModules, userModules } from "./modules";

describe("modules", () => {
    const co = { products: ["PARCEL", "HR", "CONTACT_CENTRE", "STORAGE"] };
    it("parcel access gives nothing else", () => {
        const u = { ...co, modules: ["PARCEL"] };
        expect(canOpen(u, "MANAGER", "/delivery/search")).toBe(true);
        expect(canOpen(u, "MANAGER", "/hr/dashboard")).toBe(false);
        expect(canOpen(u, "MANAGER", "/cc/workspace")).toBe(false);
        expect(canOpen(u, "MANAGER", "/storage/dashboard")).toBe(false);
    });
    it("a module the person has but the company doesn't stays closed", () => {
        expect(userModules({ products: ["PARCEL"], modules: ["PARCEL", "HR"] }, "MANAGER")).toEqual(["PARCEL"]);
    });
    it("a module the company has but the person wasn't given stays closed", () => {
        expect(canOpen({ ...co, modules: ["HR"] }, "MANAGER", "/parcel/search")).toBe(false);
        expect(canOpen({ ...co, modules: ["HR"] }, "MANAGER", "/hr/dashboard")).toBe(true);
    });
    it("company admins get every module the company has; super admins everything", () => {
        expect(userModules({ products: ["HR", "STORAGE"] }, "ADMIN")).toEqual(["HR", "STORAGE"]);
        expect(canOpen({ products: ["HR"] }, "ADMIN", "/admin/users")).toBe(true);
        expect(canOpen({ products: ["HR"] }, "ADMIN", "/admin/parcels")).toBe(false);
        expect(canOpen({ products: ["PARCEL"] }, "SUPER_ADMIN", "/storage/dashboard")).toBe(true);
    });
    it("new backend without a person's list: only their own module", () => {
        expect(userModules({ products: ["PARCEL", "HR"] }, "MANAGER")).toEqual(["PARCEL"]);
        expect(userModules({ products: ["STORAGE"] }, "STORAGE")).toEqual(["STORAGE"]);
    });
    it("My HR needs the company to use HR, but not the HR module", () => {
        expect(canOpen({ products: ["PARCEL", "HR"], modules: ["PARCEL"] }, "FRONTDESK", "/parcel/my-hr")).toBe(true);
        expect(canOpen({ products: ["PARCEL"], modules: ["PARCEL"] }, "FRONTDESK", "/parcel/my-hr")).toBe(false);
    });
    it("old backend (no products): today's behaviour", () => {
        expect(companyModules(null, "MANAGER")).toContain("HR");
        expect(canOpen(null, "FRONTDESK", "/hr/dashboard")).toBe(false);
        expect(canOpen(null, "MANAGER", "/hr/dashboard")).toBe(true);
    });
});
