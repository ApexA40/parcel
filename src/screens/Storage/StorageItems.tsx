/** Inventory (FR-018): every item, where it is and its status, with filters and export. */
import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Download } from "lucide-react";
import { useToast } from "../../components/ui/toast";
import storageService from "../../services/storageService";
import { CATEGORY_LABEL, ITEM_STATUSES, ITEM_STATUS_LABEL, locationPath, type ItemStatus } from "../../utils/storageRules";
import { Btn, Card, Check, Empty, ErrorNote, Input, Loading, Select, Table, day, useLoad } from "../Fleet/fleetUi";
import { useStorage } from "./StorageHub";
import { ItemPanel } from "./StorageItemPanel";
import { ItemStatusPill, PhotoStrip, csvDownload } from "./storageUi";

export const StorageItems = () => {
    const { facilityId, locations, can, facilityName, facilities } = useStorage();
    const { showToast } = useToast();
    const [params, setParams] = useSearchParams();
    const status = (params.get("status") ?? "") as ItemStatus | "";
    const location = params.get("location") ?? "";
    const incomplete = params.get("incomplete") === "1";
    const q = params.get("q") ?? "";
    const [text, setText] = useState(q);
    const [page, setPage] = useState(0);
    const list = useLoad(() => storageService.listItems({ facilityId: facilityId || undefined, status: status || undefined, locationId: location || undefined, q: q || undefined, incomplete: incomplete || undefined, page }), [facilityId, status, location, q, incomplete, page]);
    const setP = (k: string, v: string) => { const n = new URLSearchParams(params); if (v) n.set(k, v); else n.delete(k); setParams(n); setPage(0); };
    const openId = params.get("id");
    const nonLeaf = locations.filter((l) => l.active);

    const exportCsv = async () => {
        const all = await storageService.listItems({ facilityId: facilityId || undefined, status: status || undefined, locationId: location || undefined, q: q || undefined, incomplete: incomplete || undefined, page: 0, size: 5000 });
        if (!all.success) { showToast(all.message, "error"); return; }
        const ok = await storageService.logExport({ report: "inventory", facilityId: facilityId || undefined, rows: all.data.items.length });
        if (!ok.success) { showToast(ok.message, "error"); return; }
        csvDownload(`inventory-${new Date().toISOString().slice(0, 10)}.csv`, ["Item", "Booking", "Student", "Category", "Description", "Status", "Location", "Seal", "Received", "Facility"],
            all.data.items.map((i) => [i.ref, i.bookingRef, i.customerName, CATEGORY_LABEL[i.category], i.description, ITEM_STATUS_LABEL[i.status], i.locationPath ?? "", i.sealNumber ?? "", day(i.receivedAt), facilityName(i.facilityId)]));
    };

    const total = list.data?.total ?? 0;
    return (
        <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
                <form onSubmit={(e) => { e.preventDefault(); setP("q", text.trim()); }} className="flex min-w-[200px] flex-1 gap-2">
                    <Input value={text} onChange={(e) => setText(e.target.value)} placeholder="Item ref, booking, name, description or seal" className="!mt-0" aria-label="Search items" />
                    <Btn type="submit" kind="outline">Search</Btn>
                </form>
                <Select aria-label="Status" value={status} onChange={(e) => setP("status", e.target.value)} className="!mt-0 !w-auto">
                    <option value="">Any status</option>{ITEM_STATUSES.map((s) => <option key={s} value={s}>{ITEM_STATUS_LABEL[s]}</option>)}
                </Select>
                {!!nonLeaf.length && (
                    <Select aria-label="Location" value={location} onChange={(e) => setP("location", e.target.value)} className="!mt-0 !w-auto max-w-xs">
                        <option value="">Anywhere</option>{nonLeaf.map((l) => <option key={l.id} value={l.id}>{locationPath(l.id, locations)}</option>)}
                    </Select>
                )}
                <Check checked={incomplete} onChange={(v) => setP("incomplete", v ? "1" : "")}>Intake not finished</Check>
                {can("export") && <Btn kind="outline" onClick={exportCsv}><Download className="h-4 w-4" />CSV</Btn>}
            </div>
            <Card>
                {list.loading && !list.data ? <Loading /> : list.error ? <ErrorNote message={list.error} onRetry={list.reload} /> : !list.data?.items.length ? <Empty>No items match.</Empty> : (
                    <Table head={["", "Item", "Student", "Description", "Location", "Status"]}>
                        {list.data.items.map((i) => (
                            <tr key={i.id} className="cursor-pointer hover:bg-gray-50" onClick={() => setP("id", i.id)}>
                                <td className="px-3 py-2"><PhotoStrip photos={i.photos.slice(0, 1)} size="h-10 w-10" /></td>
                                <td className="px-3 py-2 font-mono text-xs">{i.ref}{facilities.length > 1 && <span className="block font-sans text-[11px] text-gray-500">{facilityName(i.facilityId)}</span>}</td>
                                <td className="px-3 py-2">{i.customerName}</td>
                                <td className="max-w-[240px] truncate px-3 py-2">{CATEGORY_LABEL[i.category]} · {i.description}</td>
                                <td className="px-3 py-2 text-xs">{i.locationPath ?? <span className="text-amber-700">Not put away</span>}</td>
                                <td className="px-3 py-2"><ItemStatusPill s={i.status} /></td>
                            </tr>
                        ))}
                    </Table>
                )}
                {total > 50 && (
                    <div className="flex items-center justify-end gap-2 border-t px-4 py-2 text-xs">
                        <span>{page * 50 + 1}–{Math.min(total, page * 50 + 50)} of {total}</span>
                        <Btn small kind="outline" disabled={!page} onClick={() => setPage(page - 1)}>Previous</Btn>
                        <Btn small kind="outline" disabled={(page + 1) * 50 >= total} onClick={() => setPage(page + 1)}>Next</Btn>
                    </div>
                )}
            </Card>
            {openId && <ItemPanel itemId={openId} onClose={() => setP("id", "")} onChanged={list.reload} />}
        </div>
    );
};
