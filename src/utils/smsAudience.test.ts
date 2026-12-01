import { describe, it, expect } from "vitest";
import { AUDIENCE_CATEGORIES, categoriesFor, mergeNumbers, phonesFor, registeredWithin } from "./smsAudience";

const cat = (id: string) => AUDIENCE_CATEGORIES.find((c) => c.id === id)!;
const DAY = 864e5;

describe("categoriesFor", () => {
    it("only offers what each role can load", () => {
        expect(categoriesFor("CALLER").map((c) => c.id)).toEqual(["uncalled", "not-delivered-uncalled", "delivered-uncalled"]);
        expect(categoriesFor("MANAGER").map((c) => c.id)).toEqual(["waiting", "long-waiting", "uncalled", "home-delivery", "with-rider", "pod", "delivered"]);
        expect(categoriesFor("ADMIN").every((c) => c.sources.ADMIN?.api === "admin")).toBe(true);
    });
});

describe("category filters", () => {
    const shelf = { shelfName: "A1", createdAt: Date.now() - 10 * DAY };
    it("waiting = at the station, not done, not with a rider", () => {
        const keep = cat("waiting").keep!;
        expect(keep(shelf, { waitingDays: 0 })).toBe(true);
        expect(keep({ ...shelf, pickedUp: true }, { waitingDays: 0 })).toBe(false);
        expect(keep({ ...shelf, parcelAssigned: true }, { waitingDays: 0 })).toBe(false);
        expect(keep({ createdAt: 1 }, { waitingDays: 0 })).toBe(false); // not arrived
    });
    it("long waiting uses the chosen number of days", () => {
        const keep = cat("long-waiting").keep!;
        expect(keep(shelf, { waitingDays: 7 })).toBe(true);
        expect(keep(shelf, { waitingDays: 14 })).toBe(false);
    });
    it("home delivery = booked and not yet with a rider", () => {
        const keep = cat("home-delivery").keep!;
        expect(keep({ homeDelivery: true }, { waitingDays: 0 })).toBe(true);
        expect(keep({ homeDelivery: true, parcelAssigned: true }, { waitingDays: 0 })).toBe(false);
        expect(keep({ homeDelivery: false }, { waitingDays: 0 })).toBe(false);
    });
});

describe("phones", () => {
    it("takes one number per person, in any format, with alternatives if asked", () => {
        const ps = [
            { recieverPhoneNumber: "0241234567", alternativePhoneNumber: "0551112222" },
            { receiverPhoneNumber: "+233241234567" },
            { recieverPhoneNumber: "" },
            { recieverPhoneNumber: "0201112233" },
        ];
        expect(phonesFor(ps, false)).toEqual(["0241234567", "0201112233"]);
        expect(phonesFor(ps, true)).toEqual(["0241234567", "0551112222", "0201112233"]);
    });
    it("merges without repeating numbers already typed", () => {
        expect(mergeNumbers(["0241234567"], ["+233241234567", "0201112233"])).toEqual({ merged: ["0241234567", "0201112233"], added: 1, skipped: 1 });
    });
    it("filters by registration date", () => {
        expect(registeredWithin({ createdAt: Date.now() - 3 * DAY }, 7)).toBe(true);
        expect(registeredWithin({ createdAt: Date.now() - 30 * DAY }, 7)).toBe(false);
        expect(registeredWithin({ createdAt: Date.now() - 30 * DAY }, 0)).toBe(true);
    });
});
