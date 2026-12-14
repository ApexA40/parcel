import { describe, it, expect } from "vitest";
import { describeResult, listSummary, parsePhoneList, smsPages } from "./smsMath";

describe("parsePhoneList", () => {
    it("splits on commas, spaces, semicolons and new lines", () => {
        expect(parsePhoneList("0241234567, +233201112233\n233241234568;0551234567   0201234567\r\n")).toEqual([
            "0241234567", "+233201112233", "233241234568", "0551234567", "0201234567",
        ]);
        expect(parsePhoneList("  \n , ")).toEqual([]);
    });
});

describe("listSummary", () => {
    it("counts the same number in different formats once and flags odd entries", () => {
        expect(listSummary(["0241234567", "+233241234567", "233241234567", "0201112233", "12345"])).toEqual({
            total: 5, unique: 3, duplicates: 2, suspicious: ["12345"],
        });
    });
});

describe("smsPages", () => {
    it("is ceil(length / 160)", () => {
        expect(smsPages("")).toBe(0);
        expect(smsPages("a".repeat(160))).toBe(1);
        expect(smsPages("a".repeat(161))).toBe(2);
        expect(smsPages("a".repeat(918))).toBe(6);
    });
});

describe("describeResult", () => {
    const base = { recipients: ["+233241234567", "+233201112233"], invalidNumbers: [], duplicatesRemoved: 0 };
    it("uses totalSent, else the recipients count", () => {
        expect(describeResult({ ...base, accepted: true, totalSent: 2 }).headline).toBe("Message sent to 2 number(s)");
        expect(describeResult({ ...base, accepted: true, totalSent: null }).headline).toBe("Message sent to 2 number(s)");
    });
    it("warns about rejected numbers, lists invalid ones and notes duplicates", () => {
        const d = describeResult({ ...base, accepted: true, totalSent: 1, totalRejected: 1, invalidNumbers: ["12"], duplicatesRemoved: 3 });
        expect(d.rejectedWarning).toBe("1 number(s) were rejected by the SMS service.");
        expect(d.notSent).toEqual(["12"]);
        expect(d.duplicatesNote).toContain("3 duplicate");
    });
    it("shows the provider's message when not accepted", () => {
        expect(describeResult({ ...base, accepted: false, providerMessage: "Insufficient balance" })).toMatchObject({ ok: false, headline: "Insufficient balance" });
    });
});
