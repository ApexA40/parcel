/**
 * Calls through the phone provider, for the contact centre (frontend ticket part C).
 *
 * usePhone() keeps the agent's state, the live call and the browser calling kit. CcHub owns it, so changing page
 * inside /cc never ends a call. The server's call record is the truth: the app shows what the server reports
 * (live events, or GET /agents/me when polling) and never guesses.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
    AlertTriangle, BellRing, CircleDot, Grid3x3, Headphones, Mic, MicOff, Pause, Phone, PhoneCall, PhoneIncoming, PhoneOff, Play, Smartphone, Voicemail, Volume2,
} from "lucide-react";
import API_BASE_URL from "../../config/api";
import authService from "../../services/authService";
import contactService, { type AgentMe } from "../../services/contactService";
import { connectCallEvents, wsUrl, type EventsMode } from "../../services/callEvents";
import { createSoftphone, type Softphone } from "../../services/softphone";
import {
    callSeconds, callStateLabel, isEnded, isGhanaMobile, isLive, wrapUpOverdue,
    type AgentDevice, type Call, type CallEvent, type TelephonySettings,
} from "../../utils/ccCalls";
import { AGENT_STATUS_LABEL, fmtDuration, type AgentStatus } from "../../utils/ccRules";
import { Btn, Field, Input, Modal, Pill } from "../Fleet/fleetUi";
import { secs } from "./ccUi";
import { playTestSound, startRinging, watchMicrophone, type MicState } from "./ccAudio";

const SAMPLE = import.meta.env.VITE_USE_MOCK_API === "true";

type Toast = (m: string, t?: "success" | "error" | "warning" | "info") => void;
export type SoftphoneState = { state: "off" | "starting" | "ready" | "error"; error?: string };

export interface Phone {
    /** Calls go through the provider (the server's telephonyEnabled). Off: tel: links, as before. */
    enabled: boolean;
    me: AgentMe | null;
    /** My call: live, or ended with its outcome still to save. */
    call: Call | null;
    /** An incoming call ringing for me. */
    incoming: Call | null;
    eventsMode: EventsMode;
    softphone: SoftphoneState;
    muted: boolean;
    /** The server's message when the provider is down: call from your own phone instead. */
    fallback: string | null;
    clearFallback: () => void;
    /** Goes up on queue and agent events, so the board can reload. */
    liveTick: number;
    startCall: (t: { taskId?: string; ticketId?: string; useAltPhone?: boolean }) => Promise<Call | null>;
    hangup: () => Promise<void>;
    hold: (on: boolean) => Promise<void>;
    mute: (on: boolean) => void;
    digits: (d: string) => void;
    stopRecording: () => Promise<void>;
    accept: () => Promise<void>;
    decline: () => Promise<void>;
    setDevice: (d: AgentDevice) => Promise<Record<string, string> | null>;
    setStatus: (s: AgentStatus) => Promise<boolean>;
    /** Read GET /agents/me again (after saving an outcome, for instance). */
    refresh: () => Promise<void>;
}

const notify = (c: Call) => {
    if (typeof Notification === "undefined" || Notification.permission !== "granted" || !document.hidden) return;
    try {
        const n = new Notification("Incoming call", { body: `${c.customerName ?? "Unknown caller"} · ${c.customerPhone}`, tag: c.id, requireInteraction: true });
        n.onclick = () => { window.focus(); n.close(); };
    } catch { /* some browsers only allow notifications from a service worker */ }
};

