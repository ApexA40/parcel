/** Bus drivers (operator admin US-01). Not the same as the parcel riders in the Delivery Hub. */
import { useState } from "react";
import { Plus } from "lucide-react";
import { useToast } from "../../components/ui/toast";
import { Btn, Card, ErrorNote, Field, Input, Loading, Modal, Pill, Table, day, fromDateInput, toDateInput, useLoad, useSubmit } from "../Fleet/fleetUi";
import { ticketingService, type DriverInput } from "../../services/ticketingService";
import { driverProblems, licenceState, type TransportDriver } from "../../utils/ticketingRules";

const LICENCE_PILL = { EXPIRED: <Pill tone="red">Expired</Pill>, EXPIRING: <Pill tone="amber">Expires soon</Pill>, VALID: <Pill tone="green">Valid</Pill> };

export const TicketingDrivers = () => {
    const { data, error, loading, reload } = useLoad(ticketingService.listDrivers, []);
    const [editing, setEditing] = useState<TransportDriver | "new" | null>(null);
    return (
        <div className="mx-auto max-w-5xl space-y-4 p-4 sm:p-6">
            <Card title="Drivers" actions={<Btn small onClick={() => setEditing("new")}><Plus className="h-4 w-4" />Add driver</Btn>}>
                {loading && !data ? <Loading /> : error ? <ErrorNote message={error} onRetry={reload} /> : (
                    <Table head={["Driver", "Phone", "Licence", "Expires", "", ""]}>
                        {data!.map((d) => (
                            <tr key={d.id}>
                                <td className="px-3 py-2">{d.name}</td>
                                <td className="px-3 py-2">{d.phone}</td>
                                <td className="px-3 py-2 font-mono text-xs">{d.licenceNo}</td>
                                <td className="px-3 py-2">{day(d.licenceExpiry)}</td>
                                <td className="px-3 py-2">{LICENCE_PILL[licenceState(d.licenceExpiry)]}</td>
                                <td className="px-3 py-2 text-right"><Btn small kind="ghost" onClick={() => setEditing(d)}>Edit<span className="sr-only"> {d.name}</span></Btn></td>
                            </tr>
                        ))}
                    </Table>
                )}
            </Card>
            {editing && <DriverForm driver={editing === "new" ? null : editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); reload(); }} />}
        </div>
    );
};

const DriverForm = ({ driver, onClose, onSaved }: { driver: TransportDriver | null; onClose: () => void; onSaved: () => void }) => {
    const [f, setF] = useState<DriverInput>(driver ? { name: driver.name, phone: driver.phone, licenceNo: driver.licenceNo, licenceExpiry: driver.licenceExpiry } : { name: "", phone: "", licenceNo: "", licenceExpiry: 0 });
    const { busy, errors, setErrors, run } = useSubmit();
    const { showToast } = useToast();
    const submit = async () => {
        const e = driverProblems(f);
        if (Object.keys(e).length) return setErrors(e);
        if (await run(() => ticketingService.saveDriver(driver?.id ?? null, f), showToast, "Driver saved")) onSaved();
    };
    return (
        <Modal title={driver ? `Edit ${driver.name}` : "Add a driver"} subtitle="Drivers sign in with this phone number to see their trips." onClose={onClose}
            footer={<><Btn kind="outline" onClick={onClose}>Cancel</Btn><Btn onClick={submit} disabled={busy}>Save driver</Btn></>}>
            <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Name" error={errors.name} className="sm:col-span-2"><Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
                <Field label="Phone" error={errors.phone}><Input value={f.phone} inputMode="tel" onChange={(e) => setF({ ...f, phone: e.target.value })} /></Field>
                <Field label="Licence number" error={errors.licenceNo}><Input value={f.licenceNo} onChange={(e) => setF({ ...f, licenceNo: e.target.value.toUpperCase() })} /></Field>
                <Field label="Licence expires" error={errors.licenceExpiry}>
                    <Input type="date" value={toDateInput(f.licenceExpiry || null)} onChange={(e) => setF({ ...f, licenceExpiry: fromDateInput(e.target.value) ?? 0 })} />
                </Field>
            </div>
        </Modal>
    );
};
