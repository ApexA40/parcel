/**
 * The agent's workspace: status, next call, inbound call, customer search and the work queue.
 */
import { useEffect, useRef, useState } from "react";
import { Hourglass, Keyboard, PhoneCall, PhoneIncoming, Search, Trash2 } from "lucide-react";
import { useToast } from "../../components/ui/toast";
import contactService, { type AttemptResult, type QueueItem } from "../../services/contactService";
import { TASK_KIND_LABEL, normPhone, type TaskKind } from "../../utils/ccRules";
import { Btn, Card, Empty, ErrorNote, Field, Input, Loading, Modal, Pill, TextArea, dayTime, money, useLoad, useSubmit } from "../Fleet/fleetUi";
import { useCc } from "./CcHub";
import { CallPanel, OutcomeDone, callKey, type CallContext } from "./CcCall";
import { isLive } from "../../utils/ccCalls";
import { KIND_TONE, KindPill } from "./ccUi";
import { clearDrafts, readDraft } from "./ccDraft";
import { CC_SHORTCUTS, useShortcuts } from "./ccKeys";


export const CcWorkspace = () => {
    const { officeId, me, reloadAgents, isSupervisor, call: active, setCall: setActive, drafts, phone } = useCc();
    const { showToast } = useToast();
    const { busy, run } = useSubmit();
    const [kind, setKind] = useState<TaskKind | "">("");
    const queue = useLoad(() => contactService.queue({ officeId, kind: kind || undefined }), [officeId, kind]);
    const [done, setDone] = useState<AttemptResult | null>(null);
    const [inbound, setInbound] = useState(false);
    const [cancel, setCancel] = useState<QueueItem | null>(null);
    const [help, setHelp] = useState(false);
    const searchRef = useRef<HTMLInputElement>(null);

    // Refresh the queue every 30 s while idle.
    useEffect(() => {
        if (active) return;
        const t = setInterval(() => queue.reload(), 30_000);
        return () => clearInterval(t);
    }, [active, queue.reload]);

    const open = (i: QueueItem) => setActive({ kind: i.kind, phone: i.phone, customerName: i.customerName, parcelId: i.parcelId, task: i });
    const next = async () => {
        setDone(null);
        const r = await run(() => contactService.next({ officeId, kind: kind || undefined }), showToast);
        if (r === null) return;
        if (!r) { showToast("Nothing to call right now. Waiting items come back at their retry time.", "info"); return; }
        open(r);
        reloadAgents();
    };
    const take = async (i: QueueItem) => {
        setDone(null);
        const r = await run(() => contactService.claim(i.id), showToast);
        if (r) { open({ ...i, ...r }); reloadAgents(); }
    };
    const close = async () => {
        const pc = phone.call;
        if (pc && active && (pc.id === active.callId || (pc.taskId && pc.taskId === (active.task?.id ?? active.taskId)))) {
            showToast(isLive(pc) ? "Hang up first, then save the outcome." : "Save the outcome of this call first.", "warning");
            return;
        }
        if (active && !done) {
            const key = `${drafts}${callKey(active)}:`;
            const form = readDraft<string>(`${key}notes`) || readDraft(`${key}code`);
            const dialled = active.kind !== "INBOUND" && readDraft(`${key}startedAt`);
            if ((form || dialled) && !window.confirm("Close without saving the outcome? What you typed will be lost.")) return;
            clearDrafts(key);
        }
        if (active?.task && !done) await contactService.release(active.task.id);
        setActive(null);
        setDone(null);
        queue.reload();
        reloadAgents();
    };
    const finished = (r: AttemptResult) => { if (active) clearDrafts(`${drafts}${callKey(active)}:`); phone.refresh(); setDone(r); setActive(null); queue.reload(); reloadAgents(); window.scrollTo({ top: 0, behavior: "smooth" }); };

    useShortcuts((e, plain) => {
        if (!plain) return false;
        const k = e.key.toLowerCase();
        if (k === "/") { searchRef.current?.focus(); return true; }
        if (k === "n" && !active && !busy && !phone.call) { next(); return true; }
        if (k === "i" && !active) { setInbound(true); return true; }
        return false;
    });

    const items = queue.data?.items ?? [];
    const workable = items.filter((i) => i.workable);
    const waiting = items.filter((i) => !i.workable);

    return (
        <div className="grid gap-4 lg:grid-cols-3 [&>*]:min-w-0">
            <div className="space-y-4 lg:col-span-1">
                <Card>
                    <div className="space-y-3 p-4">
                        {me && <p className="text-xs text-[#6b7280]">Today: {me.today.calls} calls · {me.today.reached} reached · {me.today.handled} finished</p>}
                        <div className="grid grid-cols-2 gap-2">
                            <Btn onClick={next} disabled={busy || !!active || !!phone.call}><PhoneCall className="h-4 w-4" />Next call</Btn>
                            <Btn kind="outline" onClick={() => setInbound(true)} disabled={!!active}><PhoneIncoming className="h-4 w-4" />Inbound</Btn>
                        </div>
                        <Lookup inputRef={searchRef} disabled={!!active} onOpen={(c) => { setDone(null); setActive(c); }} />
                        <button onClick={() => setHelp(true)} className="hidden items-center gap-1.5 text-xs text-[#6b7280] hover:text-neutral-900 sm:inline-flex"><Keyboard className="h-4 w-4" />Keyboard shortcuts</button>
                    </div>
                </Card>

                <Card title={<>Queue <span className="font-normal text-[#6b7280]">· {workable.length} ready{waiting.length ? `, ${waiting.length} waiting` : ""}</span></>}>
                    <div className="flex gap-1 overflow-x-auto border-b px-3 py-2">
                        <button onClick={() => setKind("")} aria-pressed={kind === ""} className={`whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-medium ${kind === "" ? "bg-neutral-900 text-white" : "bg-gray-100 text-neutral-700"}`}>All</button>
                        {(Object.keys(TASK_KIND_LABEL) as TaskKind[]).filter((k) => queue.data?.counts[k] || kind === k).map((k) => (
                            <button key={k} onClick={() => setKind(k)} aria-pressed={kind === k} className={`whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-medium ${kind === k ? "bg-neutral-900 text-white" : "bg-gray-100 text-neutral-700"}`}>
                                {TASK_KIND_LABEL[k]} {queue.data?.counts[k] ?? 0}
                            </button>
                        ))}
                    </div>
                    {queue.loading && !queue.data ? <Loading /> : queue.error ? <ErrorNote message={queue.error} onRetry={queue.reload} /> : !items.length ? <Empty>The queue is empty.</Empty> : (
                        <ul className="max-h-[60vh] divide-y divide-[#f1f2f4] overflow-y-auto">
                            {[...workable, ...waiting].map((i) => (
                                <li key={i.id} data-task-id={i.id} className={`px-3 py-2.5 ${active?.task?.id === i.id ? "bg-orange-50" : ""}`}>
                                    <div className="flex items-start gap-2">
                                        <div className="min-w-0 flex-1">
                                            <div className="flex flex-wrap items-center gap-1.5">
                                                <span className="truncate text-sm font-medium text-neutral-900">{i.customerName}</span>
                                                <Pill tone={KIND_TONE[i.kind]}>{TASK_KIND_LABEL[i.kind]}</Pill>
                                                {i.codAmount ? <Pill tone="orange">{money(i.codAmount)}</Pill> : null}
                                                {i.hasVoicemail ? <Pill tone="blue">Voicemail</Pill> : null}
                                            </div>
                                            <p className="truncate text-xs text-[#6b7280]">{i.reason}</p>
                                            <p className="text-[11px] text-[#9ca3af]">{i.parcelId ?? "—"} · {i.officeName}{i.attempts ? ` · ${i.attempts} tr${i.attempts > 1 ? "ies" : "y"}` : ""}{i.kind === "CALLBACK" ? ` · due ${dayTime(i.dueAt)}` : ""}</p>
                                        </div>
                                        <div className="flex shrink-0 flex-col items-end gap-1">
                                            {i.workable ? (
                                                <Btn small kind={i.claimedById ? "primary" : "outline"} disabled={busy || !!active} onClick={() => take(i)}>{i.claimedById ? "Resume" : "Call"}</Btn>
                                            ) : <span className="inline-flex items-center gap-1 text-[11px] text-[#6b7280]"><Hourglass className="h-3 w-3" />{i.waitReason}</span>}
                                            {isSupervisor && <button onClick={() => setCancel(i)} className="text-gray-400 hover:text-red-600" aria-label="Remove from queue" title="Remove from queue"><Trash2 className="h-3.5 w-3.5" /></button>}
                                        </div>
                                    </div>
                                    <p className="mt-1 text-[11px] text-[#9ca3af]" title={i.priority.reasons.join(" · ")}>Priority {i.priority.score}{i.priority.reasons.length ? `: ${i.priority.reasons.slice(0, 2).join(", ")}` : ""}</p>
                                </li>
                            ))}
                        </ul>
                    )}
                </Card>
            </div>

            <div className="lg:col-span-2">
                {active ? <CallPanel key={callKey(active)} ctx={active} onFinished={finished} onClose={close} />
                    : done ? <OutcomeDone r={done} onNext={next} onClose={() => setDone(null)} />
                        : (
                            <Card>
                                <div className="flex flex-col items-center gap-3 px-6 py-16 text-center">
                                    <span className="rounded-full bg-orange-50 p-4"><PhoneCall className="h-8 w-8 text-[#ea690c]" /></span>
                                    <h2 className="text-lg font-semibold">Ready when you are</h2>
                                    <p className="max-w-md text-sm text-[#6b7280]">“Next call” gives you the most urgent customer: failed deliveries and complaints first, then callbacks, missing locations, confirmations, uncollected parcels and after-delivery checks. {phone.enabled ? "Press Call to ring them through the system; the outcome form opens when the call ends." : "You call from your own phone; save the outcome here."}</p>
                                    <Btn onClick={next} disabled={busy}><PhoneCall className="h-4 w-4" />Next call</Btn>
                                </div>
                            </Card>
                        )}
            </div>

            {inbound && <InboundModal onClose={() => setInbound(false)} onOpen={(c) => { setInbound(false); setDone(null); setActive(c); }} />}
            {help && (
                <Modal title="Keyboard shortcuts" subtitle="Single keys don't fire while you're typing in a field." onClose={() => setHelp(false)}>
                    <dl className="space-y-2 text-sm">
                        {CC_SHORTCUTS.map(([k, what]) => (
                            <div key={k} className="flex items-center gap-3"><dt className="w-28 shrink-0"><kbd className="rounded border border-[#d1d1d1] bg-gray-50 px-1.5 py-0.5 font-mono text-xs">{k}</kbd></dt><dd>{what}</dd></div>
                        ))}
                    </dl>
                </Modal>
            )}
            {cancel && <CancelModal item={cancel} onClose={() => setCancel(null)} onDone={() => { setCancel(null); queue.reload(); }} />}
        </div>
    );
};

