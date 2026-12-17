/**
 * Fleet & rider operations (SOP Volume 7): the rules the screens apply, kept free of React so
 * they can be tested. The backend must enforce the same rules (see docs/FLEET_BACKEND_SPEC.md);
 * these only decide what the screens show and which buttons are offered.
 */

export const DAY_MS = 864e5;

// ── Settings ────────────────────────────────────────────────────
export type InspectionPolicy = "BLOCK" | "WARN";

export interface FleetSettings {
    /** BLOCK: no parcels can be assigned to a rider without a passed, verified inspection and a checked-out vehicle. WARN: managers are warned but may continue. */
    inspectionPolicy: InspectionPolicy;
    /** Repair quotes above this (GHS) need ADMIN approval; at or below, the branch manager approves. */
    repairApprovalLimit: number;
    /** Warn this many days before a document expires. */
    expiryReminderDays: number;
    defaultServiceIntervalKm: number;
    defaultServiceIntervalDays: number;
    /** "HH:mm" local time. Vehicle use between these times needs an after-hours approval. */
    afterHoursStart: string;
    afterHoursEnd: string;
    /** Flag a fill-up when km per litre is this % below the vehicle's usual figure. */
    fuelVarianceThresholdPct: number;
}

export const DEFAULT_FLEET_SETTINGS: FleetSettings = {
    inspectionPolicy: "BLOCK",
    repairApprovalLimit: 500,
    expiryReminderDays: 30,
    defaultServiceIntervalKm: 3000,
    defaultServiceIntervalDays: 90,
    afterHoursStart: "20:00",
    afterHoursEnd: "06:00",
    fuelVarianceThresholdPct: 25,
};

// ── Vehicles ────────────────────────────────────────────────────
export type VehicleType = "MOTORCYCLE" | "TRICYCLE" | "VAN" | "CAR";
export type VehicleStatus = "ACTIVE" | "RESTRICTED" | "IN_REPAIR" | "OUT_OF_SERVICE" | "IN_TRANSIT" | "PENDING_DISPOSAL" | "DISPOSED";
export type FuelLevel = "EMPTY" | "QUARTER" | "HALF" | "THREE_QUARTER" | "FULL";

export const VEHICLE_TYPE_LABEL: Record<VehicleType, string> = { MOTORCYCLE: "Motorbike", TRICYCLE: "Tricycle", VAN: "Van", CAR: "Car" };
export const VEHICLE_STATUS_LABEL: Record<VehicleStatus, string> = {
    ACTIVE: "Active", RESTRICTED: "Restricted", IN_REPAIR: "In repair", OUT_OF_SERVICE: "Out of service",
    IN_TRANSIT: "Being transferred", PENDING_DISPOSAL: "Disposal pending", DISPOSED: "Disposed",
};
export const FUEL_LEVEL_LABEL: Record<FuelLevel, string> = { EMPTY: "Empty", QUARTER: "¼", HALF: "½", THREE_QUARTER: "¾", FULL: "Full" };
/** Statuses a vehicle can be dispatched in. */
export const DISPATCHABLE: VehicleStatus[] = ["ACTIVE"];

// ── Documents (FLT-002) ─────────────────────────────────────────
export type DocType = "INSURANCE" | "ROADWORTHY" | "REGISTRATION" | "DRIVING_LICENCE" | "OTHER";
export type DocOwner = "VEHICLE" | "RIDER";
export const DOC_LABEL: Record<DocType, string> = {
    INSURANCE: "Insurance", ROADWORTHY: "Roadworthy certificate", REGISTRATION: "Registration (DVLA)",
    DRIVING_LICENCE: "Driving licence", OTHER: "Other",
};
/** Documents every vehicle / rider must have before going out. */
export const REQUIRED_DOCS: Record<DocOwner, DocType[]> = {
    VEHICLE: ["INSURANCE", "ROADWORTHY", "REGISTRATION"],
    RIDER: ["DRIVING_LICENCE"],
};

