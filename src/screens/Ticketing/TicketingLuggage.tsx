/**
 * Luggage handover (boarding officer US-04). The passenger shows their tag and their ticket; the item is handed
 * over only when the two belong together, and the handover is recorded with who did it and when.
 */
import { useState } from "react";
import { Search } from "lucide-react";
import { useToast } from "../../components/ui/toast";
import { Btn, Card, Empty, Field, Input, Modal, Pill, Table, dayTime, time, useSubmit } from "../Fleet/fleetUi";
import { ticketingService, type LuggageRow } from "../../services/ticketingService";
import { TRIP_STATUS_LABEL } from "../../utils/ticketingRules";

export const TicketingLuggage = () => {
    const [q, setQ] = useState("");
    const [rows, setRows] = useState<LuggageRow[] | null>(null);
    const [handing, setHanding] = useState<LuggageRow | null>(null);
    const { busy, errors, run } = useSubmit();
    const { showToast } = useToast();
    const find = async () => { const r = await run(() => ticketingService.findLuggage(q), showToast); if (r) setRows(r); };
    return (
        <Card title="Hand over luggage">
            <form className="flex flex-wrap items-end gap-3 p-4" onSubmit={(e) => { e.preventDefault(); find(); }}>
                <Field label="Luggage tag or ticket reference" error={errors.q} className="min-w-[260px] flex-1">
                    <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="AB12CD-L1 or TK-AB12CD-7" autoFocus />
                </Field>
                <Btn type="submit" disabled={busy}><Search className="h-4 w-4" />Find</Btn>
            </form>
            {rows && (rows.length === 0 ? <Empty>No luggage with this tag or ticket.</Empty> : (
                <Table head={["Tag", "Item", "Passenger", "Trip", ""]}>
                    {rows.map((r) => (
                        <tr key={r.luggage.id}>
                            <td className="px-3 py-2 font-mono">{r.luggage.tag}</td>
                            <td className="px-3 py-2">{r.luggage.description} · {r.luggage.weightKg} kg</td>
                            <td className="px-3 py-2">{r.passenger}</td>
                            <td className="px-3 py-2">{r.routeName}, {dayTime(r.departureAt)} <Pill tone="gray">{TRIP_STATUS_LABEL[r.tripStatus]}</Pill></td>
                            <td className="px-3 py-2 text-right">
                                {r.luggage.collected ? <Pill tone="green">Collected {time(r.luggage.collectedAt)}</Pill> : <Btn small onClick={() => setHanding(r)}>Hand over</Btn>}
                            </td>
                        </tr>
                    ))}
                </Table>
            ))}
            {handing && <HandOver row={handing} onClose={() => setHanding(null)} onDone={(r) => { setHanding(null); setRows((x) => x?.map((y) => (y.luggage.id === r.luggage.id ? r : y)) ?? null); }} />}
        </Card>
    );
};

const HandOver = ({ row, onClose, onDone }: { row: LuggageRow; onClose: () => void; onDone: (r: LuggageRow) => void }) => {
    const [ticket, setTicket] = useState("");
    const { busy, errors, run } = useSubmit();
    const { showToast } = useToast();
    const save = async () => { const r = await run(() => ticketingService.collectLuggage(row.luggage.id, ticket), showToast, "Luggage handed over"); if (r) onDone(r); };
    return (
        <Modal title={`Hand over ${row.luggage.tag}?`} subtitle={`${row.luggage.description}, ${row.luggage.weightKg} kg, for ${row.passenger}`} onClose={onClose}
            footer={<><Btn kind="outline" onClick={onClose}>Back</Btn><Btn onClick={save} disabled={busy}>Confirm handover</Btn></>}>
            <Field label="Passenger's ticket reference" hint="Scan or type the ticket the passenger shows you." error={errors.ticket}>
                <Input value={ticket} onChange={(e) => setTicket(e.target.value)} autoFocus />
            </Field>
        </Modal>
    );
};
