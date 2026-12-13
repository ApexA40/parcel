import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { applyCallEvent, connectCallEvents, diffSnapshot, wsUrl } from "./callEvents";
import type { AgentMe } from "./contactService";
import type { Call, CallEvent } from "../utils/ccCalls";

const call = (p: Partial<Call>): Call => ({ id: "c1", provider: "x", direction: "INBOUND", status: "OFFERED", officeId: "o", customerPhone: "0240000000", createdAt: 0, updatedAt: 1, ...p });
const me = (p: Partial<AgentMe> = {}): AgentMe => ({ agentId: "a1", name: "Esi", status: "AVAILABLE", since: 0, today: { calls: 0, reached: 0, handled: 0, avgHandleSec: null }, device: { mode: "BROWSER" }, currentCall: null, ...p });

describe("events from polling", () => {
    it("turns a new offer into call.incoming", () => {
        const e = diffSnapshot(me(), me({ currentCall: call({}) }), 5);
        expect(e.map((x) => x.type)).toEqual(["call.incoming"]);
    });
    it("ends the offer quietly when someone else takes it", () => {
        const e = diffSnapshot(me({ currentCall: call({}) }), me(), 5);
        expect(e.map((x) => x.type)).toEqual(["call.offer_ended"]);
    });
    it("an answered offer is an update, not an ended offer", () => {
        const e = diffSnapshot(me({ currentCall: call({}) }), me({ status: "ON_CALL", currentCall: call({ status: "IN_PROGRESS", updatedAt: 2 }) }), 5);
        expect(e.map((x) => x.type)).toEqual(["call.updated", "agent.updated"]);
    });
    it("reports nothing when nothing changed", () => {
        const m = me({ currentCall: call({ status: "IN_PROGRESS" }) });
        expect(diffSnapshot(m, m, 5)).toEqual([]);
    });
    it("passes the server's note when it puts the agent on break", () => {
        const e = diffSnapshot(me(), me({ status: "BREAK", since: 9, statusNote: "Missed two calls" }), 5);
        expect(e[0].agent?.note).toBe("Missed two calls");
    });
});

describe("keeping the newest call", () => {
    it("ignores an event older than the call already held", () => {
        const held = call({ status: "IN_PROGRESS", updatedAt: 10 });
        expect(applyCallEvent(held, { type: "call.updated", at: 0, call: call({ status: "RINGING", updatedAt: 5 }) })).toBe(held);
        expect(applyCallEvent(held, { type: "call.updated", at: 0, call: call({ status: "COMPLETED", updatedAt: 11 }) })?.status).toBe("COMPLETED");
    });
    it("builds the socket address from the API base", () => {
        expect(wsUrl("https://backend-test.example.org/shortly/")).toBe("wss://backend-test.example.org/shortly/ws/contact");
    });
});

class FakeSocket {
    static last: FakeSocket | null = null;
    static opens = true;
    sent: string[] = [];
    onopen: (() => void) | null = null;
    onmessage: ((m: { data: string }) => void) | null = null;
    onclose: (() => void) | null = null;
    onerror: (() => void) | null = null;
    constructor(public url: string) {
        FakeSocket.last = this;
        setTimeout(() => (FakeSocket.opens ? this.onopen?.() : this.onclose?.()), 10);
    }
    send(s: string) { this.sent.push(s); }
    close() { this.onclose?.(); }
}

describe("the events client", () => {
    beforeEach(() => { vi.useFakeTimers(); FakeSocket.last = null; FakeSocket.opens = true; });
    afterEach(() => vi.useRealTimers());

    it("uses the socket, sends the token first and passes events on", async () => {
        const got: CallEvent[] = [];
        const modes: string[] = [];
        const poll = vi.fn(async () => ({ success: true as const, data: me() }));
        const c = connectCallEvents({ url: "wss://x/ws/contact", token: () => "T", poll, onEvent: (e) => got.push(e), onMode: (m) => modes.push(m), WebSocketImpl: FakeSocket as never });
        await vi.advanceTimersByTimeAsync(20);
        expect(JSON.parse(FakeSocket.last!.sent[0])).toEqual({ type: "auth", token: "T" });
        expect(modes).toContain("socket");
        FakeSocket.last!.onmessage?.({ data: JSON.stringify({ type: "queue.updated", at: 1, queue: { officeId: "o", waiting: 2, longestWaitSeconds: 30 } }) });
        expect(got.some((e) => e.type === "queue.updated")).toBe(true);
        c.close();
    });

    it("polls GET /agents/me every 3 seconds when the socket is blocked", async () => {
        FakeSocket.opens = false;
        const modes: string[] = [];
        const poll = vi.fn(async () => ({ success: true as const, data: me() }));
        const c = connectCallEvents({ url: "wss://x/ws/contact", token: () => "T", poll, onEvent: () => {}, onMode: (m) => modes.push(m), WebSocketImpl: FakeSocket as never });
        await vi.advanceTimersByTimeAsync(20);
        expect(modes).toContain("polling");
        const before = poll.mock.calls.length;
        await vi.advanceTimersByTimeAsync(9_000);
        expect(poll.mock.calls.length - before).toBe(3);
        c.close();
        const after = poll.mock.calls.length;
        await vi.advanceTimersByTimeAsync(9_000);
        expect(poll.mock.calls.length).toBe(after);
    });
});
