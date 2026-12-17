import { describe, expect, it } from "vitest";
import {
    DAY_MS, DEFAULT_POLICY, authorisationProblems, authorisationState, baseFeeOf, bookingStatusOf, can, canSetStatus, consentProblems, countDiscrepancies,
    customerProblems, dueStateOf, duplicateSeals, emptyItem, itemProblems, itemReleaseBlocks, lateDays, lateFeeOf, locationPath, locationProblems,
    maskPhone, mismatchedItems, moveProblems, normPhone, parseScan, policyProblems, releaseProblems, type ReleaseInput, type StorageLocation,
} from "./storageRules";

const NOW = new Date("2026-12-17T10:00:00").getTime();
const L = (id: string, parentId: string | null, kind: StorageLocation["kind"], extra: Partial<StorageLocation> = {}): StorageLocation =>
    ({ id, facilityId: "f", parentId, kind, name: id, code: id.toUpperCase(), qrToken: `sl_${id}xxxxxxxx`, capacity: null, active: true, ...extra });
const tree = [L("z", null, "ZONE"), L("r", "z", "ROOM"), L("k", "r", "RACK"), L("s1", "k", "SHELF", { capacity: 2 }), L("s2", "k", "SHELF"), L("x", "k", "SHELF", { active: false })];

describe("booking status (BR-11)", () => {
    it("closes only when every item is released or declined", () => {
        expect(bookingStatusOf([{ status: "RELEASED" }, { status: "IN_STORAGE" }])).toBe("PART_RELEASED");
        expect(bookingStatusOf([{ status: "RELEASED" }, { status: "DECLINED" }])).toBe("CLOSED");
        expect(bookingStatusOf([{ status: "MISSING" }, { status: "RELEASED" }])).toBe("PART_RELEASED");
        expect(bookingStatusOf([{ status: "EXPECTED" }])).toBe("DRAFT");
        expect(bookingStatusOf([{ status: "IN_STORAGE" }], true)).toBe("CANCELLED");
    });
});

describe("roles", () => {
    it("auditors read but change nothing", () => {
        expect(can(["AUDITOR"], "reports")).toBe(true);
        expect(can(["AUDITOR"], "intake")).toBe(false);
        expect(can(["AUDITOR"], "release")).toBe(false);
        expect(can(["INTAKE"], "approveOverride")).toBe(false);
        expect(can(["SUPERVISOR"], "approveOverride")).toBe(true);
    });
    it("manual status changes are limited", () => {
        expect(canSetStatus("IN_STORAGE", "ON_HOLD")).toBe(true);
        expect(canSetStatus("IN_STORAGE", "RELEASED")).toBe(false);
        expect(canSetStatus("MISSING", "IN_STORAGE")).toBe(false);
    });
});

describe("intake", () => {
    const policy = { sealRequired: false, minPhotos: 1 };
    it("needs an overall photo, a description, a size and a category", () => {
        const e = itemProblems(emptyItem("a"), policy);
        expect(Object.keys(e).sort()).toEqual(["category", "description", "photos", "size"]);
        const ok = { ...emptyItem("a"), category: "SUITCASE" as const, description: "Black case", size: "LARGE" as const, photos: [{ photoId: "p", kind: "OVERALL" as const, takenAt: NOW }] };
        expect(itemProblems(ok, policy)).toEqual({});
        expect(itemProblems(ok, { sealRequired: true, minPhotos: 2 })).toMatchObject({ sealNumber: expect.any(String), photos: expect.any(String) });
        expect(itemProblems({ ...ok, condition: { grade: "FAIR", flags: ["TORN"], padlocked: false } }, policy).photos).toMatch(/close-up/);
    });
    it("checks the student and consent", () => {
        expect(customerProblems({ fullName: "Ab", phone: "123" })).toMatchObject({ fullName: expect.any(String), phone: expect.any(String) });
        expect(customerProblems({ fullName: "Abena Owusu", phone: "024 123 4567" })).toEqual({});
        const c = { termsVersion: "v1", acceptedAt: NOW, method: "SIGNED_ON_SCREEN" as const, prohibitedDeclared: true, typedName: "abena owusu" };
        expect(consentProblems(c, "Abena Owusu")).toEqual({});
        expect(consentProblems({ ...c, prohibitedDeclared: false, typedName: "Abena" }, "Abena Owusu")).toMatchObject({ prohibitedDeclared: expect.any(String), typedName: expect.any(String) });
    });
    it("spots duplicate seals", () => {
        expect(duplicateSeals([{ sealNumber: "ts-1" }, { sealNumber: "TS-1 " }, { sealNumber: "" }])).toEqual(["TS-1"]);
    });
    it("normalises and masks phone numbers", () => {
        expect(normPhone("0241234567")).toBe("+233241234567");
        expect(normPhone("+233 24 123 4567")).toBe("+233241234567");
        expect(normPhone("12345")).toBeNull();
        expect(maskPhone("0241234567")).toBe("024• ••• 567");
    });
});

