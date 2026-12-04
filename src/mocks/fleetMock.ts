/**
 * Sample-data answers for the proposed fleet endpoints (docs/FLEET_BACKEND_SPEC.md), for
 * /api-admin/fleet, /api-frontdesk/fleet and /api-rider/fleet. Demo rider: 0200000005 (Kwame).
 * Also enforces the same rules the backend must: inspection policy on check-out and on assigning
 * parcels, approval limit on repairs, documents blocking dispatch.
 */
import {
    DAY_MS, DEFAULT_FLEET_SETTINGS, approverFor, dispositionOf, docsBlocking, evaluateReadiness, isAfterHours, itemByKey, requiredDocStates,
    workOrderTotal, type DefectCategory, type FleetDocument, type FleetSettings, type FuelEntry, type InspectionItemResult, type RiderMetrics,
    type RiderReadinessRow, type Severity, ALL_ITEMS,
} from "../utils/fleetRules";
import type { Checkout, Defect, Disposal, Incident, Inspection, Observation, Transfer, Vehicle, VehicleEvent, WorkOrder } from "../services/fleetService";

type Handler = (ctx: { params: URLSearchParams; body: any; match: RegExpMatchArray; config?: any }) => unknown;
type On = (method: string, pattern: RegExp, handler: Handler) => void;

interface Ctx {
    riders: { userId: string; name: string; phoneNumber: string; officeId: string }[];
    offices: { id: string; name: string }[];
    homeOfficeId: string;
    assignments: { assignmentId: string; riderId: string; status: string; parcels: any[] }[];
}

const NOW = Date.now();
const startOfDay = (t = Date.now()) => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };
const today = () => startOfDay();
const fail = (status: number, message: string, data?: Record<string, string>) => { throw { status, message, data }; };

export const fleetState = {
    settings: { ...DEFAULT_FLEET_SETTINGS } as FleetSettings,
    vehicles: [] as Vehicle[],
    documents: [] as FleetDocument[],
    inspections: [] as Inspection[],
    checkouts: [] as Checkout[],
    defects: [] as Defect[],
    workOrders: [] as WorkOrder[],
    incidents: [] as Incident[],
    transfers: [] as Transfer[],
    disposals: [] as Disposal[],
    fuel: [] as FuelEntry[],
    observations: [] as Observation[],
    events: [] as (VehicleEvent & { vehicleId: string })[],
};

let assertAssignable: (riderId: string) => void = () => {};
/** Used by the mock assign-parcels endpoint: throws 409 when fleet rules forbid assigning to this rider. */
export const fleetCheckAssignable = (riderId: string) => assertAssignable(riderId);

