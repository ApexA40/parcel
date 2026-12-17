import { afterEach, describe, expect, it, vi } from "vitest";
import type { TelephonyToken } from "../contactService";
import type { SoftphoneEvent } from "../softphone";
import { AT_READY_MS, createAfricasTalkingAdapter, type AtClient, type AtClientFactory } from "./africastalking";

/** Stands in for africastalking-client's Client: records what the adapter did and lets the test fire the kit's events. */
class FakeClient implements AtClient {
    handlers = new Map<string, ((p?: any) => void)[]>();
    done: string[] = [];
    constructor(public token: string, public options: any) {}
    on(event: string, fn: (p?: any) => void) { this.handlers.set(event, [...(this.handlers.get(event) ?? []), fn]); }
    fire(event: string, p?: any) { (this.handlers.get(event) ?? []).forEach((fn) => fn(p)); }
    call(to: string) { this.done.push(`call ${to}`); }
    answer() { this.done.push("answer"); }
    hangup() { this.done.push("hangup"); }
    dtmf(d: string) { this.done.push(`dtmf ${d}`); }
    mute() { this.done.push("mute"); }
    hold() { this.done.push("hold"); }
    unhold() { this.done.push("unhold"); }
    unmute() { this.done.push("unmute"); }
    destroy() { this.done.push("destroy"); }
}

const token = (t = "ATCAPtkn_1"): TelephonyToken => ({ provider: "africastalking", token: t, identity: "agent-esi", expiresAt: Date.now() + 3_600_000 });

const setup = async () => {
    const clients: FakeClient[] = [];
    const make: AtClientFactory = (t, o) => { const c = new FakeClient(t, o); clients.push(c); return c; };
    const events: SoftphoneEvent[] = [];
    const a = createAfricasTalkingAdapter(async () => make);
    const started = a.init(token(), (e) => events.push(e));
    await vi.waitFor(() => expect(clients).toHaveLength(1));
    clients[0].fire("ready");
    await started;
    return { a, clients, events, kit: () => clients[clients.length - 1] };
};

afterEach(() => vi.useRealTimers());