export const usePhone = (o: { settings: Partial<TelephonySettings>; isAgent: boolean; showToast: Toast }): Phone => {
    const enabled = !!o.settings.telephonyEnabled;
    const [me, setMe] = useState<AgentMe | null>(null);
    const [call, setCall] = useState<Call | null>(null);
    const [incoming, setIncoming] = useState<Call | null>(null);
    const [eventsMode, setEventsMode] = useState<EventsMode>("off");
    const [softphone, setSoftphone] = useState<SoftphoneState>({ state: "off" });
    const [muted, setMuted] = useState(false);
    const [fallback, setFallback] = useState<string | null>(null);
    const [liveTick, setLiveTick] = useState(0);
    const meRef = useRef(me); meRef.current = me;
    const callRef = useRef(call); callRef.current = call;
    const incomingRef = useRef(incoming); incomingRef.current = incoming;
    const sp = useRef<Softphone | null>(null);
    const toast = useRef(o.showToast); toast.current = o.showToast;
    const events = useRef<ReturnType<typeof connectCallEvents> | null>(null);

    /** Takes the server's word for the agent and their call. */
    const takeSnapshot = useCallback((m: AgentMe) => {
        setMe(m);
        const c = m.currentCall;
        // A call still ringing for the agent is an offer, not their call: an agent being offered one has no other.
        if (c?.status === "OFFERED") { setIncoming(c); setCall(null); return; }
        setCall((held) => (c ? (held && held.id === c.id && held.updatedAt > c.updatedAt ? held : c) : null));
        setIncoming((i) => (i && c && i.id === c.id ? null : i));
    }, []);

    const refresh = useCallback(async () => {
        const r = await contactService.me();
        if (r.success) takeSnapshot(r.data);
    }, [takeSnapshot]);

    useEffect(() => { refresh(); }, [refresh]);

    const onEvent = useCallback((e: CallEvent) => {
        const myId = meRef.current?.agentId;
        if (e.type === "queue.updated") { setLiveTick((n) => n + 1); return; }
        if (e.type === "agent.updated" && e.agent) {
            setLiveTick((n) => n + 1);
            if (e.agent.agentId !== myId) return;
            setMe((m) => (m ? { ...m, status: e.agent!.status as AgentStatus, since: e.agent!.since, statusNote: e.agent!.note ?? null } : m));
            if (e.agent.note) toast.current(`You've been put on break: ${e.agent.note.toLowerCase()}. Set yourself Available when you're back.`, "warning");
            return;
        }
        const c = e.call;
        if (!c) return;
        if (e.type === "call.incoming") {
            if (c.offeredTo && c.offeredTo === myId) { setIncoming(c); notify(c); }
            return;
        }
        if (e.type === "call.offer_ended") {
            setIncoming((i) => (i?.id === c.id ? null : i));
            return;
        }
        // call.updated
        setIncoming((i) => (i?.id === c.id && c.status !== "OFFERED" ? null : i));
        const held = callRef.current;
        const mine = c.agentId === myId || held?.id === c.id;
        if (!mine) return;
        if (held && held.id === c.id && c.updatedAt < held.updatedAt) return; // old news
        if (c.interactionId) { setCall((h) => (h?.id === c.id ? null : h)); return; }
        if (isEnded(c) && !c.answeredAt && c.direction === "INBOUND") { setCall((h) => (h?.id === c.id ? null : h)); return; }
        setCall(c);
        if (isEnded(c)) setMuted(false);
    }, []);

    // Live events while the contact centre is open.
    useEffect(() => {
        if (!enabled) return;
        const ev = connectCallEvents({
            url: wsUrl(API_BASE_URL), token: () => authService.getToken(), poll: contactService.me,
            onEvent, onSnapshot: takeSnapshot, onMode: setEventsMode, sample: SAMPLE,
        });
        events.current = ev;
        return () => { ev.close(); events.current = null; };
    }, [enabled, onEvent, takeSnapshot]);

    // The browser calling kit: loaded only for agents taking calls in the browser.
    const ensureSoftphone = useCallback(async () => {
        if (!sp.current) {
            sp.current = createSoftphone();
            sp.current.on((e) => {
                if (e.type === "error") setSoftphone({ state: "error", error: e.message });
                if (e.type === "ready") setSoftphone({ state: "ready" });
            });
        }
        setSoftphone((s) => (s.state === "ready" ? s : { state: "starting" }));
        try {
            await sp.current.ready();
            setSoftphone({ state: "ready" });
            return sp.current;
        } catch (e: any) {
            const message = e?.message ?? "Calls in the browser aren't working.";
            if (e?.status === 503) setFallback(message);
            setSoftphone({ state: "error", error: message });
            return null;
        }
    }, []);
    const mode = me?.device?.mode ?? "BROWSER";
    useEffect(() => {
        if (!enabled || !o.isAgent || !me || mode !== "BROWSER") return;
        ensureSoftphone();
    }, [enabled, o.isAgent, !!me, mode, ensureSoftphone]); // eslint-disable-line react-hooks/exhaustive-deps
    useEffect(() => () => { sp.current?.destroy(); sp.current = null; }, []);

    const fail = (r: { success: false; message: string; status?: number }) => {
        if (r.status === 503) setFallback(r.message);
        else toast.current(r.message, "error");
    };

    const startCall: Phone["startCall"] = async (t) => {
        const r = await contactService.callOut(t);
        if (!r.success) { fail(r); return null; }
        setFallback(null);
        setCall(r.data);
        if (mode === "BROWSER") {
            const kit = await ensureSoftphone();
            try {
                if (!kit) throw new Error(softphone.error ?? "The calling kit couldn't start.");
                await kit.connect(r.data.id);
            } catch (e: any) {
                await contactService.hangup(r.data.id);
                setCall(null);
                setFallback(`${e?.message ?? "The call couldn't connect."} Call from your phone and record the outcome.`);
                return null;
            }
        }
        return r.data;
    };

    const withCall = async (fn: (id: string) => Promise<{ success: true; data: Call } | { success: false; message: string; status?: number }>) => {
        const c = callRef.current;
        if (!c) return;
        const r = await fn(c.id);
        if (r.success) setCall((h) => (h?.id === r.data.id && h.updatedAt > r.data.updatedAt ? h : r.data));
        else fail(r);
    };

    return {
        enabled, me, call, incoming, eventsMode, softphone, muted, fallback, liveTick,
        clearFallback: () => setFallback(null),
        startCall,
        hangup: async () => { await withCall(contactService.hangup); sp.current?.hangup(); setMuted(false); },
        hold: async (on) => {
            await withCall((id) => contactService.hold(id, on));
            if (callRef.current?.agentMode !== "PHONE") sp.current?.hold(on);
        },
        mute: (on) => { sp.current?.mute(on); setMuted(on); },
        digits: (d) => { const c = callRef.current; if (!c) return; if (c.agentMode === "PHONE") contactService.sendDigits(c.id, d); else sp.current?.sendDigits(d); },
        stopRecording: () => withCall(contactService.stopRecording),
        accept: async () => {
            const c = incomingRef.current;
            if (!c || mode !== "BROWSER") return;
            // The kit may still be starting (it loads when the page opens): wait for it rather than lose the click.
            const kit = sp.current ?? (await ensureSoftphone());
            if (!kit) { toast.current("The calling kit isn't ready. Check the microphone, or take calls on your phone.", "error"); return; }
            try { await kit.accept(c.id); }
            catch (e: any) { toast.current(e?.message ?? "The call couldn't be answered.", "error"); }
        },
        decline: async () => {
            const c = incomingRef.current;
            if (!c) return;
            setIncoming(null);
            const r = await contactService.decline(c.id);
            sp.current?.reject(c.id);
            if (!r.success && r.status !== 409) toast.current(r.message, "error");
        },
        setDevice: async (d) => {
            const r = await contactService.setDevice(d);
            if (!r.success) { if (r.fieldErrors) return r.fieldErrors; toast.current(r.message, "error"); return { _: r.message }; }
            setMe((m) => (m ? { ...m, device: r.data.device ?? d } : m));
            if (d.mode === "PHONE") { sp.current?.destroy(); sp.current = null; setSoftphone({ state: "off" }); }
            return null;
        },
        setStatus: async (s) => {
            const r = await contactService.setMyStatus(s);
            if (!r.success) { toast.current(r.message, "error"); return false; }
            await refresh();
            return true;
        },
        refresh,
    };
};

