import { useEffect, useState } from "react";
import { useToast } from "../../components/ui/toast";
import fleetService from "../../services/fleetService";
import type { FleetSettings } from "../../utils/fleetRules";
import { useFleet } from "./FleetHub";
import { Btn, Card, Field, Input } from "./fleetUi";

export const FleetSettingsPanel = () => {
    const { settings, reloadSettings, isAdmin } = useFleet();
    const { showToast } = useToast();
    const [f, setF] = useState<FleetSettings>(settings);
    const [busy, setBusy] = useState(false);
    const [errors, setErrors] = useState<Record<string, string>>({});
    useEffect(() => setF(settings), [settings]);
    const num = (k: keyof FleetSettings) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value === "" ? ("" as unknown as number) : Number(e.target.value) });
    const save = async () => {
        setBusy(true);
        const r = await fleetService.saveSettings(f);
        setBusy(false);
        if (r.success) { showToast("Fleet rules saved", "success"); setErrors({}); reloadSettings(); }
        else { setErrors(r.fieldErrors ?? {}); showToast(r.message, "error"); }
    };
    const ro = !isAdmin;
    return (
        <Card title="Fleet rules" actions={isAdmin ? <Btn small onClick={save} disabled={busy}>Save</Btn> : <span className="text-xs text-[#6b7280]">Only an admin can change these.</span>}>
            <div className="space-y-5 p-4">
                <div>
                    <div className="text-sm font-medium">When a rider hasn't passed today's inspection</div>
                    <div className="mt-2 space-y-2">
                        {([["BLOCK", "Block", "Parcels can't be assigned and the vehicle can't be checked out until the inspection is passed and verified, documents are valid and the vehicle is checked out."], ["WARN", "Warn only", "Managers see a warning and must give a reason to go ahead. The reason is kept on record."]] as const).map(([k, l, d]) => (
                            <label key={k} className={`flex gap-3 rounded-lg border p-3 ${f.inspectionPolicy === k ? "border-[#ea690c] bg-orange-50" : ""}`}>
                                <input type="radio" disabled={ro} checked={f.inspectionPolicy === k} onChange={() => setF({ ...f, inspectionPolicy: k })} className="mt-1 accent-[#ea690c]" />
                                <span><span className="font-medium">{l}</span><span className="block text-xs text-[#6b7280]">{d}</span></span>
                            </label>
                        ))}
                    </div>
                </div>
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                    <Field label="Repair approval limit (GHS)" error={errors.repairApprovalLimit} hint="Quotes above this need an admin; at or below, the branch manager."><Input disabled={ro} inputMode="decimal" value={f.repairApprovalLimit} onChange={num("repairApprovalLimit")} /></Field>
                    <Field label="Remind before documents expire (days)"><Input disabled={ro} inputMode="numeric" value={f.expiryReminderDays} onChange={num("expiryReminderDays")} /></Field>
                    <Field label="Flag fill-ups below usual km/l by (%)"><Input disabled={ro} inputMode="numeric" value={f.fuelVarianceThresholdPct} onChange={num("fuelVarianceThresholdPct")} /></Field>
                    <Field label="Default service interval (km)" hint="Vehicles can override this."><Input disabled={ro} inputMode="numeric" value={f.defaultServiceIntervalKm} onChange={num("defaultServiceIntervalKm")} /></Field>
                    <Field label="…or every (days)"><Input disabled={ro} inputMode="numeric" value={f.defaultServiceIntervalDays} onChange={num("defaultServiceIntervalDays")} /></Field>
                    <div />
                    <Field label="After hours start" hint="Vehicles should be parked and keys collected by then."><Input disabled={ro} type="time" value={f.afterHoursStart} onChange={(e) => setF({ ...f, afterHoursStart: e.target.value })} /></Field>
                    <Field label="After hours end"><Input disabled={ro} type="time" value={f.afterHoursEnd} onChange={(e) => setF({ ...f, afterHoursEnd: e.target.value })} /></Field>
                </div>
            </div>
        </Card>
    );
};
