import { describe, expect, it } from "vitest";
import { callStateLabel, canMove, endedLabel, isGhanaMobile, isGhanaNumber, isOutcomeMismatch, newerCall, sampleResult, suggestedOutcome, telephonyOf, wrapUpOverdue } from "./ccCalls";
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
