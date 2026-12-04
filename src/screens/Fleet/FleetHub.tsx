/**
 * Fleet & rider operations (SOP Volume 7) for managers (own station) and admins (all stations).
 */
import { createContext, useContext, useMemo, type ReactNode } from "react";
import { useSearchParams } from "react-router-dom";
import { AlertTriangle, Bike, ClipboardCheck, Fuel, Gauge, Settings2, Users, Wrench } from "lucide-react";
import { useStation } from "../../contexts/StationContext";
import { useLocation as useLocations } from "../../contexts/LocationContext";
import fleetService, { fleetScopeOf, type FleetScope } from "../../services/fleetService";
import { DEFAULT_FLEET_SETTINGS, type FleetSettings, type RiderReadinessRow } from "../../utils/fleetRules";
import { useLoad } from "./fleetUi";
import { FleetOverview } from "./FleetOverview";
import { FleetToday } from "./FleetToday";
import { FleetVehicles } from "./FleetVehicles";
import { FleetRepairs } from "./FleetRepairs";
import { FleetIncidents } from "./FleetIncidents";
import { FleetFuel } from "./FleetFuel";
import { FleetRiders } from "./FleetRiders";
import { FleetSettingsPanel } from "./FleetSettings";

interface FleetCtx {
    scope: FleetScope;
    isAdmin: boolean;
    officeId?: string;
    settings: FleetSettings;
    reloadSettings: () => void;
    riders: RiderReadinessRow[];
    reloadRiders: () => void;
    stations: { id: string; name: string }[];
    go: (tab: string, extra?: Record<string, string>) => void;
}
const Ctx = createContext<FleetCtx | null>(null);
export const useFleet = () => {
    const c = useContext(Ctx);
    if (!c) throw new Error("useFleet outside FleetHub");
    return c;
};

const TABS: { key: string; label: string; icon: ReactNode }[] = [
    { key: "overview", label: "Overview", icon: <Gauge className="h-4 w-4" /> },
    { key: "today", label: "Today", icon: <ClipboardCheck className="h-4 w-4" /> },
    { key: "vehicles", label: "Vehicles", icon: <Bike className="h-4 w-4" /> },
    { key: "repairs", label: "Defects & repairs", icon: <Wrench className="h-4 w-4" /> },
    { key: "incidents", label: "Incidents", icon: <AlertTriangle className="h-4 w-4" /> },
    { key: "fuel", label: "Fuel", icon: <Fuel className="h-4 w-4" /> },
    { key: "riders", label: "Riders", icon: <Users className="h-4 w-4" /> },
    { key: "settings", label: "Rules", icon: <Settings2 className="h-4 w-4" /> },
];

export const FleetHub = () => {
    const { userRole } = useStation();
    const { stations } = useLocations();
    const scope = fleetScopeOf(userRole);
    const isAdmin = scope === "admin";
    const [params, setParams] = useSearchParams();
    const tab = TABS.some((t) => t.key === params.get("tab")) ? params.get("tab")! : "overview";
    const officeId = isAdmin ? params.get("office") || undefined : undefined;

    const settings = useLoad(() => fleetService.getSettings(), []);
    const riders = useLoad(() => fleetService.readiness({ officeId }), [officeId]);

    const go = (t: string, extra: Record<string, string> = {}) => {
        const next = new URLSearchParams();
        next.set("tab", t);
        if (officeId) next.set("office", officeId);
        Object.entries(extra).forEach(([k, v]) => next.set(k, v));
        setParams(next);
    };

    const value = useMemo<FleetCtx>(() => ({
        scope, isAdmin, officeId,
        settings: settings.data ?? DEFAULT_FLEET_SETTINGS, reloadSettings: settings.reload,
        riders: riders.data ?? [], reloadRiders: riders.reload,
        stations: (stations ?? []).map((s: any) => ({ id: s.id, name: s.name })),
        go,
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }), [scope, isAdmin, officeId, settings.data, riders.data, stations]);

    return (
        <Ctx.Provider value={value}>
            <div className="mx-auto max-w-7xl space-y-4 px-4 py-5 sm:px-6 lg:px-8">
                <div className="flex flex-wrap items-center gap-3">
                    <div className="-mx-1 flex min-w-0 max-w-full basis-full gap-1 overflow-x-auto px-1 pb-1 lg:basis-0 lg:flex-1" role="tablist">
                        {TABS.map((t) => (
                            <button key={t.key} role="tab" aria-selected={tab === t.key} onClick={() => go(t.key)}
                                className={`flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${tab === t.key ? "bg-[#ea690c] text-white" : "bg-white text-neutral-700 ring-1 ring-[#e5e7eb] hover:bg-orange-50"}`}>
                                {t.icon}{t.label}
                            </button>
                        ))}
                    </div>
                    {isAdmin && (
                        <select aria-label="Station" value={officeId ?? ""} onChange={(e) => { const n = new URLSearchParams(params); if (e.target.value) n.set("office", e.target.value); else n.delete("office"); setParams(n); }}
                            className="h-9 w-full rounded-lg border border-[#d1d1d1] bg-white px-2 text-sm lg:w-auto">
                            <option value="">All stations</option>
                            {value.stations.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                        </select>
                    )}
                </div>
                {settings.error && settings.error.includes("aren't available") && (
                    <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
                        The fleet features need the new backend endpoints (see the fleet backend spec). Until they're live, these pages can't load or save anything.
                    </div>
                )}
                {tab === "overview" && <FleetOverview />}
                {tab === "today" && <FleetToday />}
                {tab === "vehicles" && <FleetVehicles />}
                {tab === "repairs" && <FleetRepairs />}
                {tab === "incidents" && <FleetIncidents />}
                {tab === "fuel" && <FleetFuel />}
                {tab === "riders" && <FleetRiders />}
                {tab === "settings" && <FleetSettingsPanel />}
            </div>
        </Ctx.Provider>
    );
};

export default FleetHub;
