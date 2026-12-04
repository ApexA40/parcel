/**
 * Fleet & rider operations (SOP Volume 7). Endpoints are proposed in docs/FLEET_BACKEND_SPEC.md:
 *   MANAGER          /api-frontdesk/fleet/…   (their own station)
 *   ADMIN/SUPERADMIN /api-admin/fleet/…       (every station; optional ?officeId=)
 *   RIDER            /api-rider/fleet/…
 * Manager and admin endpoints have the same shapes, so the screens use one client per scope.
 */
import axios, { AxiosInstance } from "axios";
import authService from "./authService";
import { API_ENDPOINTS } from "../config/api";
import type {
    DefectCategory, DefectDisposition, DefectStatus, Disposition, DocOwner, DocType, FleetDocument, FleetKpiInputs, FleetSettings,
    FuelEntry, FuelLevel, InspectionItemResult, InspectionStatus, PartLine, RiderMetrics, RiderReadinessRow, RiskyHabit, Severity,
    VehicleStatus, VehicleType, WorkOrderKind, WorkOrderStatus,
} from "../utils/fleetRules";

// ── Shapes ──────────────────────────────────────────────────────
export interface Vehicle {
    id: string;
    assetId: string;
    type: VehicleType;
    make: string;
    model: string;
    year?: number | null;
    colour?: string | null;
    plateNumber: string;
    chassisNumber?: string | null;
    engineNumber?: string | null;
    acquiredOn?: number | null;
    purchasePrice?: number | null;
    ownership?: "OWNED" | "FINANCED" | "LEASED" | null;
    financier?: string | null;
    officeId: string;
    officeName?: string;
    status: VehicleStatus;
    statusReason?: string | null;
    trackerId?: string | null;
    trackerImei?: string | null;
    odometerKm: number;
    lastServiceKm?: number | null;
    lastServiceAt?: number | null;
    serviceIntervalKm?: number | null;
    serviceIntervalDays?: number | null;
    expectedLifeKm?: number | null;
    expectedLifeMonths?: number | null;
    /** The rider this vehicle normally goes to (not custody: custody is the open check-out). */
    defaultRiderId?: string | null;
    defaultRiderName?: string | null;
    /** Open check-out, if the vehicle is out now. */
    currentRiderId?: string | null;
    currentRiderName?: string | null;
    photos?: string[];
    notes?: string | null;
    /** Required documents that are expired or missing, worked out by the server. */
    docsBlocking?: DocType[];
    createdAt?: number;
    updatedAt?: number;
}

export type VehicleInput = Omit<Vehicle, "id" | "officeName" | "status" | "statusReason" | "currentRiderId" | "currentRiderName" | "docsBlocking" | "createdAt" | "updatedAt" | "defaultRiderName">;

export interface Inspection {
    id: string;
    vehicleId: string;
    assetId?: string;
    riderId: string;
    riderName?: string;
    officeId?: string;
    at: number;
    odometerKm: number;
    fuelLevel: FuelLevel;
    items: InspectionItemResult[];
    readiness: Record<string, boolean>;
    notes?: string;
    disposition: Disposition;
    status: InspectionStatus;
    verifiedByName?: string;
    verifiedAt?: number;
    verifierNote?: string;
    defectIds?: string[];
}

export interface Checkout {
    id: string;
    vehicleId: string;
    assetId?: string;
    riderId: string;
    riderName?: string;
    inspectionId?: string | null;
    outAt: number;
    outOdometerKm: number;
    outFuelLevel: FuelLevel;
    outCondition?: string;
    keysIssued: boolean;
    equipment?: string[];
    afterHoursApproved?: boolean;
    afterHoursReason?: string | null;
    issuedByName?: string;
    inAt?: number | null;
    inOdometerKm?: number | null;
    inFuelLevel?: FuelLevel | null;
    inCondition?: string | null;
    keysReturned?: boolean | null;
    receivedByName?: string | null;
    status: "OUT" | "RETURNED";
}

export interface Defect {
    id: string;
    ref: string;
    vehicleId: string;
    assetId?: string;
    reportedById?: string;
    reportedByName?: string;
    reportedAt: number;
    source: "INSPECTION" | "RIDER_REPORT" | "MANAGER" | "INCIDENT" | "CHECK_IN";
    category: DefectCategory;
    severity: Severity;
    description: string;
    photos?: string[];
    disposition?: DefectDisposition | null;
    dispositionByName?: string | null;
    dispositionNote?: string | null;
    status: DefectStatus;
    workOrderId?: string | null;
    closedAt?: number | null;
    closeNote?: string | null;
    /** Set when the same problem came back after a repair. */
    repeatOfId?: string | null;
}

