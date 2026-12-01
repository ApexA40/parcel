import { useEffect, useMemo, useRef, useState } from "react";
import { useStation } from "../../contexts/StationContext";
import { clearSmsDraft, loadSmsDraft, saveSmsDraft } from "../../utils/smsDraft";
import { AlertTriangle, CheckCircle2, Info, Loader2, MessageSquareText, PackagePlus, Send, Users, XCircle } from "lucide-react";
import { ImportFromParcels } from "./ImportFromParcels";
import { mergeNumbers } from "../../utils/smsAudience";
import { Button } from "../../components/ui/button";
import { useToast } from "../../components/ui/toast";
import smsService from "../../services/smsService";
import {
    SMS_MAX_CHARS, SMS_MAX_NUMBERS, SMS_PAGE_CHARS, describeResult, listSummary, parsePhoneList, smsPages, type BulkSmsResponse,
} from "../../utils/smsMath";

type Outcome =
    | { kind: "sent"; data: BulkSmsResponse }
    | { kind: "error"; message: string; status?: number; unknownOutcome?: boolean };

/**
 * Send one SMS to a list of numbers (ADMIN, MANAGER and CALLCENTER only).
 * Sends at most once per click and never retries by itself.
 */
export const SendSms = (): JSX.Element => {
    const { showToast } = useToast();
    const { currentUser } = useStation();
    const userId = (currentUser as any)?.id ?? (currentUser as any)?.userId ?? null;
    // Draft kept in this browser, per user: restored when they come back to the page.
    const [initialDraft] = useState(() => loadSmsDraft(userId));
    const [numbersText, setNumbersText] = useState(initialDraft?.numbersText ?? "");
    const [message, setMessage] = useState(initialDraft?.message ?? "");
    const [draftSavedAt, setDraftSavedAt] = useState<number | null>(initialDraft?.savedAt ?? null);
    const restoredShown = useRef(false);
    useEffect(() => {
        if (initialDraft && !restoredShown.current) {
            restoredShown.current = true;
            showToast("Your unsent SMS draft was restored", "info");
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);
    // What was last sent successfully, so a pending save doesn't bring the draft back.
    const sentDraft = useRef<string | null>(null);
    useEffect(() => {
        const t = setTimeout(() => {
            if (sentDraft.current === `${numbersText}\u0000${message}`) return;
            if (saveSmsDraft(userId, numbersText, message)) setDraftSavedAt(numbersText.trim() || message.trim() ? Date.now() : null);
        }, 400);
        return () => clearTimeout(t);
    }, [userId, numbersText, message]);
    const discardDraft = () => {
        if ((numbersText.trim() || message.trim()) && !window.confirm("Clear the numbers and the message?")) return;
        clearSmsDraft(userId);
        setNumbersText("");
        setMessage("");
        setDraftSavedAt(null);
        setOutcome(null);
        setFieldErrors({});
    };
    const [sending, setSending] = useState(false);
    const [outcome, setOutcome] = useState<Outcome | null>(null);
    const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
    // The exact message + list last sent successfully: sending it again needs a deliberate click.
    const [lastSent, setLastSent] = useState<string | null>(null);
    const inFlight = useRef(false);
    const [importing, setImporting] = useState(false);

    const numbers = useMemo(() => parsePhoneList(numbersText), [numbersText]);
    const summary = useMemo(() => listSummary(numbers), [numbers]);
    const pages = smsPages(message);
    const signature = `${message}\u0000${numbers.join(",")}`;
    const alreadySent = lastSent === signature;

    const problem =
        numbers.length === 0 ? "Add at least one phone number."
        : numbers.length > SMS_MAX_NUMBERS ? `At most ${SMS_MAX_NUMBERS} numbers per message (you have ${numbers.length}).`
        : !message.trim() ? "Write the message."
        : message.length > SMS_MAX_CHARS ? `The message is too long (${message.length} of ${SMS_MAX_CHARS} characters).`
        : null;

    const send = async (force = false) => {
        if (problem || inFlight.current || (alreadySent && !force)) return;
        const recipients = summary.unique;
        if (!window.confirm(`Send this ${pages}-page SMS to ${recipients} number${recipients === 1 ? "" : "s"}?`)) return;
        inFlight.current = true;
        setSending(true);
        setOutcome(null);
        setFieldErrors({});
        const r = await smsService.send(message, numbers);
        inFlight.current = false;
        setSending(false);
        if (r.success) {
            const d = describeResult(r.data);
            setOutcome({ kind: "sent", data: r.data });
            if (d.ok) {
                setLastSent(signature);
                // Sent: the stored draft isn't needed any more (the screen keeps showing it until they leave).
                sentDraft.current = `${numbersText}\u0000${message}`;
                clearSmsDraft(userId);
                setDraftSavedAt(null);
                showToast(d.headline, "success");
                if (d.rejectedWarning) showToast(d.rejectedWarning, "warning");
            } else {
                showToast(d.headline, "error");
            }
            return;
        }
        setFieldErrors(r.fieldErrors ?? {});
        setOutcome({ kind: "error", message: r.message, status: r.status, unknownOutcome: r.unknownOutcome });
        showToast(r.message, "error");
    };

    const result = outcome?.kind === "sent" ? describeResult(outcome.data) : null;
    const otherFieldErrors = Object.entries(fieldErrors).filter(([k]) => k !== "message" && k !== "phoneNumbers");

    return (
        <div className="mx-auto max-w-5xl space-y-5 px-4 py-6 sm:px-6 lg:px-8">
            {importing && (
                <ImportFromParcels
                    alreadyCount={summary.unique}
                    onClose={() => setImporting(false)}
                    onAdd={(incoming) => {
                        const { merged, added, skipped } = mergeNumbers(numbers, incoming);
                        // One comma-separated list (commas, spaces and new lines all work when sending).
                        setNumbersText(merged.join(", "));
                        setImporting(false);
                        showToast(`Added ${added} number${added === 1 ? "" : "s"}${skipped ? ` (${skipped} already in the list)` : ""}`, "success");
                    }}
                />
            )}
            <div className="grid gap-5 lg:grid-cols-2">
                {/* Recipients */}
                <section className="flex flex-col rounded-xl border border-[#e5e7eb] bg-white p-4 sm:p-5">
                    <div className="flex flex-wrap items-center gap-2">
                        <label htmlFor="sms-numbers" className="flex items-center gap-2 text-sm font-semibold text-neutral-800"><Users className="h-4 w-4 text-[#ea690c]" />Phone numbers</label>
                        <Button type="button" size="sm" variant="outline" disabled={sending} onClick={() => setImporting(true)} className="ml-auto h-8 border-[#ea690c] text-[#ea690c] hover:bg-orange-50"><PackagePlus className="mr-1.5 h-4 w-4" />Import from parcels</Button>
                    </div>
                    <p className="mt-1 text-xs text-[#6b7280]">Paste or type numbers separated by commas, spaces or new lines. Any Ghana format works: 0241234567, 233241234567 or +233241234567.</p>
                    <textarea
                        id="sms-numbers"
                        value={numbersText}
                        onChange={(e) => { setNumbersText(e.target.value); setFieldErrors((f) => ({ ...f, phoneNumbers: "" })); }}
                        disabled={sending}
                        rows={9}
                        placeholder="0241234567, 0201112233, +233551234567"
                        className={`mt-3 w-full flex-1 resize-y rounded-lg border px-3 py-2 font-mono text-sm outline-none focus:border-[#ea690c] focus:ring-2 focus:ring-orange-100 ${fieldErrors.phoneNumbers ? "border-red-400" : "border-[#d1d1d1]"}`}
                    />
                    <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                        <span className={`font-semibold ${numbers.length > SMS_MAX_NUMBERS ? "text-red-600" : "text-neutral-800"}`}>
                            {summary.unique} number{summary.unique === 1 ? "" : "s"}{numbers.length > SMS_MAX_NUMBERS ? ` · max ${SMS_MAX_NUMBERS}` : ""}
                        </span>
                        {summary.duplicates > 0 && <span className="text-[#6b7280]">{summary.duplicates} repeated (each gets it once)</span>}
                        {numbersText && <button type="button" onClick={() => setNumbersText("")} disabled={sending} className="ml-auto font-medium text-[#ea690c] hover:underline">Clear</button>}
                    </div>
                    {summary.suspicious.length > 0 && (
                        <p className="mt-1.5 text-xs text-amber-700">
                            {summary.suspicious.length} doesn't look like a Ghana number and will probably be skipped: <span className="font-mono">{summary.suspicious.slice(0, 5).join(", ")}{summary.suspicious.length > 5 ? "…" : ""}</span>
                        </p>
                    )}
                    {fieldErrors.phoneNumbers && <p className="mt-1.5 text-xs font-medium text-red-600">{fieldErrors.phoneNumbers}</p>}
                </section>

                {/* Message */}
                <section className="flex flex-col rounded-xl border border-[#e5e7eb] bg-white p-4 sm:p-5">
                    <label htmlFor="sms-message" className="flex items-center gap-2 text-sm font-semibold text-neutral-800"><MessageSquareText className="h-4 w-4 text-[#ea690c]" />Message</label>
                    <p className="mt-1 text-xs text-[#6b7280]">Every {SMS_PAGE_CHARS} characters is one SMS page, charged per recipient.</p>
                    <textarea
                        id="sms-message"
                        value={message}
                        onChange={(e) => { setMessage(e.target.value.slice(0, SMS_MAX_CHARS)); setFieldErrors((f) => ({ ...f, message: "" })); }}
                        disabled={sending}
                        maxLength={SMS_MAX_CHARS}
                        rows={9}
                        placeholder="e.g. Hello, your parcel has arrived at our Accra Central station. Show this SMS when you collect it."
                        className={`mt-3 w-full flex-1 resize-y rounded-lg border px-3 py-2 text-sm outline-none focus:border-[#ea690c] focus:ring-2 focus:ring-orange-100 ${fieldErrors.message ? "border-red-400" : "border-[#d1d1d1]"}`}
                    />
                    <div className="mt-2 flex items-center justify-between text-xs">
                        <span className={message.length >= SMS_MAX_CHARS ? "font-semibold text-amber-700" : "text-[#6b7280]"} aria-live="polite">
                            {message.length} / {SMS_MAX_CHARS} characters
                        </span>
                        <span className="font-semibold text-neutral-800">{pages} SMS page{pages === 1 ? "" : "s"}</span>
                    </div>
                    {fieldErrors.message && <p className="mt-1.5 text-xs font-medium text-red-600">{fieldErrors.message}</p>}
                </section>
            </div>

            {(numbersText.trim() || message.trim()) && (
                <div className="-mb-2 flex items-center justify-end gap-3 text-xs text-[#6b7280]">
                    {draftSavedAt && !alreadySent && <span>Draft saved {new Date(draftSavedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}. It stays here if you leave the page.</span>}
                    <button type="button" onClick={discardDraft} disabled={sending} className="font-medium text-[#ea690c] hover:underline">Clear all</button>
                </div>
            )}

            {/* Send */}
            <div className="flex flex-col gap-3 rounded-xl border border-[#e5e7eb] bg-white p-4 sm:flex-row sm:items-center">
                <p className="flex-1 text-sm text-[#4b5563]">
                    {problem ?? (alreadySent
                        ? "This message was just sent to these numbers. Change the message or the numbers to send something new."
                        : `${summary.unique} recipient${summary.unique === 1 ? "" : "s"} × ${pages} page${pages === 1 ? "" : "s"} = ${summary.unique * pages} SMS`)}
                </p>
                {alreadySent && !sending ? (
                    <Button variant="outline" onClick={() => send(true)} className="border-[#d1d1d1]">Send again</Button>
                ) : (
                    <Button onClick={() => send()} disabled={!!problem || sending} className="h-11 bg-[#ea690c] px-6 text-white hover:bg-[#d45d0a] disabled:opacity-50">
                        {sending ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" />Sending…</> : <><Send className="mr-2 h-4 w-4" />{summary.unique ? `Send to ${summary.unique} number${summary.unique === 1 ? "" : "s"}` : "Send SMS"}</>}
                    </Button>
                )}
            </div>

            {/* Result */}
            {outcome?.kind === "error" && (
                <div role="alert" className={`rounded-xl border p-4 text-sm ${outcome.unknownOutcome ? "border-amber-200 bg-amber-50 text-amber-900" : "border-red-200 bg-red-50 text-red-800"}`}>
                    <p className="flex items-start gap-2 font-semibold">{outcome.unknownOutcome ? <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> : <XCircle className="mt-0.5 h-4 w-4 shrink-0" />}{outcome.message}</p>
                    {otherFieldErrors.length > 0 && <ul className="mt-2 list-disc pl-6">{otherFieldErrors.map(([k, v]) => <li key={k}>{v}</li>)}</ul>}
                </div>
            )}

            {result && outcome?.kind === "sent" && (
                <div role="status" className={`space-y-3 rounded-xl border p-4 text-sm ${result.ok ? "border-green-200 bg-green-50" : "border-red-200 bg-red-50"}`}>
                    <p className={`flex items-start gap-2 font-semibold ${result.ok ? "text-green-800" : "text-red-800"}`}>
                        {result.ok ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" /> : <XCircle className="mt-0.5 h-4 w-4 shrink-0" />}{result.headline}
                    </p>
                    {result.ok && (outcome.data.creditUsed != null || outcome.data.creditLeft != null) && (
                        <p className="text-xs text-[#4b5563]">
                            {outcome.data.creditUsed != null && <>Credit used: <b>{outcome.data.creditUsed}</b></>}
                            {outcome.data.creditUsed != null && outcome.data.creditLeft != null && " · "}
                            {outcome.data.creditLeft != null && <>Credit left: <b>{outcome.data.creditLeft}</b></>}
                        </p>
                    )}
                    {result.rejectedWarning && <p className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-amber-900"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />{result.rejectedWarning}</p>}
                    {result.notSent.length > 0 && (
                        <div className="rounded-lg border border-red-200 bg-white px-3 py-2">
                            <p className="font-semibold text-red-700">Not sent ({result.notSent.length}): invalid numbers</p>
                            <p className="mt-1 break-words font-mono text-xs text-red-700">{result.notSent.join(", ")}</p>
                        </div>
                    )}
                    {result.duplicatesNote && <p className="flex items-center gap-1.5 text-xs text-[#4b5563]"><Info className="h-3.5 w-3.5" />{result.duplicatesNote}</p>}
                    {outcome.data.recipients?.length > 0 && result.ok && (
                        <details className="text-xs text-[#4b5563]">
                            <summary className="cursor-pointer font-medium">Show the {outcome.data.recipients.length} number(s) it went to</summary>
                            <p className="mt-1 break-words font-mono">{outcome.data.recipients.join(", ")}</p>
                        </details>
                    )}
                    {(outcome.data.providerStatus || outcome.data.providerCode) && (
                        <p className="text-[11px] text-[#9a9a9a]">SMS service: {[outcome.data.providerStatus, outcome.data.providerCode, result.ok ? outcome.data.providerMessage : null].filter(Boolean).join(" · ")}</p>
                    )}
                </div>
            )}
        </div>
    );
};