describe("fees and due dates (BR-12)", () => {
    it("adds base fees by size or flat", () => {
        expect(baseFeeOf([{ size: "SMALL" }, { size: "XL" }], DEFAULT_POLICY)).toBe(150);
        expect(baseFeeOf([{ size: "SMALL" }, { size: "XL" }], { ...DEFAULT_POLICY, feeMode: "FLAT_PER_ITEM", flatFee: 40 })).toBe(80);
        expect(baseFeeOf([{ size: "SMALL" }], { ...DEFAULT_POLICY, feeMode: "NONE" })).toBe(0);
    });
    it("charges late fees after the grace days, per item held", () => {
        expect(lateDays(NOW - 2 * DAY_MS, NOW, 3)).toBe(0);
        expect(lateDays(NOW - 5 * DAY_MS, NOW, 3)).toBe(2);
        expect(lateFeeOf(NOW - 5 * DAY_MS, NOW, { lateFeePerDay: 5, graceDays: 3 }, 2)).toBe(20);
    });
    it("knows when a booking is due, overdue or abandoned", () => {
        const p = { reminderDaysBefore: 3, abandonedAfterDays: 30 };
        expect(dueStateOf(NOW + 10 * DAY_MS, NOW, p)).toBe("OK");
        expect(dueStateOf(NOW + 2 * DAY_MS, NOW, p)).toBe("DUE_SOON");
        expect(dueStateOf(NOW + 3600e3, NOW, p)).toBe("DUE");
        expect(dueStateOf(NOW - 5 * DAY_MS, NOW, p)).toBe("OVERDUE");
        expect(dueStateOf(NOW - 31 * DAY_MS, NOW, p)).toBe("ABANDONED");
    });
    it("checks the facility rules", () => {
        expect(policyProblems(DEFAULT_POLICY)).toEqual({});
        expect(policyProblems({ ...DEFAULT_POLICY, minPhotos: 0, abandonedAfterDays: 2 })).toMatchObject({ minPhotos: expect.any(String), abandonedAfterDays: expect.any(String) });
    });
});