export interface WorkOrder {
    id: string;
    ref: string;
    vehicleId: string;
    assetId?: string;
    kind: WorkOrderKind;
    defectIds: string[];
    description: string;
    vendorName?: string | null;
    vendorPhone?: string | null;
    quoteAmount?: number | null;
    quoteUrl?: string | null;
    emergency?: boolean;
    status: WorkOrderStatus;
    needsAdminApproval?: boolean;
    approvedByName?: string | null;
    approvedAt?: number | null;
    rejectionReason?: string | null;
    sentAt?: number | null;
    returnedAt?: number | null;
    parts?: PartLine[];
    labourCost?: number | null;
    totalCost?: number | null;
    invoiceUrl?: string | null;
    warrantyUntil?: number | null;
    odometerKm?: number | null;
    verifiedByName?: string | null;
    verifiedAt?: number | null;
    verificationNote?: string | null;
    createdAt: number;
    createdByName?: string;
}

export type IncidentType = "BREAKDOWN" | "ACCIDENT" | "THEFT" | "NEAR_MISS" | "OTHER";
export type IncidentStatus = "OPEN" | "HANDOVER_DONE" | "UNDER_REVIEW" | "CLOSED";

export interface Incident {
    id: string;
    ref: string;
    type: IncidentType;
    vehicleId?: string | null;
    assetId?: string | null;
    riderId?: string | null;
    riderName?: string | null;
    officeId?: string;
    at: number;
    latitude?: number | null;
    longitude?: number | null;
    locationText?: string | null;
    description: string;
    injuries?: boolean;
    emergencyCalled?: boolean;
    policeReported?: boolean;
    policeRef?: string | null;
    insuranceRef?: string | null;
    thirdParties?: string | null;
    witnesses?: string | null;
    photos?: string[];
    /** Parcels the rider had when it happened (active assignments), from the server. */
    parcelsOnBoard?: { assignmentId: string; parcelId: string; receiverName?: string; amount?: number }[];
    cashOnHand?: number | null;
    status: IncidentStatus;
    handover?: { toRiderId: string; toRiderName?: string; parcelIds: string[]; cashAmount: number; at: number; byName?: string; note?: string } | null;
    workOrderId?: string | null;
    outcome?: string | null;
    lessons?: string | null;
    closedAt?: number | null;
    closedByName?: string | null;
    reportedByName?: string;
}

export interface Transfer {
    id: string;
    vehicleId: string;
    assetId?: string;
    fromOfficeId: string;
    fromOfficeName?: string;
    toOfficeId: string;
    toOfficeName?: string;
    reason: string;
    transporterName?: string;
    odometerKm: number;
    fuelLevel: FuelLevel;
    condition?: string;
    accessories?: string;
    status: "IN_TRANSIT" | "RECEIVED" | "REJECTED" | "CANCELLED";
    sentAt: number;
    sentByName?: string;
    receivedAt?: number | null;
    receivedByName?: string | null;
    receiveNote?: string | null;
    discrepancy?: string | null;
}

export interface Disposal {
    vehicleId: string;
    reason: "UNSAFE" | "UNECONOMIC_REPAIR" | "OBSOLETE" | "ACCIDENT_WRITE_OFF" | "SALE" | "OTHER";
    method: "SALE" | "WRITE_OFF" | "SCRAP" | "RETURN_TO_LESSOR";
    proceeds?: number | null;
    buyer?: string | null;
    notes?: string | null;
    brandingRemoved: boolean;
    trackerRemoved: boolean;
    documentsRetained: boolean;
    evidenceUrl?: string | null;
    status: "PENDING_APPROVAL" | "APPROVED" | "REJECTED";
    requestedByName?: string;
    requestedAt?: number;
    approvedByName?: string | null;
    approvedAt?: number | null;
}

export interface VehicleEvent { at: number; kind: string; text: string; byName?: string }

export interface VehicleDetail {
    vehicle: Vehicle;
    documents: FleetDocument[];
    inspections: Inspection[];
    checkouts: Checkout[];
    defects: Defect[];
    workOrders: WorkOrder[];
    fuel: FuelEntry[];
    incidents: Incident[];
    transfers: Transfer[];
    disposal?: Disposal | null;
    events: VehicleEvent[];
}