export interface FleetDocument {
    id: string;
    ownerType: DocOwner;
    ownerId: string;
    ownerName?: string;
    docType: DocType;
    number?: string;
    issuedOn?: number;
    /** No expiry (e.g. registration) when absent. */
    expiresOn?: number | null;
    fileUrl?: string;
    verifiedByName?: string;
    verifiedAt?: number;
    /** Set when a renewal replaced this document; replaced documents are history, not current. */
    replacedById?: string | null;
}

export type DocState = "VALID" | "EXPIRING" | "EXPIRED" | "MISSING";

export const docState = (doc: Pick<FleetDocument, "expiresOn"> | undefined, now: number, reminderDays: number): DocState => {
    if (!doc) return "MISSING";
    if (doc.expiresOn == null) return "VALID";
    if (doc.expiresOn < now) return "EXPIRED";
    if (doc.expiresOn - now <= reminderDays * DAY_MS) return "EXPIRING";
    return "VALID";
};

export const daysLeft = (ts: number, now: number) => Math.ceil((ts - now) / DAY_MS);

/** The current document of each required type for one owner, with its state. */
export const requiredDocStates = (ownerType: DocOwner, ownerId: string, docs: FleetDocument[], now: number, reminderDays: number) =>
    REQUIRED_DOCS[ownerType].map((type) => {
        const current = docs
            .filter((d) => d.ownerType === ownerType && d.ownerId === ownerId && d.docType === type && !d.replacedById)
            .sort((a, b) => (b.expiresOn ?? Infinity) - (a.expiresOn ?? Infinity))[0];
        return { type, doc: current, state: docState(current, now, reminderDays) };
    });

export const docsBlocking = (states: { type: DocType; state: DocState }[]) =>
    states.filter((s) => s.state === "EXPIRED" || s.state === "MISSING");

// ── Daily inspection (FLT-003, Appendix A) ──────────────────────
export type ItemResult = "OK" | "MONITOR" | "FAIL" | "NA";
export type Disposition = "PASS" | "PASS_WITH_MONITORING" | "DO_NOT_DISPATCH";

export interface ChecklistItem {
    key: string;
    label: string;
    /** A FAIL here means the vehicle must not be dispatched (brakes, tyres, steering, structure, helmet…). */
    critical?: boolean;
    /** May be marked "not applicable". */
    allowNA?: boolean;
}

export const INSPECTION_SECTIONS: { key: string; title: string; items: ChecklistItem[] }[] = [
    {
        key: "general", title: "General", items: [
            { key: "visible_damage", label: "No new visible damage to the body, mirrors or frame" },
        ],
    },
    {
        key: "legal", title: "Legal & identification", items: [
            { key: "plate", label: "Number plate fitted and readable" },
            { key: "docs_on_board", label: "Vehicle documents on board (insurance, roadworthy)" },
            { key: "licence_on_person", label: "Rider has their driving licence" },
            { key: "branding", label: "M&M branding and ID readable, no unauthorised stickers" },
        ],
    },
    {
        key: "tyres", title: "Tyres & wheels", items: [
            { key: "tyre_front", label: "Front tyre pressure and condition", critical: true },
            { key: "tyre_rear", label: "Rear tyre pressure and condition", critical: true },
            { key: "tread", label: "Enough tread, no cuts or bulges", critical: true },
            { key: "wheels", label: "Wheels, rims and nuts secure", critical: true },
        ],
    },
    {
        key: "controls", title: "Controls", items: [
            { key: "brake_front", label: "Front brake works", critical: true },
            { key: "brake_rear", label: "Rear brake works", critical: true },
            { key: "steering", label: "Steering moves freely", critical: true },
            { key: "throttle", label: "Throttle returns by itself", critical: true },
            { key: "clutch", label: "Clutch and gears work", allowNA: true },
        ],
    },
    {
        key: "electrical", title: "Electrical", items: [
            { key: "headlight", label: "Headlight" },
            { key: "brake_light", label: "Brake light" },
            { key: "indicators", label: "Indicators" },
            { key: "horn", label: "Horn" },
            { key: "dashboard", label: "Dashboard (no warning lights)" },
        ],
    },
    {
        key: "mechanical", title: "Mechanical", items: [
            { key: "oil", label: "Engine oil level, no leaks" },
            { key: "chain", label: "Chain or drive belt tension and condition", allowNA: true },
            { key: "engine", label: "Engine sounds normal" },
            { key: "suspension", label: "Suspension" },
            { key: "exhaust", label: "Exhaust secure" },
        ],
    },
    {
        key: "equipment", title: "Delivery equipment", items: [
            { key: "carrier", label: "Carrier and brackets secure", critical: true },
            { key: "box", label: "Box or pannier in good condition and clean" },
            { key: "box_lock", label: "Box lock works" },
            { key: "reflectors", label: "Reflectors fitted" },
            { key: "waterproof", label: "Waterproofing for parcels", allowNA: true },
        ],
    },
    {
        key: "gear", title: "Safety gear", items: [
            { key: "helmet", label: "Helmet in good condition", critical: true },
            { key: "vest", label: "Reflector vest" },
            { key: "rain_gear", label: "Rain gear (when needed)", allowNA: true },
        ],
    },
];

