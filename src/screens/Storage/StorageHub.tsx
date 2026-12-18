/**
 * Storage Hub (docs/STORAGE_HUB_BACKEND_SPEC.md): luggage and item storage for students at universities and hostels.
 * Works inside ParcelFlow (a company with Storage switched on) and on its own (a storage-only organisation).
 * What each person can do comes from their storage roles (GET /me), not their ParcelFlow role.
 */
import { createContext, lazy, useContext, useEffect, useMemo, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { Building2, Lock } from "lucide-react";
import { RouteSuspense } from "../../components/RouteSuspense";
import storageService, { type Facility, type StorageMe } from "../../services/storageService";
import { DEFAULT_POLICY, STORAGE_ROLE_LABEL, can as canDo, type StorageAction, type StorageLocation, type StoragePolicy } from "../../utils/storageRules";
import { ErrorNote, Loading, Pill, useLoad } from "../Fleet/fleetUi";
import { STORAGE_SECTIONS } from "./storageSections";

const StorageDashboard = lazy(() => import("./StorageDashboard").then((m) => ({ default: m.StorageDashboard })));
const StorageFind = lazy(() => import("./StorageFind").then((m) => ({ default: m.StorageFind })));
const StorageIntake = lazy(() => import("./StorageIntake").then((m) => ({ default: m.StorageIntake })));
const StorageRelease = lazy(() => import("./StorageRelease").then((m) => ({ default: m.StorageRelease })));
const StorageBookings = lazy(() => import("./StorageBookings").then((m) => ({ default: m.StorageBookings })));
const StorageItems = lazy(() => import("./StorageItems").then((m) => ({ default: m.StorageItems })));
const StorageMove = lazy(() => import("./StorageMove").then((m) => ({ default: m.StorageMove })));
const StorageExceptions = lazy(() => import("./StorageExceptions").then((m) => ({ default: m.StorageExceptions })));
const StorageApprovals = lazy(() => import("./StorageApprovals").then((m) => ({ default: m.StorageApprovals })));
const StorageCounts = lazy(() => import("./StorageCounts").then((m) => ({ default: m.StorageCounts })));
const StorageReports = lazy(() => import("./StorageReports").then((m) => ({ default: m.StorageReports })));
const StorageAudit = lazy(() => import("./StorageAudit").then((m) => ({ default: m.StorageAudit })));
const StorageSettings = lazy(() => import("./StorageSettings").then((m) => ({ default: m.StorageSettings })));
const StorageStaff = lazy(() => import("./StorageStaff").then((m) => ({ default: m.StorageStaff })));

interface StorageCtx {
    me: StorageMe;
    can: (a: StorageAction) => boolean;
    supervisor: boolean;
    facilities: Facility[];
    /** The facility chosen at the top ("" = all the user's facilities). */
    facilityId: string;
    facility: Facility | null;
    facilityName: (id: string) => string;
    policyOf: (facilityId: string) => StoragePolicy;
    reloadPolicies: () => void;
    /** Locations of the chosen facility (empty when "all"). */
    locations: StorageLocation[];
    reloadLocations: () => void;
    reloadMe: () => void;
    go: (section: string, extra?: Record<string, string>) => void;
}
const Ctx = createContext<StorageCtx | null>(null);
export const useStorage = () => {
    const c = useContext(Ctx);
    if (!c) throw new Error("useStorage outside StorageHub");
    return c;
};

/** Pages that work on one facility at a time. */
const ONE_FACILITY = ["intake", "move", "counts"];

export const StorageHub = () => {
    const [meTick, setMeTick] = useState(0);
    const me = useLoad(() => storageService.meCached(meTick > 0), [meTick]);
    const [params, setParams] = useSearchParams();
    const navigate = useNavigate();
    const { section = "dashboard" } = useParams();
    const facilities = me.data?.facilities ?? [];
    const chosen = params.get("f") ?? "";
    const facilityId = facilities.some((f) => f.id === chosen) ? chosen : facilities.length === 1 ? facilities[0].id : "";

    const [policies, setPolicies] = useState<Record<string, StoragePolicy>>({});
    const [policyTick, setPolicyTick] = useState(0);
    useEffect(() => {
        if (!facilities.length) return;
        let live = true;
        Promise.all(facilities.map((f) => storageService.getPolicy(f.id).then((r) => [f.id, r.success ? r.data : DEFAULT_POLICY] as const))).then((pairs) => {
            if (live) setPolicies(Object.fromEntries(pairs));
        });
        return () => { live = false; };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [facilities.map((f) => f.id).join(), policyTick]);

    const locations = useLoad(() => (facilityId ? storageService.listLocations(facilityId) : Promise.resolve({ success: true as const, data: [] as StorageLocation[] })), [facilityId]);

    const go = (s: string, extra: Record<string, string> = {}) => {
        const next = new URLSearchParams();
        if (chosen) next.set("f", chosen);
        Object.entries(extra).forEach(([k, v]) => next.set(k, v));
        navigate({ pathname: `/storage/${s}`, search: next.toString() ? `?${next}` : "" });
    };

    const value = useMemo<StorageCtx | null>(() => {
        if (!me.data) return null;
        const roles = me.data.roles;
        return {
            me: me.data, can: (a) => canDo(roles, a), supervisor: canDo(roles, "approveOverride"),
            facilities, facilityId, facility: facilities.find((f) => f.id === facilityId) ?? null,
            facilityName: (id) => facilities.find((f) => f.id === id)?.name ?? "",
            policyOf: (id) => policies[id] ?? DEFAULT_POLICY, reloadPolicies: () => setPolicyTick((t) => t + 1),
            locations: locations.data ?? [], reloadLocations: locations.reload, reloadMe: () => setMeTick((t) => t + 1), go,
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [me.data, facilityId, policies, locations.data, params]);

    if (me.loading && !me.data) return <Loading />;
    if (me.error || !value) {
        return (
            <div className="mx-auto max-w-xl px-4 py-16 text-center">
                <Lock className="mx-auto h-10 w-10 text-gray-400" />
                <h1 className="mt-3 text-lg font-semibold">Storage Hub isn't open to you</h1>
                <ErrorNote message={me.error ?? "No storage role."} onRetry={() => setMeTick((t) => t + 1)} />
                <p className="text-sm text-[#6b7280]">An administrator can give you a storage role under Storage Hub → Staff & roles.</p>
            </div>
        );
    }

    const def = STORAGE_SECTIONS.find((s) => s.key === section);
    const allowed = def && (!def.action || value.can(def.action));
    const needsFacility = ONE_FACILITY.includes(section) && !facilityId;
    const body = !allowed ? <ErrorNote message="Your storage role doesn't include this page." /> : needsFacility ? <ChooseFacility /> : (() => {
        switch (section) {
            case "find": return <StorageFind />;
            case "intake": return <StorageIntake />;
            case "release": return <StorageRelease />;
            case "bookings": return <StorageBookings />;
            case "items": return <StorageItems />;
            case "move": return <StorageMove />;
            case "exceptions": return <StorageExceptions />;
            case "approvals": return <StorageApprovals />;
            case "counts": return <StorageCounts />;
            case "reports": return <StorageReports />;
            case "audit": return <StorageAudit />;
            case "settings": return <StorageSettings />;
            case "staff": return <StorageStaff />;
            default: return <StorageDashboard />;
        }
    })();

    return (
        <Ctx.Provider value={value}>
            <div className="mx-auto max-w-7xl space-y-4 px-4 py-5 sm:px-6 lg:px-8">
                <div className="flex flex-wrap items-center gap-2">
                    <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5 text-xs text-[#6b7280]">
                        <span className="font-medium text-neutral-800">{value.me.org.name}</span>
                        {value.me.roles.map((r) => <Pill key={r} tone="blue">{STORAGE_ROLE_LABEL[r]}</Pill>)}
                    </div>
                    {facilities.length > 1 && (
                        <label className="flex w-full items-center gap-2 sm:w-auto">
                            <Building2 className="h-4 w-4 text-gray-500" />
                            <select aria-label="Facility" value={facilityId} onChange={(e) => { const n = new URLSearchParams(params); if (e.target.value) n.set("f", e.target.value); else n.delete("f"); setParams(n); }}
                                className="h-9 w-full rounded-lg border border-[#d1d1d1] bg-white px-2 text-sm sm:w-64">
                                <option value="">All facilities</option>
                                {facilities.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
                            </select>
                        </label>
                    )}
                </div>
                {!facilities.length && !value.can("settings") ? <ErrorNote message="You aren't assigned to a storage facility yet. A company admin creates facilities in Storage Hub → Settings, then adds you to one on the Staff page." />
                    : !facilities.length && section !== "settings" && section !== "staff" ? <FirstFacility /> : <RouteSuspense>{body}</RouteSuspense>}
            </div>
        </Ctx.Provider>
    );
};

const ChooseFacility = () => {
    const { facilities, go } = useStorage();
    const { section = "dashboard" } = useParams();
    return (
        <div className="rounded-xl border border-dashed bg-white p-6 text-center">
            <p className="text-sm font-medium">Which facility are you working at?</p>
            <div className="mt-3 flex flex-wrap justify-center gap-2">
                {facilities.map((f) => <button key={f.id} onClick={() => go(section, { f: f.id })} className="rounded-lg border px-4 py-2 text-sm hover:border-[#ea690c] hover:bg-orange-50">{f.name}</button>)}
            </div>
        </div>
    );
};

const FirstFacility = () => {
    const { go } = useStorage();
    return (
        <div className="rounded-xl border border-dashed bg-white p-8 text-center">
            <Building2 className="mx-auto h-10 w-10 text-[#ea690c]" />
            <h2 className="mt-2 text-base font-semibold">Set up your first storage facility</h2>
            <p className="mx-auto mt-1 max-w-md text-sm text-[#6b7280]">Add the facility, its rooms and shelves, and the rules it follows. Then invite your staff.</p>
            <button onClick={() => go("settings")} className="mt-4 rounded-lg bg-[#ea690c] px-4 py-2 text-sm font-medium text-white">Add a facility</button>
        </div>
    );
};