export interface Observation {
    id: string;
    riderId: string;
    riderName?: string;
    habit: RiskyHabit;
    note: string;
    action: "COACHED" | "WARNING" | "DISCIPLINE" | "NOT_DISPATCHED";
    at: number;
    byName?: string;
}

export interface FleetDashboard {
    from: number;
    to: number;
    kpi: FleetKpiInputs;
    vehicles: {
        vehicleId: string; assetId: string; officeName?: string; purchasePrice?: number | null; distanceKm: number; fuelCost: number;
        maintenanceCost: number; repairCost12m: number; breakdowns90d: number; repeatDefects: number; downtimeHours: number; daysUsed: number;
    }[];
}

export interface RiderToday {
    rider: { id: string; name: string };
    /** The vehicle checked out to this rider now, else their usual vehicle. */
    vehicle: Vehicle | null;
    /** Station vehicles that can be dispatched, so a rider without a usual vehicle can pick one to inspect. */
    available: Vehicle[];
    lastOdometerKm?: number | null;
    inspection: Inspection | null;
    checkout: Checkout | null;
    licence: FleetDocument | null;
    openDefects: Defect[];
    settings: Pick<FleetSettings, "inspectionPolicy" | "expiryReminderDays">;
}

export type Result<T> = { success: true; data: T } | { success: false; message: string; status?: number; fieldErrors?: Record<string, string> };

// ── Client ──────────────────────────────────────────────────────
export type FleetScope = "admin" | "manager" | "rider";

const ADMIN_ROLES = ["ADMIN", "SUPER_ADMIN", "SUPERADMIN"];

export const fleetScopeOf = (role?: string | null): FleetScope =>
    ADMIN_ROLES.includes((role ?? "").toUpperCase()) ? "admin" : (role ?? "").toUpperCase() === "RIDER" ? "rider" : "manager";

const make = (baseURL: string) => {
    const c = axios.create({ baseURL, headers: { "Content-Type": "application/json", "ngrok-skip-browser-warning": "true" }, timeout: 30000 });
    c.interceptors.request.use((config) => {
        const token = authService.getToken();
        if (token) config.headers.Authorization = `Bearer ${token}`;
        return config;
    });
    return c;
};

const failure = (e: any): Result<never> => {
    const status = e?.response?.status;
    const body = e?.response?.data;
    if (!e?.response) return { success: false, message: "Couldn't reach the server. Check your connection and try again." };
    if (status === 401) {
        authService.logout();
        return { success: false, status, message: "Your session has expired. Please log in again." };
    }
    if (status === 403) return { success: false, status, message: body?.message || "You don't have permission to do that." };
    if (status === 404) return { success: false, status, message: body?.message || "Fleet records aren't available on the server yet." };
    const fieldErrors = status === 400 && body?.data && typeof body.data === "object" ? (body.data as Record<string, string>) : undefined;
    return { success: false, status, message: body?.message || "Something went wrong.", fieldErrors };
};

class FleetService {
    private clients: Record<FleetScope, AxiosInstance> = {
        admin: make(`${API_ENDPOINTS.ADMIN}/fleet`),
        manager: make(`${API_ENDPOINTS.FRONTDESK}/fleet`),
        rider: make(`${API_ENDPOINTS.RIDER}/fleet`),
    };

    private scope(): FleetScope {
        return fleetScopeOf(authService.getUser()?.role);
    }