export const ALL_ITEMS = INSPECTION_SECTIONS.flatMap((s) => s.items);
export const itemByKey = (key: string) => ALL_ITEMS.find((i) => i.key === key);

export interface InspectionItemResult { key: string; result: ItemResult; note?: string; photoUrl?: string }

/**
 * PASS: everything OK. PASS WITH MONITORING: something to watch or a non-critical fault.
 * DO NOT DISPATCH: any critical item failed (FLT-003 control rule).
 */
export const dispositionOf = (items: InspectionItemResult[]): Disposition => {
    if (items.some((i) => i.result === "FAIL" && itemByKey(i.key)?.critical)) return "DO_NOT_DISPATCH";
    if (items.some((i) => i.result === "FAIL" || i.result === "MONITOR")) return "PASS_WITH_MONITORING";
    return "PASS";
};

/** What still has to be filled in before the inspection can be submitted; empty when ready. */
export const inspectionProblems = (items: InspectionItemResult[], odometerKm: number | null | undefined, lastOdometerKm?: number) => {
    const out: string[] = [];
    const byKey = new Map(items.map((i) => [i.key, i]));
    const missing = ALL_ITEMS.filter((i) => !byKey.get(i.key));
    if (missing.length) out.push(`${missing.length} item${missing.length === 1 ? "" : "s"} not checked yet`);
    for (const r of items) {
        const def = itemByKey(r.key);
        if (!def) continue;
        if (r.result === "NA" && !def.allowNA) out.push(`"${def.label}" can't be marked not applicable`);
        if ((r.result === "FAIL" || r.result === "MONITOR") && !r.note?.trim()) out.push(`Describe the problem with "${def.label}"`);
        if (r.result === "FAIL" && def.critical && !r.photoUrl) out.push(`Add a photo of "${def.label}"`);
    }
    if (odometerKm == null || !Number.isFinite(odometerKm) || odometerKm <= 0) out.push("Enter the odometer reading");
    else if (lastOdometerKm != null && odometerKm < lastOdometerKm) out.push(`Odometer can't be lower than the last reading (${lastOdometerKm.toLocaleString()} km)`);
    return out;
};

export const DISPOSITION_LABEL: Record<Disposition, string> = {
    PASS: "Pass", PASS_WITH_MONITORING: "Pass with monitoring", DO_NOT_DISPATCH: "Do not dispatch",
};