const Lookup = ({ onOpen, disabled, inputRef }: { onOpen: (c: CallContext) => void; disabled: boolean; inputRef: React.Ref<HTMLInputElement> }) => {
    const [q, setQ] = useState("");
    const [hits, setHits] = useState<{ phone: string; name: string | null; parcelIds: string[] }[] | null>(null);
    useEffect(() => {
        if (q.trim().length < 3) { setHits(null); return; }
        const t = setTimeout(async () => { const r = await contactService.lookup(q.trim()); setHits(r.success ? r.data : []); }, 300);
        return () => clearTimeout(t);
    }, [q]);
    return (
        <div>
            <label className="relative block">
                <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
                <input ref={inputRef} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a customer: phone, name or parcel ID" aria-label="Find a customer"
                    className="h-10 w-full rounded-lg border border-[#d1d1d1] pl-9 pr-3 text-sm focus:border-[#ea690c] focus:outline-none" />
            </label>
            {hits && (
                <ul className="mt-1 max-h-60 divide-y overflow-y-auto rounded-lg border bg-white text-sm">
                    {!hits.length && <li className="px-3 py-2 text-[#6b7280]">No match.</li>}
                    {hits.map((h) => (
                        <li key={h.phone}>
                            <button disabled={disabled} onClick={() => { onOpen({ kind: "INBOUND", phone: h.phone, customerName: h.name ?? "", parcelId: h.parcelIds[0] }); setQ(""); }}
                                className="w-full px-3 py-2 text-left hover:bg-gray-50 disabled:opacity-50">
                                <span className="font-medium">{h.name ?? "Unknown"}</span> <span className="text-[#6b7280]">{h.phone}</span>
                                <span className="block text-xs text-[#9ca3af]">{h.parcelIds.slice(0, 3).join(", ")}{h.parcelIds.length > 3 ? ` +${h.parcelIds.length - 3}` : ""}</span>
                            </button>
                        </li>
                    ))}
                </ul>
            )}
        </div>
    );
};

