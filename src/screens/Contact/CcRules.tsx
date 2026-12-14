/** Contact centre rules: calling hours, retries, claims, reminders, complaint deadlines, satisfaction and QA. HQ edits; managers see them. */
import { useEffect, useState } from "react";
import { useToast } from "../../components/ui/toast";
import contactService from "../../services/contactService";
import { TICKET_PRIORITY_LABEL, settingsProblems, type CcSettings, type TicketPriority } from "../../utils/ccRules";
import { Btn, Card, Check, Field, Input, TextArea, useSubmit } from "../Fleet/fleetUi";
import { useCc } from "./CcHub";
import { telephonyOf } from "../../utils/ccCalls";
import { CcPhoneLines } from "./CcPhoneLines";

export const CcRules = () => {
    const { settings, reloadSettings, isAdmin, stations } = useCc();
    const { showToast } = useToast();
    const { busy, run } = useSubmit();
    const [s, setS] = useState<CcSettings>(settings);
    const [retries, setRetries] = useState(settings.retryMinutes.join(", "));
    useEffect(() => { setS(settings); setRetries(settings.retryMinutes.join(", ")); }, [settings]);
    const set = (p: Partial<CcSettings>) => setS((x) => ({ ...x, ...p }));
    const e = settingsProblems(s);
    const dirty = JSON.stringify(s) !== JSON.stringify(settings);
    const ro = !isAdmin;
    const num = (v: string) => Number(v);

    return (
        <div className="space-y-4">
            {ro && <p className="rounded-lg bg-gray-50 px-4 py-2 text-sm text-[#6b7280]">These are set by HQ.</p>}
            <div className="grid gap-4 lg:grid-cols-2">
                <Card title="Calling">
                    <div className="space-y-3 px-4 py-3">
                        <div className="grid grid-cols-2 gap-3">
                            <Field label="Calls from" error={e.callingHours}><Input disabled={ro} type="time" value={s.callingHours.start} onChange={(x) => set({ callingHours: { ...s.callingHours, start: x.target.value } })} /></Field>
                            <Field label="Until"><Input disabled={ro} type="time" value={s.callingHours.end} onChange={(x) => set({ callingHours: { ...s.callingHours, end: x.target.value } })} /></Field>
                        </div>
                        <Field label="Retry after a missed call (minutes, in order)" error={e.retryMinutes} hint="e.g. 30, 120, 1080 = three more tries: after 30 minutes, 2 hours and the next morning.">
                            <Input disabled={ro} value={retries} onChange={(x) => { setRetries(x.target.value); set({ retryMinutes: x.target.value.split(/[,\s]+/).filter(Boolean).map(Number) }); }} />
                        </Field>
                        {ro ? <p className="text-sm">{s.smsOnFirstMiss ? "An SMS is sent after the first missed call." : "No SMS after a missed call."}</p> : <Check checked={s.smsOnFirstMiss} onChange={(v) => set({ smsOnFirstMiss: v })}>Send an SMS after the first missed call</Check>}
                        <div className="grid grid-cols-2 gap-3">
                            <Field label="Agent keeps a call for (minutes)" hint="Then others can take it."><Input disabled={ro} type="number" min={5} max={120} value={s.claimMinutes} onChange={(x) => set({ claimMinutes: num(x.target.value) })} /></Field>
                            <Field label="Uncollected reminder after (days)"><Input disabled={ro} type="number" min={1} max={30} value={s.storageReminderDays} onChange={(x) => set({ storageReminderDays: num(x.target.value) })} /></Field>
                            <Field label="After-delivery calls (% of deliveries)" error={e.followUpSharePct} hint="Cash-on-delivery parcels always get one."><Input disabled={ro} type="number" min={0} max={100} value={s.followUpSharePct} onChange={(x) => set({ followUpSharePct: num(x.target.value) })} /></Field>
                            <Field label="QA reviews per agent each week"><Input disabled={ro} type="number" min={0} max={20} value={s.qaPerAgentWeekly} onChange={(x) => set({ qaPerAgentWeekly: num(x.target.value) })} /></Field>
                        </div>
                        <Field label="Recording notice" hint="Read at the start of recorded calls once a phone provider records them. Get legal advice under the Data Protection Act, 2012 (Act 843)."><TextArea disabled={ro} rows={2} value={s.recordingNotice} onChange={(x) => set({ recordingNotice: x.target.value })} /></Field>
                    </div>
                </Card>
                {s.telephonyEnabled != null && <PhoneRules s={s} set={set} ro={ro} e={e} />}
                <Card title="Complaint deadlines">
                    <table className="min-w-full text-sm">
                        <thead><tr className="border-b bg-gray-50 text-left text-xs uppercase text-[#6b7280]"><th className="px-4 py-2">Priority</th><th className="px-4 py-2">First response (minutes)</th><th className="px-4 py-2">Resolve within (hours)</th></tr></thead>
                        <tbody className="divide-y">
                            {(Object.keys(TICKET_PRIORITY_LABEL) as TicketPriority[]).map((p) => (
                                <tr key={p}>
                                    <td className="px-4 py-1.5 font-medium">{TICKET_PRIORITY_LABEL[p]}</td>
                                    <td className="px-4 py-1.5"><Input disabled={ro} type="number" min={1} value={s.sla[p].firstResponseMinutes} onChange={(x) => set({ sla: { ...s.sla, [p]: { ...s.sla[p], firstResponseMinutes: num(x.target.value) } } })} className="!mt-0 w-24" aria-label={`${p} first response`} /></td>
                                    <td className="px-4 py-1.5"><Input disabled={ro} type="number" min={1} value={s.sla[p].resolveHours} onChange={(x) => set({ sla: { ...s.sla, [p]: { ...s.sla[p], resolveHours: num(x.target.value) } } })} className="!mt-0 w-24" aria-label={`${p} resolve`} /></td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                    {e.sla && <p className="px-4 py-2 text-xs text-red-600">{e.sla}</p>}
                    <div className="px-4 py-3">{ro ? <p className="text-sm">{s.csatEnabled ? "Customers get a 1–5 satisfaction SMS when a complaint is resolved." : "No satisfaction SMS."}</p> : <Check checked={s.csatEnabled} onChange={(v) => set({ csatEnabled: v })}>Send a 1–5 satisfaction SMS when a complaint is resolved</Check>}</div>
                </Card>
            </div>
            {isAdmin && s.telephonyEnabled != null && <CcPhoneLines stations={stations} />}
            {!ro && (
                <div className="sticky bottom-0 flex flex-wrap items-center justify-end gap-3 border-t bg-white/95 px-4 py-3">
                    {Object.values(e)[0] && <span className="text-xs text-red-600">{Object.values(e)[0]}</span>}
                    <Btn kind="outline" onClick={() => { setS(settings); setRetries(settings.retryMinutes.join(", ")); }} disabled={!dirty || busy}>Undo</Btn>
                    <Btn onClick={async () => { if (await run(() => contactService.saveSettings(s), showToast, "Rules saved")) reloadSettings(); }} disabled={!dirty || busy || Object.keys(e).length > 0}>Save rules</Btn>
                </div>
            )}
        </div>
    );
};

/** Calls through the phone provider (telephony spec 8.2). Recording stays off until the client has legal advice. */
const PhoneRules = ({ s, set, ro, e }: { s: CcSettings; set: (p: Partial<CcSettings>) => void; ro: boolean; e: Record<string, string> }) => {
    const t = telephonyOf(s);
    const n = (v: string) => (v === "" ? null : Number(v));
    const sec = (k: "ringTimeoutSeconds" | "offerSeconds" | "maxWaitSeconds" | "wrapUpSeconds", label: string, hint?: string) => (
        <Field label={label} hint={hint} error={e[k]}><Input disabled={ro} type="number" min={0} value={t[k]} onChange={(x) => set({ [k]: n(x.target.value) ?? undefined })} /></Field>
    );
    return (
        <Card title="Phone system">
            <div className="space-y-3 px-4 py-3">
                {ro ? <p className="text-sm">{t.telephonyEnabled ? "Calls go through the phone system." : "Agents call from their own phones."}</p>
                    : <Check checked={t.telephonyEnabled} onChange={(v) => set({ telephonyEnabled: v })}>Calls go through the phone system (agents press Call in the app)</Check>}
                <div className="grid grid-cols-2 gap-3">
                    {sec("ringTimeoutSeconds", "Ring a customer for (seconds)")}
                    {sec("offerSeconds", "Ring an agent for (seconds)", "Then the next agent is tried.")}
                    {sec("maxWaitSeconds", "Longest wait in the queue (seconds)", "Then a callback is queued.")}
                    {sec("wrapUpSeconds", "Remind to save the outcome after (seconds)")}
                </div>
                {ro ? <p className="text-sm">{t.inboundAnyStation ? "Incoming calls can go to agents at any station." : "Incoming calls go to the station's own agents."}</p>
                    : <Check checked={t.inboundAnyStation} onChange={(v) => set({ inboundAnyStation: v })}>Incoming calls can go to agents at any station</Check>}
                {ro ? <p className="text-sm">{t.allowInternational ? "Numbers outside Ghana can be called." : "Only Ghana numbers can be called."}</p>
                    : <Check checked={t.allowInternational} onChange={(v) => set({ allowInternational: v })}>Allow calls to numbers outside Ghana</Check>}
                <Field label="Daily call budget (GHS)" hint="New calls stop when it's reached, and admins are told. Empty: no cap." error={e.dailySpendCap}>
                    <Input disabled={ro} type="number" min={0} value={t.dailySpendCap ?? ""} onChange={(x) => set({ dailySpendCap: n(x.target.value) })} />
                </Field>
                <div className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
                    {ro ? <p>{t.recordingEnabled ? `Calls are recorded and kept ${t.recordingRetentionDays} days.` : "Calls aren't recorded."}</p>
                        : <Check checked={t.recordingEnabled} onChange={(v) => set({ recordingEnabled: v })}>Record calls</Check>}
                    <p className="mt-1 text-xs">Only switch this on after Ghanaian legal advice under the Data Protection Act, 2012 (Act 843). Note the date and the adviser in the recording notice above.</p>
                    {t.recordingEnabled && <Field label="Keep recordings for (days)" error={e.recordingRetentionDays} className="mt-2"><Input disabled={ro} type="number" min={7} max={365} value={t.recordingRetentionDays} onChange={(x) => set({ recordingRetentionDays: n(x.target.value) ?? undefined })} /></Field>}
                </div>
            </div>
        </Card>
    );
};
