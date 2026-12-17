/**
 * Africa's Talking's browser calling kit (africastalking-client) behind SoftphoneAdapter.
 *
 * One rule for both directions (telephony spec, section 8.4): the kit "dials" our call id, never a phone number.
 * Africa's Talking passes it to our voice callback as clientDialedNumber, and the backend answers from the call:
 * - an outgoing call it created (POST /calls/outbound): Dial the customer's number stored on the call;
 * - an incoming call offered to this agent: Dequeue that caller, who is waiting in a queue of their own.
 * So our backend keeps control of offers, timeouts and re-offers, and the app never gives the provider a number.
 *
 * If a backend rings the browser instead (Dial to the agent's client), Answer still works: the kit's ringing
 * call is answered.
 *
 * The kit keeps one connection per page and can't swap its token mid-call, so a renewed token is used between calls.
 */
import type { AtClientOptions } from "africastalking-client";
import type { TelephonyToken } from "../contactService";
import type { SoftphoneAdapter, SoftphoneEvent } from "../softphone";

/** What the adapter uses of the kit's Client. */
export interface AtClient {
    on(event: string, fn: (params?: any) => void): void;
    call(to: string): void;
    answer(): void;
    hangup(): void;
    dtmf(digits: string): void;
    mute(): void;
    unmute(): void;
    hold(): void;
    unhold(): void;
    destroy(): void;
}
export type AtClientFactory = (token: string, options: AtClientOptions) => AtClient;

/** The app rings incoming calls itself, so the kit's own ringtone is silenced. */
const SILENT = "data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YQAAAAA=";
/** How long to wait for the kit to register with Africa's Talking. */
export const AT_READY_MS = 15_000;

const loadKit = async (): Promise<AtClientFactory> => {
    const m = await import("africastalking-client");
    const AT = (m as any).default ?? m;
    return (token, options) => new AT.Client(token, options);
};

export const createAfricasTalkingAdapter = (load: () => Promise<AtClientFactory> = loadKit): SoftphoneAdapter => {
    let make: AtClientFactory | null = null;
    let client: AtClient | null = null;
    let emit: (e: SoftphoneEvent) => void = () => {};
    let options: AtClientOptions = {};
    let current: string | null = null; // the call this browser is on
    let ringing = false; // the kit has a call ringing in the browser
    let pending: TelephonyToken | null = null; // a renewed token, used once the browser is free
    let generation = 0;

    const safe = (fn: () => void) => { try { fn(); } catch { /* the kit throws when there is no session */ } };

    /** Starts the kit with a token and resolves once it is registered with Africa's Talking. */
    const start = (t: TelephonyToken) => new Promise<void>((resolve, reject) => {
        const g = ++generation;
        let ready = false;
        const c = make!(t.token, options);
        client = c;
        const mineNow = () => g === generation;
        const timeout = setTimeout(() => {
            if (!ready && mineNow()) reject(new Error("Couldn't reach the phone system for calls in the browser. Check the connection, or take calls on your phone."));
        }, AT_READY_MS);
        c.on("ready", () => {
            if (!mineNow() || ready) return;
            ready = true;
            clearTimeout(timeout);
            resolve();
        });
        c.on("notready", () => {
            if (!mineNow()) return;
            if (!ready) { clearTimeout(timeout); reject(new Error("The phone system turned down this browser. Sign out and in again, or take calls on your phone.")); return; }
            emit({ type: "error", message: "Calls in the browser stopped working. Reload the page, or take calls on your phone." });
        });
        const dropped = (message: string) => () => { if (mineNow() && ready) emit({ type: "error", message }); };
        c.on("offline", dropped("The calling connection ran out. Reload the page to reconnect."));
        c.on("closed", dropped("The calling connection closed. Reload the page to reconnect."));
        c.on("incomingcall", () => { if (mineNow()) ringing = true; });
        c.on("missedcall", () => { if (mineNow()) ringing = false; });
        c.on("callaccepted", () => { if (mineNow() && current) emit({ type: "connected", callId: current }); });
        c.on("hangup", () => {
            if (!mineNow()) return;
            const id = current;
            const was = !!id || ringing;
            current = null;
            ringing = false;
            if (was) emit({ type: "disconnected", callId: id ?? undefined });
            swapIfFree();
        });
    });

    /** Uses a renewed token once no call is on or ringing. */
    const swapIfFree = () => {
        if (!pending || current || ringing) return;
        const t = pending;
        pending = null;
        safe(() => client?.destroy());
        client = null;
        start(t).catch((e) => emit({ type: "error", message: e instanceof Error ? e.message : "Couldn't renew the calling connection." }));
    };

    const need = () => {
        if (!client) throw new Error("The calling connection isn't ready.");
        return client;
    };

    return {
        async init(t, e) {
            emit = e;
            options = { sounds: { ringing: SILENT }, ...(t.iceServers?.length ? { iceServers: t.iceServers } : {}) };
            make = await load();
            await start(t);
        },
        updateToken(t) {
            pending = t;
            swapIfFree();
        },
        async connect(callId) {
            const c = need();
            current = callId;
            c.call(callId);
        },
        accept(callId) {
            const c = need();
            current = callId;
            if (ringing) { ringing = false; c.answer(); return; }
            c.call(callId); // the backend answers with Dequeue for this caller
        },
        reject(callId) {
            if (current === callId) current = null;
            if (ringing) { ringing = false; safe(() => client?.hangup()); }
            swapIfFree();
        },
        hangup() {
            const id = current;
            if (!id && !ringing) return;
            current = null;
            ringing = false;
            safe(() => client?.hangup());
            emit({ type: "disconnected", callId: id ?? undefined });
            swapIfFree();
        },
        mute(on) { safe(() => (on ? client?.mute() : client?.unmute())); },
        hold(on) { if (current) safe(() => (on ? client?.hold() : client?.unhold())); },
        sendDigits(d) { safe(() => client?.dtmf(d)); },
        destroy() {
            generation++;
            current = null;
            ringing = false;
            pending = null;
            safe(() => client?.destroy());
            client = null;
        },
    };
};
