import { useMemo, useState } from "react";
import { AlertTriangle, ChevronRight } from "lucide-react";
import fleetService from "../../services/fleetService";
import { DAY_MS, fleetKpis, replacementReview, serviceDue, VEHICLE_STATUS_LABEL } from "../../utils/fleetRules";
import { useFleet } from "./FleetHub";
import { Card, Empty, ErrorNote, Loading, Pill, Stat, Table, km, money, useLoad } from "./fleetUi";

const RANGES = [{ days: 7, label: "7 days" }, { days: 30, label: "30 days" }, { days: 90, label: "90 days" }];

export const FleetOverview = () => {
    const { officeId, settings, riders, go } = useFleet();
    const [days, setDays] = useState(30);
    const to = useMemo(() => Date.now(), [days]); // eslint-disable-line react-hooks/exhaustive-deps
    const from = to - days * DAY_MS;
    const dash = useLoad(() => fleetService.dashboard({ from, to, officeId }), [from, to, officeId]);
    const vehicles = useLoad(() => fleetService.listVehicles({ officeId }), [officeId]);
    const docs = useLoad(() => fleetService.listDocuments({ expiringWithinDays: settings.expiryReminderDays, officeId }), [officeId, settings.expiryReminderDays]);
    const pendingInspections = useLoad(() => fleetService.listInspections({ status: "SUBMITTED", officeId }), [officeId]);
    const approvals = useLoad(() => fleetService.listWorkOrders({ status: "AWAITING_APPROVAL,DONE", officeId }), [officeId]);
    const incidents = useLoad(() => fleetService.listIncidents({ status: "OPEN,HANDOVER_DONE,UNDER_REVIEW", officeId }), [officeId]);
    const transfers = useLoad(() => fleetService.listTransfers({ status: "IN_TRANSIT", officeId }), [officeId]);

    const now = Date.now();
    const vs = vehicles.data ?? [];
    const offRoad = vs.filter((v) => !["ACTIVE", "DISPOSED"].includes(v.status));
    const service = vs.filter((v) => v.status !== "DISPOSED").map((v) => ({ v, s: serviceDue(v, now, settings) })).filter((x) => x.s.state === "OVERDUE" || x.s.state === "DUE_SOON");
    const expiredDocs = (docs.data ?? []).filter((d) => (d.expiresOn ?? Infinity) < now);
    const expiringDocs = (docs.data ?? []).filter((d) => (d.expiresOn ?? Infinity) >= now);
    const notReadyRiders = riders.filter((r) => !r.inspection);

    const alerts: { tone: "red" | "amber"; text: string; tab: string; extra?: Record<string, string> }[] = [];
    if (pendingInspections.data?.length) alerts.push({ tone: "amber", text: `${pendingInspections.data.length} inspection${pendingInspections.data.length === 1 ? "" : "s"} waiting for you to verify`, tab: "today" });
    if (notReadyRiders.length) alerts.push({ tone: "amber", text: `${notReadyRiders.length} rider${notReadyRiders.length === 1 ? " hasn't" : "s haven't"} done today's inspection`, tab: "today" });
    if (expiredDocs.length) alerts.push({ tone: "red", text: `${expiredDocs.length} document${expiredDocs.length === 1 ? "" : "s"} expired`, tab: "vehicles", extra: { view: "documents" } });
    if (expiringDocs.length) alerts.push({ tone: "amber", text: `${expiringDocs.length} document${expiringDocs.length === 1 ? "" : "s"} expire within ${settings.expiryReminderDays} days`, tab: "vehicles", extra: { view: "documents" } });
    const awaiting = (approvals.data ?? []).filter((w) => w.status === "AWAITING_APPROVAL");
    const toVerify = (approvals.data ?? []).filter((w) => w.status === "DONE");
    if (awaiting.length) alerts.push({ tone: "amber", text: `${awaiting.length} repair quote${awaiting.length === 1 ? "" : "s"} waiting for approval`, tab: "repairs" });
    if (toVerify.length) alerts.push({ tone: "amber", text: `${toVerify.length} repair${toVerify.length === 1 ? "" : "s"} back from the workshop, needs checking`, tab: "repairs" });
    if (incidents.data?.length) alerts.push({ tone: "red", text: `${incidents.data.length} incident${incidents.data.length === 1 ? "" : "s"} still open`, tab: "incidents" });
    if (transfers.data?.length) alerts.push({ tone: "amber", text: `${transfers.data.length} vehicle${transfers.data.length === 1 ? "" : "s"} being transferred`, tab: "vehicles", extra: { view: "transfers" } });
    if (service.some((x) => x.s.state === "OVERDUE")) alerts.push({ tone: "red", text: `${service.filter((x) => x.s.state === "OVERDUE").length} vehicle${service.filter((x) => x.s.state === "OVERDUE").length === 1 ? "" : "s"} overdue for service`, tab: "repairs" });

    const k = dash.data ? fleetKpis(dash.data.kpi) : null;
    const flags = (dash.data?.vehicles ?? []).map((v) => ({ v, reasons: replacementReview(v) })).filter((x) => x.reasons.length);
    const p = (x: number | null | undefined, unit = "%") => (x == null ? "—" : `${x}${unit}`);

    return (
        <div className="space-y-4">
            <Card title="Needs attention">
                {alerts.length === 0 ? <Empty>Nothing needs attention right now.</Empty> : (
                    <ul className="divide-y divide-[#eef0f2]">
                        {alerts.map((a) => (
                            <li key={a.text}>
                                <button onClick={() => go(a.tab, a.extra)} className="flex w-full items-center gap-3 px-4 py-3 text-left text-sm hover:bg-gray-50">
                                    <AlertTriangle className={`h-4 w-4 shrink-0 ${a.tone === "red" ? "text-red-600" : "text-amber-600"}`} />
                                    <span className="flex-1">{a.text}</span>
                                    <ChevronRight className="h-4 w-4 text-gray-400" />
                                </button>
                            </li>
                        ))}
                    </ul>
                )}
            </Card>

            <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-sm font-semibold text-neutral-800">Fleet KPIs</h2>
                <div className="ml-auto flex gap-1">
                    {RANGES.map((r) => (
                        <button key={r.days} onClick={() => setDays(r.days)} className={`rounded-lg px-2.5 py-1 text-xs font-medium ${days === r.days ? "bg-neutral-900 text-white" : "bg-white ring-1 ring-[#e5e7eb]"}`}>{r.label}</button>
                    ))}
                </div>
            </div>
            {dash.loading && !dash.data ? <Loading /> : dash.error ? <ErrorNote message={dash.error} onRetry={dash.reload} /> : k && dash.data && (
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
                    <Stat label="Fleet availability" value={p(k.availabilityPct)} hint={`${dash.data.kpi.availableVehicles} of ${dash.data.kpi.activeVehicles} roadworthy`} tone={(k.availabilityPct ?? 100) < 80 ? "amber" : "green"} />
                    <Stat label="Inspection compliance" value={p(k.inspectionCompliancePct)} hint="Target 100%" tone={(k.inspectionCompliancePct ?? 100) < 100 ? "amber" : "green"} />
                    <Stat label="Service on time" value={p(k.pmCompliancePct)} hint={`${dash.data.kpi.servicesOnTime} of ${dash.data.kpi.servicesScheduled} services`} />
                    <Stat label="Breakdowns / 1,000 km" value={p(k.breakdownsPer1000Km, "")} hint={`${dash.data.kpi.breakdowns} breakdowns, ${km(dash.data.kpi.distanceKm)}`} />
                    <Stat label="Accidents / 10,000 km" value={p(k.accidentsPer10000Km, "")} hint={`${dash.data.kpi.accidents} accidents`} tone={dash.data.kpi.accidents ? "red" : undefined} />
                    <Stat label="Maintenance per vehicle" value={money(k.maintenanceCostPerAsset)} hint={`${money(dash.data.kpi.maintenanceCost)} total`} />
                    <Stat label="Fuel cost per km" value={k.fuelCostPerKm == null ? "—" : `GHS ${k.fuelCostPerKm.toFixed(2)}`} hint={`${money(dash.data.kpi.fuelCost)} fuel`} />
                    <Stat label="Downtime" value={`${dash.data.kpi.downtimeHours} h`} hint="Vehicles off the road for repair" />
                    <Stat label="Utilisation" value={p(k.utilisationPct)} hint="Days used ÷ days available" />
                    <Stat label="Repeat defects" value={p(k.repeatDefectPct)} hint="Came back after repair" tone={(k.repeatDefectPct ?? 0) > 10 ? "amber" : undefined} />
                </div>
            )}

            <div className="grid gap-4 lg:grid-cols-2">
                <Card title="Off the road">
                    {vehicles.loading && !vehicles.data ? <Loading /> : offRoad.length === 0 ? <Empty>Every vehicle is in service.</Empty> : (
                        <ul className="divide-y divide-[#eef0f2]">
                            {offRoad.map((v) => (
                                <li key={v.id}>
                                    <button onClick={() => go("vehicles", { vehicle: v.id })} className="flex w-full items-center gap-3 px-4 py-2.5 text-left text-sm hover:bg-gray-50">
                                        <span className="font-medium">{v.assetId}</span>
                                        <Pill tone={v.status === "RESTRICTED" ? "amber" : v.status === "IN_TRANSIT" || v.status === "IN_REPAIR" ? "blue" : "red"}>{VEHICLE_STATUS_LABEL[v.status]}</Pill>
                                        <span className="min-w-0 flex-1 truncate text-xs text-[#6b7280]">{v.statusReason}</span>
                                    </button>
                                </li>
                            ))}
                        </ul>
                    )}
                </Card>
                <Card title="Service due">
                    {service.length === 0 ? <Empty>No services due soon.</Empty> : (
                        <ul className="divide-y divide-[#eef0f2]">
                            {service.map(({ v, s }) => (
                                <li key={v.id} className="flex items-center gap-3 px-4 py-2.5 text-sm">
                                    <span className="font-medium">{v.assetId}</span>
                                    <Pill tone={s.state === "OVERDUE" ? "red" : "amber"}>{s.state === "OVERDUE" ? "Overdue" : "Due soon"}</Pill>
                                    <span className="flex-1 text-xs text-[#6b7280]">
                                        {s.kmLeft != null && (s.kmLeft <= 0 ? `${km(-s.kmLeft)} over` : `${km(s.kmLeft)} left`)}
                                        {s.daysLeft != null && ` · ${s.daysLeft <= 0 ? `${-s.daysLeft} days late` : `${s.daysLeft} days left`}`}
                                    </span>
                                    <button onClick={() => go("repairs", { newService: v.id })} className="text-xs font-medium text-[#ea690c]">Book service</button>
                                </li>
                            ))}
                        </ul>
                    )}
                </Card>
            </div>

            {dash.data && (
                <Card title="Cost and use by vehicle" actions={flags.length ? <Pill tone="red">{flags.length} to review: repair or replace</Pill> : undefined}>
                    <Table head={["Vehicle", "Distance", "Fuel", "Maintenance", "Repairs (12 mo)", "Downtime", "Days used", "Review"]}>
                        {dash.data.vehicles.map((v) => {
                            const reasons = replacementReview(v);
                            return (
                                <tr key={v.vehicleId} className="hover:bg-gray-50">
                                    <td className="px-3 py-2"><button onClick={() => go("vehicles", { vehicle: v.vehicleId })} className="font-medium text-[#ea690c]">{v.assetId}</button><div className="text-xs text-[#6b7280]">{v.officeName}</div></td>
                                    <td className="px-3 py-2">{km(v.distanceKm)}</td>
                                    <td className="px-3 py-2">{money(v.fuelCost)}</td>
                                    <td className="px-3 py-2">{money(v.maintenanceCost)}</td>
                                    <td className="px-3 py-2">{money(v.repairCost12m)}</td>
                                    <td className="px-3 py-2">{v.downtimeHours} h</td>
                                    <td className="px-3 py-2">{v.daysUsed}</td>
                                    <td className="px-3 py-2 text-xs">{reasons.length ? <span className="text-red-700">Review: {reasons.join("; ")}</span> : <span className="text-[#6b7280]">—</span>}</td>
                                </tr>
                            );
                        })}
                    </Table>
                </Card>
            )}
        </div>
    );
};
