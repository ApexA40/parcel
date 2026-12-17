/** Staff & roles (SRS 3): each person gets storage roles and the facilities they work at. */
import { useState } from "react";
import { Plus, ShieldCheck } from "lucide-react";
import { useToast } from "../../components/ui/toast";
import storageService, { type StaffMember } from "../../services/storageService";
import { STORAGE_ROLES, STORAGE_ROLE_HELP, STORAGE_ROLE_LABEL, type StorageRole } from "../../utils/storageRules";
import { Btn, Card, Check, Empty, ErrorNote, Field, Input, Loading, Modal, Pill, Table, dayTime, useLoad, useSubmit } from "../Fleet/fleetUi";
import { useStorage } from "./StorageHub";

export const StorageStaff = () => {
    const { facilityName } = useStorage();
    const list = useLoad(() => storageService.listStaff(), []);
    const [edit, setEdit] = useState<Partial<StaffMember> | null>(null);
    return (
        <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
                <p className="mr-auto text-sm text-[#6b7280]">Give each person only the roles they need. High-risk actions always need a supervisor and a reason.</p>
                <Btn onClick={() => setEdit({ roles: [], facilityIds: [], active: true })}><Plus className="h-4 w-4" />Add staff</Btn>
            </div>
            <Card>
                {list.loading && !list.data ? <Loading /> : list.error ? <ErrorNote message={list.error} onRetry={list.reload} /> : !list.data?.length ? <Empty>No staff yet.</Empty> : (
                    <Table head={["Name", "Roles", "Facilities", "Sign-in", ""]}>
                        {list.data.map((m) => (
                            <tr key={m.id} className={m.active ? "" : "opacity-50"}>
                                <td className="px-3 py-2"><span className="font-medium">{m.name}</span><span className="block text-xs text-gray-500">{m.phone}{m.source === "PARCELFLOW" ? " · ParcelFlow account" : ""}</span></td>
                                <td className="px-3 py-2"><span className="flex flex-wrap gap-1">{m.roles.map((r) => <Pill key={r} tone={r === "ADMIN" || r === "SUPERVISOR" ? "orange" : "blue"}>{STORAGE_ROLE_LABEL[r]}</Pill>)}</span></td>
                                <td className="px-3 py-2 text-xs">{m.roles.includes("ADMIN") ? "All" : m.facilityIds.map(facilityName).join(", ")}</td>
                                <td className="px-3 py-2 text-xs">{m.lastSignInAt ? dayTime(m.lastSignInAt) : "Never"}{m.mfaEnabled && <ShieldCheck className="ml-1 inline h-3.5 w-3.5 text-emerald-600" aria-label="Two-step sign-in on" />}</td>
                                <td className="px-3 py-2 text-right"><Btn kind="ghost" small onClick={() => setEdit(m)}>Edit</Btn></td>
                            </tr>
                        ))}
                    </Table>
                )}
            </Card>
            {edit && <StaffModal initial={edit} onClose={() => setEdit(null)} onDone={() => { setEdit(null); list.reload(); }} />}
        </div>
    );
};

const StaffModal = ({ initial, onClose, onDone }: { initial: Partial<StaffMember>; onClose: () => void; onDone: () => void }) => {
    const { facilities, me } = useStorage();
    const { showToast } = useToast();
    const s = useSubmit();
    const [f, setF] = useState({ name: initial.name ?? "", phone: initial.phone ?? "", email: initial.email ?? "", roles: initial.roles ?? [] as StorageRole[], facilityIds: initial.facilityIds ?? [] as string[], active: initial.active ?? true });
    const toggle = <T,>(list: T[], v: T, on: boolean) => (on ? [...list, v] : list.filter((x) => x !== v));
    const save = async () => { if (await s.run(() => storageService.saveStaff({ id: initial.id, ...f, email: f.email || undefined }), showToast, initial.id ? "Saved" : "Invited. They get a text with how to sign in.")) onDone(); };
    const self = initial.id === me.userId;
    return (
        <Modal wide title={initial.id ? `Edit ${initial.name}` : "Add staff"} subtitle={initial.source === "PARCELFLOW" ? "A ParcelFlow account: their name and phone are managed in User Management." : undefined} onClose={onClose}
            footer={<><Btn kind="outline" onClick={onClose}>Cancel</Btn><Btn onClick={save} disabled={s.busy}>Save</Btn></>}>
            <div className="grid gap-3 sm:grid-cols-3">
                <Field label="Full name" error={s.errors.name}><Input value={f.name} disabled={initial.source === "PARCELFLOW"} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
                <Field label="Phone (they sign in with it)" error={s.errors.phone}><Input inputMode="tel" value={f.phone} disabled={initial.source === "PARCELFLOW"} onChange={(e) => setF({ ...f, phone: e.target.value })} /></Field>
                <Field label="Email (optional)"><Input type="email" value={f.email ?? ""} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field>
                <div className="sm:col-span-3">
                    <span className="text-sm font-medium">Roles</span>{s.errors.roles && <span className="ml-2 text-xs text-red-600">{s.errors.roles}</span>}
                    <div className="mt-1 grid gap-2 sm:grid-cols-2">
                        {STORAGE_ROLES.map((r) => <Check key={r} checked={f.roles.includes(r)} onChange={(v) => setF({ ...f, roles: toggle(f.roles, r, v) })}><span className="font-medium">{STORAGE_ROLE_LABEL[r]}</span><span className="block text-xs text-[#6b7280]">{STORAGE_ROLE_HELP[r]}</span></Check>)}
                    </div>
                </div>
                {!f.roles.includes("ADMIN") && (
                    <div className="sm:col-span-3">
                        <span className="text-sm font-medium">Works at</span>{s.errors.facilityIds && <span className="ml-2 text-xs text-red-600">{s.errors.facilityIds}</span>}
                        <div className="mt-1 flex flex-wrap gap-4">{facilities.map((x) => <Check key={x.id} checked={f.facilityIds.includes(x.id)} onChange={(v) => setF({ ...f, facilityIds: toggle(f.facilityIds, x.id, v) })}>{x.name}</Check>)}</div>
                    </div>
                )}
                {initial.id && !self && <div className="sm:col-span-3"><Check checked={!f.active} onChange={(v) => setF({ ...f, active: !v })}>Suspend access (keeps their history)</Check></div>}
                {(f.roles.includes("ADMIN") || f.roles.includes("SUPERVISOR")) && <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800 sm:col-span-3">Supervisors and administrators must turn on two-step sign-in (SRS 8.2).</p>}
            </div>
        </Modal>
    );
};