describe("locations and moves (BR-03, BR-04)", () => {
    it("builds a path and checks the hierarchy", () => {
        expect(locationPath("s1", tree)).toBe("z › r › k › s1");
        expect(locationProblems({ name: "Shelf", code: "S9", kind: "SHELF", parentId: "k", capacity: null }, tree)).toEqual({});
        expect(locationProblems({ name: "Shelf", code: "S9", kind: "SHELF", parentId: null, capacity: null }, tree).kind).toBeTruthy();
        expect(locationProblems({ name: "Shelf", code: "s1", kind: "SHELF", parentId: "k", capacity: null }, tree).code).toMatch(/already/);
    });
    it("only moves held items onto open shelves with room", () => {
        const item = { status: "IN_STORAGE" as const, locationId: "s2" };
        expect(moveProblems(item, tree[3], 0)).toBeNull();
        expect(moveProblems(item, tree[3], 2)).toMatch(/full/);
        expect(moveProblems(item, tree[2], 0)).toMatch(/shelf/);
        expect(moveProblems(item, tree[5], 0)).toMatch(/closed/);
        expect(moveProblems(item, tree[4], 0)).toMatch(/already/);
        expect(moveProblems({ status: "RELEASED", locationId: null }, tree[3], 0)).toMatch(/can't be moved/);
        expect(moveProblems(item, undefined, 0)).toMatch(/isn't in this facility/);
    });
});

describe("collection (BR-05, BR-06, BR-07, BR-09, FR-017)", () => {
    const policy = { otpRequired: true, idCheckRequired: true, allowRepresentatives: true, payBeforeRelease: true, sealRequired: false, separateIntakeAndRelease: true };
    const base: ReleaseInput = {
        itemIds: ["i1"], collector: "OWNER", otp: "123456", idChecked: true, checks: [{ itemId: "i1", photoMatches: true, conditionMatches: true, sealMatches: null }],
        acknowledgement: { typedName: "Kofi Asare", acceptedAt: NOW }, paymentSettled: true,
    };
    it("is ready when every check passes", () => {
        expect(releaseProblems(base, { policy, now: NOW, collectorName: "Kofi Asare" })).toEqual({});
    });
    it("needs the code, an ID check, payment and matching items", () => {
        const e = releaseProblems({ ...base, otp: "12", idChecked: false, paymentSettled: false, checks: [{ itemId: "i1", photoMatches: false, conditionMatches: true, sealMatches: null }] }, { policy, now: NOW, collectorName: "Kofi Asare" });
        expect(Object.keys(e).sort()).toEqual(["checks", "idChecked", "otp", "payment"]);
        expect(mismatchedItems([{ itemId: "i1", photoMatches: false, conditionMatches: true, sealMatches: null }], false)).toEqual(["i1"]);
    });
    it("blocks representatives without a valid authorisation", () => {
        const rep = { ...base, collector: "REPRESENTATIVE" as const, idLast4: "4821" };
        expect(releaseProblems(rep, { policy, now: NOW, collectorName: "Kofi Asare", authorisation: null }).authorisationId).toMatch(/hasn't authorised/);
        const auth = { validFrom: NOW - DAY_MS, validUntil: NOW + DAY_MS, revokedAt: null, itemIds: [], idLast4: "4821" };
        expect(releaseProblems(rep, { policy, now: NOW, collectorName: "Kofi Asare", authorisation: auth })).toEqual({});
        expect(releaseProblems(rep, { policy, now: NOW, collectorName: "Kofi Asare", authorisation: { ...auth, revokedAt: NOW } }).authorisationId).toMatch(/revoked/);
        expect(releaseProblems(rep, { policy, now: NOW, collectorName: "Kofi Asare", authorisation: { ...auth, validUntil: NOW - 1 } }).authorisationId).toMatch(/expired/);
        expect(releaseProblems({ ...rep, idLast4: "0000" }, { policy, now: NOW, collectorName: "Kofi Asare", authorisation: auth }).idLast4).toBeTruthy();
        expect(releaseProblems(rep, { policy, now: NOW, collectorName: "Kofi Asare", authorisation: { ...auth, itemIds: ["other"] } }).itemIds).toBeTruthy();
        expect(authorisationState({ validFrom: NOW + DAY_MS, validUntil: NOW + 2 * DAY_MS }, NOW)).toBe("NOT_YET");
        expect(authorisationProblems({ name: "Ama", phone: "0241234567", validFrom: NOW, validUntil: NOW + 90 * DAY_MS, idLast4: "12" }, NOW)).toMatchObject({ validUntil: expect.any(String), idLast4: expect.any(String) });
    });
    it("never releases twice, held items, or items the same officer received", () => {
        const b = itemReleaseBlocks([
            { id: "a", ref: "A", status: "RELEASED" }, { id: "b", ref: "B", status: "ON_HOLD", holdReason: "ID stolen" },
            { id: "c", ref: "C", status: "IN_STORAGE", receivedById: "me" }, { id: "d", ref: "D", status: "IN_STORAGE", receivedById: "other" },
        ], { myUserId: "me", policy, supervisor: false });
        expect(Object.keys(b).sort()).toEqual(["a", "b", "c"]);
        expect(b.b).toMatch(/ID stolen/);
        expect(itemReleaseBlocks([{ id: "c", ref: "C", status: "IN_STORAGE", receivedById: "me" }], { myUserId: "me", policy, supervisor: true })).toEqual({});
    });
});

describe("codes and counts", () => {
    it("reads scanned links, refs and phones", () => {
        expect(parseScan("https://app.example/storage/scan?c=sq_abcdefgh12")).toEqual({ kind: "TOKEN", value: "sq_abcdefgh12" });
        expect(parseScan("sh-lgn01-000482-01")).toEqual({ kind: "ITEM_REF", value: "SH-LGN01-000482-01" });
        expect(parseScan("SH-2026-00482").kind).toBe("BOOKING_REF");
        expect(parseScan("024 123 4567")).toEqual({ kind: "PHONE", value: "+233241234567" });
        expect(parseScan("10912345").kind).toBe("TEXT");
    });
    it("reports missing, misplaced and unexpected items", () => {
        const d = countDiscrepancies(
            [{ itemId: "1", ref: "1", locationId: "s1" }, { itemId: "2", ref: "2", locationId: "s1" }, { itemId: "3", ref: "3", locationId: "s2" }],
            [
                { itemId: "1", ref: "1", locationId: "s1", recordedLocationId: "s1", held: true },
                { itemId: "3", ref: "3", locationId: "s1", recordedLocationId: "s2", held: true },
                { itemId: "9", ref: "9", locationId: "s1", recordedLocationId: null, held: false },
            ],
            ["s1", "s2"],
        );
        expect(d.matched.map((x) => x.itemId)).toEqual(["1"]);
        expect(d.missing.map((x) => x.itemId)).toEqual(["2"]);
        expect(d.misplaced.map((x) => x.itemId)).toEqual(["3"]);
        expect(d.unexpected.map((x) => x.itemId)).toEqual(["9"]);
    });
});