// ── Rider readiness (FLT-005) ───────────────────────────────────
export const READINESS_ITEMS: { key: string; label: string; required: boolean }[] = [
    { key: "ppe", label: "Wearing helmet and reflector vest", required: true },
    { key: "fit", label: "Fit to ride: not unwell, impaired or too tired", required: true },
    { key: "phone", label: "Phone charged, ParcelFlow open with location on", required: true },
    { key: "box_secure", label: "Delivery box secured and locked", required: true },
    { key: "load_ok", label: "Load is safe for this vehicle", required: true },
    { key: "weather", label: "Checked weather and route risks", required: false },
];

export const readinessProblems = (answers: Record<string, boolean | undefined>) =>
    READINESS_ITEMS.filter((r) => r.required && answers[r.key] !== true).map((r) => r.label);

// ── Rider status for assignment ────────────────────────────────
export type InspectionStatus = "SUBMITTED" | "VERIFIED" | "REJECTED";

export interface RiderReadinessRow {
    riderId: string;
    riderName: string;
    phoneNumber?: string;
    vehicleId?: string | null;
    assetId?: string | null;
    vehicleStatus?: VehicleStatus | null;
    /** Today's latest inspection (local day of the station). */
    inspection?: { id: string; disposition: Disposition; status: InspectionStatus; at: number } | null;
    /** Open check-out for today, if any. */
    checkout?: { id: string; outAt: number; afterHoursApproved?: boolean } | null;
    licence?: { expiresOn?: number | null } | null;
    vehicleDocsBlocking?: DocType[];
}

export interface Readiness { ready: boolean; blockers: string[]; warnings: string[] }

/**
 * Can parcels be assigned to this rider? Under the BLOCK policy every blocker stops assignment;
 * under WARN they are shown but the manager may continue.
 */
export const evaluateReadiness = (row: RiderReadinessRow, now: number, settings: Pick<FleetSettings, "expiryReminderDays">): Readiness => {
    const blockers: string[] = [];
    const warnings: string[] = [];
    if (!row.vehicleId) blockers.push("No vehicle checked out");
    else if (row.vehicleStatus && !DISPATCHABLE.includes(row.vehicleStatus)) blockers.push(`Vehicle ${row.assetId ?? ""} is ${(VEHICLE_STATUS_LABEL[row.vehicleStatus] ?? String(row.vehicleStatus)).toLowerCase()}`.replace("  ", " "));
    const insp = row.inspection;
    if (!insp) blockers.push("No inspection today");
    else if (insp.disposition === "DO_NOT_DISPATCH") blockers.push("Inspection: do not dispatch");
    else if (insp.status === "REJECTED") blockers.push("Inspection rejected by manager");
    else if (insp.status !== "VERIFIED") blockers.push("Inspection not verified yet");
    else if (insp.disposition === "PASS_WITH_MONITORING") warnings.push("Vehicle passed with monitoring");
    if (row.vehicleId && !row.checkout) blockers.push("Vehicle not checked out to this rider");
    const lic = docState(row.licence ?? undefined, now, settings.expiryReminderDays);
    if (lic === "MISSING") blockers.push("No driving licence on file");
    else if (lic === "EXPIRED") blockers.push("Driving licence expired");
    else if (lic === "EXPIRING") warnings.push(`Licence expires in ${daysLeft(row.licence!.expiresOn!, now)} days`);
    if (row.vehicleDocsBlocking?.length) blockers.push(`Vehicle documents: ${row.vehicleDocsBlocking.map((d) => (DOC_LABEL[d] ?? String(d)).toLowerCase()).join(", ")} expired or missing`);
    return { ready: blockers.length === 0, blockers, warnings };
};

// ── After hours (FLT-017) ───────────────────────────────────────
const minutesOf = (hhmm: string) => {
    const [h, m] = hhmm.split(":").map(Number);
    return (h || 0) * 60 + (m || 0);
};
/** True when the time falls in the after-hours window (which may run past midnight). */
export const isAfterHours = (ts: number, start: string, end: string) => {
    const d = new Date(ts);
    const t = d.getHours() * 60 + d.getMinutes();
    const s = minutesOf(start), e = minutesOf(end);
    return s <= e ? t >= s && t < e : t >= s || t < e;
};

