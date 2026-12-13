/**
 * Station phone numbers (telephony spec 8.2). A station can have several: customers can ring any of them, and
 * outgoing calls show the station's main number, or the number the customer rang when calling them back. HQ only.
 */
import { useMemo, useState } from "react";
import { Pencil, Plus, Star } from "lucide-react";
import { useToast } from "../../components/ui/toast";
import contactService from "../../services/contactService";
import { lineProblems, type PhoneLine } from "../../utils/ccCalls";
import { Btn, Card, Check, Empty, ErrorNote, Field, Input, Loading, Modal, Pill, Select, useLoad, useSubmit } from "../Fleet/fleetUi";

type Draft = Omit<PhoneLine, "id"> & { id?: string };

export const CcPhoneLines = ({ stations }: { stations: { id: string; name: string }[] }) => {
    const lines = useLoad(() => contactService.phoneLines(), []);
    const [edit, setEdit] = useState<Draft | null>(null);
    const nameOf = (id: string) => stations.find((s) => s.id === id)?.name ?? lines.data?.find((l) => l.officeId === id)?.officeName ?? id;
    const byStation = useMemo(() => {
        const m = new Map<string, PhoneLine[]>();
        (lines.data ?? []).forEach((l) => m.set(l.officeId, [...(m.get(l.officeId) ?? []), l]));
        m.forEach((ls) => ls.sort((a, b) => Number(b.isDefault) - Number(a.isDefault) || a.label.localeCompare(b.label)));
        return [...m.entries()].sort((a, b) => nameOf(a[0]).localeCompare(nameOf(b[0])));
    }, [lines.data, stations]); // eslint-disable-line react-hooks/exhaustive-deps

    const add = () => setEdit({ officeId: "", number: "", label: "", inboundEnabled: true, outboundEnabled: true, isDefault: false });

    return (
        <Card title="Station phone numbers" actions={lines.data && <Btn small onClick={add}><Plus className="h-4 w-4" />Add a number</Btn>}>
            <p className="px-4 pt-3 text-xs text-[#6b7280]">
                Customers can ring any of a station's numbers. Outgoing calls show the station's main number, except callbacks, which go out on the number the customer rang.
            </p>
            {lines.loading && !lines.data ? <Loading /> : lines.error ? <ErrorNote message={lines.error} onRetry={lines.reload} /> : !byStation.length ? (
                <Empty>No station numbers yet. Add the numbers bought from the phone provider.</Empty>
            ) : (
                <div className="divide-y">
                    {byStation.map(([officeId, ls]) => (
                        <section key={officeId} className="px-4 py-3" aria-label={`${nameOf(officeId)} numbers`}>
                            <h4 className="text-sm font-semibold text-neutral-900">{nameOf(officeId)}</h4>
                            {!ls.some((l) => l.isDefault) && <p className="mt-1 text-xs text-amber-700">No main number: this station can't make calls through the system.</p>}
                            <ul className="mt-2 space-y-2">
                                {ls.map((l) => (
                                    <li key={l.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-[#eef0f2] px-3 py-2 text-sm">
                                        <span className="font-mono tabular-nums">{l.number}</span>
                                        <span className="text-[#4b5563]">{l.label}</span>
                                        {l.isDefault && <Pill tone="orange"><Star className="mr-1 inline h-3 w-3" />Main</Pill>}
                                        {!l.inboundEnabled && <Pill>No incoming</Pill>}
                                        {!l.outboundEnabled && <Pill>No outgoing</Pill>}
                                        <Btn small kind="ghost" className="ml-auto" onClick={() => setEdit(l)}><Pencil className="h-4 w-4" />Edit<span className="sr-only"> {l.number}</span></Btn>
                                    </li>
                                ))}
                            </ul>
                        </section>
                    ))}
                </div>
            )}
            {edit && <LineDialog draft={edit} all={lines.data ?? []} stations={stations} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); lines.reload(); }} />}
        </Card>
    );
};

const LineDialog = ({ draft, all, stations, onClose, onSaved }: { draft: Draft; all: PhoneLine[]; stations: { id: string; name: string }[]; onClose: () => void; onSaved: () => void }) => {
    const { showToast } = useToast();
    const { busy, errors, run } = useSubmit();
    const [l, setL] = useState<Draft>(draft);
    const [shown, setShown] = useState(false);
    const [removing, setRemoving] = useState(false);
    const set = (p: Partial<Draft>) => setL((x) => ({ ...x, ...p }));
    const problems = lineProblems({ ...l, id: l.id ?? "" }, all);
    const e = { ...(shown ? problems : {}), ...errors } as Record<string, string | undefined>;
    const isNew = !l.id;

    const save = async () => {
        setShown(true);
        if (Object.keys(problems).length) return;
        const body = { ...l, number: l.number.trim(), label: l.label.trim() };
        const ok = isNew ? await run(() => contactService.addPhoneLine(body), showToast, "Number added")
            : await run(() => contactService.savePhoneLine(body as PhoneLine), showToast, "Number saved");
        if (ok) onSaved();
    };
    const remove = async () => {
        if (!l.id) return;
        if (await run(() => contactService.removePhoneLine(l.id!), showToast, "Number removed")) onSaved();
    };

    return (
        <Modal title={isNew ? "Add a station number" : `Edit ${draft.number}`} subtitle="Use a number bought from the phone provider." onClose={onClose}
            footer={<>
                {!isNew && (removing
                    ? <Btn kind="danger" disabled={busy} onClick={remove} className="mr-auto">Yes, remove it</Btn>
                    : <Btn kind="ghost" disabled={busy} onClick={() => setRemoving(true)} className="mr-auto">Remove</Btn>)}
                <Btn kind="outline" onClick={onClose} disabled={busy}>Cancel</Btn>
                <Btn onClick={save} disabled={busy}>{isNew ? "Add number" : "Save"}</Btn>
            </>}>
            <div className="space-y-3">
                {removing && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">Customers ringing this number will no longer reach the contact centre. Remove it at the provider too.</p>}
                <Field label="Station" error={e.officeId}>
                    <Select value={l.officeId} onChange={(x) => set({ officeId: x.target.value })}>
                        <option value="">Choose…</option>
                        {stations.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                    </Select>
                </Field>
                <div className="grid gap-3 sm:grid-cols-2">
                    <Field label="Number" error={e.number}><Input inputMode="tel" autoComplete="off" value={l.number} onChange={(x) => set({ number: x.target.value })} placeholder="030 2xx xxxx" /></Field>
                    <Field label="Name" error={e.label} hint="Agents see it on incoming calls."><Input value={l.label} maxLength={40} onChange={(x) => set({ label: x.target.value })} placeholder="e.g. Customer service" /></Field>
                </div>
                <Check checked={l.inboundEnabled} onChange={(v) => set({ inboundEnabled: v })}>Customers can ring this number</Check>
                <Check checked={l.outboundEnabled} onChange={(v) => set({ outboundEnabled: v, ...(v ? {} : { isDefault: false }) })}>Can show as the caller ID on outgoing calls</Check>
                <Check checked={l.isDefault} onChange={(v) => set({ isDefault: v, ...(v ? { outboundEnabled: true } : {}) })}>Main number for this station's outgoing calls</Check>
                {e.isDefault && <p className="text-xs text-red-600">{e.isDefault}</p>}
                {draft.isDefault && !l.isDefault && <p className="text-xs text-amber-700">Another of the station's numbers becomes the main number.</p>}
            </div>
        </Modal>
    );
};
