/**
 * Contact centre for parcel customers: outbound work queue, inbound calls, complaints with deadlines, supervision,
 * call quality and the scripts and messages agents use. With the server's telephonyEnabled on, calls go through the
 * phone provider (docs/CONTACT_CENTRE_TELEPHONY_SPEC.md); otherwise, or when the provider is down, agents call from
 * their own phone with tel: links. The hub owns the live call, so changing section never ends it.
 */
import { createContext, useContext, useEffect, useMemo } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { FileText } from "lucide-react";
import { useStation } from "../../contexts/StationContext";
import { useToast } from "../../components/ui/toast";
import { useLocation as useLocations } from "../../contexts/LocationContext";
import contactService, { type AgentRow } from "../../services/contactService";
import { DEFAULT_CC_SETTINGS, type CcSettings } from "../../utils/ccRules";
import { setUnsaved, unsavedMessage } from "../../utils/unsavedGuard";
import { useLoad } from "../Fleet/fleetUi";
import type { CallContext } from "./CcCall";
import { clearDrafts, draftScope, useDraft } from "./ccDraft";
import { CC_SECTIONS, ccRoleOf } from "./ccSections";
import { CcWorkspace } from "./CcWorkspace";
import { CcTickets } from "./CcTickets";
import { CcBoard } from "./CcBoard";
import { CcQuality } from "./CcQuality";
import { CcReports } from "./CcReports";
import { CcKnowledge } from "./CcKnowledge";
import { CcTemplates } from "./CcTemplates";
import { CcRules } from "./CcRules";
import { CcCalls } from "./CcCalls";
import { AgentStatusBar, CallBar, IncomingBanner, NotifyPrompt, SampleCallControls, usePhone, type Phone } from "./ccPhone";
import { telephonyOf } from "../../utils/ccCalls";

interface CcCtx {
    isAgent: boolean;
    isSupervisor: boolean;
    isAdmin: boolean;
    /** Admin's station filter (managers are scoped by the server). */
    officeId?: string;
    myName: string;
    settings: CcSettings;
    reloadSettings: () => void;
    agents: AgentRow[];
    reloadAgents: () => void;
    /** This agent's own row, when the user is an agent. */
    me: AgentRow | null;
    stations: { id: string; name: string }[];
    go: (section: string, extra?: Record<string, string>) => void;
    /** The call in progress. It lives here so that changing section or refreshing doesn't lose it. */
    call: CallContext | null;
    setCall: (c: CallContext | null) => void;
    /** Where this user's drafts are stored. */
    drafts: string;
    /** Calls through the phone provider. */
    phone: Phone;
}
const Ctx = createContext<CcCtx | null>(null);
export const useCc = () => {
    const c = useContext(Ctx);
    if (!c) throw new Error("useCc outside CcHub");
    return c;
};