// ── Preventive maintenance (FLT-010) ────────────────────────────
export type ServiceState = "OK" | "DUE_SOON" | "OVERDUE" | "NO_BASELINE";

export interface ServiceInfo {
    odometerKm: number;
    lastServiceKm?: number | null;
    lastServiceAt?: number | null;
    serviceIntervalKm?: number | null;
    serviceIntervalDays?: number | null;
}

export const serviceDue = (v: ServiceInfo, now: number, defaults: Pick<FleetSettings, "defaultServiceIntervalKm" | "defaultServiceIntervalDays">) => {
    const intervalKm = v.serviceIntervalKm || defaults.defaultServiceIntervalKm;
    const intervalDays = v.serviceIntervalDays || defaults.defaultServiceIntervalDays;
    if (v.lastServiceKm == null && v.lastServiceAt == null) return { state: "NO_BASELINE" as ServiceState, dueKm: null, dueAt: null, kmLeft: null, daysLeft: null };
    const dueKm = v.lastServiceKm != null ? v.lastServiceKm + intervalKm : null;
    const dueAt = v.lastServiceAt != null ? v.lastServiceAt + intervalDays * DAY_MS : null;
    const kmLeft = dueKm != null ? dueKm - v.odometerKm : null;
    const dLeft = dueAt != null ? daysLeft(dueAt, now) : null;
    let state: ServiceState = "OK";
    if ((kmLeft != null && kmLeft <= 0) || (dLeft != null && dLeft <= 0)) state = "OVERDUE";
    else if ((kmLeft != null && kmLeft <= intervalKm * 0.1) || (dLeft != null && dLeft <= 7)) state = "DUE_SOON";
    return { state, dueKm, dueAt, kmLeft, daysLeft: dLeft };
};

// ── Defects & repairs (FLT-009, FLT-011) ────────────────────────
export type Severity = "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";
export type DefectDisposition = "CONTINUE_MONITOR" | "RESTRICTED" | "REMOVE_FROM_SERVICE";
export type DefectStatus = "OPEN" | "IN_REPAIR" | "FIXED" | "CLOSED";
export const DEFECT_CATEGORIES = ["BRAKES", "TYRES", "STEERING", "ELECTRICAL", "ENGINE", "CHAIN", "SUSPENSION", "STRUCTURE", "BODY", "DELIVERY_BOX", "TRACKER", "OTHER"] as const;
export type DefectCategory = (typeof DEFECT_CATEGORIES)[number];
export const SAFETY_CRITICAL_CATEGORIES: DefectCategory[] = ["BRAKES", "TYRES", "STEERING", "STRUCTURE"];
export const DISPOSITION_OF_DEFECT_LABEL: Record<DefectDisposition, string> = {
    CONTINUE_MONITOR: "Keep using, monitor", RESTRICTED: "Restricted use", REMOVE_FROM_SERVICE: "Remove from service",
};

/** Allowed manager decisions for a defect: a safety-critical one can't be left "keep using" (FLT-009). */
export const allowedDefectDispositions = (category: DefectCategory, severity: Severity): DefectDisposition[] =>
    severity === "CRITICAL" || (SAFETY_CRITICAL_CATEGORIES.includes(category) && severity === "HIGH")
        ? ["REMOVE_FROM_SERVICE"]
        : ["CONTINUE_MONITOR", "RESTRICTED", "REMOVE_FROM_SERVICE"];

export type WorkOrderStatus = "REQUESTED" | "AWAITING_APPROVAL" | "APPROVED" | "REJECTED" | "AT_WORKSHOP" | "DONE" | "VERIFIED" | "CANCELLED";
export type WorkOrderKind = "PREVENTIVE" | "REPAIR" | "ACCIDENT";
export const WORK_ORDER_STATUS_LABEL: Record<WorkOrderStatus, string> = {
    REQUESTED: "Needs a quote", AWAITING_APPROVAL: "Awaiting approval", APPROVED: "Approved", REJECTED: "Rejected",
    AT_WORKSHOP: "At workshop", DONE: "Back, needs checking", VERIFIED: "Verified and closed", CANCELLED: "Cancelled",
};

