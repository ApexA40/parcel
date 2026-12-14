import { describe, expect, it } from "vitest";
import { isCompanyNotActivated } from "./companyActivation";

describe("isCompanyNotActivated", () => {
    it("recognises the backend's message", () =>
        expect(isCompanyNotActivated({ message: "Your company is not yet activated. Please verify your company email before logging in." })).toBe(true));
    it("recognises an error code if one is added", () => expect(isCompanyNotActivated({ message: "x", code: "COMPANY_NOT_ACTIVATED" })).toBe(true));
    it("leaves other login errors alone", () => {
        expect(isCompanyNotActivated({ message: "Invalid phone number or password" })).toBe(false);
        expect(isCompanyNotActivated({ message: "Your account has been deactivated" })).toBe(false);
    });
});
