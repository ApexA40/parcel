/**
 * Which modules a person may open (src/utils/modules.ts). Modules are separate products: giving someone
 * Parcel & delivery doesn't give them HR, the contact centre or Storage Hub.
 */
import { useState } from "react";
import { KeyRound, Loader, X } from "lucide-react";
import { useStation } from "../../../contexts/StationContext";
import { MODULE_LABEL, companyModules, type Module } from "../../../utils/modules";
import userService from "../../../services/userService";
import { useToast } from "../../../components/ui/toast";

const HELP: Record<Module, string> = {
    PARCEL: "Parcel and delivery hubs, riders",
    HR: "HR dashboard: people, leave, training, reviews",
    CONTACT_CENTRE: "Calls, tickets and customer messages",
    STORAGE: "Storage Hub: intake, shelves, collection",
};

/** Ticks for the company's modules. */
export const ModulePicker = ({ value, onChange, disabled }: { value: string[]; onChange: (v: string[]) => void; disabled?: boolean }) => {
    const { currentUser, userRole } = useStation();
    const available = companyModules(currentUser, userRole);
    return (
        <div className="grid gap-2 sm:grid-cols-2">
            {available.map((m) => {
                const on = value.includes(m);
                return (
                    <label key={m} className={`flex cursor-pointer items-start gap-2 rounded-lg border px-3 py-2 text-sm ${on ? "border-[#ea690c] bg-orange-50/60" : "border-[#d1d1d1]"} ${disabled ? "opacity-60" : ""}`}>
                        <input type="checkbox" className="mt-0.5 h-4 w-4 accent-[#ea690c]" checked={on} disabled={disabled}
                            onChange={(e) => onChange(e.target.checked ? [...value, m] : value.filter((x) => x !== m))} />
                        <span><span className="font-medium text-neutral-800">{MODULE_LABEL[m]}</span><span className="block text-xs text-neutral-500">{HELP[m]}</span></span>
                    </label>
                );
            })}
        </div>
    );
};

/** Small chips for the users table. */
export const ModuleChips = ({ role, modules }: { role: string; modules?: string[] }) => {
    if (["ADMIN", "SUPER_ADMIN", "SUPERADMIN"].includes(role.toUpperCase())) return <span className="mt-1 block text-[11px] text-neutral-500">All company modules</span>;
    if (!modules) return null;
    return (
        <div className="mt-1 flex flex-wrap gap-1">
            {modules.map((m) => <span key={m} className="rounded bg-gray-100 px-1.5 py-0.5 text-[10px] text-neutral-700">{MODULE_LABEL[m as Module] ?? m}</span>)}
        </div>
    );
};

export const UserModulesModal = ({ user, onClose, onSaved }: { user: { userId: string; name: string; modules?: string[] }; onClose: () => void; onSaved: () => void }) => {
    const { showToast } = useToast();
    const [value, setValue] = useState<string[]>(user.modules ?? ["PARCEL"]);
    const [busy, setBusy] = useState(false);
    const save = async () => {
        if (!value.length) { showToast("Give at least one module.", "error"); return; }
        setBusy(true);
        const r = await userService.setModules(user.userId, value);
        setBusy(false);
        if (!r.success) { showToast(r.message, "error"); return; }
        showToast(`Access updated for ${user.name}. It applies from their next sign-in.`, "success");
        onSaved();
    };
    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={onClose}>
            <div role="dialog" aria-modal="true" aria-label={`Access for ${user.name}`} className="w-full max-w-lg rounded-xl bg-white p-5 shadow-xl" onClick={(e) => e.stopPropagation()}>
                <div className="mb-3 flex items-center justify-between">
                    <h2 className="flex items-center gap-2 text-lg font-semibold"><KeyRound className="h-5 w-5 text-[#ea690c]" />Access for {user.name}</h2>
                    <button onClick={onClose} aria-label="Close" className="rounded p-1 hover:bg-gray-100"><X className="h-5 w-5" /></button>
                </div>
                <p className="mb-3 text-sm text-neutral-600">Each module is separate. Tick only what this person needs.</p>
                <ModulePicker value={value} onChange={setValue} />
                <div className="mt-5 flex justify-end gap-2">
                    <button onClick={onClose} className="rounded-lg border px-4 py-2 text-sm">Cancel</button>
                    <button onClick={save} disabled={busy} className="flex items-center gap-2 rounded-lg bg-[#ea690c] px-4 py-2 text-sm font-semibold text-white disabled:opacity-60">{busy && <Loader className="h-4 w-4 animate-spin" />}Save</button>
                </div>
            </div>
        </div>
    );
};
