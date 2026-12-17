/** Reports (SRS 11.2) with controlled export (11.3): every download is checked and logged by the server first. */
import { useState } from "react";
import { Download } from "lucide-react";
import { useToast } from "../../components/ui/toast";
import storageService, { type ReportKind } from "../../services/storageService";
import { Btn, Card, Empty, ErrorNote, Field, Input, Loading, Stat, fromDateInput, toDateInput, useLoad } from "../Fleet/fleetUi";
import { useStorage } from "./StorageHub";
import { csvDownload } from "./storageUi";

const REPORTS: { key: ReportKind; label: string; help: string }[] = [
    { key: "reconciliation", label: "Reconciliation", help: "Every item held, where it should be and when it was last counted" },
    { key: "custody", label: "Custody activity", help: "Every receive, move and release, by staff member" },
    { key: "exceptions", label: "Exceptions", help: "Problems reported and how they were resolved" },
    { key: "occupancy", label: "Volume & occupancy", help: "How full each shelf is; items in and out" },
    { key: "revenue", label: "Revenue", help: "Payments, waivers and refunds, and what's still owed" },
];

export const StorageReports = () => {
    const { facilityId, can } = useStorage();
    const { showToast } = useToast();
    const [kind, setKind] = useState<ReportKind>("reconciliation");
    const [from, setFrom] = useState(toDateInput(Date.now() - 30 * 86400e3));
    const [to, setTo] = useState(toDateInput(Date.now()));
    const range = { from: fromDateInput(from) ?? 0, to: (fromDateInput(to) ?? Date.now()) + 86400e3 - 1 };
    const r = useLoad(() => storageService.report(kind, { facilityId: facilityId || undefined, ...range }), [kind, facilityId, from, to]);
    const download = async () => {
        if (!r.data) return;
        const ok = await storageService.logExport({ report: kind, facilityId: facilityId || undefined, ...range, rows: r.data.rows.length });
        if (!ok.success) { showToast(ok.message, "error"); return; }
        csvDownload(`storage-${kind}-${from}-to-${to}.csv`, r.data.columns, r.data.rows);
    };
    const def = REPORTS.find((x) => x.key === kind)!;
    return (
        <div className="space-y-4">
            <div className="flex flex-wrap gap-1" role="tablist">
                {REPORTS.map((x) => <button key={x.key} role="tab" aria-selected={kind === x.key} onClick={() => setKind(x.key)} className={`rounded-full px-3 py-1.5 text-xs font-medium ${kind === x.key ? "bg-[#ea690c] text-white" : "bg-white text-gray-700 ring-1 ring-gray-200"}`}>{x.label}</button>)}
            </div>
            <div className="flex flex-wrap items-end gap-3">
                <p className="mr-auto text-sm text-[#6b7280]">{def.help}</p>
                {kind !== "reconciliation" && (
                    <>
                        <Field label="From"><Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></Field>
                        <Field label="To"><Input type="date" value={to} onChange={(e) => setTo(e.target.value)} /></Field>
                    </>
                )}
                {can("export") && <Btn kind="outline" onClick={download} disabled={!r.data?.rows.length}><Download className="h-4 w-4" />Export CSV</Btn>}
            </div>
            {r.data?.summary && (
                <div className="grid grid-cols-2 gap-3 md:grid-cols-4">{Object.entries(r.data.summary).map(([k, v]) => <Stat key={k} label={k} value={v} />)}</div>
            )}
            <Card>
                {r.loading && !r.data ? <Loading /> : r.error ? <ErrorNote message={r.error} onRetry={r.reload} /> : !r.data?.rows.length ? <Empty>Nothing in this period.</Empty> : (
                    <div className="max-h-[60vh] overflow-auto">
                        <table className="w-full min-w-[640px] text-sm">
                            <thead className="sticky top-0"><tr className="border-b bg-gray-50 text-left text-xs uppercase text-[#6b7280]">{r.data.columns.map((c) => <th key={c} className="px-3 py-2 font-semibold">{c}</th>)}</tr></thead>
                            <tbody className="divide-y">{r.data.rows.slice(0, 500).map((row, k) => <tr key={k}>{row.map((v, j) => <td key={j} className="px-3 py-1.5">{v ?? "—"}</td>)}</tr>)}</tbody>
                        </table>
                        {r.data.rows.length > 500 && <p className="px-4 py-2 text-xs text-[#6b7280]">Showing 500 of {r.data.rows.length}. Export for all.</p>}
                    </div>
                )}
            </Card>
        </div>
    );
};