const useTicker = (on: boolean) => {
    const [now, setNow] = useState(Date.now());
    useEffect(() => {
        if (!on) return;
        const t = setInterval(() => setNow(Date.now()), 1000);
        return () => clearInterval(t);
    }, [on]);
    return now;
};

const STATUS_DOT: Record<AgentStatus, string> = { AVAILABLE: "bg-emerald-500", ON_CALL: "bg-sky-500", WRAP_UP: "bg-amber-500", BREAK: "bg-orange-400", OFFLINE: "bg-gray-400" };

/** The agent's status in the contact-centre header (ticket C4), with "How I take calls". */
export const AgentStatusBar = ({ phone, fallbackStatus, onChanged }: { phone: Phone; fallbackStatus?: { status: AgentStatus; since: number } | null; onChanged?: () => void }) => {
    const [device, setDevice] = useState(false);
    const now = useTicker(true);
    const status = phone.me?.status ?? fallbackStatus?.status;
    const since = phone.me?.since ?? fallbackStatus?.since;
    if (!status) return null;
    const serverOnly = status === "ON_CALL" || status === "WRAP_UP";
    const d = phone.me?.device;
    return (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-[#e5e7eb] bg-white px-3 py-2">
            <span aria-hidden="true" className={`h-2.5 w-2.5 shrink-0 rounded-full ${STATUS_DOT[status]}`} />
            <select aria-label="My status" value={status} onChange={async (e) => { if (await phone.setStatus(e.target.value as AgentStatus)) onChanged?.(); }}
                className="h-9 rounded-lg border border-[#d1d1d1] bg-white px-2 text-sm focus:border-[#ea690c] focus:outline-none focus:ring-1 focus:ring-[#ea690c]">
                {(["AVAILABLE", "BREAK", "OFFLINE"] as AgentStatus[]).map((s) => <option key={s} value={s}>{AGENT_STATUS_LABEL[s]}</option>)}
                {serverOnly && <option value={status} disabled>{AGENT_STATUS_LABEL[status]}</option>}
            </select>
            {since && <span className="whitespace-nowrap text-xs tabular-nums text-[#6b7280]">{status === "WRAP_UP" ? secs(Math.round((now - since) / 1000)) : fmtDuration(now - since)}</span>}
            {phone.enabled && (
                <button onClick={() => setDevice(true)} className="ml-auto inline-flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-xs font-medium text-[#6b7280] hover:bg-gray-100 hover:text-neutral-900">
                    {d?.mode === "PHONE" ? <Smartphone className="h-4 w-4" /> : <Headphones className="h-4 w-4" />}
                    <span>How I take calls: {d?.mode === "PHONE" ? `on my phone${d.phone ? ` (${d.phone})` : ""}` : "in the browser"}</span>
                </button>
            )}
            {phone.enabled && phone.eventsMode === "polling" && <span className="text-[11px] text-[#9ca3af]" title="The live connection is blocked on this network">Updates every 3 seconds</span>}
            {phone.enabled && phone.softphone.state === "error" && d?.mode !== "PHONE" && (
                <p className="flex w-full items-start gap-1.5 text-xs text-amber-800"><AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />{phone.softphone.error}</p>
            )}
            {status === "BREAK" && phone.me?.statusNote && (
                <div className="flex w-full flex-wrap items-center gap-2 rounded-lg bg-orange-50 px-3 py-2 text-sm text-orange-800">
                    You were put on break: {phone.me.statusNote.toLowerCase()}.
                    <Btn small className="ml-auto" onClick={async () => { if (await phone.setStatus("AVAILABLE")) onChanged?.(); }}>I'm back</Btn>
                </div>
            )}
            {device && <DeviceModal phone={phone} onClose={() => setDevice(false)} />}
        </div>
    );
};

/** "How I take calls" (ticket C1): in the browser with a headset, or on the agent's phone. */
export const DeviceModal = ({ phone, onClose }: { phone: Phone; onClose: () => void }) => {
    const cur = phone.me?.device;
    const [mode, setMode] = useState<AgentDevice["mode"]>(cur?.mode ?? "BROWSER");
    const [number, setNumber] = useState(cur?.phone ?? "");
    const [errors, setErrors] = useState<Record<string, string>>({});
    const [busy, setBusy] = useState(false);
    const [mic, setMic] = useState<MicState>("unknown");
    const [level, setLevel] = useState(0);
    const stopMic = useRef<() => void>(() => {});
    useEffect(() => () => stopMic.current(), []);
    const checkMic = async () => {
        stopMic.current();
        setMic("asking");
        const r = await watchMicrophone(setLevel);
        stopMic.current = r.stop;
        setMic(r.state);
    };
    const save = async () => {
        if (mode === "PHONE" && !isGhanaMobile(number)) { setErrors({ phone: "Enter a Ghana mobile number, e.g. 024 000 0000" }); return; }
        setBusy(true);
        const e = await phone.setDevice({ mode, phone: mode === "PHONE" ? number.replace(/\s/g, "") : null });
        setBusy(false);
        if (e) setErrors(e); else onClose();
    };
    const choice = (m: AgentDevice["mode"], icon: React.ReactNode, title: string, text: string) => (
        <button type="button" role="radio" aria-checked={mode === m} onClick={() => setMode(m)}
            className={`flex w-full items-start gap-3 rounded-xl border p-3 text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#ea690c] ${mode === m ? "border-[#ea690c] bg-orange-50" : "border-[#e5e7eb] hover:border-gray-300"}`}>
            <span className="mt-0.5 text-[#ea690c]">{icon}</span>
            <span><span className="block text-sm font-semibold text-neutral-900">{title}</span><span className="block text-xs text-[#6b7280]">{text}</span></span>
        </button>
    );
    return (
        <Modal title="How I take calls" subtitle="Choose at the start of your shift. Your supervisor can see it." onClose={onClose}
            footer={<><Btn kind="outline" onClick={onClose}>Cancel</Btn><Btn onClick={save} disabled={busy}>Save</Btn></>}>
            <div className="space-y-3">
                <div role="radiogroup" aria-label="How I take calls" className="space-y-2">
                    {choice("BROWSER", <Headphones className="h-5 w-5" />, "In the browser (headset)", "Talk through a headset on this computer. Needs the microphone and a steady connection.")}
                    {choice("PHONE", <Smartphone className="h-5 w-5" />, "On my phone", "We ring your work phone first, then connect the customer. Good on a weak connection.")}
                </div>
                {mode === "PHONE" ? (
                    <Field label="My work phone" error={errors.phone}><Input type="tel" value={number} onChange={(e) => { setNumber(e.target.value); setErrors({}); }} placeholder="024 000 0000" /></Field>
                ) : (
                    <div className="space-y-2 rounded-lg bg-gray-50 p-3">
                        <div className="flex flex-wrap gap-2">
                            <Btn small kind="outline" onClick={checkMic}><Mic className="h-4 w-4" />Check the microphone</Btn>
                            <Btn small kind="outline" onClick={playTestSound}><Volume2 className="h-4 w-4" />Test sound</Btn>
                        </div>
                        {mic === "asking" && <p className="text-xs text-[#6b7280]">Allow the microphone when the browser asks.</p>}
                        {mic === "allowed" && (
                            <div>
                                <p className="mb-1 text-xs text-[#6b7280]">Say something: the bar should move.</p>
                                <div className="h-2 w-full overflow-hidden rounded-full bg-gray-200" role="meter" aria-label="Microphone level" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(level * 100)}>
                                    <div className="h-full rounded-full bg-emerald-500 transition-[width] duration-75" style={{ width: `${Math.round(level * 100)}%` }} />
                                </div>
                            </div>
                        )}
                        {mic === "blocked" && (
                            <p className="text-xs text-amber-800">The microphone is blocked. Click the lock or camera icon next to the address bar, allow the microphone for this site and reload. Or choose "On my phone".</p>
                        )}
                        {mic === "missing" && <p className="text-xs text-amber-800">No microphone found. Plug in a headset, or choose "On my phone".</p>}
                    </div>
                )}
                {errors._ && <p className="text-xs text-red-600">{errors._}</p>}
            </div>
        </Modal>
    );
};