/** Who may approve a quote of this amount. */
export const approverFor = (amount: number, limit: number): "MANAGER" | "ADMIN" => (amount > limit ? "ADMIN" : "MANAGER");

export interface PartLine { name: string; qty: number; unitCost: number }
export const workOrderTotal = (parts: PartLine[], labour: number) =>
    Math.round((parts.reduce((t, p) => t + (Number(p.qty) || 0) * (Number(p.unitCost) || 0), 0) + (Number(labour) || 0)) * 100) / 100;

export const downtimeHours = (from?: number | null, to?: number | null, now = Date.now()) =>
    from ? Math.max(0, Math.round(((to ?? now) - from) / 36e5)) : 0;

// ── Fuel (FLT-008) ──────────────────────────────────────────────
export interface FuelEntry {
    id: string;
    vehicleId: string;
    assetId?: string;
    riderId?: string;
    riderName?: string;
    at: number;
    litres: number;
    amount: number;
    odometerKm: number;
    station?: string;
    paymentMethod?: string;
    receiptUrl?: string;
    fullTank?: boolean;
}

export interface FuelRow extends FuelEntry { kmSinceLast: number | null; kmPerLitre: number | null; costPerKm: number | null; flagged: boolean }

const median = (xs: number[]) => {
    if (!xs.length) return null;
    const s = [...xs].sort((a, b) => a - b);
    const m = Math.floor(s.length / 2);
    return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

/**
 * Consumption per fill-up for one vehicle: the km ridden since the previous fill divided by the
 * litres bought now. A fill is flagged when km/l is more than `thresholdPct` below the vehicle's
 * median, or the odometer went backwards.
 */
export const fuelConsumption = (entries: FuelEntry[], thresholdPct: number): { rows: FuelRow[]; medianKmPerLitre: number | null; totalKm: number; totalCost: number; costPerKm: number | null } => {
    const sorted = [...entries].sort((a, b) => a.at - b.at);
    const rows: FuelRow[] = sorted.map((e, i) => {
        const prev = sorted[i - 1];
        const km = prev ? e.odometerKm - prev.odometerKm : null;
        const kmPerLitre = km != null && km >= 0 && e.litres > 0 ? Math.round((km / e.litres) * 10) / 10 : null;
        return { ...e, kmSinceLast: km, kmPerLitre, costPerKm: km && km > 0 ? Math.round((e.amount / km) * 100) / 100 : null, flagged: km != null && km < 0 };
    });
    const med = median(rows.map((r) => r.kmPerLitre).filter((x): x is number => x != null && x > 0));
    if (med != null) for (const r of rows) if (r.kmPerLitre != null && r.kmPerLitre < med * (1 - thresholdPct / 100)) r.flagged = true;
    const totalKm = sorted.length > 1 ? Math.max(0, sorted[sorted.length - 1].odometerKm - sorted[0].odometerKm) : 0;
    // Cost of fuel used over that distance: every fill after the first.
    const totalCost = sorted.slice(1).reduce((t, e) => t + e.amount, 0);
    return { rows: rows.reverse(), medianKmPerLitre: med, totalKm, totalCost, costPerKm: totalKm > 0 ? Math.round((totalCost / totalKm) * 100) / 100 : null };
};

// ── Fleet KPIs (FLT-018, Appendix C) ────────────────────────────
export interface FleetKpiInputs {
    activeVehicles: number;
    availableVehicles: number;
    requiredInspections: number;
    completedInspections: number;
    servicesScheduled: number;
    servicesOnTime: number;
    breakdowns: number;
    accidents: number;
    distanceKm: number;
    maintenanceCost: number;
    fuelCost: number;
    downtimeHours: number;
    /** Sum over vehicles of days with at least one check-out. */
    vehicleDaysUsed: number;
    /** Active vehicles × days in the period. */
    vehicleDaysAvailable: number;
    defectsRepaired: number;
    repeatDefects: number;
}

const pct = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 1000) / 10 : null);
const ratio = (a: number, b: number, scale = 1) => (b > 0 ? Math.round(((a / b) * scale) * 100) / 100 : null);

