/** Stock counts (FR-022): choose shelves, scan what's there, and get a discrepancy report. */
import { useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { CheckCircle2, Download, ShieldAlert } from "lucide-react";
import { useToast } from "../../components/ui/toast";
import storageService, { type CountSession } from "../../services/storageService";
import { ITEM_STATUS_LABEL, LOCATION_KIND_LABEL, isStorable, locationPath } from "../../utils/storageRules";
import { Btn, Card, Check, Empty, ErrorNote, Loading, Select, Stat, dayTime, useLoad, useSubmit } from "../Fleet/fleetUi";
import { useStorage } from "./StorageHub";
import { OpenException } from "./StorageItemPanel";
import { ScanBox, csvDownload } from "./storageUi";

export const StorageCounts = () => {
    const { facilityId, locations } = useStorage();
    const [params, setParams] = useSearchParams();
    const id = params.get("id");
    const list = useLoad(() => storageService.listCounts(facilityId), [facilityId]);
    const [picked, setPicked] = useState<string[]>([]);
    const { showToast } = useToast();
    const s = useSubmit();
    const open = (cid: string) => { const n = new URLSearchParams(params); n.set("id", cid); setParams(n); };
    if (id) return <CountView key={id} id={id} onBack={() => { const n = new URLSearchParams(params); n.delete("id"); setParams(n); list.reload(); }} />;
    const start = async () => {
        const c = await s.run(() => storageService.startCount({ facilityId, locationIds: picked }), showToast, "Count started");
        if (c) open(c.id);
    };
    const roots = locations.filter((l) => l.active && l.kind !== "SHELF" && l.kind !== "BAY");
    return (
        <div className="grid gap-4 lg:grid-cols-2">
            <Card title="Start a count">
                <div className="space-y-3 p-4">
                    <p className="text-sm text-[#6b7280]">Choose what to count. Everything inside is included. Count a little every day rather than everything at once.</p>
                    <div className="max-h-72 space-y-1 overflow-y-auto">
                        {roots.map((l) => (
                            <Check key={l.id} checked={picked.includes(l.id)} onChange={(v) => setPicked((x) => (v ? [...x, l.id] : x.filter((y) => y !== l.id)))}>
                                <span className="text-xs text-gray-500">{LOCATION_KIND_LABEL[l.kind]}</span> {locationPath(l.id, locations)} <span className="text-xs text-gray-500">({l.itemCount ?? 0} items)</span>
                            </Check>
                        ))}
                    </div>
                    <Btn onClick={start} disabled={!picked.length || s.busy}>Start counting</Btn>
                </div>
            </Card>
            <Card title="Counts">
                {list.loading && !list.data ? <Loading /> : list.error ? <ErrorNote message={list.error} onRetry={list.reload} /> : !list.data?.length ? <Empty>No counts yet.</Empty> : (
                    <ul className="divide-y text-sm">
                        {list.data.map((c) => (
                            <li key={c.id}><button onClick={() => open(c.id)} className="flex w-full flex-wrap items-center gap-2 px-4 py-2.5 text-left hover:bg-gray-50">
                                <span className="font-medium">{c.locationNames.join(", ")}</span>
                                <span className="text-xs text-[#6b7280]">{dayTime(c.startedAt)} · {c.startedByName}</span>
                                <span className="ml-auto text-xs">{c.status === "OPEN" ? <span className="text-amber-700">In progress: {c.scanned.length}/{c.expected}</span> : c.report ? `${c.report.missing.length + c.report.misplaced.length + c.report.unexpected.length} discrepancies` : "Finished"}</span>
                            </button></li>
                        ))}
                    </ul>
                )}
            </Card>
        </div>
    );
};

const CountView = ({ id, onBack }: { id: string; onBack: () => void }) => {
    const { locations } = useStorage();
    const { showToast } = useToast();
    const c = useLoad(() => storageService.getCount(id), [id]);
    const [here, setHere] = useState("");
    const [last, setLast] = useState<{ ref: string; note: string | null }[]>([]);
    const [busy, setBusy] = useState(false);
    const [exception, setException] = useState<{ id: string; ref: string } | null>(null);
    const s = useSubmit();
    const count = c.data;
    const inScope = useMemo(() => {
        if (!count) return [];
        const ids = new Set<string>();
        const add = (lid: string) => { ids.add(lid); locations.filter((l) => l.parentId === lid).forEach((l) => add(l.id)); };
        count.locationIds.forEach(add);
        return locations.filter((l) => ids.has(l.id) && isStorable(l));
    }, [count, locations]);

    if (c.loading && !count) return <Loading />;
    if (c.error || !count) return <ErrorNote message={c.error ?? "Not found"} onRetry={c.reload} />;

    const scan = async (code: string) => {
        if (!here) { showToast("Choose which shelf you're counting first.", "error"); return; }
        setBusy(true);
        const r = await storageService.countScan(id, { code, locationId: here });
        setBusy(false);
        if (!r.success) { showToast(r.message, "error"); return; }
        c.setData(r.data);
        setLast((x) => [r.data.last, ...x].slice(0, 30));
        if (r.data.last.note) { navigator.vibrate?.([80, 60, 80]); showToast(`${r.data.last.ref}: ${r.data.last.note}`, "warning"); }
    };
    const finish = async () => {
        if (!window.confirm(`Finish the count? ${count.expected - count.scanned.length > 0 ? `${count.expected - count.scanned.length} expected item(s) weren't scanned and will be reported missing.` : ""}`)) return;
        const r = await s.run(() => storageService.finishCount(id), showToast, "Count finished");
        if (r) c.setData(r);
    };

    return (
        <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
                <Btn kind="ghost" small onClick={onBack}>← Counts</Btn>
                <h1 className="font-semibold">{count.locationNames.join(", ")}</h1>
                <span className="text-xs text-[#6b7280]">Started {dayTime(count.startedAt)} by {count.startedByName}</span>
            </div>
            {count.status === "OPEN" ? (
                <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
                    <Card title="Scan every item on the shelf">
                        <div className="space-y-3 p-4">
                            <Select aria-label="Shelf being counted" value={here} onChange={(e) => setHere(e.target.value)} className="!mt-0">
                                <option value="">Which shelf are you at?</option>{inScope.map((l) => <option key={l.id} value={l.id}>{locationPath(l.id, locations)}</option>)}
                            </Select>
                            <ScanBox onCode={scan} busy={busy} placeholder="Scan an item label" label="Count" />
                            <div className="grid grid-cols-2 gap-3"><Stat label="Expected" value={count.expected} /><Stat label="Scanned" value={count.scanned.length} /></div>
                            <Btn onClick={finish} disabled={s.busy}>Finish and see the report</Btn>
                        </div>
                    </Card>
                    <Card title="Last scans">
                        {!last.length ? <Empty>Nothing scanned yet.</Empty> : (
                            <ul className="divide-y text-sm">{last.map((l, k) => <li key={k} className="flex items-start gap-2 px-4 py-2">{l.note ? <ShieldAlert className="mt-0.5 h-4 w-4 flex-none text-amber-600" /> : <CheckCircle2 className="mt-0.5 h-4 w-4 flex-none text-emerald-600" />}<span><span className="font-mono text-xs">{l.ref}</span>{l.note && <span className="block text-xs text-amber-800">{l.note}</span>}</span></li>)}</ul>
                        )}
                    </Card>
                </div>
            ) : count.report && <Report count={count} onException={setException} />}
            {exception && <OpenException items={[exception]} initial="MISSING" onClose={() => setException(null)} onDone={() => { setException(null); showToast("Exception opened", "success"); }} />}
        </div>
    );
};

const Report = ({ count, onException }: { count: CountSession; onException: (i: { id: string; ref: string }) => void }) => {
    const r = count.report!;
    const { can } = useStorage();
    const download = async () => {
        await storageService.logExport({ report: "count", rows: r.missing.length + r.misplaced.length + r.unexpected.length });
        csvDownload(`count-${count.id}.csv`, ["Problem", "Item", "Recorded at", "Found at", "Status"], [
            ...r.missing.map((m) => ["Missing", m.ref, m.locationPath ?? "", "", ""]),
            ...r.misplaced.map((m) => ["Misplaced", m.ref, m.recordedPath ?? "", m.foundPath ?? "", ""]),
            ...r.unexpected.map((m) => ["Unexpected", m.ref, m.recordedPath ?? "", m.foundPath ?? "", m.status ? ITEM_STATUS_LABEL[m.status] : ""]),
        ]);
    };
    return (
        <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
                <Stat label="Matched" value={r.matched} tone="green" />
                <Stat label="Missing" value={r.missing.length} tone={r.missing.length ? "red" : undefined} />
                <Stat label="On the wrong shelf" value={r.misplaced.length} tone={r.misplaced.length ? "amber" : undefined} />
                <Stat label="Shouldn't be here" value={r.unexpected.length} tone={r.unexpected.length ? "red" : undefined} />
            </div>
            <Card title="Discrepancies" actions={can("export") && <Btn small kind="outline" onClick={download}><Download className="h-4 w-4" />CSV</Btn>}>
                {!r.missing.length && !r.misplaced.length && !r.unexpected.length ? <Empty>Everything matched.</Empty> : (
                    <ul className="divide-y text-sm">
                        {r.missing.map((m) => <li key={m.itemId} className="flex flex-wrap items-center gap-2 px-4 py-2"><span className="w-24 text-xs font-semibold text-red-700">Missing</span><span className="font-mono text-xs">{m.ref}</span>{m.locationPath && <span className="text-xs text-gray-500">recorded at {m.locationPath}</span>}<Btn small kind="ghost" className="ml-auto" onClick={() => onException({ id: m.itemId, ref: m.ref })}>Open exception</Btn></li>)}
                        {r.misplaced.map((m) => <li key={m.itemId} className="flex flex-wrap items-center gap-2 px-4 py-2"><span className="w-24 text-xs font-semibold text-amber-700">Wrong shelf</span><span className="font-mono text-xs">{m.ref}</span>{(m.recordedPath || m.foundPath) && <span className="text-xs text-gray-500">recorded {m.recordedPath ?? "?"}, found {m.foundPath ?? "?"}</span>}</li>)}
                        {r.unexpected.map((m) => <li key={m.itemId} className="flex flex-wrap items-center gap-2 px-4 py-2"><span className="w-24 text-xs font-semibold text-red-700">Unexpected</span><span className="font-mono text-xs">{m.ref}</span><span className="text-xs text-gray-500">{[m.status && ITEM_STATUS_LABEL[m.status], m.recordedPath && `recorded at ${m.recordedPath}`, m.foundPath && `found ${m.foundPath}`].filter(Boolean).join("; ")}</span></li>)}
                    </ul>
                )}
                <p className="px-4 pb-3 text-xs text-[#6b7280]">Nothing is changed automatically. Move misplaced items with Put away & move, and open an exception for anything missing or unexpected.</p>
            </Card>
        </div>
    );
};
