import { describe, expect, it } from "vitest";
import { bookingIn, countIn, customerOut, incidentIn, lookupIn, overrideIn, photoIn, publicReceiptIn, receiptIn, releaseOut, reportIn, withCustomerOut } from "./storageAdapt";

describe("storageAdapt: requests use the backend's names", () => {
    it("customer fullName/hostelOrRoom go out as name/hall", () => {
        expect(customerOut({ fullName: "Ama Mensah", phone: "0241234567", hostelOrRoom: "Volta 12" })).toEqual({ name: "Ama Mensah", phone: "0241234567", hall: "Volta 12" });
        expect(withCustomerOut({ dueAt: 1, customer: { fullName: "Kofi" } })).toEqual({ dueAt: 1, customer: { name: "Kofi" } });
        expect(withCustomerOut({ dueAt: 1 })).toEqual({ dueAt: 1 });
    });
    it("release sends collectorType and drops paymentSettled", () => {
        const out = releaseOut({ itemIds: ["i1"], collector: "OWNER", idChecked: true, checks: [], acknowledgement: { typedName: "A", acceptedAt: 1 }, paymentSettled: true });
        expect(out).toMatchObject({ collectorType: "OWNER", itemIds: ["i1"] });
        expect(out).not.toHaveProperty("collector");
        expect(out).not.toHaveProperty("paymentSettled");
    });
});

describe("storageAdapt: responses accept the backend's names", () => {
    it("customer and photos inside a booking", () => {
        const b = bookingIn({ id: "b1", customer: { name: "Ama", hall: "Volta" }, items: [{ id: "i1", photos: [{ id: "p1", kind: "OVERALL", takenAt: 5 }] }], receipts: [{ id: "r", items: [{ itemId: "i1", ref: "SH-1" }] }] });
        expect(b.customer).toMatchObject({ fullName: "Ama", hostelOrRoom: "Volta" });
        expect(b.items[0].photos[0].photoId).toBe("p1");
        expect(b.receipts[0].itemRefs).toEqual(["SH-1"]);
    });
    it("our own names still pass through (mock)", () => {
        expect(bookingIn({ customer: { fullName: "Kofi", hostelOrRoom: null } }).customer.fullName).toBe("Kofi");
        expect(photoIn({ photoId: "x", kind: "SEAL", takenAt: 1 }).photoId).toBe("x");
        expect(receiptIn({ itemRefs: ["A"] }).itemRefs).toEqual(["A"]);
    });
    it("incident opened* fields and evidence ids", () => {
        const x = incidentIn({ id: "e", openedAt: 9, openedByName: "Yaw", evidencePhotoIds: ["p1"], itemIds: ["i1"] });
        expect(x).toMatchObject({ reportedAt: 9, reportedByName: "Yaw", itemRefs: [], bookingRef: null });
        expect(x.evidence[0]).toMatchObject({ photoId: "p1", kind: "EVIDENCE" });
    });
    it("override note becomes decisionNote", () => {
        expect(overrideIn({ note: "ok" }).decisionNote).toBe("ok");
    });
    it("count scans and line-based report", () => {
        const c = countIn({ locationIds: ["l1"], scans: [{ itemId: "i1", ref: "R1" }], report: { matched: [{ itemId: "a" }, { itemId: "b" }], missing: [{ itemId: "m", ref: "M" }], misplaced: [], unexpected: [] } });
        expect(c.scanned).toHaveLength(1);
        expect(c.locationNames).toEqual(["l1"]);
        expect(c.report.matched).toBe(2);
        expect(c.report.missing[0]).toMatchObject({ ref: "M", locationPath: null });
    });
    it("report {key,label} columns and object rows", () => {
        const r = reportIn({ kind: "occupancy", columns: [{ key: "loc", label: "Location" }, { key: "n", label: "Items" }], rows: [{ loc: "A", n: 3 }] });
        expect(r.columns).toEqual(["Location", "Items"]);
        expect(r.rows).toEqual([["A", 3]]);
        expect(reportIn({ columns: ["X"], rows: [[1]] })).toEqual({ columns: ["X"], rows: [[1]] });
    });
    it("lookup with a single booking and public receipt", () => {
        expect(lookupIn({ match: "BOOKING", booking: { id: "b", customer: { name: "A" } } }).bookings[0].customer.fullName).toBe("A");
        expect(publicReceiptIn({ firstName: "Ama", termsAcceptedAt: 7 })).toMatchObject({ customerFirstName: "Ama", acceptedAt: 7, items: [], authorisations: [] });
    });
});