export const CcHub = () => {
    const { userRole, currentUser } = useStation();
    const { stations } = useLocations();
    const role = ccRoleOf(userRole);
    const [params, setParams] = useSearchParams();
    const navigate = useNavigate();
    const { section } = useParams();
    const tab = CC_SECTIONS.some((s) => s.key === section && (s.audience === "all" || role.isSupervisor)) ? section! : "workspace";
    const officeId = role.isAdmin ? params.get("office") || undefined : undefined;

    const settings = useLoad(() => contactService.getSettings(), []);
    const agents = useLoad(() => contactService.agents({ officeId }), [officeId]);
    const myName = currentUser?.name ?? "";

    const drafts = draftScope(currentUser?.id || myName);
    const [call, setCall] = useDraft<CallContext | null>(`${drafts}call`, null);
    const { showToast } = useToast();
    const phone = usePhone({ settings: settings.data ?? {}, isAgent: role.isAgent, showToast });
    const pc = phone.call;

    // The server says there's a call (after a refresh, on another tab, or an incoming call just answered):
    // open its panel so the outcome can be saved.
    useEffect(() => {
        if (!pc || call) return;
        const inbound = pc.direction === "INBOUND";
        if (inbound && !pc.answeredAt) return;
        if (!inbound && !pc.taskId) return; // a ticket call: the call bar leads back to the ticket
        setCall({ kind: inbound ? "INBOUND" : pc.taskKind ?? "INBOUND", phone: pc.customerPhone, customerName: pc.customerName ?? "", parcelId: pc.parcelId, taskId: pc.taskId, callId: pc.id });
        if (inbound) go("workspace");
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [pc?.id, pc?.answeredAt, !!call]);

    // While a call is unsaved: warn before the tab closes, before logging out and before leaving the contact centre.
    const unsaved = !!call || !!pc;
    useEffect(() => {
        if (!unsaved) return;
        setUnsaved("You have a call without a saved outcome. Leave anyway?", () => clearDrafts(drafts));
        const onUnload = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ""; };
        const onClick = (e: MouseEvent) => {
            const a = (e.target as HTMLElement).closest?.("a[href]") as HTMLAnchorElement | null;
            // tel: links, new tabs and pages inside /cc keep the call.
            if (!a || a.target === "_blank" || e.ctrlKey || e.metaKey || a.origin !== window.location.origin || a.pathname.startsWith("/cc")) return;
            if (!window.confirm(unsavedMessage() ?? "")) { e.preventDefault(); e.stopPropagation(); }
        };
        window.addEventListener("beforeunload", onUnload);
        document.addEventListener("click", onClick, true);
        return () => {
            setUnsaved(null);
            window.removeEventListener("beforeunload", onUnload);
            document.removeEventListener("click", onClick, true);
        };
    }, [unsaved, drafts]);

    const go = (s: string, extra: Record<string, string> = {}) => {
        const next = new URLSearchParams();
        if (officeId) next.set("office", officeId);
        Object.entries(extra).forEach(([k, v]) => next.set(k, v));
        navigate({ pathname: `/cc/${s}`, search: next.toString() ? `?${next}` : "" });
    };

    const value = useMemo<CcCtx>(() => ({
        ...role, officeId, myName,
        settings: settings.data ?? DEFAULT_CC_SETTINGS, reloadSettings: settings.reload,
        agents: agents.data ?? [], reloadAgents: agents.reload,
        me: role.isAgent ? (agents.data ?? []).find((a) => a.name === myName) ?? null : null,
        stations: (stations ?? []).map((s: any) => ({ id: s.id, name: s.name })),
        go, call, setCall, drafts, phone,
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }), [role.isAgent, role.isSupervisor, role.isAdmin, officeId, myName, settings.data, agents.data, stations, params, call, drafts, phone]);

    return (
        <Ctx.Provider value={value}>
            <div className="mx-auto max-w-7xl space-y-4 px-4 py-5 sm:px-6 lg:px-8">
                {(role.isAdmin || role.isAgent) && (
                    <div className="flex flex-wrap items-start justify-end gap-2">
                        {role.isAgent && <div className="min-w-0 flex-1"><AgentStatusBar phone={phone} fallbackStatus={value.me} onChanged={agents.reload} /></div>}
                        {role.isAdmin && <select aria-label="Station" value={officeId ?? ""} onChange={(e) => { const n = new URLSearchParams(params); if (e.target.value) n.set("office", e.target.value); else n.delete("office"); setParams(n); }}
                            className="h-9 w-full rounded-lg border border-[#d1d1d1] bg-white px-2 text-sm sm:w-64">
                            <option value="">All stations</option>
                            {value.stations.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                        </select>}
                    </div>
                )}
                {role.isAgent && phone.enabled && (phone.me?.device?.mode ?? "BROWSER") === "BROWSER" && <NotifyPrompt />}
                <IncomingBanner phone={phone} />
                {pc && !(tab === "workspace" && call) && !(tab === "tickets" && params.get("ticket") === pc.ticketId && !pc.taskId) && (
                    <CallBar phone={phone} wrapUpSeconds={telephonyOf(value.settings).wrapUpSeconds}
                        onBack={() => (pc.taskId || pc.direction === "INBOUND" ? go("workspace") : go("tickets", { ticket: pc.ticketId ?? "" }))} />
                )}
                {settings.error && settings.error.includes("isn't available") && (
                    <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
                        <FileText className="mt-0.5 h-4 w-4 shrink-0" />
                        The contact centre needs the new backend endpoints (see the contact centre backend spec). Until they're live, use the classic call screens.
                    </div>
                )}
                {tab === "workspace" && <CcWorkspace />}
                {tab === "tickets" && <CcTickets />}
                {tab === "board" && <CcBoard />}
                {tab === "quality" && <CcQuality />}
                {tab === "reports" && <CcReports />}
                {tab === "knowledge" && <CcKnowledge />}
                {tab === "templates" && <CcTemplates />}
                {tab === "rules" && role.isSupervisor && <CcRules />}
                {tab === "calls" && role.isSupervisor && <CcCalls />}
                {role.isAgent && tab === "workspace" && phone.enabled && <SampleCallControls />}
            </div>
        </Ctx.Provider>
    );
};

export default CcHub;