/** Which station number the call uses, so the agent can greet the caller right. */
const lineNote = (c: Call) => {
    const name = c.lineLabel ? ` (${c.lineLabel})` : "";
    if (c.direction === "OUTBOUND") return c.fromNumber ? `The customer sees ${c.fromNumber}${name}` : null;
    return c.toNumber ? `The customer rang ${c.toNumber}${name}` : null;
};

/** State, timer and controls for the call in progress (ticket C2). Used in the call panel and the ticket drawer. */
export const CallControls = ({ phone, call, recordingOn }: { phone: Phone; call: Call; recordingOn: boolean }) => {
    const live = isLive(call);
    const now = useTicker(live);
    const [keypad, setKeypad] = useState(false);
    const [busy, setBusy] = useState(false);
    const run = async (fn: () => Promise<void>) => { setBusy(true); try { await fn(); } finally { setBusy(false); } };
    const connected = call.status === "IN_PROGRESS";
    const recording = recordingOn && connected && call.recordingConsent !== false;
    const tone = call.status === "IN_PROGRESS" ? "text-emerald-700" : isEnded(call) ? "text-neutral-700" : "text-sky-700";
    return (
        <div className="space-y-2 border-b bg-gray-50 px-4 py-3">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                <span className={`inline-flex items-center gap-1.5 text-sm font-semibold ${tone}`}>
                    {connected ? <PhoneCall className="h-4 w-4" /> : live ? <Phone className="h-4 w-4 animate-pulse" /> : <PhoneOff className="h-4 w-4" />}
                    <span aria-live="polite">{callStateLabel(call)}</span>
                </span>
                {(live || call.answeredAt) && <span role="timer" aria-live="off" className="text-sm tabular-nums text-[#4b5563]">{secs(callSeconds(call, now))}</span>}
                {recording && <span className="inline-flex items-center gap-1 rounded-full bg-red-50 px-2 py-0.5 text-xs font-medium text-red-700 ring-1 ring-inset ring-red-200"><CircleDot className="h-3 w-3" />Recording</span>}
                {call.recordingConsent === false && <Pill>Not recording: customer asked</Pill>}
                {live && (
                    <div className="ml-auto flex flex-wrap gap-1.5">
                        {connected && <Btn small kind="outline" onClick={() => phone.mute(!phone.muted)} disabled={call.agentMode === "PHONE"}>{phone.muted ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}{phone.muted ? "Unmute" : "Mute"}</Btn>}
                        {connected && <Btn small kind="outline" disabled={busy} onClick={() => run(() => phone.hold(!call.onHold))}>{call.onHold ? <Play className="h-4 w-4" /> : <Pause className="h-4 w-4" />}{call.onHold ? "Resume" : "Hold"}</Btn>}
                        {connected && <Btn small kind="outline" onClick={() => setKeypad(!keypad)}><Grid3x3 className="h-4 w-4" />Keypad</Btn>}
                        <Btn small kind="danger" disabled={busy} onClick={() => run(phone.hangup)}><PhoneOff className="h-4 w-4" />Hang up</Btn>
                    </div>
                )}
            </div>
            {lineNote(call) && <p className="text-xs text-[#6b7280]">{lineNote(call)}</p>}
            {recording && <Btn small kind="ghost" disabled={busy} onClick={() => run(phone.stopRecording)}>Customer doesn't want recording</Btn>}
            {keypad && connected && (
                <div className="grid w-48 grid-cols-3 gap-1" role="group" aria-label="Keypad">
                    {["1", "2", "3", "4", "5", "6", "7", "8", "9", "*", "0", "#"].map((k) => (
                        <button key={k} onClick={() => phone.digits(k)} className="h-9 rounded-lg border border-[#d1d1d1] bg-white font-mono text-sm hover:bg-gray-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#ea690c]">{k}</button>
                    ))}
                </div>
            )}
        </div>
    );
};

/** Visible on every /cc page during a call (ticket C4). */
export const CallBar = ({ phone, wrapUpSeconds, onBack }: { phone: Phone; wrapUpSeconds: number; onBack: () => void }) => {
    const c = phone.call;
    const now = useTicker(!!c);
    if (!c) return null;
    const live = isLive(c);
    const overdue = wrapUpOverdue(c, now, wrapUpSeconds);
    return (
        <div className={`flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border px-3 py-2 text-sm ${overdue ? "border-amber-300 bg-amber-50" : live ? "border-emerald-200 bg-emerald-50" : "border-[#e5e7eb] bg-white"}`}>
            <PhoneCall className={`h-4 w-4 shrink-0 ${live ? "text-emerald-700" : "text-[#6b7280]"}`} />
            <span className="min-w-0 truncate font-medium text-neutral-900">{c.customerName ?? c.customerPhone}</span>
            <span className="text-[#4b5563]">{live ? callStateLabel(c) : overdue ? "Save the outcome of this call" : `${callStateLabel(c)}: save the outcome`}</span>
            {(live || c.answeredAt) && <span role="timer" aria-live="off" className="tabular-nums text-[#4b5563]">{secs(callSeconds(c, now))}</span>}
            <div className="ml-auto flex flex-wrap gap-1.5">
                {live && c.status === "IN_PROGRESS" && c.agentMode !== "PHONE" && <Btn small kind="outline" onClick={() => phone.mute(!phone.muted)}>{phone.muted ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}{phone.muted ? "Unmute" : "Mute"}</Btn>}
                {live && <Btn small kind="danger" onClick={phone.hangup}><PhoneOff className="h-4 w-4" />Hang up</Btn>}
                <Btn small onClick={onBack}>Back to call</Btn>
            </div>
        </div>
    );
};

/** An incoming call ringing for this agent, anywhere in /cc (ticket C3). */
export const IncomingBanner = ({ phone }: { phone: Phone }) => {
    const c = phone.incoming;
    const now = useTicker(!!c);
    const browser = (phone.me?.device?.mode ?? "BROWSER") === "BROWSER";
    useEffect(() => {
        if (!c || !browser) return;
        return startRinging();
    }, [c?.id, browser]); // eslint-disable-line react-hooks/exhaustive-deps
    if (!c) return null;
    const left = c.offerExpiresAt ? Math.max(0, Math.ceil((c.offerExpiresAt - now) / 1000)) : null;
    return (
        <div role="alertdialog" aria-label="Incoming call" className="flex flex-wrap items-center gap-3 rounded-xl border-2 border-[#ea690c] bg-orange-50 px-4 py-3 shadow-lg">
            <span className="rounded-full bg-[#ea690c] p-2 text-white"><PhoneIncoming className="h-5 w-5 animate-pulse" /></span>
            <div className="min-w-0 flex-1">
                <p className="font-semibold text-neutral-900">{c.customerName ?? "Unknown caller"} <span className="font-normal text-[#4b5563]">· {c.customerPhone}</span></p>
                <p className="text-xs text-[#4b5563]">
                    {[c.parcelId && `Parcel ${c.parcelId}`, c.ticketRef && `Complaint ${c.ticketRef}`, c.reason, c.lineLabel ? `${c.officeName ?? "Station"}: ${c.lineLabel}` : c.officeName].filter(Boolean).join(" · ") || "Incoming call"}
                    {left != null && <> · <span className="tabular-nums">{left}s</span> to answer</>}
                </p>
            </div>
            {browser ? (
                <div className="flex gap-2">
                    <Btn kind="outline" onClick={phone.decline}>Decline</Btn>
                    <Btn onClick={phone.accept} className="!bg-emerald-600 hover:!bg-emerald-700"><Phone className="h-4 w-4" />Answer</Btn>
                </div>
            ) : (
                <div className="flex items-center gap-2">
                    <span className="text-sm text-[#4b5563]">Answer on your phone</span>
                    <Btn kind="outline" onClick={phone.decline}>Decline</Btn>
                </div>
            )}
        </div>
    );
};

/** Asks once for notifications, so the ring is seen when the tab is in the background. */
export const NotifyPrompt = () => {
    const [state, setState] = useState(() => (typeof Notification === "undefined" ? "unsupported" : localStorage.getItem("cc-notify-asked") ? "asked" : Notification.permission));
    if (state !== "default") return null;
    const done = (s: string) => { localStorage.setItem("cc-notify-asked", "1"); setState(s); };
    return (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-sky-200 bg-sky-50 px-3 py-2 text-sm text-sky-900">
            <BellRing className="h-4 w-4 shrink-0" />
            <span className="min-w-0 flex-1">Allow notifications so you see incoming calls when this tab is in the background.</span>
            <Btn small kind="outline" onClick={() => done("asked")}>Not now</Btn>
            <Btn small onClick={async () => done(await Notification.requestPermission())}>Allow</Btn>
        </div>
    );
};

/** Plays a recording or voicemail fetched with the Bearer token (never a token in the URL). */
export const AudioPlayer = ({ callId, kind = "recording", label }: { callId: string; kind?: "recording" | "voicemail"; label?: string }) => {
    const [url, setUrl] = useState<string | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [busy, setBusy] = useState(false);
    useEffect(() => () => { if (url) URL.revokeObjectURL(url); }, [url]);
    const load = async () => {
        setBusy(true);
        const r = await contactService.recording(callId, kind);
        setBusy(false);
        if (r.success) setUrl(URL.createObjectURL(r.data)); else setError(r.message);
    };
    if (url) return <audio controls autoPlay src={url} className="h-9 w-full max-w-sm" aria-label={label ?? (kind === "voicemail" ? "Voicemail" : "Call recording")} />;
    return (
        <div className="flex flex-wrap items-center gap-2">
            <Btn small kind="outline" disabled={busy} onClick={load}>{kind === "voicemail" ? <Voicemail className="h-4 w-4" /> : <Play className="h-4 w-4" />}{label ?? (kind === "voicemail" ? "Play voicemail" : "Play the recording")}</Btn>
            {error && <span className="text-xs text-red-600">{error}</span>}
        </div>
    );
};

/** Sample mode only: ring the agent, or pretend the provider is down. */
export const SampleCallControls = () => {
    const [demo, setDemo] = useState<typeof import("../../mocks/telephonyMock")["sampleDemo"] | null>(null);
    const [phone, setPhone] = useState("0244123450");
    const [afterHours, setAfterHours] = useState(false);
    const [down, setDown] = useState(false);
    useEffect(() => {
        if (!SAMPLE) return;
        import("../../mocks/telephonyMock").then((m) => { setDemo(m.sampleDemo); setDown(m.sampleDemo.providerDown); });
    }, []);
    const hint = useMemo(() => "Numbers ending 7: no answer · 8: busy · 9: switched off · 6: answers, then hangs up · others: answer", []);
    if (!SAMPLE || !demo) return null;
    return (
        <details className="rounded-xl border border-dashed border-[#d1d1d1] bg-white px-3 py-2 text-sm">
            <summary className="cursor-pointer select-none font-medium text-[#6b7280]">Sample phone provider (sample data only)</summary>
            <div className="mt-2 space-y-2">
                <div className="flex flex-wrap items-end gap-2">
                    <label className="text-xs text-[#6b7280]">Caller's number
                        <input aria-label="Sample caller's number" value={phone} onChange={(e) => setPhone(e.target.value)} className="mt-1 block h-9 w-40 rounded-lg border border-[#d1d1d1] px-2 text-sm" />
                    </label>
                    <label className="flex items-center gap-1.5 pb-2 text-xs"><input type="checkbox" checked={afterHours} onChange={(e) => setAfterHours(e.target.checked)} className="accent-[#ea690c]" />After hours</label>
                    <Btn small onClick={() => demo.ringMe({ phone, afterHours, reason: "Parcel" })}><PhoneIncoming className="h-4 w-4" />Ring me with an incoming call</Btn>
                </div>
                <label className="flex items-center gap-1.5 text-xs"><input type="checkbox" checked={down} onChange={(e) => { demo.providerDown = e.target.checked; setDown(e.target.checked); }} className="accent-[#ea690c]" />The phone provider is down</label>
                <p className="text-[11px] text-[#9ca3af]">{hint}</p>
            </div>
        </details>
    );
};