const InboundModal = ({ onClose, onOpen }: { onClose: () => void; onOpen: (c: CallContext) => void }) => {
    const [phone, setPhone] = useState("");
    const [name, setName] = useState("");
    const [err, setErr] = useState("");
    const go = async () => {
        const p = normPhone(phone);
        if (!/^0\d{9}$/.test(p)) { setErr("Enter a 10-digit number starting with 0"); return; }
        const r = await contactService.lookup(p);
        const hit = r.success ? r.data.find((h) => h.phone === p) : undefined;
        onOpen({ kind: "INBOUND", phone: p, customerName: name.trim() || hit?.name || "", parcelId: hit?.parcelIds[0] });
    };
    return (
        <Modal title="Inbound call" subtitle="The caller's number shows their parcels and history." onClose={onClose}
            footer={<><Btn kind="outline" onClick={onClose}>Cancel</Btn><Btn onClick={go}>Open</Btn></>}>
            <div className="space-y-3">
                <Field label="Caller's number" error={err}><Input type="tel" autoFocus value={phone} onChange={(e) => { setPhone(e.target.value); setErr(""); }} placeholder="024 000 0000" /></Field>
                <Field label="Name (if new)"><Input value={name} onChange={(e) => setName(e.target.value)} /></Field>
            </div>
        </Modal>
    );
};

const CancelModal = ({ item, onClose, onDone }: { item: QueueItem; onClose: () => void; onDone: () => void }) => {
    const { showToast } = useToast();
    const { busy, errors, run } = useSubmit();
    const [reason, setReason] = useState("");
    return (
        <Modal title="Remove from the queue" subtitle={`${item.customerName} · ${TASK_KIND_LABEL[item.kind]}`} onClose={onClose}
            footer={<><Btn kind="outline" onClick={onClose}>Keep it</Btn><Btn kind="danger" disabled={busy || !reason.trim()} onClick={async () => { if (await run(() => contactService.cancelTask(item.id, reason.trim()), showToast, "Removed")) onDone(); }}>Remove</Btn></>}>
            <Field label="Why isn't it needed?" error={errors.reason}><TextArea value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Customer came to the station" /></Field>
            <div className="mt-2"><KindPill kind={item.kind} /></div>
        </Modal>
    );
};
