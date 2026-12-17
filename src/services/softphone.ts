/**
 * The provider's browser calling kit, behind one small interface (frontend ticket C1). The rest of the app uses
 * only ready(), connect(callId), accept(), reject(), hangup(), mute(on), hold(on), sendDigits(d) and the events.
 *
 * Ground rules: the app never talks to the provider's API and never holds provider keys. It gets a short-lived
 * token from POST /telephony/token and passes the kit only a callId, never a phone number.
 *
 * hold(on) is for providers whose kit holds the call in the browser (Africa's Talking); the server is told too.
 *
 * Each provider's kit is loaded with import() only when an agent in /cc takes calls in the browser, so it
 * never lands in the main bundle.
 */
import contactService, { type TelephonyToken } from "./contactService";

export type SoftphoneEvent =
    | { type: "ready" }
    | { type: "connected"; callId: string }
    | { type: "disconnected"; callId?: string }
    | { type: "error"; message: string };

/** What each provider adapter implements. */
export interface SoftphoneAdapter {
    init(t: TelephonyToken, emit: (e: SoftphoneEvent) => void): Promise<void>;
    updateToken(t: TelephonyToken): void;
    connect(callId: string): Promise<void>;
    accept(callId: string): void;
    reject(callId: string): void;
    hangup(): void;
    mute(on: boolean): void;
    hold(on: boolean): void;
    sendDigits(d: string): void;
    destroy(): void;
}

/** One entry per provider, keyed by the token's `provider`. */
const ADAPTERS: Record<string, () => Promise<SoftphoneAdapter>> = {
    sample: async () => (await import("./softphone/sample")).createSampleAdapter(),
    africastalking: async () => (await import("./softphone/africastalking")).createAfricasTalkingAdapter(),
};

export class SoftphoneError extends Error {
    constructor(message: string, public status?: number) { super(message); }
}

export interface Softphone {
    ready(): Promise<void>;
    connect(callId: string): Promise<void>;
    /** Waits for the kit to finish starting, so an Answer pressed straight after the page loads isn't lost. */
    accept(callId: string): Promise<void>;
    reject(callId: string): void;
    hangup(): void;
    mute(on: boolean): void;
    hold(on: boolean): void;
    sendDigits(d: string): void;
    on(fn: (e: SoftphoneEvent) => void): () => void;
    destroy(): void;
}

export const createSoftphone = (getToken: () => ReturnType<typeof contactService.telephonyToken> = contactService.telephonyToken): Softphone => {
    const listeners = new Set<(e: SoftphoneEvent) => void>();
    const emit = (e: SoftphoneEvent) => listeners.forEach((fn) => fn(e));
    let adapter: SoftphoneAdapter | null = null;
    let starting: Promise<void> | null = null;
    let refresh: ReturnType<typeof setTimeout> | null = null;
    let destroyed = false;

    const token = async () => {
        const r = await getToken();
        if (!r.success) throw new SoftphoneError(r.message, r.status);
        return r.data;
    };
    /** Ask for a new token a minute before this one runs out. */
    const schedule = (t: TelephonyToken) => {
        if (refresh) clearTimeout(refresh);
        refresh = setTimeout(async () => {
            try { const n = await token(); adapter?.updateToken(n); schedule(n); }
            catch (e) { emit({ type: "error", message: e instanceof Error ? e.message : "Couldn't renew the calling connection." }); }
        }, Math.max(5_000, t.expiresAt - Date.now() - 60_000));
    };

    const ready = () => {
        if (adapter) return Promise.resolve();
        starting ??= (async () => {
            const t = await token();
            const load = ADAPTERS[t.provider];
            if (!load) throw new SoftphoneError(`Calling in the browser isn't set up for ${t.provider} yet. Take calls on your phone, or call from your own phone.`);
            const a = await load();
            await a.init(t, emit);
            if (destroyed) { a.destroy(); return; }
            adapter = a;
            schedule(t);
            emit({ type: "ready" });
        })().finally(() => { starting = null; });
        return starting;
    };
    const need = () => { if (!adapter) throw new SoftphoneError("The calling connection isn't ready."); return adapter; };

    return {
        ready,
        connect: async (callId) => { await ready(); await need().connect(callId); },
        accept: async (callId) => { await ready(); need().accept(callId); },
        reject: (callId) => adapter?.reject(callId),
        hangup: () => adapter?.hangup(),
        mute: (on) => adapter?.mute(on),
        hold: (on) => adapter?.hold(on),
        sendDigits: (d) => adapter?.sendDigits(d),
        on: (fn) => { listeners.add(fn); return () => { listeners.delete(fn); }; },
        destroy: () => { destroyed = true; if (refresh) clearTimeout(refresh); adapter?.destroy(); adapter = null; listeners.clear(); },
    };
};
