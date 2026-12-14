/**
 * Free (complimentary) tickets waiting for a station master (station master US-05). The officer who asked can't
 * approve their own request; the server checks that too.
 */
import { useState } from "react";
import { useToast } from "../../components/ui/toast";
import { Btn, Card, Empty, ErrorNote, Field, Loading, Modal, Table, TextArea, dayTime, useLoad, useSubmit } from "../Fleet/fleetUi";
import { ticketingService, type ApprovalRow } from "../../services/ticketingService";
import { stopTime } from "../../utils/ticketingRules";

export const TicketingApprovals = () => {
    const list = useLoad(() => ticketingService.listApprovals(), []);
    const [refusing, setRefusing] = useState<ApprovalRow | null>(null);
    const { busy, run } = useSubmit();
    const { showToast } = useToast();
    const approve = async (a: ApprovalRow) => { if (await run(() => ticketingService.decideApproval(a.payment.id, true), showToast, "Approved. The ticket is issued")) list.reload(); };
    const stop = (a: ApprovalRow, id: string) => a.route.stops.find((s) => s.id === id);

    return (
        <Card title="Free tickets to approve" actions={<Btn small kind="outline" onClick={list.reload}>Refresh</Btn>}>
            {list.loading && !list.data ? <Loading /> : list.error ? <ErrorNote message={list.error} onRetry={list.reload} /> : !list.data?.length ? <Empty>Nothing waiting for approval.</Empty> : (
                <Table head={["Passenger", "Journey", "Leaves", "Reason", "Asked by", ""]}>
                    {list.data.map((a) => {
                        const b = a.bookings[0];
                        const from = stop(a, b.fromStopId);
                        return (
                            <tr key={a.payment.id}>
                                <td className="px-3 py-2">{a.bookings.map((x) => x.passenger.name).join(", ")}<div className="font-mono text-xs text-[#6b7280]">{a.bookings.map((x) => x.ref).join(", ")}</div></td>
                                <td className="px-3 py-2">{from?.name} → {stop(a, b.toStopId)?.name}</td>
                                <td className="px-3 py-2">{dayTime(from ? stopTime(a.trip, from) : a.trip.departureAt)}</td>
                                <td className="px-3 py-2">{a.payment.approval?.reason}</td>
                                <td className="px-3 py-2">{a.payment.approval?.requestedBy}</td>
                                <td className="whitespace-nowrap px-3 py-2 text-right">
                                    <Btn small onClick={() => approve(a)} disabled={busy}>Approve</Btn>{" "}
                                    <Btn small kind="outline" onClick={() => setRefusing(a)} disabled={busy}>Refuse</Btn>
                                </td>
                            </tr>
                        );
                    })}
                </Table>
            )}
            {refusing && <RefuseDialog row={refusing} onClose={() => setRefusing(null)} onDone={() => { setRefusing(null); list.reload(); }} />}
        </Card>
    );
};

const RefuseDialog = ({ row, onClose, onDone }: { row: ApprovalRow; onClose: () => void; onDone: () => void }) => {
    const [note, setNote] = useState("");
    const { busy, errors, run } = useSubmit();
    const { showToast } = useToast();
    const save = async () => { if (await run(() => ticketingService.decideApproval(row.payment.id, false, note), showToast, "Refused. The seats are back on sale")) onDone(); };
    return (
        <Modal title="Refuse this free ticket?" subtitle="The seats go back on sale and the officer sees your reason." onClose={onClose}
            footer={<><Btn kind="outline" onClick={onClose}>Back</Btn><Btn kind="danger" onClick={save} disabled={busy}>Refuse</Btn></>}>
            <Field label="Reason" error={errors.note}><TextArea rows={2} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
        </Modal>
    );
};