export const fleetKpis = (k: FleetKpiInputs) => ({
    availabilityPct: pct(k.availableVehicles, k.activeVehicles),
    inspectionCompliancePct: pct(k.completedInspections, k.requiredInspections),
    pmCompliancePct: pct(k.servicesOnTime, k.servicesScheduled),
    breakdownsPer1000Km: ratio(k.breakdowns, k.distanceKm, 1000),
    maintenanceCostPerAsset: ratio(k.maintenanceCost, k.activeVehicles),
    fuelCostPerKm: ratio(k.fuelCost, k.distanceKm),
    downtimeHours: k.downtimeHours,
    utilisationPct: pct(k.vehicleDaysUsed, k.vehicleDaysAvailable),
    accidentsPer10000Km: ratio(k.accidents, k.distanceKm, 10000),
    repeatDefectPct: pct(k.repeatDefects, k.defectsRepaired),
});

/** Repair-or-replace review flag (FLT-018 control rule). */
export const replacementReview = (v: { purchasePrice?: number | null; repairCost12m: number; breakdowns90d: number; repeatDefects: number }) => {
    const reasons: string[] = [];
    if (v.purchasePrice && v.repairCost12m > v.purchasePrice * 0.5) reasons.push("repairs in the last 12 months cost over half the purchase price");
    if (v.breakdowns90d >= 3) reasons.push(`${v.breakdowns90d} breakdowns in 90 days`);
    if (v.repeatDefects >= 2) reasons.push(`${v.repeatDefects} defects came back after repair`);
    return reasons;
};

// ── Rider scorecard (FLT-020) ───────────────────────────────────
export const RISKY_HABITS = [
    { key: "SPEEDING", label: "Speeding or racing", response: "Coach immediately; escalate if repeated or serious", serious: true },
    { key: "PHONE_WHILE_MOVING", label: "Using phone while moving", response: "Correct immediately; enforce the safe-stop rule", serious: true },
    { key: "UNSAFE_OVERTAKING", label: "Unsafe overtaking or weaving", response: "Safety coaching or disciplinary action", serious: true },
    { key: "NO_PPE", label: "No helmet or PPE", response: "Don't dispatch until corrected", serious: true },
    { key: "OVERLOADING", label: "Overloading", response: "Reduce the load or reassign parcels", serious: false },
    { key: "IGNORING_DEFECTS", label: "Ignoring defects", response: "Remove the unsafe vehicle; coach the rider", serious: true },
    { key: "UNREPORTED_DAMAGE", label: "Unreported accident or damage", response: "Incident and disciplinary review", serious: true },
    { key: "UNAUTHORISED_USE", label: "Unauthorised passengers or use", response: "Stop the practice; investigate", serious: true },
    { key: "TRACKER_TAMPERING", label: "Tracker tampering or going offline", response: "Investigate immediately", serious: true },
    { key: "BOX_UNSECURED", label: "Parcel box left unlocked", response: "Correct before dispatch", serious: false },
] as const;
export type RiskyHabit = (typeof RISKY_HABITS)[number]["key"];

/** Raw figures for one rider over a period (what the backend returns). Null = not measured. */
export interface RiderMetrics {
    riderId: string;
    riderName: string;
    assigned: number;
    delivered: number;
    onTime: number | null;
    cashExpected: number;
    cashShort: number;
    complaints: number | null;
    accidents: number;
    nearMisses: number;
    seriousHabits: number;
    minorHabits: number;
    workingDays: number;
    inspectionsDone: number;
    defectsReported: number;
    /** Damage found that the rider did not report. */
    defectsHidden: number;
    fuelFlags: number;
    fuelFills: number;
    shiftsLate: number | null;
    shifts: number | null;
}