describe("Africa's Talking calling kit", () => {
    it("starts with the token, silences the kit's own ringtone, and waits for it to register", async () => {
        const { clients } = await setup();
        expect(clients[0].token).toBe("ATCAPtkn_1");
        expect(clients[0].options.sounds.ringing).toMatch(/^data:audio\/wav/);
        expect(clients[0].options.iceServers).toBeUndefined();
    });

    it("passes the provider's STUN/TURN servers on when the token has them", async () => {
        const clients: FakeClient[] = [];
        const a = createAfricasTalkingAdapter(async () => (t, o) => { const c = new FakeClient(t, o); clients.push(c); return c; });
        const ice = [{ urls: "turn:turn.example:3478", username: "u", credential: "p" }];
        const started = a.init({ ...token(), iceServers: ice }, () => {});
        await vi.waitFor(() => expect(clients).toHaveLength(1));
        clients[0].fire("ready");
        await started;
        expect(clients[0].options.iceServers).toEqual(ice);
    });

    it("fails to start when the kit is turned down, or never connects", async () => {
        const turnedDown: FakeClient[] = [];
        const a = createAfricasTalkingAdapter(async () => (t, o) => { const c = new FakeClient(t, o); turnedDown.push(c); return c; });
        const started = a.init(token(), () => {});
        await vi.waitFor(() => expect(turnedDown).toHaveLength(1));
        turnedDown[0].fire("notready");
        await expect(started).rejects.toThrow(/turned down/);

        vi.useFakeTimers();
        const b = createAfricasTalkingAdapter(async () => (t, o) => new FakeClient(t, o));
        const never = b.init(token(), () => {});
        const caught = never.catch((e) => e);
        await vi.advanceTimersByTimeAsync(AT_READY_MS + 1);
        expect(String(await caught)).toMatch(/Couldn't reach the phone system/);
    });

    it("dials the call id, never a phone number, and reports the call connected and ended", async () => {
        const { a, kit, events } = await setup();
        await a.connect("call-42");
        expect(kit().done).toEqual(["call call-42"]);
        kit().fire("callaccepted");
        expect(events).toContainEqual({ type: "connected", callId: "call-42" });
        kit().fire("hangup", { code: 16, reason: "Normal clearing" });
        expect(events).toContainEqual({ type: "disconnected", callId: "call-42" });
    });

    it("hangs up a call once, even when the kit confirms it afterwards", async () => {
        const { a, kit, events } = await setup();
        await a.connect("call-1");
        a.hangup();
        kit().fire("hangup");
        expect(kit().done).toEqual(["call call-1", "hangup"]);
        expect(events.filter((e) => e.type === "disconnected")).toEqual([{ type: "disconnected", callId: "call-1" }]);
        a.hangup(); // nothing on: nothing to do
        expect(kit().done).toEqual(["call call-1", "hangup"]);
    });

    it("answers an offered call by dialling its id, so the backend can connect the waiting caller", async () => {
        const { a, kit, events } = await setup();
        a.accept("call-in");
        expect(kit().done).toEqual(["call call-in"]);
        kit().fire("callaccepted");
        expect(events).toContainEqual({ type: "connected", callId: "call-in" });
    });

    it("answers in the kit when the backend rings the browser instead", async () => {
        const { a, kit, events } = await setup();
        kit().fire("incomingcall", { from: "+233549365745" });
        a.accept("call-in");
        expect(kit().done).toEqual(["answer"]);
        kit().fire("callaccepted");
        expect(events).toContainEqual({ type: "connected", callId: "call-in" });
    });

    it("declines a ringing call through the kit", async () => {
        const { a, kit } = await setup();
        kit().fire("incomingcall", {});
        a.reject("call-in");
        expect(kit().done).toEqual(["hangup"]);
        a.reject("call-in"); // already gone
        expect(kit().done).toEqual(["hangup"]);
    });

    it("mutes, holds and sends keypad digits", async () => {
        const { a, kit } = await setup();
        await a.connect("call-1");
        a.mute(true);
        a.mute(false);
        a.hold(true);
        a.hold(false);
        a.sendDigits("1");
        expect(kit().done).toEqual(["call call-1", "mute", "unmute", "hold", "unhold", "dtmf 1"]);
    });

    it("uses a renewed token straight away when free, and only after the call otherwise", async () => {
        const { a, clients, kit } = await setup();
        a.updateToken(token("ATCAPtkn_2"));
        expect(clients).toHaveLength(2);
        expect(clients[0].done).toContain("destroy");
        expect(clients[1].token).toBe("ATCAPtkn_2");
        clients[1].fire("ready");

        await a.connect("call-1");
        a.updateToken(token("ATCAPtkn_3"));
        expect(clients).toHaveLength(2); // not mid-call
        kit().fire("hangup");
        expect(clients).toHaveLength(3);
        expect(clients[2].token).toBe("ATCAPtkn_3");
    });

    it("reports a dropped connection, and ignores events from a kit it has replaced", async () => {
        const { a, clients, events } = await setup();
        clients[0].fire("offline");
        expect(events[events.length - 1]).toMatchObject({ type: "error", message: expect.stringMatching(/ran out/) });
        a.updateToken(token("ATCAPtkn_2"));
        const before = events.length;
        clients[0].fire("closed");
        clients[0].fire("incomingcall");
        expect(events).toHaveLength(before);
        a.accept("call-x"); // the old kit's ring doesn't count: the new kit dials the call
        expect(clients[1].done).toEqual(["call call-x"]);
    });

    it("cleans up on destroy", async () => {
        const { a, kit } = await setup();
        await a.connect("call-1");
        a.destroy();
        expect(kit().done).toContain("destroy");
        expect(() => a.accept("call-2")).toThrow(/isn't ready/);
    });
});
