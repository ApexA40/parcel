import { describe, expect, it } from "vitest";
import { callStateLabel, canMove, endedLabel, inboundLinesFor, isGhanaMobile, isGhanaNumber, isOutcomeMismatch, lineProblems, newerCall, pickOutboundLine, sampleResult, suggestedOutcome, telephonyOf, wrapUpOverdue, type PhoneLine } from "./ccCalls";
import { settingsProblems, DEFAULT_CC_SETTINGS } from "./ccRules";

describe("call states", () => {
    it("only move forward", () => {
        expect(canMove("INITIATED", "RINGING")).toBe(true);
        expect(canMove("RINGING", "IN_PROGRESS")).toBe(true);
        expect(canMove("IN_PROGRESS", "COMPLETED")).toBe(true);
        expect(canMove("IN_PROGRESS", "RINGING")).toBe(false);
        expect(canMove("COMPLETED", "IN_PROGRESS")).toBe(false);
        expect(canMove("NO_ANSWER", "COMPLETED")).toBe(false);
    });
    it("an offer that wasn't taken goes back to the queue", () => {
        expect(canMove("OFFERED", "QUEUED")).toBe(true);
        expect(canMove("IN_PROGRESS", "QUEUED")).toBe(false);
    });
    it("keeps the newest copy when events arrive out of order", () => {
        const a = { id: "c1", updatedAt: 200 };
        expect(newerCall(a, { id: "c1", updatedAt: 100 })).toBe(a);
        expect(newerCall(a, { id: "c1", updatedAt: 300 }).updatedAt).toBe(300);
        expect(newerCall(a, { id: "c2", updatedAt: 50 }).id).toBe("c2");
        expect(newerCall(null, a)).toBe(a);
    });
});

describe("outcome from the call result", () => {
    it("pre-chooses an unreached outcome", () => {
        expect(suggestedOutcome({ status: "NO_ANSWER" })).toBe("NO_ANSWER");
        expect(suggestedOutcome({ status: "BUSY" })).toBe("BUSY");
        expect(suggestedOutcome({ status: "CANCELLED" })).toBe("NO_ANSWER");
        expect(suggestedOutcome({ status: "FAILED", endReason: "Subscriber switched off" })).toBe("SWITCHED_OFF");
        expect(suggestedOutcome({ status: "FAILED", endReason: "Number not in service" })).toBe("WRONG_NUMBER");
        expect(suggestedOutcome({ status: "FAILED", endReason: "network" })).toBe("NO_ANSWER");
    });
    it("chooses nothing when the customer answered", () => {
        expect(suggestedOutcome({ status: "COMPLETED", answeredAt: 1 })).toBeUndefined();
    });
    it("says in plain words how the call ended", () => {
        expect(endedLabel({ status: "COMPLETED", answeredAt: 1, hangupBy: "CUSTOMER" })).toBe("Customer hung up");
        expect(endedLabel({ status: "COMPLETED", answeredAt: 1, hangupBy: "AGENT" })).toBe("You hung up");
        expect(endedLabel({ status: "FAILED", endReason: "switched off" })).toBe("Number switched off");
        expect(callStateLabel({ status: "IN_PROGRESS", direction: "OUTBOUND", onHold: true })).toBe("On hold");
        expect(callStateLabel({ status: "RINGING", direction: "OUTBOUND" })).toBe("Ringing");
    });
    it("flags a mismatch at 20 seconds of talk with an unreached outcome", () => {
        expect(isOutcomeMismatch(20, false)).toBe(true);
        expect(isOutcomeMismatch(19, false)).toBe(false);
        expect(isOutcomeMismatch(60, true)).toBe(false);
        expect(isOutcomeMismatch(null, false)).toBe(false);
    });
    it("reminds after the wrap-up time", () => {
        expect(wrapUpOverdue({ endedAt: 1, interactionId: null }, 121_001, 120)).toBe(true);
        expect(wrapUpOverdue({ endedAt: 1, interactionId: null }, 60_000, 120)).toBe(false);
        expect(wrapUpOverdue({ endedAt: 1, interactionId: "ix" }, 999_000, 120)).toBe(false);
    });
});