export const registerFleet = (on: On, ctx: Ctx) => {
    const S = fleetState;
    const officeName = (id?: string) => ctx.offices.find((o) => o.id === id)?.name ?? "";
    const riderName = (id?: string | null) => ctx.riders.find((r) => r.userId === id)?.name ?? "";
    let seq = 100;
    const id = (p: string) => `${p}-${++seq}`;
    const ref = (p: string, list: unknown[]) => `${p}-${String(list.length + 1).padStart(4, "0")}`;
    const event = (vehicleId: string, kind: string, text: string, byName?: string) => S.events.unshift({ vehicleId, at: Date.now(), kind, text, byName });

    // ── Seed ────────────────────────────────────────────────────
    const otherOffice = ctx.offices.find((o) => o.id !== ctx.homeOfficeId)?.id ?? ctx.homeOfficeId;
    const seedVehicles: [string, string, string, string, number, string | null, string][] = [
        ["MM-MC-001", "Honda", "Ace CB125", "M-21-GR 4410", 18420, "rider-1", ctx.homeOfficeId],
        ["MM-MC-002", "Bajaj", "Boxer 150", "M-22-GR 1187", 23110, "rider-2", ctx.homeOfficeId],
        ["MM-MC-003", "Haojue", "HJ125-8", "M-22-GR 7730", 31050, "rider-3", ctx.homeOfficeId],
        ["MM-MC-004", "Honda", "Ace CB125", "M-23-GR 2206", 9600, "rider-4", ctx.homeOfficeId],
        ["MM-MC-005", "Bajaj", "Boxer 150", "M-23-GR 5521", 14250, "rider-5", ctx.homeOfficeId],
        ["MM-MC-006", "Royal", "RY125", "M-20-GR 9902", 48700, null, ctx.homeOfficeId],
        ["MM-TC-001", "Apsonic", "Aspire Tricycle", "M-23-GR 3318", 12030, null, ctx.homeOfficeId],
        ["MM-MC-007", "Honda", "Ace CB125", "M-24-AS 1104", 5200, null, otherOffice],
    ];
    seedVehicles.forEach(([assetId, make, model, plate, odo, rider, office], i) => {
        const v: Vehicle = {
            id: `veh-${i + 1}`, assetId, type: assetId.includes("TC") ? "TRICYCLE" : "MOTORCYCLE", make, model, year: 2020 + (i % 4), colour: "Red",
            plateNumber: plate, chassisNumber: `LBP${(9837261 + i * 7919).toString(36).toUpperCase()}`, engineNumber: `E${100200 + i * 311}`,
            acquiredOn: NOW - (400 + i * 90) * DAY_MS, purchasePrice: assetId.includes("TC") ? 32000 : 16500 + (i % 3) * 1500, ownership: i === 4 ? "FINANCED" : "OWNED",
            financier: i === 4 ? "Fidelity Asset Finance" : null, officeId: office, officeName: officeName(office), status: "ACTIVE",
            trackerId: `TSP-${8812000 + i}`, trackerImei: `8680${(330120000 + i * 13).toString()}`, odometerKm: odo,
            lastServiceKm: i === 5 ? odo - 3400 : odo - 900 - i * 300, lastServiceAt: NOW - (20 + i * 9) * DAY_MS, serviceIntervalKm: 3000, serviceIntervalDays: 90,
            expectedLifeKm: 80000, expectedLifeMonths: 48, defaultRiderId: rider, defaultRiderName: riderName(rider), photos: [], notes: null, createdAt: NOW - 400 * DAY_MS,
        };
        S.vehicles.push(v);
        event(v.id, "REGISTERED", `Registered at ${v.officeName}`, "Abena Owusu");
        const docDays: Record<string, number> = { INSURANCE: 200 - i * 25, ROADWORTHY: 120 - i * 20 };
        if (i === 2) docDays.INSURANCE = 12; // expiring soon
        if (i === 5) docDays.ROADWORTHY = -6; // expired
        for (const [type, days] of Object.entries(docDays)) {
            S.documents.push({ id: id("doc"), ownerType: "VEHICLE", ownerId: v.id, ownerName: v.assetId, docType: type as any, number: `${type.slice(0, 3)}-${2026}${i}${days}`.replace("-", ""), issuedOn: NOW - (365 - days) * DAY_MS, expiresOn: NOW + days * DAY_MS, verifiedByName: "Kofi Mensah", verifiedAt: NOW - 30 * DAY_MS });
        }
        S.documents.push({ id: id("doc"), ownerType: "VEHICLE", ownerId: v.id, ownerName: v.assetId, docType: "REGISTRATION", number: plate, expiresOn: null, verifiedByName: "Kofi Mensah" });
    });
    S.vehicles[5].status = "RESTRICTED";
    S.vehicles[5].statusReason = "Roadworthy certificate expired";
    ctx.riders.forEach((r, i) => {
        S.documents.push({ id: id("doc"), ownerType: "RIDER", ownerId: r.userId, ownerName: r.name, docType: "DRIVING_LICENCE", number: `GHA-DL-${4410020 + i * 77}`, issuedOn: NOW - 800 * DAY_MS, expiresOn: NOW + (i === 3 ? 18 : 300 + i * 40) * DAY_MS, verifiedByName: "Kofi Mensah", verifiedAt: NOW - 90 * DAY_MS });
    });

    // Fuel history: about every 4 days per vehicle, ~40 km/l with a couple of poor fills.
    S.vehicles.slice(0, 7).forEach((v, vi) => {
        let odo = v.odometerKm - 2200;
        for (let k = 14; k >= 1; k--) {
            const litres = 4 + ((k + vi) % 3);
            const kmPerL = (k === 3 && vi === 2) || (k === 6 && vi === 4) ? 22 : 38 + ((k * 7 + vi) % 6);
            odo += Math.round(litres * kmPerL);
            S.fuel.push({ id: id("fuel"), vehicleId: v.id, assetId: v.assetId, riderId: v.defaultRiderId ?? undefined, riderName: v.defaultRiderName ?? undefined, at: NOW - k * 4 * DAY_MS, litres, amount: Math.round(litres * 14.2 * 100) / 100, odometerKm: Math.min(odo, v.odometerKm), station: ["Shell", "Goil", "Total", "Star Oil"][k % 4], paymentMethod: k % 2 ? "MOMO" : "CASH", fullTank: true });
        }
    });

    const okItems = (): InspectionItemResult[] => ALL_ITEMS.map((i) => ({ key: i.key, result: i.allowNA && i.key === "rain_gear" ? "NA" : "OK" }));
    const readinessAll = { ppe: true, fit: true, phone: true, box_secure: true, load_ok: true, weather: true };
    // Past inspections for compliance figures.
    for (let d = 1; d <= 20; d++) {
        ctx.riders.forEach((r, ri) => {
            if ((d + ri) % 9 === 0) return; // a few missed days
            const v = S.vehicles.find((x) => x.defaultRiderId === r.userId);
            if (!v) return;
            const at = startOfDay(NOW - d * DAY_MS) + 7 * 36e5 + ri * 6e5;
            S.inspections.push({ id: id("insp"), vehicleId: v.id, assetId: v.assetId, riderId: r.userId, riderName: r.name, officeId: v.officeId, at, odometerKm: v.odometerKm - d * 60, fuelLevel: "HALF", items: okItems(), readiness: readinessAll, disposition: "PASS", status: "VERIFIED", verifiedByName: "Kofi Mensah", verifiedAt: at + 6e5 });
        });
    }
    // Today: rider-2 inspected, verified and checked out; rider-3 inspected with a fault, awaiting verification; rider-5 inspected (monitoring), verified.
    const t0 = today() + 7 * 36e5;
    const mkToday = (riderId: string, items: InspectionItemResult[], status: Inspection["status"]) => {
        const v = S.vehicles.find((x) => x.defaultRiderId === riderId)!;
        const insp: Inspection = { id: id("insp"), vehicleId: v.id, assetId: v.assetId, riderId, riderName: riderName(riderId), officeId: v.officeId, at: t0, odometerKm: v.odometerKm, fuelLevel: "THREE_QUARTER", items, readiness: readinessAll, disposition: dispositionOf(items), status, verifiedByName: status === "VERIFIED" ? "Kofi Mensah" : undefined, verifiedAt: status === "VERIFIED" ? t0 + 5e5 : undefined };
        S.inspections.push(insp);
        return { v, insp };
    };
    const a = mkToday("rider-2", okItems(), "VERIFIED");
    S.checkouts.push({ id: id("co"), vehicleId: a.v.id, assetId: a.v.assetId, riderId: "rider-2", riderName: riderName("rider-2"), inspectionId: a.insp.id, outAt: t0 + 9e5, outOdometerKm: a.v.odometerKm, outFuelLevel: "THREE_QUARTER", outCondition: "Scratch on left box panel (old)", keysIssued: true, equipment: ["Delivery box", "Helmet", "Reflector vest"], issuedByName: "Kofi Mensah", status: "OUT" });
    a.v.currentRiderId = "rider-2"; a.v.currentRiderName = riderName("rider-2");
    mkToday("rider-3", okItems().map((i) => (i.key === "brake_rear" ? { ...i, result: "FAIL" as const, note: "Rear brake feels soft, needs pumping" } : i)), "SUBMITTED");
    mkToday("rider-5", okItems().map((i) => (i.key === "indicators" ? { ...i, result: "MONITOR" as const, note: "Left indicator flickers" } : i)), "VERIFIED");

    const defect = (vehicleIdx: number, category: DefectCategory, severity: Severity, description: string, ageDays: number, extra: Partial<Defect> = {}) => {
        const v = S.vehicles[vehicleIdx];
        const d: Defect = { id: id("def"), ref: ref("DF", S.defects), vehicleId: v.id, assetId: v.assetId, reportedById: v.defaultRiderId ?? undefined, reportedByName: v.defaultRiderName || "Kofi Mensah", reportedAt: NOW - ageDays * DAY_MS, source: "RIDER_REPORT", category, severity, description, photos: [], status: "OPEN", ...extra };
        S.defects.push(d);
        return d;
    };
    const d1 = defect(2, "BRAKES", "HIGH", "Rear brake feels soft, needs pumping", 0, { source: "INSPECTION" });
    defect(4, "ELECTRICAL", "LOW", "Left indicator flickers", 0, { source: "INSPECTION", disposition: "CONTINUE_MONITOR", dispositionByName: "Kofi Mensah" });
    const d3 = defect(5, "ENGINE", "MEDIUM", "Engine knocking when climbing; oil leak under the sump", 3, { disposition: "REMOVE_FROM_SERVICE", dispositionByName: "Kofi Mensah", status: "IN_REPAIR" });
    const d4 = defect(0, "TYRES", "MEDIUM", "Rear tyre worn close to the tread marks", 26, { disposition: "RESTRICTED", status: "CLOSED", closedAt: NOW - 20 * DAY_MS, closeNote: "Tyre replaced" });
    void d1;
    S.vehicles[5].status = "IN_REPAIR";
    S.vehicles[5].statusReason = "Engine knocking; also roadworthy expired";
    const wo = (o: Partial<WorkOrder> & Pick<WorkOrder, "vehicleId" | "kind" | "description" | "status">): WorkOrder => {
        const v = S.vehicles.find((x) => x.id === o.vehicleId)!;
        const w: WorkOrder = { id: id("wo"), ref: ref("WO", S.workOrders), assetId: v.assetId, defectIds: [], createdAt: NOW - 3 * DAY_MS, createdByName: "Kofi Mensah", ...o };
        S.workOrders.push(w);
        return w;
    };
    const w1 = wo({ vehicleId: S.vehicles[5].id, kind: "REPAIR", defectIds: [d3.id], description: "Engine top overhaul, fix sump leak", vendorName: "Kaneshie Motor Works", vendorPhone: "0244000111", quoteAmount: 1250, status: "AWAITING_APPROVAL", needsAdminApproval: true });
    d3.workOrderId = w1.id;
    wo({ vehicleId: S.vehicles[0].id, kind: "REPAIR", defectIds: [d4.id], description: "Replace rear tyre", vendorName: "Abossey Okai Tyres", quoteAmount: 280, status: "VERIFIED", approvedByName: "Kofi Mensah", approvedAt: NOW - 25 * DAY_MS, sentAt: NOW - 25 * DAY_MS, returnedAt: NOW - 24.5 * DAY_MS, parts: [{ name: "Rear tyre 90/90-17", qty: 1, unitCost: 220 }], labourCost: 40, totalCost: 260, verifiedByName: "Kofi Mensah", verifiedAt: NOW - 24 * DAY_MS, verificationNote: "Test ride OK", odometerKm: S.vehicles[0].odometerKm - 1400, createdAt: NOW - 26 * DAY_MS });
    wo({ vehicleId: S.vehicles[1].id, kind: "PREVENTIVE", description: "3,000 km service: oil, filter, chain adjust", vendorName: "Kaneshie Motor Works", quoteAmount: 180, status: "APPROVED", approvedByName: "Kofi Mensah", approvedAt: NOW - DAY_MS, createdAt: NOW - DAY_MS });

    S.incidents.push({
        id: id("inc"), ref: "IN-0001", type: "BREAKDOWN", vehicleId: S.vehicles[5].id, assetId: S.vehicles[5].assetId, riderId: null, riderName: null, officeId: ctx.homeOfficeId,
        at: NOW - 3 * DAY_MS, latitude: 5.5733, longitude: -0.2301, locationText: "Kaneshie, near the market", description: "Engine started knocking and lost power. Moved to the roadside.",
        injuries: false, emergencyCalled: false, policeReported: false, photos: [], cashOnHand: 0, status: "CLOSED", outcome: "Bike towed to workshop, parcels picked up by rescue rider",
        handover: { toRiderId: "rider-1", toRiderName: riderName("rider-1"), parcelIds: ["P000101", "P000102"], cashAmount: 85, at: NOW - 3 * DAY_MS + 36e5, byName: "Kofi Mensah" },
        workOrderId: w1.id, closedAt: NOW - 2 * DAY_MS, closedByName: "Kofi Mensah", reportedByName: "Kofi Mensah",
    });
    S.incidents.push({
        id: id("inc"), ref: "IN-0002", type: "NEAR_MISS", vehicleId: S.vehicles[3].id, assetId: S.vehicles[3].assetId, riderId: "rider-4", riderName: riderName("rider-4"), officeId: ctx.homeOfficeId,
        at: NOW - 6 * DAY_MS, locationText: "Ring Road, Kwame Nkrumah Circle", description: "Taxi pulled out without indicating; braked hard, no contact.",
        injuries: false, photos: [], status: "UNDER_REVIEW", reportedByName: riderName("rider-4"),
    });
    S.observations.push({ id: id("obs"), riderId: "rider-4", riderName: riderName("rider-4"), habit: "PHONE_WHILE_MOVING", note: "Seen reading phone while riding on Ring Road (customer report).", action: "COACHED", at: NOW - 10 * DAY_MS, byName: "Kofi Mensah" });
    S.observations.push({ id: id("obs"), riderId: "rider-3", riderName: riderName("rider-3"), habit: "BOX_UNSECURED", note: "Box left unlocked at a stop.", action: "COACHED", at: NOW - 15 * DAY_MS, byName: "Kofi Mensah" });
    S.transfers.push({ id: id("tr"), vehicleId: S.vehicles[7].id, assetId: S.vehicles[7].assetId, fromOfficeId: otherOffice, fromOfficeName: officeName(otherOffice), toOfficeId: ctx.homeOfficeId, toOfficeName: officeName(ctx.homeOfficeId), reason: "Extra demand in Accra", transporterName: "Ato (driver)", odometerKm: 5200, fuelLevel: "HALF", condition: "Good, small dent on front mudguard", accessories: "Box, 2 keys, documents", status: "IN_TRANSIT", sentAt: NOW - 5 * 36e5, sentByName: "Station manager" });
    S.vehicles[7].status = "IN_TRANSIT";

    // ── Helpers ─────────────────────────────────────────────────
    const whoFrom = (config: any) => {
        const role = String(config?.headers?.Authorization ?? "").replace(/^Bearer mock-token-/, "").toUpperCase();
        return { role, name: role === "ADMIN" || role === "SUPERADMIN" ? "Abena Owusu" : role === "RIDER" ? riderName("rider-1") : "Kofi Mensah", isAdmin: role === "ADMIN" || role === "SUPERADMIN" };
    };
    const scoped = <T extends { officeId?: string }>(items: T[], params: URLSearchParams, isManager: boolean) => {
        const office = isManager ? ctx.homeOfficeId : params.get("officeId");
        return office ? items.filter((x) => !x.officeId || x.officeId === office) : items;
    };
    const veh = (vid: string) => S.vehicles.find((v) => v.id === vid) ?? fail(404, "Vehicle not found");
    const withVehicleOffice = <T extends { vehicleId?: string | null }>(x: T) => ({ ...x, officeId: S.vehicles.find((v) => v.id === x.vehicleId)?.officeId });
    const docsBlockingOf = (v: Vehicle) => docsBlocking(requiredDocStates("VEHICLE", v.id, S.documents, Date.now(), S.settings.expiryReminderDays)).map((s) => s.type);
    const vehicleOut = (v: Vehicle) => ({ ...v, officeName: officeName(v.officeId), docsBlocking: docsBlockingOf(v) });
    const licenceOf = (riderId: string) => requiredDocStates("RIDER", riderId, S.documents, Date.now(), S.settings.expiryReminderDays)[0].doc ?? null;

    const readinessRow = (r: Ctx["riders"][number]): RiderReadinessRow => {
        const co = S.checkouts.find((c) => c.riderId === r.userId && c.status === "OUT");
        const v = co ? S.vehicles.find((x) => x.id === co.vehicleId) : S.vehicles.find((x) => x.defaultRiderId === r.userId && x.status !== "DISPOSED");
        const insp = S.inspections.filter((i) => i.riderId === r.userId && i.at >= today()).sort((x, y) => y.at - x.at)[0];
        return {
            riderId: r.userId, riderName: r.name, phoneNumber: r.phoneNumber, vehicleId: v?.id ?? null, assetId: v?.assetId ?? null, vehicleStatus: v?.status ?? null,
            inspection: insp ? { id: insp.id, disposition: insp.disposition, status: insp.status, at: insp.at } : null,
            checkout: co ? { id: co.id, outAt: co.outAt, afterHoursApproved: co.afterHoursApproved } : null,
            licence: licenceOf(r.userId), vehicleDocsBlocking: v ? docsBlockingOf(v) : [],
        };
    };
    assertAssignable = (riderId: string) => {
        const r = ctx.riders.find((x) => x.userId === riderId);
        if (!r) return;
        const res = evaluateReadiness(readinessRow(r), Date.now(), S.settings);
        if (!res.ready && S.settings.inspectionPolicy === "BLOCK") fail(409, `${r.name} can't take parcels yet: ${res.blockers.join("; ")}.`);
    };

    const P = "^/api-(admin|frontdesk)/fleet";
    const isManager = (m: RegExpMatchArray) => m[1] === "frontdesk";
    const R = "^/api-rider/fleet";

    // ── Settings ────────────────────────────────────────────────
    on("get", new RegExp(`${P}/settings$`), () => S.settings);
    on("put", new RegExp(`${P}/settings$`), ({ body, match, config }) => {
        if (isManager(match) || !whoFrom(config).isAdmin) fail(403, "Only an admin can change fleet rules.");
        const limit = Number(body?.repairApprovalLimit);
        if (!(limit >= 0)) fail(400, "Check the highlighted fields", { repairApprovalLimit: "Enter an amount of 0 or more" });
        S.settings = { ...S.settings, ...body, repairApprovalLimit: limit };
        return S.settings;
    });
    const upload: Handler = ({ body }) => {
        const file = body instanceof FormData ? body.get("file") : null;
        if (!(file instanceof Blob)) fail(400, "No file");
        return { url: URL.createObjectURL(file as Blob) };
    };
    on("post", new RegExp(`${P}/uploads$`), upload);
    on("post", new RegExp(`${R}/uploads$`), upload);

    // ── Vehicles ────────────────────────────────────────────────
    on("get", new RegExp(`${P}/vehicles$`), ({ params, match }) => {
        const q = (params.get("q") ?? "").toLowerCase();
        const status = params.get("status");
        return scoped(S.vehicles, params, isManager(match))
            .filter((v) => (!status || v.status === status) && (!q || `${v.assetId} ${v.plateNumber} ${v.make} ${v.model} ${v.defaultRiderName}`.toLowerCase().includes(q)))
            .map(vehicleOut);
    });
    on("get", new RegExp(`${P}/vehicles/([^/]+)$`), ({ match }) => {
        const v = veh(match[2]);
        const of = <T extends { vehicleId?: string | null }>(xs: T[]) => xs.filter((x) => x.vehicleId === v.id);
        return {
            vehicle: vehicleOut(v),
            documents: S.documents.filter((d) => d.ownerType === "VEHICLE" && d.ownerId === v.id),
            inspections: of(S.inspections).sort((a, b) => b.at - a.at).slice(0, 30),
            checkouts: of(S.checkouts).sort((a, b) => b.outAt - a.outAt).slice(0, 30),
            defects: of(S.defects).sort((a, b) => b.reportedAt - a.reportedAt),
            workOrders: of(S.workOrders).sort((a, b) => b.createdAt - a.createdAt),
            fuel: of(S.fuel),
            incidents: of(S.incidents),
            transfers: of(S.transfers),
            disposal: S.disposals.find((d) => d.vehicleId === v.id) ?? null,
            events: S.events.filter((e) => e.vehicleId === v.id),
        };
    });
    const validateVehicle = (b: any, exceptId?: string) => {
        const errs: Record<string, string> = {};
        if (!b?.assetId?.trim()) errs.assetId = "Asset ID is required";
        else if (S.vehicles.some((v) => v.id !== exceptId && v.assetId.toLowerCase() === b.assetId.trim().toLowerCase())) errs.assetId = "Another vehicle already has this asset ID";
        if (!b?.plateNumber?.trim()) errs.plateNumber = "Plate number is required";
        else if (S.vehicles.some((v) => v.id !== exceptId && v.plateNumber.replace(/\s/g, "").toLowerCase() === b.plateNumber.replace(/\s/g, "").toLowerCase())) errs.plateNumber = "Another vehicle already has this plate";
        if (!b?.make?.trim()) errs.make = "Make is required";
        if (!b?.officeId) errs.officeId = "Choose a station";
        if (Object.keys(errs).length) fail(400, "Check the highlighted fields", errs);
    };
    on("post", new RegExp(`${P}/vehicles$`), ({ body, match, config }) => {
        const b = { ...body, officeId: isManager(match) ? ctx.homeOfficeId : body?.officeId };
        validateVehicle(b);
        const v: Vehicle = { ...b, id: id("veh"), status: "ACTIVE", odometerKm: Number(b.odometerKm) || 0, defaultRiderName: riderName(b.defaultRiderId), createdAt: Date.now(), updatedAt: Date.now() };
        S.vehicles.unshift(v);
        event(v.id, "REGISTERED", `Registered at ${officeName(v.officeId)}`, whoFrom(config).name);
        return vehicleOut(v);
    });
    on("put", new RegExp(`${P}/vehicles/([^/]+)$`), ({ body, match, config }) => {
        const v = veh(match[2]);
        validateVehicle({ ...v, ...body }, v.id);
        if (body?.officeId && body.officeId !== v.officeId) fail(400, "Move a vehicle to another station with a transfer, so both stations sign for it.");
        if (body?.odometerKm != null && Number(body.odometerKm) < v.odometerKm) fail(400, "Check the highlighted fields", { odometerKm: `Can't be lower than ${v.odometerKm} km` });
        Object.assign(v, body, { defaultRiderName: riderName(body?.defaultRiderId ?? v.defaultRiderId), updatedAt: Date.now() });
        event(v.id, "UPDATED", "Details updated", whoFrom(config).name);
        return vehicleOut(v);
    });
    on("post", new RegExp(`${P}/vehicles/([^/]+)/status$`), ({ body, match, config }) => {
        const v = veh(match[2]);
        if (!body?.reason?.trim()) fail(400, "Give a reason", { reason: "Required" });
        if (body.status === "ACTIVE" && docsBlockingOf(v).length) fail(409, "Renew the expired or missing documents before returning this vehicle to service.");
        if (body.status === "ACTIVE" && S.defects.some((d) => d.vehicleId === v.id && d.disposition === "REMOVE_FROM_SERVICE" && d.status !== "CLOSED")) fail(409, "A defect still keeps this vehicle off the road. Close it (with repair evidence) first.");
        if (["DISPOSED", "IN_TRANSIT", "PENDING_DISPOSAL"].includes(body.status)) fail(400, "Use the transfer or disposal steps for that.");
        v.status = body.status;
        v.statusReason = body.status === "ACTIVE" ? null : body.reason;
        event(v.id, "STATUS", `Status: ${body.status.toLowerCase().replace(/_/g, " ")} (${body.reason})`, whoFrom(config).name);
        return vehicleOut(v);
    });
    on("post", new RegExp(`${P}/vehicles/([^/]+)/disposal$`), ({ body, match, config }) => {
        const v = veh(match[2]);
        if (S.checkouts.some((c) => c.vehicleId === v.id && c.status === "OUT")) fail(409, "Check the vehicle in before disposing of it.");
        const d: Disposal = { ...body, vehicleId: v.id, status: "PENDING_APPROVAL", requestedByName: whoFrom(config).name, requestedAt: Date.now() };
        S.disposals = S.disposals.filter((x) => x.vehicleId !== v.id).concat(d);
        v.status = "PENDING_DISPOSAL";
        event(v.id, "DISPOSAL", `Disposal requested: ${body.reason.toLowerCase().replace(/_/g, " ")}`, d.requestedByName);
        return d;
    });
    on("post", new RegExp(`${P}/vehicles/([^/]+)/disposal/decision$`), ({ body, match, config }) => {
        if (isManager(match) || !whoFrom(config).isAdmin) fail(403, "Only an admin can approve a disposal.");
        const v = veh(match[2]);
        const d = S.disposals.find((x) => x.vehicleId === v.id && x.status === "PENDING_APPROVAL") ?? fail(404, "No disposal waiting for approval");
        d.status = body?.approve ? "APPROVED" : "REJECTED";
        d.approvedByName = whoFrom(config).name;
        d.approvedAt = Date.now();
        v.status = body?.approve ? "DISPOSED" : "OUT_OF_SERVICE";
        if (body?.approve) { v.defaultRiderId = null; v.defaultRiderName = null; v.trackerId = d.trackerRemoved ? null : v.trackerId; }
        event(v.id, "DISPOSAL", body?.approve ? "Disposal approved; removed from the active fleet" : `Disposal rejected${body?.note ? `: ${body.note}` : ""}`, d.approvedByName);
        return d;
    });

    // ── Transfers ───────────────────────────────────────────────
    on("get", new RegExp(`${P}/transfers$`), ({ params, match }) => {
        const office = isManager(match) ? ctx.homeOfficeId : params.get("officeId");
        return S.transfers.filter((t) => (!office || t.fromOfficeId === office || t.toOfficeId === office) && (!params.get("status") || t.status === params.get("status"))).sort((a, b) => b.sentAt - a.sentAt);
    });
    on("post", new RegExp(`${P}/transfers$`), ({ body, config }) => {
        const v = veh(body?.vehicleId);
        if (body.toOfficeId === v.officeId) fail(400, "Check the highlighted fields", { toOfficeId: "Choose a different station" });
        if (S.checkouts.some((c) => c.vehicleId === v.id && c.status === "OUT")) fail(409, "Check the vehicle in before transferring it.");
        if (!body?.reason?.trim()) fail(400, "Check the highlighted fields", { reason: "Give a reason" });
        const t: Transfer = { ...body, id: id("tr"), assetId: v.assetId, fromOfficeId: v.officeId, fromOfficeName: officeName(v.officeId), toOfficeName: officeName(body.toOfficeId), status: "IN_TRANSIT", sentAt: Date.now(), sentByName: whoFrom(config).name };
        S.transfers.unshift(t);
        v.status = "IN_TRANSIT";
        event(v.id, "TRANSFER", `Sent to ${t.toOfficeName}`, t.sentByName);
        return t;
    });
    on("post", new RegExp(`${P}/transfers/([^/]+)/receive$`), ({ body, match, config }) => {
        const t = S.transfers.find((x) => x.id === match[2]) ?? fail(404, "Transfer not found");
        if (t.status !== "IN_TRANSIT") fail(409, "This transfer is already closed.");
        if (isManager(match) && t.toOfficeId !== ctx.homeOfficeId) fail(403, "Only the receiving station can sign for this vehicle.");
        const v = veh(t.vehicleId);
        t.status = body?.accept ? "RECEIVED" : "REJECTED";
        t.receivedAt = Date.now();
        t.receivedByName = whoFrom(config).name;
        t.receiveNote = body?.note ?? null;
        t.discrepancy = body?.discrepancy ?? null;
        if (body?.accept) {
            v.officeId = t.toOfficeId;
            v.officeName = officeName(t.toOfficeId);
            v.odometerKm = Math.max(v.odometerKm, Number(body.odometerKm) || 0);
            v.defaultRiderId = null; v.defaultRiderName = null;
        }
        v.status = "ACTIVE";
        if (body?.discrepancy) S.defects.push({ id: id("def"), ref: ref("DF", S.defects), vehicleId: v.id, assetId: v.assetId, reportedByName: t.receivedByName, reportedAt: Date.now(), source: "MANAGER", category: "BODY", severity: "LOW", description: `Found on transfer: ${body.discrepancy}`, status: "OPEN" });
        event(v.id, "TRANSFER", body?.accept ? `Received at ${t.toOfficeName}${body?.discrepancy ? ` (discrepancy: ${body.discrepancy})` : ""}` : `Refused by ${t.toOfficeName}`, t.receivedByName);
        return t;
    });

    // ── Documents ───────────────────────────────────────────────
    on("get", new RegExp(`${P}/documents$`), ({ params, match }) => {
        const within = params.get("expiringWithinDays");
        const ownerType = params.get("ownerType");
        const ownerId = params.get("ownerId");
        const office = isManager(match) ? ctx.homeOfficeId : params.get("officeId");
        const inOffice = (d: FleetDocument) => !office || (d.ownerType === "VEHICLE" ? S.vehicles.find((v) => v.id === d.ownerId)?.officeId === office : ctx.riders.find((r) => r.userId === d.ownerId)?.officeId === office);
        return S.documents.filter((d) => inOffice(d) && (!ownerType || d.ownerType === ownerType) && (!ownerId || d.ownerId === ownerId) &&
            (!within || (!d.replacedById && d.expiresOn != null && d.expiresOn - Date.now() <= Number(within) * DAY_MS)));
    });
    on("post", new RegExp(`${P}/documents$`), ({ body, config }) => {
        const errs: Record<string, string> = {};
        if (!body?.docType) errs.docType = "Choose the type";
        if (body?.docType !== "REGISTRATION" && !body?.expiresOn) errs.expiresOn = "Enter the expiry date";
        if (body?.expiresOn && body?.issuedOn && body.expiresOn <= body.issuedOn) errs.expiresOn = "Must be after the issue date";
        if (Object.keys(errs).length) fail(400, "Check the highlighted fields", errs);
        const d: FleetDocument = { ...body, id: id("doc"), ownerName: body.ownerType === "VEHICLE" ? S.vehicles.find((v) => v.id === body.ownerId)?.assetId : riderName(body.ownerId), verifiedByName: whoFrom(config).name, verifiedAt: Date.now() };
        delete (d as any).replacesId;
        if (body.replacesId) { const old = S.documents.find((x) => x.id === body.replacesId); if (old) old.replacedById = d.id; }
        S.documents.push(d);
        if (d.ownerType === "VEHICLE") {
            const v = S.vehicles.find((x) => x.id === d.ownerId);
            if (v) {
                event(v.id, "DOCUMENT", `${body.replacesId ? "Renewed" : "Added"} ${d.docType.toLowerCase().replace(/_/g, " ")}`, d.verifiedByName);
                // Lift an automatic document restriction once nothing is blocking.
                if (v.status === "RESTRICTED" && /document|expired|roadworthy|insurance/i.test(v.statusReason ?? "") && !docsBlockingOf(v).length) { v.status = "ACTIVE"; v.statusReason = null; }
            }
        }
        return d;
    });

    // ── Today ───────────────────────────────────────────────────
    on("get", new RegExp(`${P}/readiness$`), () => ctx.riders.filter((r) => r.officeId === ctx.homeOfficeId).map(readinessRow));
    on("get", new RegExp(`${P}/inspections$`), ({ params, match }) => {
        const date = params.get("date");
        const from = date ? new Date(`${date}T00:00:00`).getTime() : 0;
        return scoped(S.inspections, params, isManager(match)).filter((i) =>
            (!date || (i.at >= from && i.at < from + DAY_MS)) && (!params.get("vehicleId") || i.vehicleId === params.get("vehicleId")) &&
            (!params.get("riderId") || i.riderId === params.get("riderId")) && (!params.get("status") || i.status === params.get("status"))).sort((a, b) => b.at - a.at);
    });
    on("post", new RegExp(`${P}/inspections/([^/]+)/verify$`), ({ body, match, config }) => {
        const i = S.inspections.find((x) => x.id === match[2]) ?? fail(404, "Inspection not found");
        if (i.status !== "SUBMITTED") fail(409, "This inspection was already checked.");
        if (!body?.approve && !body?.note?.trim()) fail(400, "Check the highlighted fields", { note: "Say why it's rejected" });
        i.status = body?.approve ? "VERIFIED" : "REJECTED";
        i.verifiedByName = whoFrom(config).name;
        i.verifiedAt = Date.now();
        i.verifierNote = body?.note;
        const v = S.vehicles.find((x) => x.id === i.vehicleId);
        if (v && body?.approve && i.disposition === "DO_NOT_DISPATCH" && v.status === "ACTIVE") { v.status = "OUT_OF_SERVICE"; v.statusReason = "Failed daily inspection"; event(v.id, "STATUS", "Taken off the road: failed daily inspection", i.verifiedByName); }
        return i;
    });
    on("get", new RegExp(`${P}/checkouts$`), ({ params, match }) => {
        const date = params.get("date");
        const from = date ? new Date(`${date}T00:00:00`).getTime() : 0;
        return scoped(S.checkouts.map(withVehicleOffice), params, isManager(match)).filter((c) =>
            (!date || (c.outAt >= from && c.outAt < from + DAY_MS) || c.status === "OUT") && (!params.get("status") || c.status === params.get("status")) &&
            (!params.get("vehicleId") || c.vehicleId === params.get("vehicleId"))).sort((a, b) => b.outAt - a.outAt);
    });
    on("post", new RegExp(`${P}/checkouts$`), ({ body, config }) => {
        const v = veh(body?.vehicleId);
        const r = ctx.riders.find((x) => x.userId === body?.riderId) ?? fail(404, "Rider not found");
        if (S.checkouts.some((c) => c.vehicleId === v.id && c.status === "OUT")) fail(409, `${v.assetId} is already checked out. Check it in first.`);
        if (S.checkouts.some((c) => c.riderId === r.userId && c.status === "OUT")) fail(409, `${r.name} already has a vehicle checked out. Check it in first; riders can't swap vehicles informally.`);
        if (v.status !== "ACTIVE") fail(409, `${v.assetId} is ${v.status.toLowerCase().replace(/_/g, " ")} and can't go out.`);
        if (docsBlockingOf(v).length) fail(409, `${v.assetId} has expired or missing documents.`);
        const errs: Record<string, string> = {};
        if (!(Number(body.odometerKm) >= v.odometerKm)) errs.odometerKm = `Must be at least ${v.odometerKm} km (last reading)`;
        if (isAfterHours(Date.now(), S.settings.afterHoursStart, S.settings.afterHoursEnd) && !body.afterHoursApproved) errs.afterHoursApproved = "It's after hours: approve after-hours use and give a reason";
        if (body.afterHoursApproved && !body.afterHoursReason?.trim()) errs.afterHoursReason = "Give a reason for after-hours use";
        if (Object.keys(errs).length) fail(400, "Check the highlighted fields", errs);
        const insp = S.inspections.find((i) => i.id === body.inspectionId);
        const row = { ...readinessRow(r), vehicleId: v.id, assetId: v.assetId, vehicleStatus: v.status, checkout: { id: "pending", outAt: Date.now() }, inspection: insp && insp.vehicleId === v.id ? { id: insp.id, disposition: insp.disposition, status: insp.status, at: insp.at } : null };
        const res = evaluateReadiness(row, Date.now(), S.settings);
        if (!res.ready) {
            if (S.settings.inspectionPolicy === "BLOCK") fail(409, `Can't check out: ${res.blockers.join("; ")}.`);
            if (!body.override?.trim()) fail(400, "Check the highlighted fields", { override: `Give a reason to go ahead anyway (${res.blockers.join("; ")})` });
        }
        const c: Checkout = { id: id("co"), vehicleId: v.id, assetId: v.assetId, riderId: r.userId, riderName: r.name, inspectionId: body.inspectionId ?? null, outAt: Date.now(), outOdometerKm: Number(body.odometerKm), outFuelLevel: body.fuelLevel, outCondition: body.condition, keysIssued: !!body.keysIssued, equipment: body.equipment ?? [], afterHoursApproved: !!body.afterHoursApproved, afterHoursReason: body.afterHoursReason ?? null, issuedByName: whoFrom(config).name, status: "OUT" };
        S.checkouts.unshift(c);
        v.odometerKm = c.outOdometerKm;
        v.currentRiderId = r.userId; v.currentRiderName = r.name;
        event(v.id, "CHECK_OUT", `Checked out to ${r.name}${body.override ? ` (override: ${body.override})` : ""}`, c.issuedByName);
        return c;
    });
    on("post", new RegExp(`${P}/checkouts/([^/]+)/return$`), ({ body, match, config }) => {
        const c = S.checkouts.find((x) => x.id === match[2]) ?? fail(404, "Check-out not found");
        if (c.status !== "OUT") fail(409, "Already checked in.");
        if (!(Number(body?.odometerKm) >= c.outOdometerKm)) fail(400, "Check the highlighted fields", { odometerKm: `Must be at least ${c.outOdometerKm} km (reading at check-out)` });
        const v = veh(c.vehicleId);
        Object.assign(c, { inAt: Date.now(), inOdometerKm: Number(body.odometerKm), inFuelLevel: body.fuelLevel, inCondition: body.condition, keysReturned: !!body.keysReturned, receivedByName: whoFrom(config).name, status: "RETURNED" });
        v.odometerKm = Number(body.odometerKm);
        v.currentRiderId = null; v.currentRiderName = null;
        if (body.newDamage?.description) S.defects.push({ id: id("def"), ref: ref("DF", S.defects), vehicleId: v.id, assetId: v.assetId, reportedById: c.riderId, reportedByName: c.receivedByName ?? undefined, reportedAt: Date.now(), source: "CHECK_IN", category: body.newDamage.category, severity: body.newDamage.severity, description: body.newDamage.description, status: "OPEN" });
        event(v.id, "CHECK_IN", `Checked in from ${c.riderName}: ${(c.inOdometerKm! - c.outOdometerKm).toLocaleString()} km${c.keysReturned ? "" : ", KEYS NOT RETURNED"}`, c.receivedByName ?? undefined);
        return c;
    });

    // ── Defects & work orders ───────────────────────────────────
    on("get", new RegExp(`${P}/defects$`), ({ params, match }) =>
        scoped(S.defects.map(withVehicleOffice), params, isManager(match)).filter((d) => (!params.get("status") || params.get("status")!.split(",").includes(d.status)) && (!params.get("vehicleId") || d.vehicleId === params.get("vehicleId"))).sort((a, b) => b.reportedAt - a.reportedAt));
    const newDefect = (body: any, who: string, source: Defect["source"], reporterId?: string) => {
        const v = veh(body?.vehicleId);
        if (!body?.description?.trim()) fail(400, "Check the highlighted fields", { description: "Describe the problem" });
        const prior = S.defects.find((d) => d.vehicleId === v.id && d.category === body.category && d.status === "CLOSED" && (d.closedAt ?? 0) > Date.now() - 60 * DAY_MS);
        const d: Defect = { id: id("def"), ref: ref("DF", S.defects), vehicleId: v.id, assetId: v.assetId, reportedById: reporterId, reportedByName: who, reportedAt: Date.now(), source, category: body.category, severity: body.severity, description: body.description, photos: body.photos ?? [], status: "OPEN", repeatOfId: prior?.id ?? null };
        S.defects.unshift(d);
        if (body.severity === "CRITICAL" && v.status === "ACTIVE") { v.status = "OUT_OF_SERVICE"; v.statusReason = `Critical defect ${d.ref}`; }
        event(v.id, "DEFECT", `${d.ref} reported: ${d.description}`, who);
        return d;
    };
    on("post", new RegExp(`${P}/defects$`), ({ body, config }) => newDefect(body, whoFrom(config).name, "MANAGER"));
    on("post", new RegExp(`${P}/defects/([^/]+)/disposition$`), ({ body, match, config }) => {
        const d = S.defects.find((x) => x.id === match[2]) ?? fail(404, "Defect not found");
        const safety = body.severity === "CRITICAL" || (["BRAKES", "TYRES", "STEERING", "STRUCTURE"].includes(d.category) && body.severity === "HIGH");
        if (safety && body.disposition !== "REMOVE_FROM_SERVICE") fail(409, "A safety-critical defect must take the vehicle off the road until it's repaired.");
        Object.assign(d, { disposition: body.disposition, severity: body.severity, dispositionNote: body.note, dispositionByName: whoFrom(config).name });
        const v = veh(d.vehicleId);
        if (body.disposition === "REMOVE_FROM_SERVICE" && ["ACTIVE", "RESTRICTED"].includes(v.status)) { v.status = "OUT_OF_SERVICE"; v.statusReason = `Defect ${d.ref}`; }
        if (body.disposition === "RESTRICTED" && v.status === "ACTIVE") { v.status = "RESTRICTED"; v.statusReason = `Defect ${d.ref}: ${body.note || "restricted use"}`; }
        event(v.id, "DEFECT", `${d.ref}: ${body.disposition.toLowerCase().replace(/_/g, " ")}`, d.dispositionByName ?? undefined);
        return d;
    });
    on("post", new RegExp(`${P}/defects/([^/]+)/close$`), ({ body, match, config }) => {
        const d = S.defects.find((x) => x.id === match[2]) ?? fail(404, "Defect not found");
        const w = S.workOrders.find((x) => x.id === d.workOrderId);
        if (w && w.status !== "VERIFIED") fail(409, `Verify the repair (${w.ref}) first: a defect is closed with repair evidence, not deleted.`);
        if (!w && d.disposition === "REMOVE_FROM_SERVICE" && !body?.note?.trim()) fail(400, "Check the highlighted fields", { note: "Say how it was fixed" });
        Object.assign(d, { status: "CLOSED", closedAt: Date.now(), closeNote: body?.note || (w ? `Repaired under ${w.ref}` : "") });
        event(d.vehicleId, "DEFECT", `${d.ref} closed`, whoFrom(config).name);
        return d;
    });
    on("get", new RegExp(`${P}/work-orders$`), ({ params, match }) =>
        scoped(S.workOrders.map(withVehicleOffice), params, isManager(match)).filter((w) => (!params.get("status") || params.get("status")!.split(",").includes(w.status)) && (!params.get("vehicleId") || w.vehicleId === params.get("vehicleId"))).sort((a, b) => b.createdAt - a.createdAt));
    const wOf = (wid: string) => S.workOrders.find((x) => x.id === wid) ?? fail(404, "Work order not found");
    const needStatus = (w: WorkOrder, ...st: WorkOrder["status"][]) => { if (!st.includes(w.status)) fail(409, `Work order ${w.ref} is ${w.status.toLowerCase().replace(/_/g, " ")}.`); };
    const quoteStatus = (w: WorkOrder) => {
        w.needsAdminApproval = approverFor(w.quoteAmount ?? 0, S.settings.repairApprovalLimit) === "ADMIN";
        w.status = w.quoteAmount != null ? "AWAITING_APPROVAL" : "REQUESTED";
    };
    on("post", new RegExp(`${P}/work-orders$`), ({ body, config }) => {
        const v = veh(body?.vehicleId);
        if (!body?.description?.trim()) fail(400, "Check the highlighted fields", { description: "Describe the work" });
        const w: WorkOrder = { id: id("wo"), ref: ref("WO", S.workOrders), vehicleId: v.id, assetId: v.assetId, kind: body.kind, defectIds: body.defectIds ?? [], description: body.description, vendorName: body.vendorName, vendorPhone: body.vendorPhone, quoteAmount: body.quoteAmount ?? null, quoteUrl: body.quoteUrl, emergency: !!body.emergency, status: "REQUESTED", createdAt: Date.now(), createdByName: whoFrom(config).name };
        quoteStatus(w);
        S.workOrders.unshift(w);
        w.defectIds.forEach((did) => { const d = S.defects.find((x) => x.id === did); if (d) { d.workOrderId = w.id; } });
        event(v.id, "WORK_ORDER", `${w.ref} opened: ${w.description}`, w.createdByName);
        return w;
    });
    on("post", new RegExp(`${P}/work-orders/([^/]+)/quote$`), ({ body, match }) => {
        const w = wOf(match[2]);
        needStatus(w, "REQUESTED", "AWAITING_APPROVAL", "REJECTED");
        if (!(Number(body?.quoteAmount) > 0)) fail(400, "Check the highlighted fields", { quoteAmount: "Enter the quoted amount" });
        Object.assign(w, { vendorName: body.vendorName, vendorPhone: body.vendorPhone, quoteAmount: Number(body.quoteAmount), quoteUrl: body.quoteUrl, rejectionReason: null });
        quoteStatus(w);
        return w;
    });
    on("post", new RegExp(`${P}/work-orders/([^/]+)/decision$`), ({ body, match, config }) => {
        const w = wOf(match[2]);
        needStatus(w, "AWAITING_APPROVAL");
        const who = whoFrom(config);
        if (w.needsAdminApproval && !who.isAdmin) fail(403, `Quotes above GHS ${S.settings.repairApprovalLimit} need an admin's approval.`);
        if (!body?.approve && !body?.reason?.trim()) fail(400, "Check the highlighted fields", { reason: "Say why it's rejected" });
        Object.assign(w, body?.approve ? { status: "APPROVED", approvedByName: who.name, approvedAt: Date.now() } : { status: "REJECTED", rejectionReason: body.reason });
        event(w.vehicleId, "WORK_ORDER", `${w.ref} ${body?.approve ? "approved" : "rejected"}`, who.name);
        return w;
    });
    on("post", new RegExp(`${P}/work-orders/([^/]+)/send$`), ({ body, match, config }) => {
        const w = wOf(match[2]);
        needStatus(w, "APPROVED");
        const v = veh(w.vehicleId);
        if (S.checkouts.some((c) => c.vehicleId === v.id && c.status === "OUT")) fail(409, "Check the vehicle in before sending it to the workshop.");
        Object.assign(w, { status: "AT_WORKSHOP", sentAt: Date.now(), odometerKm: Number(body?.odometerKm) || v.odometerKm });
        v.status = "IN_REPAIR"; v.statusReason = `${w.ref} at ${w.vendorName ?? "workshop"}`;
        w.defectIds.forEach((did) => { const d = S.defects.find((x) => x.id === did); if (d) d.status = "IN_REPAIR"; });
        event(v.id, "WORK_ORDER", `Sent to ${w.vendorName ?? "workshop"} (${w.ref})`, whoFrom(config).name);
        return w;
    });
    on("post", new RegExp(`${P}/work-orders/([^/]+)/complete$`), ({ body, match }) => {
        const w = wOf(match[2]);
        needStatus(w, "AT_WORKSHOP");
        const total = workOrderTotal(body?.parts ?? [], body?.labourCost ?? 0);
        Object.assign(w, { status: "DONE", returnedAt: Date.now(), parts: body.parts, labourCost: Number(body.labourCost) || 0, totalCost: total, invoiceUrl: body.invoiceUrl, warrantyUntil: body.warrantyUntil ?? null, odometerKm: Number(body.odometerKm) || w.odometerKm });
        return w;
    });
    on("post", new RegExp(`${P}/work-orders/([^/]+)/verify$`), ({ body, match, config }) => {
        const w = wOf(match[2]);
        needStatus(w, "DONE");
        const v = veh(w.vehicleId);
        const who = whoFrom(config).name;
        if (!body?.ok) {
            Object.assign(w, { status: "AT_WORKSHOP", verificationNote: body?.note });
            event(v.id, "WORK_ORDER", `${w.ref} failed the check, back to the workshop: ${body?.note ?? ""}`, who);
            return w;
        }
        Object.assign(w, { status: "VERIFIED", verifiedByName: who, verifiedAt: Date.now(), verificationNote: body?.note });
        v.odometerKm = Math.max(v.odometerKm, w.odometerKm ?? 0);
        if (w.kind === "PREVENTIVE") { v.lastServiceKm = w.odometerKm ?? v.odometerKm; v.lastServiceAt = Date.now(); }
        w.defectIds.forEach((did) => { const d = S.defects.find((x) => x.id === did); if (d) Object.assign(d, { status: "CLOSED", closedAt: Date.now(), closeNote: `Repaired under ${w.ref}` }); });
        const stillBlocked = S.defects.some((d) => d.vehicleId === v.id && d.disposition === "REMOVE_FROM_SERVICE" && d.status !== "CLOSED");
        if (!stillBlocked && !docsBlockingOf(v).length) { v.status = "ACTIVE"; v.statusReason = null; }
        else { v.status = "OUT_OF_SERVICE"; v.statusReason = docsBlockingOf(v).length ? "Documents expired or missing" : "Other defects still open"; }
        event(v.id, "WORK_ORDER", `${w.ref} verified: GHS ${(w.totalCost ?? 0).toFixed(2)}, ${Math.round(((w.returnedAt ?? Date.now()) - (w.sentAt ?? Date.now())) / 36e5)} h downtime`, who);
        return w;
    });
    on("post", new RegExp(`${P}/work-orders/([^/]+)/cancel$`), ({ body, match }) => {
        const w = wOf(match[2]);
        needStatus(w, "REQUESTED", "AWAITING_APPROVAL", "APPROVED", "REJECTED");
        Object.assign(w, { status: "CANCELLED", rejectionReason: body?.reason });
        return w;
    });

    // ── Incidents ───────────────────────────────────────────────
    const withParcels = (i: Incident): Incident => ({
        ...i,
        parcelsOnBoard: i.status === "OPEN" && i.riderId
            ? ctx.assignments.filter((a) => a.riderId === i.riderId && !["DELIVERED", "RETURNED", "CANCELLED"].includes(a.status)).flatMap((a) => a.parcels.map((p: any) => ({ assignmentId: a.assignmentId, parcelId: p.parcelId, receiverName: p.receiverName, amount: (p.deliveryCost || 0) + (p.pickUpCost || 0) })))
            : i.parcelsOnBoard ?? [],
    });
    on("get", new RegExp(`${P}/incidents$`), ({ params, match }) =>
        scoped(S.incidents, params, isManager(match)).filter((i) => (!params.get("status") || params.get("status")!.split(",").includes(i.status)) && (!params.get("type") || i.type === params.get("type"))).sort((a, b) => b.at - a.at).map(withParcels));
    on("get", new RegExp(`${P}/incidents/([^/]+)$`), ({ match }) => withParcels(S.incidents.find((x) => x.id === match[2]) ?? fail(404, "Incident not found")));
    const newIncident = (body: any, who: string, riderId?: string): Incident => {
        if (!body?.description?.trim()) fail(400, "Check the highlighted fields", { description: "Say what happened" });
        const v = body.vehicleId ? S.vehicles.find((x) => x.id === body.vehicleId) : undefined;
        const rid = riderId ?? body.riderId ?? null;
        const inc: Incident = { ...body, id: id("inc"), ref: ref("IN", S.incidents), assetId: v?.assetId, riderId: rid, riderName: riderName(rid), officeId: v?.officeId ?? ctx.homeOfficeId, at: body.at ?? Date.now(), status: "OPEN", reportedByName: who };
        S.incidents.unshift(inc);
        if (v && ["BREAKDOWN", "ACCIDENT", "THEFT"].includes(inc.type)) {
            v.status = "OUT_OF_SERVICE";
            v.statusReason = `${inc.type.toLowerCase()} ${inc.ref}: needs a safety check before use`;
            event(v.id, "INCIDENT", `${inc.ref}: ${inc.type.toLowerCase().replace("_", " ")}`, who);
        }
        return withParcels(inc);
    };
    on("post", new RegExp(`${P}/incidents$`), ({ body, config }) => newIncident(body, whoFrom(config).name));
    on("post", new RegExp(`${P}/incidents/([^/]+)/handover$`), ({ body, match, config }) => {
        const inc = S.incidents.find((x) => x.id === match[2]) ?? fail(404, "Incident not found");
        if (inc.status !== "OPEN") fail(409, "Parcels for this incident were already handed over.");
        const to = ctx.riders.find((r) => r.userId === body?.toRiderId) ?? fail(400, "Check the highlighted fields", { toRiderId: "Choose the rescue rider" });
        if (to.userId === inc.riderId) fail(400, "Check the highlighted fields", { toRiderId: "Choose a different rider" });
        const ids: string[] = body.assignmentIds ?? [];
        const moved = ctx.assignments.filter((a) => ids.includes(a.assignmentId) && a.riderId === inc.riderId);
        const parcels = withParcels(inc).parcelsOnBoard ?? [];
        moved.forEach((a) => { a.riderId = to.userId; });
        inc.parcelsOnBoard = parcels;
        inc.handover = { toRiderId: to.userId, toRiderName: to.name, parcelIds: parcels.filter((p) => ids.includes(p.assignmentId)).map((p) => p.parcelId), cashAmount: Number(body.cashAmount) || 0, at: Date.now(), byName: whoFrom(config).name, note: body.note };
        inc.status = "HANDOVER_DONE";
        return inc;
    });
    on("put", new RegExp(`${P}/incidents/([^/]+)$`), ({ body, match }) => {
        const inc = S.incidents.find((x) => x.id === match[2]) ?? fail(404, "Incident not found");
        if (inc.status === "CLOSED") fail(409, "This incident is closed.");
        Object.assign(inc, { policeRef: body.policeRef ?? inc.policeRef, insuranceRef: body.insuranceRef ?? inc.insuranceRef, status: body.status ?? inc.status });
        return withParcels(inc);
    });
    on("post", new RegExp(`${P}/incidents/([^/]+)/close$`), ({ body, match, config }) => {
        const inc = S.incidents.find((x) => x.id === match[2]) ?? fail(404, "Incident not found");
        if (!body?.outcome?.trim()) fail(400, "Check the highlighted fields", { outcome: "Record the outcome" });
        if (inc.status === "OPEN" && (withParcels(inc).parcelsOnBoard?.length ?? 0) > 0) fail(409, "Hand over or account for the rider's parcels first.");
        Object.assign(inc, { status: "CLOSED", outcome: body.outcome, lessons: body.lessons, closedAt: Date.now(), closedByName: whoFrom(config).name });
        return inc;
    });

    // ── Fuel ────────────────────────────────────────────────────
    on("get", new RegExp(`${P}/fuel$`), ({ params, match }) => {
        const from = Number(params.get("from")) || 0, to = Number(params.get("to")) || Infinity;
        return scoped(S.fuel.map(withVehicleOffice), params, isManager(match)).filter((f) => f.at >= from && f.at <= to && (!params.get("vehicleId") || f.vehicleId === params.get("vehicleId")));
    });
    on("post", new RegExp(`${P}/fuel$`), ({ body }) => {
        const v = veh(body?.vehicleId);
        const errs: Record<string, string> = {};
        if (!(Number(body.litres) > 0)) errs.litres = "Enter the litres";
        if (!(Number(body.amount) > 0)) errs.amount = "Enter the amount";
        const last = Math.max(0, ...S.fuel.filter((f) => f.vehicleId === v.id).map((f) => f.odometerKm));
        if (!(Number(body.odometerKm) >= last)) errs.odometerKm = `Must be at least ${last} km (last fill-up)`;
        if (Object.keys(errs).length) fail(400, "Check the highlighted fields", errs);
        const f: FuelEntry = { ...body, id: id("fuel"), assetId: v.assetId, riderName: riderName(body.riderId), at: body.at ?? Date.now(), litres: Number(body.litres), amount: Number(body.amount), odometerKm: Number(body.odometerKm) };
        S.fuel.push(f);
        v.odometerKm = Math.max(v.odometerKm, f.odometerKm);
        return f;
    });

    // ── Reports ─────────────────────────────────────────────────
    on("get", new RegExp(`${P}/dashboard$`), ({ params, match }) => {
        const from = Number(params.get("from")) || Date.now() - 30 * DAY_MS, to = Number(params.get("to")) || Date.now();
        const vs = scoped(S.vehicles, params, isManager(match)).filter((v) => v.status !== "DISPOSED");
        const days = Math.max(1, Math.round((to - from) / DAY_MS));
        const inP = (t?: number | null) => t != null && t >= from && t <= to;
        const per = vs.map((v) => {
            const fuel = S.fuel.filter((f) => f.vehicleId === v.id && inP(f.at));
            const odo = fuel.map((f) => f.odometerKm);
            const wos = S.workOrders.filter((w) => w.vehicleId === v.id && w.status === "VERIFIED");
            const inspDays = new Set(S.inspections.filter((i) => i.vehicleId === v.id && inP(i.at)).map((i) => startOfDay(i.at))).size;
            return {
                vehicleId: v.id, assetId: v.assetId, officeName: officeName(v.officeId), purchasePrice: v.purchasePrice,
                distanceKm: odo.length > 1 ? Math.max(...odo) - Math.min(...odo) : 0,
                fuelCost: fuel.reduce((t, f) => t + f.amount, 0),
                maintenanceCost: wos.filter((w) => inP(w.verifiedAt)).reduce((t, w) => t + (w.totalCost ?? 0), 0),
                repairCost12m: wos.filter((w) => (w.verifiedAt ?? 0) > Date.now() - 365 * DAY_MS).reduce((t, w) => t + (w.totalCost ?? 0), 0) + (v.assetId === "MM-MC-006" ? 7400 : 0),
                breakdowns90d: S.incidents.filter((i) => i.vehicleId === v.id && i.type === "BREAKDOWN" && i.at > Date.now() - 90 * DAY_MS).length + (v.assetId === "MM-MC-006" ? 2 : 0),
                repeatDefects: S.defects.filter((d) => d.vehicleId === v.id && d.repeatOfId).length,
                downtimeHours: S.workOrders.filter((w) => w.vehicleId === v.id && w.sentAt && inP(w.sentAt)).reduce((t, w) => t + Math.round(((w.returnedAt ?? Date.now()) - w.sentAt!) / 36e5), 0),
                daysUsed: inspDays,
            };
        });
        const active = vs.filter((v) => !["DISPOSED", "PENDING_DISPOSAL"].includes(v.status));
        const ridersN = ctx.riders.filter((r) => isManager(match) ? r.officeId === ctx.homeOfficeId : true).length;
        return {
            from, to, vehicles: per,
            kpi: {
                activeVehicles: active.length, availableVehicles: active.filter((v) => v.status === "ACTIVE" && !docsBlockingOf(v).length).length,
                requiredInspections: ridersN * Math.min(days, 20), completedInspections: S.inspections.filter((i) => inP(i.at)).length,
                servicesScheduled: 6, servicesOnTime: 5,
                breakdowns: S.incidents.filter((i) => i.type === "BREAKDOWN" && inP(i.at)).length, accidents: S.incidents.filter((i) => i.type === "ACCIDENT" && inP(i.at)).length,
                distanceKm: per.reduce((t, p) => t + p.distanceKm, 0), maintenanceCost: per.reduce((t, p) => t + p.maintenanceCost, 0), fuelCost: per.reduce((t, p) => t + p.fuelCost, 0),
                downtimeHours: per.reduce((t, p) => t + p.downtimeHours, 0), vehicleDaysUsed: per.reduce((t, p) => t + p.daysUsed, 0), vehicleDaysAvailable: active.length * days,
                defectsRepaired: S.defects.filter((d) => d.status === "CLOSED").length, repeatDefects: S.defects.filter((d) => d.repeatOfId).length,
            },
        };
    });
    on("get", new RegExp(`${P}/riders/performance$`), () => ctx.riders.filter((r) => r.officeId === ctx.homeOfficeId).map((r, i): RiderMetrics => {
        const obs = S.observations.filter((o) => o.riderId === r.userId);
        const serious = obs.filter((o) => ["SPEEDING", "PHONE_WHILE_MOVING", "UNSAFE_OVERTAKING", "NO_PPE", "IGNORING_DEFECTS", "UNREPORTED_DAMAGE", "UNAUTHORISED_USE", "TRACKER_TAMPERING"].includes(o.habit)).length;
        const assigned = 120 + i * 17;
        return {
            riderId: r.userId, riderName: r.name, assigned, delivered: assigned - 4 - i * 3, onTime: assigned - 10 - i * 6, cashExpected: 4200 + i * 300, cashShort: i === 2 ? 60 : 0,
            complaints: null, accidents: 0, nearMisses: S.incidents.filter((x) => x.riderId === r.userId && x.type === "NEAR_MISS").length,
            seriousHabits: serious, minorHabits: obs.length - serious, workingDays: 20, inspectionsDone: S.inspections.filter((x) => x.riderId === r.userId && x.at > Date.now() - 30 * DAY_MS).length,
            defectsReported: S.defects.filter((d) => d.reportedById === r.userId).length, defectsHidden: i === 3 ? 1 : 0,
            fuelFlags: i === 2 || i === 4 ? 1 : 0, fuelFills: 7, shiftsLate: null, shifts: null,
        };
    }));
    on("get", new RegExp(`${P}/riders/observations$`), ({ params }) => S.observations.filter((o) => !params.get("riderId") || o.riderId === params.get("riderId")).sort((a, b) => b.at - a.at));
    on("post", new RegExp(`${P}/riders/([^/]+)/observations$`), ({ body, match, config }) => {
        if (!body?.note?.trim()) fail(400, "Check the highlighted fields", { note: "Describe what was seen" });
        const o: Observation = { id: id("obs"), riderId: match[2], riderName: riderName(match[2]), habit: body.habit, note: body.note, action: body.action, at: body.at ?? Date.now(), byName: whoFrom(config).name };
        S.observations.unshift(o);
        return o;
    });

    // ── Rider app ───────────────────────────────────────────────
    const ME = "rider-1";
    on("get", new RegExp(`${R}/today$`), () => {
        const me = ctx.riders.find((r) => r.userId === ME)!;
        const co = S.checkouts.find((c) => c.riderId === ME && c.status === "OUT") ?? null;
        const v = co ? S.vehicles.find((x) => x.id === co.vehicleId) : S.vehicles.find((x) => x.defaultRiderId === ME && x.status !== "DISPOSED");
        const insp = S.inspections.filter((i) => i.riderId === ME && i.at >= today()).sort((x, y) => y.at - x.at)[0] ?? null;
        return {
            rider: { id: ME, name: me.name }, vehicle: v ? vehicleOut(v) : null,
            available: S.vehicles.filter((x) => x.officeId === me.officeId && x.status === "ACTIVE" && !S.checkouts.some((c) => c.vehicleId === x.id && c.status === "OUT")).map(vehicleOut),
            lastOdometerKm: v?.odometerKm ?? null, inspection: insp, checkout: co, licence: licenceOf(ME),
            openDefects: v ? S.defects.filter((d) => d.vehicleId === v.id && d.status !== "CLOSED") : [],
            settings: { inspectionPolicy: S.settings.inspectionPolicy, expiryReminderDays: S.settings.expiryReminderDays },
        };
    });
    on("post", new RegExp(`${R}/inspections$`), ({ body }) => {
        const v = veh(body?.vehicleId);
        if (S.checkouts.some((c) => c.vehicleId === v.id && c.status === "OUT" && c.riderId !== ME)) fail(409, `${v.assetId} is checked out to someone else.`);
        const items: InspectionItemResult[] = body.items ?? [];
        if (items.length < ALL_ITEMS.length) fail(400, "Check every item on the list.");
        if (!(Number(body.odometerKm) >= v.odometerKm)) fail(400, "Check the highlighted fields", { odometerKm: `Can't be lower than the last reading (${v.odometerKm} km)` });
        const insp: Inspection = { id: id("insp"), vehicleId: v.id, assetId: v.assetId, riderId: ME, riderName: riderName(ME), officeId: v.officeId, at: Date.now(), odometerKm: Number(body.odometerKm), fuelLevel: body.fuelLevel, items, readiness: body.readiness ?? {}, notes: body.notes, disposition: dispositionOf(items), status: "SUBMITTED", defectIds: [] };
        v.odometerKm = insp.odometerKm;
        for (const it of items.filter((x) => x.result === "FAIL" || x.result === "MONITOR")) {
            const def = itemByKey(it.key);
            const cat: DefectCategory = /brake/.test(it.key) ? "BRAKES" : /tyre|tread|wheel/.test(it.key) ? "TYRES" : it.key === "steering" ? "STEERING" : /light|indicator|horn|dashboard/.test(it.key) ? "ELECTRICAL" : /chain/.test(it.key) ? "CHAIN" : /oil|engine|exhaust/.test(it.key) ? "ENGINE" : /box|carrier|reflector|waterproof/.test(it.key) ? "DELIVERY_BOX" : "OTHER";
            if (/helmet|vest|rain|licence|docs_on_board/.test(it.key)) continue; // rider issues, not vehicle defects
            const d = newDefect({ vehicleId: v.id, category: cat, severity: it.result === "FAIL" ? (def?.critical ? "HIGH" : "MEDIUM") : "LOW", description: `${def?.label}: ${it.note ?? ""}`, photos: it.photoUrl ? [it.photoUrl] : [] }, riderName(ME), "INSPECTION", ME);
            insp.defectIds!.push(d.id);
        }
        S.inspections.push(insp);
        return insp;
    });
    on("post", new RegExp(`${R}/defects$`), ({ body }) => newDefect(body, riderName(ME), "RIDER_REPORT", ME));
    on("get", new RegExp(`${R}/defects$`), () => S.defects.filter((d) => d.reportedById === ME).slice(0, 20));
    on("post", new RegExp(`${R}/incidents$`), ({ body }) => newIncident(body, riderName(ME), ME));
    on("get", new RegExp(`${R}/incidents$`), () => S.incidents.filter((i) => i.riderId === ME).map(withParcels));
};