export interface ScorePart { key: string; label: string; max: number; score: number | null; detail: string }

const clamp01 = (x: number) => Math.max(0, Math.min(1, x));

/**
 * Balanced 100-point score. Parts without data (complaints, punctuality before clock-in exists) are
 * left out and the rest is scaled to 100. A rider with a serious risky habit in the period is capped
 * at 60: "a rider who delivers many parcels but repeatedly rides dangerously is not a high performer".
 */
export const riderScore = (m: RiderMetrics) => {
    const parts: ScorePart[] = [];
    const add = (key: string, label: string, max: number, frac: number | null, detail: string) =>
        parts.push({ key, label, max, score: frac == null ? null : Math.round(clamp01(frac) * max * 10) / 10, detail });

    const success = m.assigned > 0 ? m.delivered / m.assigned : null;
    const onTime = m.onTime != null && m.delivered > 0 ? m.onTime / m.delivered : null;
    add("delivery", "Deliveries", 25, success == null ? null : onTime == null ? success : success * 0.7 + onTime * 0.3,
        m.assigned ? `${m.delivered}/${m.assigned} delivered${onTime != null ? `, ${Math.round(onTime * 100)}% on time` : ""}` : "No deliveries");
    add("cash", "Cash handed in", 15, m.cashExpected > 0 ? 1 - (m.cashShort / m.cashExpected) * 10 : m.cashShort > 0 ? 0 : 1,
        m.cashShort > 0 ? `GHS ${m.cashShort.toFixed(2)} short` : "No shortages");
    add("complaints", "Customer complaints", 10, m.complaints == null ? null : 1 - m.complaints * 0.25, m.complaints == null ? "Not measured yet" : `${m.complaints} complaint${m.complaints === 1 ? "" : "s"}`);
    add("safety", "Safety", 20, 1 - m.accidents * 0.5 - m.nearMisses * 0.1 - m.seriousHabits * 0.25 - m.minorHabits * 0.1,
        `${m.accidents} accident${m.accidents === 1 ? "" : "s"}, ${m.nearMisses} near miss${m.nearMisses === 1 ? "" : "es"}, ${m.seriousHabits + m.minorHabits} risky habit record${m.seriousHabits + m.minorHabits === 1 ? "" : "s"}`);
    add("inspection", "Daily inspections", 10, m.workingDays > 0 ? m.inspectionsDone / m.workingDays : null, `${m.inspectionsDone}/${m.workingDays} days`);
    add("care", "Vehicle care", 5, 1 - m.defectsHidden * 0.5, `${m.defectsReported} defect${m.defectsReported === 1 ? "" : "s"} reported${m.defectsHidden ? `, ${m.defectsHidden} not reported` : ""}`);
    add("fuel", "Fuel use", 5, m.fuelFills > 0 ? 1 - m.fuelFlags / m.fuelFills : null, m.fuelFills ? `${m.fuelFlags} of ${m.fuelFills} fill-ups flagged` : "No fill-ups");
    add("punctuality", "Attendance & punctuality", 10, m.shifts == null || m.shiftsLate == null || m.shifts === 0 ? null : 1 - m.shiftsLate / m.shifts,
        m.shifts == null ? "Not measured yet" : `${m.shiftsLate} late of ${m.shifts} shifts`);

    const measured = parts.filter((p) => p.score != null);
    const max = measured.reduce((t, p) => t + p.max, 0);
    const raw = measured.reduce((t, p) => t + (p.score ?? 0), 0);
    let total = max > 0 ? Math.round((raw / max) * 100) : 0;
    const capped = m.seriousHabits > 0 && total > 60;
    if (capped) total = 60;
    const band = total >= 85 ? "Excellent" : total >= 70 ? "Good" : total >= 55 ? "Needs coaching" : "At risk";
    return { total, band, parts, capped, measuredMax: max };
};