describe("numbers and settings", () => {
    it("accepts Ghana numbers only", () => {
        expect(isGhanaNumber("0244123456")).toBe(true);
        expect(isGhanaNumber("+233 24 412 3456")).toBe(true);
        expect(isGhanaNumber("0302123456")).toBe(true);
        expect(isGhanaNumber("+44 20 7946 0000")).toBe(false);
        expect(isGhanaMobile("0302123456")).toBe(false);
        expect(isGhanaMobile("0554123456")).toBe(true);
    });
    it("fills in defaults for a server that doesn't send the telephony settings", () => {
        const t = telephonyOf({});
        expect(t.telephonyEnabled).toBe(false);
        expect(t.offerSeconds).toBe(20);
        expect(t.recordingEnabled).toBe(false);
    });
    it("checks the telephony settings", () => {
        expect(settingsProblems({ ...DEFAULT_CC_SETTINGS, offerSeconds: 5 }).offerSeconds).toBeTruthy();
        expect(settingsProblems({ ...DEFAULT_CC_SETTINGS, offerSeconds: 20, wrapUpSeconds: 120 })).toEqual({});
    });
    it("the sample provider answers by the number's last digit", () => {
        expect(sampleResult("0241111117").status).toBe("NO_ANSWER");
        expect(sampleResult("0241111118").status).toBe("BUSY");
        expect(sampleResult("0241111119").status).toBe("FAILED");
        expect(sampleResult("0241111110").status).toBe("IN_PROGRESS");
    });
});

describe("station phone numbers", () => {
    const line = (p: Partial<PhoneLine>): PhoneLine => ({ id: "l1", officeId: "kumasi", number: "0302114400", label: "Main line", inboundEnabled: true, outboundEnabled: true, isDefault: true, ...p });

    it("checks a number before it is saved", () => {
        expect(lineProblems(line({}), [])).toEqual({});
        expect(lineProblems(line({ number: "" }), []).number).toMatch(/Enter the number/);
        expect(lineProblems(line({ number: "12345" }), []).number).toMatch(/Ghana number/);
        expect(lineProblems(line({ number: "+233 30 211 4400" }), [])).toEqual({});
        expect(lineProblems(line({ label: " " }), []).label).toMatch(/name/);
        expect(lineProblems(line({ label: "x".repeat(41) }), []).label).toMatch(/40/);
        expect(lineProblems(line({ officeId: null }), [])).toEqual({}); // a company-wide number
        expect(lineProblems(line({ isDefault: true, outboundEnabled: false }), []).isDefault).toMatch(/outgoing/);
    });

    it("refuses a number another line already uses, however it is written", () => {
        const others = [line({ id: "l2", number: "+233 30 211 4400" })];
        expect(lineProblems(line({ number: "030 211 4400" }), others).number).toMatch(/already uses/);
        expect(lineProblems(line({ id: "l2", number: "030 211 4400" }), others)).toEqual({}); // itself
    });

    it("calls out on the number the customer called, else the station's main number, else any outgoing number", () => {
        const lines = [
            line({ id: "main", isDefault: true }),
            line({ id: "care", number: "0552114401", isDefault: false }),
            line({ id: "in-only", number: "0552114402", isDefault: false, outboundEnabled: false }),
            line({ id: "accra", officeId: "accra", number: "0302014400" }),
        ];
        expect(pickOutboundLine(lines, "kumasi", "care")?.id).toBe("care");
        expect(pickOutboundLine(lines, "kumasi")?.id).toBe("main");
        expect(pickOutboundLine(lines, "kumasi", "in-only")?.id).toBe("main");
        expect(pickOutboundLine(lines, "kumasi", "accra")?.id).toBe("main"); // another station's number
        expect(pickOutboundLine(lines.filter((l) => l.id !== "main"), "kumasi")?.id).toBe("care");
        expect(pickOutboundLine(lines, "tamale")).toBeNull();
    });

    it("falls back to the company's main number when the station has none of its own", () => {
        const lines = [
            line({ id: "company", officeId: null, number: "0302204400", isDefault: true }),
            line({ id: "care", number: "0552114401", isDefault: false }),
            line({ id: "own", officeId: "accra", number: "0302014400", isDefault: true }),
        ];
        expect(pickOutboundLine(lines, "kumasi")?.id).toBe("company");
        expect(pickOutboundLine(lines, "kumasi", "care")?.id).toBe("care");
        expect(pickOutboundLine(lines, "accra")?.id).toBe("own"); // a station's own main number wins
        expect(pickOutboundLine(lines, "accra", "company")?.id).toBe("company"); // callback on the number rung
        expect(pickOutboundLine(lines, "tamale")?.id).toBe("company");
        expect(inboundLinesFor(lines, "kumasi").map((l) => l.id)).toEqual(["company", "care"]);
    });
});
