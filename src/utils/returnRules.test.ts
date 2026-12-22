import { describe, expect, it } from "vitest";
import { isReturnToSender, isValidFee, matchesReturnSearch, parseFee, readyText, RETURN_REASONS, returnActions, returnLabel, startBlocker, startProblems, type ReturnRoute, type ReturnStatus } from "./returnRules";
import { AUDIENCE_CATEGORIES } from "./smsAudience";
import { enrichParcel, getAmountToPay, isParcelDeliverable } from "../screens/CustomerParcelHub/trackParcelUtils";

const phone = (s: string) => /^0\d{9}$/.test(s);
const returning = { returnToSender: { returnId: "RT1", status: "ON_THE_WAY" as const } };

describe("which parcels can go back", () => {
    it("allows a parcel at the station, including one a rider brought back", () => {
        expect(startBlocker({})).toBeNull();
        expect(startBlocker({ delivered: false, parcelAssigned: false })).toBeNull();
    });
    it("refuses parcels that are finished, with a rider or already going back", () => {
        expect(startBlocker({ delivered: true })).toMatch(/delivered/);
        expect(startBlocker({ pickedUp: true })).toMatch(/collected/);
        expect(startBlocker({ parcelAssigned: true })).toMatch(/with a rider/);
        expect(startBlocker(returning)).toMatch(/already going back/);
    });
    it("reads pickedUp on a pickup request as collected from the sender", () => {
        expect(startBlocker({ pickedUp: true, typeofParcel: "PICKUP" })).toBeNull();
    });
    it("forgets a cancelled return", () => {
        expect(isReturnToSender({ returnToSender: { returnId: "RT1", status: "CANCELLED" } })).toBe(false);
        expect(startBlocker({ returnToSender: { returnId: "RT1", status: "CANCELLED" } })).toBeNull();
    });
});

describe("who can do what next", () => {
    const at = (status: ReturnStatus, route: ReturnRoute, office: string) => returnActions({ status, route, fromOfficeId: "A", toOfficeId: route === "STATION" ? "B" : null }, office);
    it("station to station: A sends, B receives and hands over", () => {
        expect(at("WAITING_TO_LEAVE", "STATION", "A")).toEqual(["SEND", "CANCEL"]);
        expect(at("WAITING_TO_LEAVE", "STATION", "B")).toEqual([]);
        expect(at("ON_THE_WAY", "STATION", "A")).toEqual([]);
        expect(at("ON_THE_WAY", "STATION", "B")).toEqual(["ARRIVE"]);
        expect(at("READY_FOR_SENDER", "STATION", "A")).toEqual([]);
        expect(at("READY_FOR_SENDER", "STATION", "B")).toEqual(["HAND_OVER"]);
    });
    it("driver to the sender: A confirms the handover, with no arrival step", () => {
        expect(at("ON_THE_WAY", "DRIVER", "A")).toEqual(["HAND_OVER"]);
    });
    it("sender collects here: it never left, so it can still be cancelled", () => {
        expect(at("READY_FOR_SENDER", "COLLECT_HERE", "A")).toEqual(["HAND_OVER", "CANCEL"]);
    });
    it("nothing after the end", () => {
        expect(at("HANDED_OVER", "STATION", "B")).toEqual([]);
        expect(at("CANCELLED", "STATION", "A")).toEqual([]);
    });
});

describe("starting a return", () => {
    const good = { parcelId: "P1", reason: "Other", note: "Damaged label", route: "STATION" as const, toOfficeId: "B", senderName: "Ama", senderPhoneNumber: "0241234567" };
    it("accepts a complete form", () => expect(startProblems(good, "A", phone)).toEqual({}));
    it("names every field that's missing", () => {
        expect(Object.keys(startProblems({ parcelId: "P1", reason: "", route: "", senderName: " ", senderPhoneNumber: "1" }, "A", phone)).sort())
            .toEqual(["reason", "route", "senderName", "senderPhoneNumber"]);
        expect(startProblems({ ...good, note: "" }, "A", phone).note).toBeTruthy();
        expect(startProblems({ ...good, toOfficeId: "" }, "A", phone).toOfficeId).toBeTruthy();
        expect(startProblems({ ...good, toOfficeId: "A" }, "A", phone).toOfficeId).toMatch(/this station/);
    });
    it("takes a fee of 0 or more, and never reads an empty box as 0", () => {
        expect(startProblems({ ...good, returnFee: 0 }, "A", phone)).toEqual({});
        expect(startProblems({ ...good, returnFee: -1 }, "A", phone).returnFee).toBeTruthy();
        expect(isValidFee(parseFee(""))).toBe(false);
        expect(isValidFee(parseFee("abc"))).toBe(false);
        expect(parseFee("12.505")).toBe(12.51);
    });
});

describe("the recipient's side", () => {
    const parcel = { parcelId: "P1", shelfName: "A1", inboundCost: 20, ...returning };
    it("shows the return, asks for no money and offers no delivery", () => {
        const p = enrichParcel(parcel);
        expect(p.statusLabel).toBe("Going back to sender");
        expect(getAmountToPay(parcel)).toBe(0);
        expect(isParcelDeliverable(p)).toBe(false);
        expect(returnLabel({ returnToSender: { returnId: "RT1", status: "HANDED_OVER" } })).toBe("Returned to sender");
    });
    it("is left out of the 'waiting at the station' texts", () => {
        const waiting = AUDIENCE_CATEGORIES.find((c) => c.id === "waiting")!;
        expect(waiting.keep!({ shelfName: "A1" }, { waitingDays: 0 })).toBe(true);
        expect(waiting.keep!(parcel, { waitingDays: 0 })).toBe(false);
    });
});

describe("search on the Returns page", () => {
    const fields = ["PF242775", "Yaw Addo", "+233269460417", null];
    it("finds by ID, name, or phone in any format", () => {
        for (const q of ["", "2427", "yaw", "0269460417", "+233 26 946 0417"]) expect(matchesReturnSearch(q, fields)).toBe(true);
        for (const q of ["Kofi", "0241111111"]) expect(matchesReturnSearch(q, fields)).toBe(false);
    });
});

describe("the text to the sender", () => {
    const r = { route: "STATION" as const, reason: "Recipient refused the parcel", note: "rude on the phone", parcelId: "PF1", senderName: "Yaw Addo", fromOfficeName: "Accra Central", toOfficeName: "Kumasi", returnFee: 0 };
    it("says only that the delivery failed, whatever reason staff chose", () => {
        const text = "Hello Yaw Addo, your parcel PF1 has come back because the delivery failed. Collect it at Kumasi. Nothing to pay.";
        RETURN_REASONS.filter((x) => x !== "Sender asked for it back").forEach((reason) => expect(readyText({ ...r, reason })).toBe(text));
        expect(readyText({ ...r, route: "COLLECT_HERE" })).toContain("Collect it at Accra Central");
    });
    it("doesn't call it a failed delivery when the sender asked for it back", () => {
        expect(readyText({ ...r, reason: "Sender asked for it back" })).toContain("has come back as you asked. Collect");
    });
    it("names the fee when there is one", () => expect(readyText({ ...r, returnFee: 20 })).toMatch(/Kumasi\. Fee to pay: GHS 20\.00\.$/));
    it("is not sent when a driver brings the parcel to them", () => expect(readyText({ ...r, route: "DRIVER" })).toBeNull());
});