    private async call<T>(method: "get" | "post" | "put" | "delete", path: string, body?: unknown, params?: Record<string, unknown>): Promise<Result<T>> {
        try {
            const c = this.clients[this.scope()];
            const clean = params ? Object.fromEntries(Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== "")) : undefined;
            const r = method === "get" || method === "delete" ? await c[method]<T>(path, { params: clean }) : await c[method]<T>(path, body, { params: clean });
            const d: any = r.data;
            return { success: true, data: (d && typeof d === "object" && !Array.isArray(d) && "data" in d && ("message" in d || "success" in d) ? d.data : d) as T };
        } catch (e) {
            return failure(e);
        }
    }

    // Settings
    getSettings = () => this.call<FleetSettings>("get", "/settings");
    saveSettings = (s: FleetSettings) => this.call<FleetSettings>("put", "/settings", s);

    // Files (photos, receipts, scanned documents). Returns a URL to store on the record.
    async upload(file: File): Promise<Result<{ url: string }>> {
        try {
            const form = new FormData();
            form.append("file", file);
            const r = await this.clients[this.scope()].post<{ url: string }>("/uploads", form, { headers: { "Content-Type": "multipart/form-data" }, timeout: 60000 });
            return { success: true, data: r.data };
        } catch (e) {
            return failure(e);
        }
    }

    // Vehicles (FLT-001, 016, 019)
    listVehicles = (p: { officeId?: string; status?: string; q?: string } = {}) => this.call<Vehicle[]>("get", "/vehicles", undefined, p);
    getVehicle = (id: string) => this.call<VehicleDetail>("get", `/vehicles/${id}`);
    createVehicle = (v: VehicleInput) => this.call<Vehicle>("post", "/vehicles", v);
    updateVehicle = (id: string, v: Partial<VehicleInput>) => this.call<Vehicle>("put", `/vehicles/${id}`, v);
    setVehicleStatus = (id: string, status: VehicleStatus, reason: string) => this.call<Vehicle>("post", `/vehicles/${id}/status`, { status, reason });
    requestDisposal = (id: string, d: Omit<Disposal, "vehicleId" | "status" | "requestedByName" | "requestedAt" | "approvedByName" | "approvedAt">) =>
        this.call<Disposal>("post", `/vehicles/${id}/disposal`, d);
    decideDisposal = (id: string, approve: boolean, note: string) => this.call<Disposal>("post", `/vehicles/${id}/disposal/decision`, { approve, note });

    // Transfers (FLT-016)
    listTransfers = (p: { status?: string; officeId?: string } = {}) => this.call<Transfer[]>("get", "/transfers", undefined, p);
    createTransfer = (t: { vehicleId: string; toOfficeId: string; reason: string; transporterName?: string; odometerKm: number; fuelLevel: FuelLevel; condition?: string; accessories?: string }) =>
        this.call<Transfer>("post", "/transfers", t);
    receiveTransfer = (id: string, r: { accept: boolean; odometerKm: number; note?: string; discrepancy?: string }) => this.call<Transfer>("post", `/transfers/${id}/receive`, r);

    // Documents (FLT-002)
    listDocuments = (p: { ownerType?: DocOwner; ownerId?: string; expiringWithinDays?: number; officeId?: string } = {}) => this.call<FleetDocument[]>("get", "/documents", undefined, p);
    /** Add a document; with replacesId, it renews that one (the old one is kept as history). */
    addDocument = (d: Omit<FleetDocument, "id" | "verifiedByName" | "verifiedAt" | "replacedById"> & { replacesId?: string }) => this.call<FleetDocument>("post", "/documents", d);

    // Today: readiness, inspections, check-out/in (FLT-003, 004, 005, 017)
    readiness = (p: { officeId?: string } = {}) => this.call<RiderReadinessRow[]>("get", "/readiness", undefined, p);
    listInspections = (p: { date?: string; vehicleId?: string; riderId?: string; status?: string; officeId?: string } = {}) => this.call<Inspection[]>("get", "/inspections", undefined, p);
    verifyInspection = (id: string, approve: boolean, note: string) => this.call<Inspection>("post", `/inspections/${id}/verify`, { approve, note });
    listCheckouts = (p: { date?: string; status?: string; officeId?: string; vehicleId?: string } = {}) => this.call<Checkout[]>("get", "/checkouts", undefined, p);
    checkOut = (c: { vehicleId: string; riderId: string; inspectionId?: string | null; odometerKm: number; fuelLevel: FuelLevel; condition?: string; keysIssued: boolean; equipment: string[]; afterHoursApproved: boolean; afterHoursReason?: string; override?: string }) =>
        this.call<Checkout>("post", "/checkouts", c);
    checkIn = (id: string, c: { odometerKm: number; fuelLevel: FuelLevel; condition?: string; keysReturned: boolean; newDamage?: { category: DefectCategory; severity: Severity; description: string } | null }) =>
        this.call<Checkout>("post", `/checkouts/${id}/return`, c);

    // Defects & work orders (FLT-009, 010, 011)
    listDefects = (p: { status?: string; vehicleId?: string; officeId?: string } = {}) => this.call<Defect[]>("get", "/defects", undefined, p);
    reportDefect = (d: { vehicleId: string; category: DefectCategory; severity: Severity; description: string; photos?: string[] }) => this.call<Defect>("post", "/defects", d);
    decideDefect = (id: string, d: { disposition: DefectDisposition; severity: Severity; note?: string }) => this.call<Defect>("post", `/defects/${id}/disposition`, d);
    closeDefect = (id: string, note: string) => this.call<Defect>("post", `/defects/${id}/close`, { note });
    listWorkOrders = (p: { status?: string; vehicleId?: string; officeId?: string } = {}) => this.call<WorkOrder[]>("get", "/work-orders", undefined, p);
    createWorkOrder = (w: { vehicleId: string; kind: WorkOrderKind; defectIds: string[]; description: string; vendorName?: string; vendorPhone?: string; quoteAmount?: number | null; quoteUrl?: string; emergency?: boolean }) =>
        this.call<WorkOrder>("post", "/work-orders", w);
    quoteWorkOrder = (id: string, q: { vendorName: string; vendorPhone?: string; quoteAmount: number; quoteUrl?: string }) => this.call<WorkOrder>("post", `/work-orders/${id}/quote`, q);
    decideWorkOrder = (id: string, approve: boolean, reason?: string) => this.call<WorkOrder>("post", `/work-orders/${id}/decision`, { approve, reason });
    sendToWorkshop = (id: string, odometerKm: number) => this.call<WorkOrder>("post", `/work-orders/${id}/send`, { odometerKm });
    completeWorkOrder = (id: string, c: { parts: PartLine[]; labourCost: number; invoiceUrl?: string; warrantyUntil?: number | null; odometerKm: number }) =>
        this.call<WorkOrder>("post", `/work-orders/${id}/complete`, c);
    verifyWorkOrder = (id: string, ok: boolean, note: string) => this.call<WorkOrder>("post", `/work-orders/${id}/verify`, { ok, note });
    cancelWorkOrder = (id: string, reason: string) => this.call<WorkOrder>("post", `/work-orders/${id}/cancel`, { reason });

    // Incidents (FLT-012, 013, 014)
    listIncidents = (p: { status?: string; type?: string; officeId?: string } = {}) => this.call<Incident[]>("get", "/incidents", undefined, p);
    getIncident = (id: string) => this.call<Incident>("get", `/incidents/${id}`);
    reportIncident = (i: Omit<Incident, "id" | "ref" | "status" | "handover" | "parcelsOnBoard" | "workOrderId" | "outcome" | "lessons" | "closedAt" | "closedByName" | "reportedByName" | "assetId" | "riderName" | "officeId">) =>
        this.call<Incident>("post", "/incidents", i);
    handover = (id: string, h: { toRiderId: string; assignmentIds: string[]; cashAmount: number; note?: string }) => this.call<Incident>("post", `/incidents/${id}/handover`, h);
    updateIncident = (id: string, u: { policeRef?: string; insuranceRef?: string; status?: IncidentStatus; note?: string }) => this.call<Incident>("put", `/incidents/${id}`, u);
    closeIncident = (id: string, c: { outcome: string; lessons?: string }) => this.call<Incident>("post", `/incidents/${id}/close`, c);

    // Fuel per vehicle (FLT-008)
    listFuel = (p: { vehicleId?: string; from?: number; to?: number; officeId?: string } = {}) => this.call<FuelEntry[]>("get", "/fuel", undefined, p);
    addFuel = (f: Omit<FuelEntry, "id" | "assetId" | "riderName"> & { fuelRequestId?: string }) => this.call<FuelEntry>("post", "/fuel", f);

    // Reports (FLT-018, 020)
    dashboard = (p: { from: number; to: number; officeId?: string }) => this.call<FleetDashboard>("get", "/dashboard", undefined, p);
    riderPerformance = (p: { from: number; to: number; officeId?: string }) => this.call<RiderMetrics[]>("get", "/riders/performance", undefined, p);
    listObservations = (p: { riderId?: string; officeId?: string } = {}) => this.call<Observation[]>("get", "/riders/observations", undefined, p);
    addObservation = (riderId: string, o: { habit: RiskyHabit; note: string; action: Observation["action"]; at: number }) => this.call<Observation>("post", `/riders/${riderId}/observations`, o);

    // Rider app
    riderToday = () => this.call<RiderToday>("get", "/today");
    submitInspection = (i: { vehicleId: string; odometerKm: number; fuelLevel: FuelLevel; items: InspectionItemResult[]; readiness: Record<string, boolean>; notes?: string }) =>
        this.call<Inspection>("post", "/inspections", i);
    myIncidents = () => this.call<Incident[]>("get", "/incidents");
    myDefects = () => this.call<Defect[]>("get", "/defects");
}

export const fleetService = new FleetService();
export default fleetService;
