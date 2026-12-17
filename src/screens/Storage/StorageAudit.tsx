/** Audit log (SRS 8.5): sign-ins, lookups, exports, overrides, releases and every change. Read only. */
import { useState } from "react";
import storageService from "../../services/storageService";
import { Btn, Card, Empty, ErrorNote, Field, Input, Loading, Table, dayTime, fromDateInput, toDateInput, useLoad } from "../Fleet/fleetUi";

export const StorageAudit = () => {
    const [from, setFrom] = useState(toDateInput(Date.now() - 7 * 86400e3));
    const [to, setTo] = useState(toDateInput(Date.now()));
    const [actor, setActor] = useState("");
    const [applied, setApplied] = useState("");
    const [page, setPage] = useState(0);
    const list = useLoad(() => storageService.audit({ from: fromDateInput(from) ?? 0, to: (fromDateInput(to) ?? Date.now()) + 86400e3 - 1, actor: applied || undefined, page }), [from, to, applied, page]);
    const total = list.data?.total ?? 0;
    return (
        <div className="space-y-4">
            <form onSubmit={(e) => { e.preventDefault(); setApplied(actor.trim()); setPage(0); }} className="flex flex-wrap items-end gap-3">
                <Field label="From"><Input type="date" value={from} onChange={(e) => { setFrom(e.target.value); setPage(0); }} /></Field>
                <Field label="To"><Input type="date" value={to} onChange={(e) => { setTo(e.target.value); setPage(0); }} /></Field>
                <Field label="Staff member"><Input value={actor} onChange={(e) => setActor(e.target.value)} placeholder="Name" /></Field>
                <Btn type="submit" kind="outline">Filter</Btn>
            </form>
            <Card>
                {list.loading && !list.data ? <Loading /> : list.error ? <ErrorNote message={list.error} onRetry={list.reload} /> : !list.data?.items.length ? <Empty>Nothing in this period.</Empty> : (
                    <Table head={["Time", "Staff", "Action", "On", "Detail"]}>
                        {list.data.items.map((a) => (
                            <tr key={a.id}>
                                <td className="whitespace-nowrap px-3 py-2 text-xs">{dayTime(a.at)}</td>
                                <td className="px-3 py-2">{a.actorName}</td>
                                <td className="px-3 py-2 font-mono text-xs">{a.action}</td>
                                <td className="px-3 py-2 text-xs">{a.target ?? ""}</td>
                                <td className="px-3 py-2 text-xs text-[#6b7280]">{a.detail ?? ""}</td>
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
        </div>
    );
};
