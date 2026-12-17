/**
 * Storage Hub rules (Storage Hub SRS v0.1): statuses, roles and the business rules BR-01…BR-12 as pure functions.
 * The screens use these to explain what is blocked and why; the backend must enforce the same rules
 * (docs/STORAGE_HUB_BACKEND_SPEC.md) — the frontend checks are for guidance only.
 */

export const DAY_MS = 24 * 60 * 60 * 1000;

// ── Statuses (SRS Appendix A) ────────────────────────────────────
export type ItemStatus =
    | "EXPECTED" | "RECEIVED" | "IN_STORAGE" | "MOVEMENT_PENDING" | "READY_FOR_COLLECTION"
    | "ON_HOLD" | "MISSING" | "DAMAGED_REVIEW" | "RELEASED" | "DECLINED";

export const ITEM_STATUS_LABEL: Record<ItemStatus, string> = {
    EXPECTED: "Expected",
    RECEIVED: "Received",
    IN_STORAGE: "In storage",
    MOVEMENT_PENDING: "Being moved",
    READY_FOR_COLLECTION: "Ready for collection",
    ON_HOLD: "On hold",
    MISSING: "Missing",
    DAMAGED_REVIEW: "Damaged / under review",
    RELEASED: "Released",
    DECLINED: "Declined",
};
export const ITEM_STATUSES = Object.keys(ITEM_STATUS_LABEL) as ItemStatus[];

/** Items that are finished with: a booking closes only when every item is one of these (BR-11). */
export const TERMINAL: ItemStatus[] = ["RELEASED", "DECLINED"];
export const isTerminal = (s: ItemStatus) => TERMINAL.includes(s);
/** Items physically held by the facility. */
export const HELD: ItemStatus[] = ["RECEIVED", "IN_STORAGE", "MOVEMENT_PENDING", "READY_FOR_COLLECTION", "ON_HOLD", "DAMAGED_REVIEW"];
/** Items that can't be released in the normal way (BR-09). */
export const BLOCKED_FOR_RELEASE: ItemStatus[] = ["ON_HOLD", "MISSING", "DAMAGED_REVIEW", "EXPECTED", "MOVEMENT_PENDING"];

/** Status changes staff can make by hand (everything else happens through intake, moves, release and exceptions). */
export const MANUAL_TRANSITIONS: Partial<Record<ItemStatus, ItemStatus[]>> = {
    IN_STORAGE: ["READY_FOR_COLLECTION", "ON_HOLD"],
    READY_FOR_COLLECTION: ["IN_STORAGE", "ON_HOLD"],
    RECEIVED: ["ON_HOLD"],
    ON_HOLD: ["IN_STORAGE"],
    EXPECTED: ["DECLINED"],
};
export const canSetStatus = (from: ItemStatus, to: ItemStatus) => (MANUAL_TRANSITIONS[from] ?? []).includes(to);
/** Lifting a hold needs a supervisor. */
export const statusChangeNeedsSupervisor = (from: ItemStatus, to: ItemStatus) => from === "ON_HOLD" || to === "DECLINED";

export type BookingStatus = "DRAFT" | "ACTIVE" | "PART_RELEASED" | "CLOSED" | "CANCELLED";
export const BOOKING_STATUS_LABEL: Record<BookingStatus, string> = {
    DRAFT: "Draft", ACTIVE: "In storage", PART_RELEASED: "Part collected", CLOSED: "Closed", CANCELLED: "Cancelled",
};

/** A booking's status from its items (BR-11: closed only when every item is released or declined). */
export const bookingStatusOf = (items: { status: ItemStatus }[], cancelled = false): BookingStatus => {
    if (cancelled) return "CANCELLED";
    if (!items.length) return "DRAFT";
    if (items.every((i) => isTerminal(i.status))) return "CLOSED";
    if (items.some((i) => i.status === "RELEASED")) return "PART_RELEASED";
    if (items.every((i) => i.status === "EXPECTED")) return "DRAFT";
    return "ACTIVE";
};

// ── Roles (SRS 3) ────────────────────────────────────────────────
export type StorageRole = "INTAKE" | "STOREKEEPER" | "RELEASE" | "SUPERVISOR" | "ADMIN" | "AUDITOR";
export const STORAGE_ROLE_LABEL: Record<StorageRole, string> = {
    INTAKE: "Intake officer",
    STOREKEEPER: "Storekeeper",
    RELEASE: "Release officer",
    SUPERVISOR: "Supervisor",
    ADMIN: "Administrator",
    AUDITOR: "Auditor (read only)",
};
export const STORAGE_ROLE_HELP: Record<StorageRole, string> = {
    INTAKE: "Registers students and items, takes photos, prints labels",
    STOREKEEPER: "Puts items away, moves them, runs stock counts",
    RELEASE: "Checks identity and hands items back",
    SUPERVISOR: "Approves overrides, resolves exceptions, sees reports",
    ADMIN: "Sets up facilities, locations, staff and rules",
    AUDITOR: "Reads records, reports and the audit trail; changes nothing",
};
export const STORAGE_ROLES = Object.keys(STORAGE_ROLE_LABEL) as StorageRole[];

export type StorageAction =
    | "intake" | "move" | "release" | "count" | "setStatus" | "openException" | "resolveException"
    | "approveOverride" | "reports" | "export" | "audit" | "settings" | "staff" | "payments" | "authorise";

const ACTIONS: Record<StorageAction, StorageRole[]> = {
    intake: ["INTAKE", "SUPERVISOR", "ADMIN"],
    move: ["STOREKEEPER", "SUPERVISOR", "ADMIN"],
    release: ["RELEASE", "SUPERVISOR", "ADMIN"],
    count: ["STOREKEEPER", "SUPERVISOR", "ADMIN"],
    setStatus: ["STOREKEEPER", "SUPERVISOR", "ADMIN"],
    openException: ["INTAKE", "STOREKEEPER", "RELEASE", "SUPERVISOR", "ADMIN"],
    resolveException: ["SUPERVISOR", "ADMIN"],
    approveOverride: ["SUPERVISOR", "ADMIN"],
    reports: ["SUPERVISOR", "ADMIN", "AUDITOR"],
    export: ["SUPERVISOR", "ADMIN", "AUDITOR"],
    audit: ["SUPERVISOR", "ADMIN", "AUDITOR"],
    settings: ["ADMIN"],
    staff: ["ADMIN"],
    payments: ["INTAKE", "RELEASE", "SUPERVISOR", "ADMIN"],
    authorise: ["INTAKE", "RELEASE", "SUPERVISOR", "ADMIN"],
};
export const can = (roles: StorageRole[] | undefined | null, action: StorageAction) => (roles ?? []).some((r) => ACTIONS[action].includes(r));
export const isSupervisor = (roles?: StorageRole[] | null) => can(roles, "approveOverride");

// ── Items ────────────────────────────────────────────────────────
export type ItemCategory = "SUITCASE" | "BOX" | "BAG" | "BACKPACK" | "TRUNK" | "MATTRESS" | "APPLIANCE" | "BUCKET" | "OTHER";
export const CATEGORY_LABEL: Record<ItemCategory, string> = {
    SUITCASE: "Suitcase", BOX: "Box / carton", BAG: "Bag / sack", BACKPACK: "Backpack", TRUNK: "Trunk / chest",
    MATTRESS: "Mattress", APPLIANCE: "Appliance", BUCKET: "Bucket / container", OTHER: "Other",
};
export const CATEGORIES = Object.keys(CATEGORY_LABEL) as ItemCategory[];

export type Size = "SMALL" | "MEDIUM" | "LARGE" | "XL";
export const SIZE_LABEL: Record<Size, string> = { SMALL: "Small", MEDIUM: "Medium", LARGE: "Large", XL: "Extra large" };

export type ConditionGrade = "GOOD" | "FAIR" | "POOR";
export const CONDITION_LABEL: Record<ConditionGrade, string> = { GOOD: "Good", FAIR: "Fair (signs of wear)", POOR: "Poor (damaged)" };
export type DamageFlag = "SCRATCHED" | "TORN" | "DENTED" | "BROKEN_ZIP" | "BROKEN_HANDLE" | "BROKEN_WHEEL" | "WET" | "STAINED" | "OPEN_UNSEALED";
export const DAMAGE_LABEL: Record<DamageFlag, string> = {
    SCRATCHED: "Scratched", TORN: "Torn", DENTED: "Dented", BROKEN_ZIP: "Broken zip", BROKEN_HANDLE: "Broken handle",
    BROKEN_WHEEL: "Broken wheel", WET: "Wet", STAINED: "Stained", OPEN_UNSEALED: "Open / not closed",
};
export const DAMAGE_FLAGS = Object.keys(DAMAGE_LABEL) as DamageFlag[];

export interface Condition {
    grade: ConditionGrade;
    flags: DamageFlag[];
    padlocked: boolean;
    notes?: string;
}

export type PhotoKind = "OVERALL" | "DETAIL" | "SEAL" | "DAMAGE" | "LABEL" | "EVIDENCE" | "OTHER";
export interface PhotoRef {
    photoId: string;
    kind: PhotoKind;
    takenAt: number;
    takenByName?: string;
}

// ── Locations (facility → zone → room → rack → shelf) ───────────
export type LocationKind = "ZONE" | "ROOM" | "RACK" | "SHELF" | "BAY";
export const LOCATION_KIND_LABEL: Record<LocationKind, string> = { ZONE: "Zone", ROOM: "Room", RACK: "Rack", SHELF: "Shelf", BAY: "Floor bay" };
export const CHILD_KINDS: Record<LocationKind | "FACILITY", LocationKind[]> = {
    FACILITY: ["ZONE", "ROOM"],
    ZONE: ["ROOM", "RACK", "BAY"],
    ROOM: ["RACK", "BAY"],
    RACK: ["SHELF"],
    SHELF: [],
    BAY: [],
};
export interface StorageLocation {
    id: string;
    facilityId: string;
    parentId: string | null;
    kind: LocationKind;
    name: string;
    /** Short code printed on the location label and scanned during moves, e.g. "A-R2-S3". */
    code: string;
    /** Opaque token in the location's QR. */
    qrToken: string;
    /** Items it can hold; null = no limit. */
    capacity: number | null;
    active: boolean;
    /** Items currently here (from the server). */
    itemCount?: number;
}
/** Where items can be put: shelves and floor bays (the bottom of the tree). */
export const isStorable = (l: Pick<StorageLocation, "kind" | "active">) => l.active && (l.kind === "SHELF" || l.kind === "BAY");

export const locationPath = (id: string | null | undefined, all: StorageLocation[]): string => {
    const parts: string[] = [];
    let cur = all.find((l) => l.id === id);
    let guard = 0;
    while (cur && guard++ < 10) {
        parts.unshift(cur.name);
        cur = all.find((l) => l.id === cur!.parentId);
    }
    return parts.join(" › ");
};

/** Problems with a new or edited location. */
export const locationProblems = (l: { name: string; code: string; kind: LocationKind; parentId: string | null; capacity: number | null; id?: string }, all: StorageLocation[]) => {
    const e: Record<string, string> = {};
    if (!l.name.trim()) e.name = "Give the location a name.";
    if (!/^[A-Z0-9][A-Z0-9-]{0,19}$/.test(l.code.trim().toUpperCase())) e.code = "Use 1–20 letters, numbers or dashes.";
    else if (all.some((x) => x.id !== l.id && x.code.toUpperCase() === l.code.trim().toUpperCase())) e.code = "Another location already uses this code.";
    const parent = all.find((x) => x.id === l.parentId);
    const allowed = CHILD_KINDS[parent ? parent.kind : "FACILITY"];
    if (!allowed.includes(l.kind)) e.kind = parent ? `A ${LOCATION_KIND_LABEL[parent.kind].toLowerCase()} can't contain a ${LOCATION_KIND_LABEL[l.kind].toLowerCase()}.` : "Start with a zone or a room.";
    if (l.capacity != null && (!Number.isInteger(l.capacity) || l.capacity < 1 || l.capacity > 10000)) e.capacity = "Capacity is a whole number from 1 to 10,000, or leave it empty.";
    return e;
};

// ── Facility rules (per facility; SRS 2.2, BR-10, BR-12) ────────
export type OperatingModel = "INSTITUTION" | "PROVIDER" | "JOINT";
export const OPERATING_MODEL_LABEL: Record<OperatingModel, string> = {
    INSTITUTION: "Run by the institution", PROVIDER: "Run by us (service provider)", JOINT: "Run jointly",
};
export type FeeMode = "NONE" | "FLAT_PER_ITEM" | "BY_SIZE";
export interface StoragePolicy {
    termsVersion: string;
    termsText: string;
    prohibitedItems: string[];
    /** Every item needs a seal or tamper tag number. */
    sealRequired: boolean;
    /** Photos needed per item; at least one overall photo is always needed. */
    minPhotos: number;
    /** A code is sent to the student's phone and must be entered at collection. */
    otpRequired: boolean;
    /** Staff must check a photo ID at collection. */
    idCheckRequired: boolean;
    allowRepresentatives: boolean;
    /** The officer who received an item can't release it (separation of duties). */
    separateIntakeAndRelease: boolean;
    /** Fees must be paid before release. */
    payBeforeRelease: boolean;
    feeMode: FeeMode;
    flatFee: number;
    sizeFees: Record<Size, number>;
    /** Late fee per day after the collection date, after the grace days. */
    lateFeePerDay: number;
    graceDays: number;
    /** Default storage period for a new booking. */
    defaultStorageDays: number;
    /** Days after the collection date before items count as uncollected / abandoned. */
    abandonedAfterDays: number;
    notifyOnIntake: boolean;
    reminderDaysBefore: number;
    /** Full contact details stay masked unless the user has this right (SRS 8.5). */
    maskContacts: boolean;
}
export const DEFAULT_POLICY: StoragePolicy = {
    termsVersion: "v1",
    termsText:
        "Items are stored at the owner's risk unless damage is caused by our staff's negligence. We do not open bags. " +
        "Items are released only to the owner or a person they have authorised. Items not collected 30 days after the collection date may be treated as abandoned.",
    prohibitedItems: ["Food or perishables", "Cash, jewellery and valuables", "Laptops and phones", "Flammable or hazardous items", "Weapons", "Illegal items", "Live animals or plants"],
    sealRequired: false,
    minPhotos: 1,
    otpRequired: true,
    idCheckRequired: true,
    allowRepresentatives: true,
    separateIntakeAndRelease: false,
    payBeforeRelease: true,
    feeMode: "BY_SIZE",
    flatFee: 50,
    sizeFees: { SMALL: 30, MEDIUM: 50, LARGE: 80, XL: 120 },
    lateFeePerDay: 5,
    graceDays: 3,
    defaultStorageDays: 90,
    abandonedAfterDays: 30,
    notifyOnIntake: true,
    reminderDaysBefore: 3,
    maskContacts: true,
};

export const policyProblems = (p: StoragePolicy) => {
    const e: Record<string, string> = {};
    if (!p.termsVersion.trim()) e.termsVersion = "Give the terms a version, e.g. v2.";
    if (p.termsText.trim().length < 20) e.termsText = "Write the storage terms students accept.";
    if (!Number.isInteger(p.minPhotos) || p.minPhotos < 1 || p.minPhotos > 6) e.minPhotos = "Between 1 and 6 photos.";
    if (p.feeMode === "FLAT_PER_ITEM" && !(p.flatFee >= 0)) e.flatFee = "Enter a fee of 0 or more.";
    if (p.feeMode === "BY_SIZE" && Object.values(p.sizeFees).some((v) => !(v >= 0))) e.sizeFees = "Every size needs a fee of 0 or more.";
    if (!(p.lateFeePerDay >= 0)) e.lateFeePerDay = "Enter 0 or more.";
    if (!Number.isInteger(p.graceDays) || p.graceDays < 0 || p.graceDays > 60) e.graceDays = "From 0 to 60 days.";
    if (!Number.isInteger(p.defaultStorageDays) || p.defaultStorageDays < 1 || p.defaultStorageDays > 400) e.defaultStorageDays = "From 1 to 400 days.";
    if (!Number.isInteger(p.abandonedAfterDays) || p.abandonedAfterDays < 7) e.abandonedAfterDays = "At least 7 days.";
    if (!Number.isInteger(p.reminderDaysBefore) || p.reminderDaysBefore < 0 || p.reminderDaysBefore > 30) e.reminderDaysBefore = "From 0 to 30 days.";
    return e;
};

// ── Intake (SRS 4.1, FR-004…FR-008, BR-01, BR-10) ───────────────
export interface CustomerInput {
    fullName: string;
    phone: string;
    email?: string;
    studentId?: string;
    institution?: string;
    hostelOrRoom?: string;
}
export interface ItemDraft {
    key: string;
    category: ItemCategory | "";
    description: string;
    size: Size | "";
    colour?: string;
    brand?: string;
    sealNumber?: string;
    condition: Condition;
    photos: PhotoRef[];
    /** Where it is put away straight after intake (optional; a storekeeper can do it later). */
    locationId?: string | null;
}
export const emptyItem = (key: string): ItemDraft => ({
    key, category: "", description: "", size: "", colour: "", brand: "", sealNumber: "",
    condition: { grade: "GOOD", flags: [], padlocked: false, notes: "" }, photos: [], locationId: null,
});

export const normPhone = (p: string) => {
    const d = (p ?? "").replace(/\D/g, "");
    const local = d.startsWith("233") ? d.slice(3) : d.startsWith("0") ? d.slice(1) : d;
    return /^[2-9]\d{8}$/.test(local) ? `+233${local}` : null;
};
export const maskPhone = (p?: string | null) => {
    const n = normPhone(p ?? "");
    if (!n) return p ? "•••" : "—";
    return `0${n.slice(4, 6)}• ••• ${n.slice(-3)}`;
};

export const customerProblems = (c: CustomerInput) => {
    const e: Record<string, string> = {};
    if (c.fullName.trim().length < 3) e.fullName = "Enter the student's full name.";
    if (!normPhone(c.phone)) e.phone = "Enter a valid Ghana phone number.";
    if (c.email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(c.email)) e.email = "Enter a valid email or leave it empty.";
    return e;
};

export const itemProblems = (i: ItemDraft, policy: Pick<StoragePolicy, "sealRequired" | "minPhotos">) => {
    const e: Record<string, string> = {};
    if (!i.category) e.category = "Choose what kind of item it is.";
    if (i.description.trim().length < 3) e.description = "Describe the item so it can be recognised (e.g. black hard suitcase, red tag).";
    if (!i.size) e.size = "Choose a size.";
    if (!i.photos.some((p) => p.kind === "OVERALL")) e.photos = "Take at least one photo of the whole item.";
    else if (i.photos.length < policy.minPhotos) e.photos = `This facility needs ${policy.minPhotos} photos per item.`;
    if (policy.sealRequired && !(i.sealNumber ?? "").trim()) e.sealNumber = "This facility needs a seal or tag number on every item.";
    if (i.condition.grade === "POOR" && !i.condition.flags.length && !(i.condition.notes ?? "").trim()) e.condition = "Say what's wrong with it.";
    if (i.condition.flags.length && !i.photos.some((p) => p.kind === "DAMAGE" || p.kind === "DETAIL")) e.photos = e.photos ?? "Take a close-up photo of the damage.";
    return e;
};

export interface Consent {
    termsVersion: string;
    acceptedAt: number | null;
    method: "SIGNED_ON_SCREEN" | "TICKED_BY_STAFF" | "STUDENT_LINK";
    prohibitedDeclared: boolean;
    typedName: string;
}
export const consentProblems = (c: Consent, customerName: string) => {
    const e: Record<string, string> = {};
    if (!c.prohibitedDeclared) e.prohibitedDeclared = "The student must confirm there are no prohibited items.";
    if (!c.acceptedAt) e.acceptedAt = "The student must accept the storage terms.";
    if (c.method !== "STUDENT_LINK" && c.typedName.trim().toLowerCase() !== customerName.trim().toLowerCase()) e.typedName = "The student types their full name exactly as registered.";
    return e;
};

/** Duplicate seal numbers within a booking are almost always a typing mistake. */
export const duplicateSeals = (items: Pick<ItemDraft, "sealNumber">[]) => {
    const seen = new Map<string, number>();
    items.forEach((i) => { const s = (i.sealNumber ?? "").trim().toUpperCase(); if (s) seen.set(s, (seen.get(s) ?? 0) + 1); });
    return [...seen.entries()].filter(([, n]) => n > 1).map(([s]) => s);
};

// ── Fees (BR-12) ─────────────────────────────────────────────────
export const baseFeeOf = (items: { size: Size | "" }[], p: Pick<StoragePolicy, "feeMode" | "flatFee" | "sizeFees">) => {
    if (p.feeMode === "NONE") return 0;
    if (p.feeMode === "FLAT_PER_ITEM") return items.length * p.flatFee;
    return items.reduce((s, i) => s + (i.size ? p.sizeFees[i.size] ?? 0 : 0), 0);
};
/** Whole days late after the grace period (0 when not late). */
export const lateDays = (dueAt: number | null | undefined, now: number, graceDays: number) => {
    if (!dueAt) return 0;
    const days = Math.floor((now - dueAt) / DAY_MS);
    return Math.max(0, days - graceDays);
};
export const lateFeeOf = (dueAt: number | null | undefined, now: number, p: Pick<StoragePolicy, "lateFeePerDay" | "graceDays">, heldItems: number) =>
    lateDays(dueAt, now, p.graceDays) * p.lateFeePerDay * Math.max(1, heldItems);

export interface Payment { id: string; amount: number; method: "CASH" | "MOMO" | "CARD" | "WAIVER" | "REFUND"; reference?: string | null; note?: string | null; at: number; byName?: string }
export const amountPaid = (payments: Payment[]) => payments.reduce((s, p) => s + (p.method === "REFUND" ? -p.amount : p.amount), 0);

// ── Due dates ─────────────────────────────────────────────────────
export type DueState = "OK" | "DUE_SOON" | "DUE" | "OVERDUE" | "ABANDONED";
export const dueStateOf = (dueAt: number | null | undefined, now: number, p: Pick<StoragePolicy, "reminderDaysBefore" | "abandonedAfterDays">): DueState => {
    if (!dueAt) return "OK";
    const days = (dueAt - now) / DAY_MS;
    if (days < -p.abandonedAfterDays) return "ABANDONED";
    if (days < -1) return "OVERDUE";
    if (days < 1) return "DUE";
    if (days <= p.reminderDaysBefore) return "DUE_SOON";
    return "OK";
};
export const DUE_LABEL: Record<DueState, string> = { OK: "On time", DUE_SOON: "Due soon", DUE: "Due today", OVERDUE: "Overdue", ABANDONED: "Uncollected" };

// ── Movement (SRS 4.2, BR-03, BR-04) ─────────────────────────────
export const moveProblems = (item: { status: ItemStatus; locationId: string | null }, dest: StorageLocation | undefined, itemsAtDest: number) => {
    if (!dest) return "That location code isn't in this facility.";
    if (!dest.active) return "That location is closed.";
    if (!isStorable(dest)) return `Items go on a shelf or floor bay, not a ${LOCATION_KIND_LABEL[dest.kind].toLowerCase()}.`;
    if (dest.id === item.locationId) return "The item is already there.";
    if (!["RECEIVED", "IN_STORAGE", "READY_FOR_COLLECTION", "ON_HOLD", "DAMAGED_REVIEW", "MOVEMENT_PENDING"].includes(item.status)) return `A ${ITEM_STATUS_LABEL[item.status].toLowerCase()} item can't be moved.`;
    if (dest.capacity != null && itemsAtDest >= dest.capacity) return `That location is full (${dest.capacity} items).`;
    return null;
};

// ── Collection (SRS 4.3, BR-05, BR-06, BR-07, BR-09, FR-017) ────
export interface Authorisation {
    id: string;
    bookingId: string;
    name: string;
    phone: string;
    idType?: string | null;
    /** Last 4 characters of the representative's ID number, checked at collection. */
    idLast4?: string | null;
    relationship?: string | null;
    /** Only these items, or all when empty. */
    itemIds: string[];
    validFrom: number;
    validUntil: number;
    revokedAt?: number | null;
    createdByName?: string;
    createdAt: number;
    /** How the student gave the authorisation. */
    source: "STAFF_WITH_OWNER" | "STUDENT_LINK" | "WRITTEN_LETTER";
}
export const authorisationState = (a: Pick<Authorisation, "validFrom" | "validUntil" | "revokedAt">, now: number) =>
    a.revokedAt ? "REVOKED" : now < a.validFrom ? "NOT_YET" : now > a.validUntil ? "EXPIRED" : "VALID";
export const authorisationProblems = (a: { name: string; phone: string; validFrom: number | null; validUntil: number | null; idLast4?: string | null }, now: number) => {
    const e: Record<string, string> = {};
    if (a.name.trim().length < 3) e.name = "Enter the representative's full name.";
    if (!normPhone(a.phone)) e.phone = "Enter a valid Ghana phone number.";
    if (!a.idLast4 || !/^[A-Za-z0-9]{4}$/.test(a.idLast4)) e.idLast4 = "Enter the last 4 characters of their ID.";
    if (!a.validFrom || !a.validUntil) e.validUntil = "Set when the authorisation is valid.";
    else if (a.validUntil <= a.validFrom) e.validUntil = "The end must be after the start.";
    else if (a.validUntil < now) e.validUntil = "That's already in the past.";
    else if (a.validUntil - a.validFrom > 60 * DAY_MS) e.validUntil = "At most 60 days.";
    return e;
};

export interface ReleaseItemCheck { itemId: string; photoMatches: boolean; conditionMatches: boolean; sealMatches: boolean | null }
export interface ReleaseInput {
    itemIds: string[];
    collector: "OWNER" | "REPRESENTATIVE";
    authorisationId?: string | null;
    otp?: string;
    idChecked: boolean;
    idType?: string;
    idLast4?: string;
    checks: ReleaseItemCheck[];
    acknowledgement: { typedName: string; signaturePhotoId?: string | null; acceptedAt: number | null };
    overrideId?: string | null;
    paymentSettled: boolean;
}

export interface ReleaseItemInfo { id: string; status: ItemStatus; sealNumber?: string | null; receivedById?: string | null; holdReason?: string | null; ref: string }

/** Why each item can't go out normally (BR-05, BR-09, FR-017, separation of duties). */
export const itemReleaseBlocks = (items: ReleaseItemInfo[], ctx: { myUserId: string; policy: Pick<StoragePolicy, "separateIntakeAndRelease">; supervisor: boolean }) => {
    const out: Record<string, string> = {};
    items.forEach((i) => {
        if (i.status === "RELEASED") out[i.id] = "Already released. A supervisor must reverse the release first.";
        else if (i.status === "DECLINED") out[i.id] = "This item was declined at intake.";
        else if (BLOCKED_FOR_RELEASE.includes(i.status)) out[i.id] = `${ITEM_STATUS_LABEL[i.status]}${i.holdReason ? `: ${i.holdReason}` : ""}. A supervisor must clear it first.`;
        else if (ctx.policy.separateIntakeAndRelease && !ctx.supervisor && i.receivedById && i.receivedById === ctx.myUserId) out[i.id] = "You received this item, so another officer must release it.";
    });
    return out;
};

/** What still has to be done before release can be confirmed. Empty = ready. */
export const releaseProblems = (r: ReleaseInput, ctx: {
    policy: Pick<StoragePolicy, "otpRequired" | "idCheckRequired" | "allowRepresentatives" | "payBeforeRelease" | "sealRequired">;
    authorisation?: Pick<Authorisation, "validFrom" | "validUntil" | "revokedAt" | "itemIds" | "idLast4"> | null;
    now: number;
    collectorName: string;
}) => {
    const e: Record<string, string> = {};
    if (!r.itemIds.length) e.itemIds = "Choose the items being collected.";
    if (r.collector === "REPRESENTATIVE") {
        if (!ctx.policy.allowRepresentatives) e.collector = "This facility doesn't allow representatives.";
        else if (!ctx.authorisation) e.authorisationId = "The student hasn't authorised anyone. The representative can't collect (BR-06).";
        else {
            const st = authorisationState(ctx.authorisation, ctx.now);
            if (st !== "VALID") e.authorisationId = st === "REVOKED" ? "That authorisation was revoked." : st === "EXPIRED" ? "That authorisation has expired." : "That authorisation isn't valid yet.";
            else if (ctx.authorisation.itemIds.length && r.itemIds.some((id) => !ctx.authorisation!.itemIds.includes(id))) e.itemIds = "The representative is only authorised for some of these items.";
            else if (ctx.authorisation.idLast4 && (r.idLast4 ?? "").toUpperCase() !== ctx.authorisation.idLast4.toUpperCase()) e.idLast4 = "The ID doesn't match the one the student gave.";
        }
    }
    if (ctx.policy.otpRequired && !/^\d{6}$/.test(r.otp ?? "")) e.otp = "Enter the 6-digit code sent to the student's phone.";
    if (ctx.policy.idCheckRequired && !r.idChecked) e.idChecked = "Check the collector's photo ID.";
    if (ctx.policy.payBeforeRelease && !r.paymentSettled && !r.overrideId) e.payment = "Fees must be paid before release.";
    r.itemIds.forEach((id) => {
        const c = r.checks.find((x) => x.itemId === id);
        if (!c || !c.photoMatches || !c.conditionMatches || (ctx.policy.sealRequired && c.sealMatches !== true) || c.sealMatches === false) {
            if (!r.overrideId) e.checks = "Every item must match its intake photo, condition and seal. Open an exception for any that don't (BR-07).";
        }
    });
    if (!r.acknowledgement.acceptedAt) e.acknowledgement = "The collector must confirm they received the items.";
    else if (r.acknowledgement.typedName.trim().toLowerCase() !== ctx.collectorName.trim().toLowerCase()) e.typedName = "The collector types their full name.";
    return e;
};

/** Items whose checks failed: each one needs an exception instead of a release (BR-07). */
export const mismatchedItems = (checks: ReleaseItemCheck[], sealRequired: boolean) =>
    checks.filter((c) => !c.photoMatches || !c.conditionMatches || c.sealMatches === false || (sealRequired && c.sealMatches !== true)).map((c) => c.itemId);

// ── Exceptions (SRS 4.4) ─────────────────────────────────────────
export type IncidentCategory = "DAMAGE" | "MISSING" | "SEAL_MISMATCH" | "WRONG_ITEM" | "DISPUTED_COLLECTION" | "LOCATION_MISMATCH" | "PROHIBITED_ITEM" | "LABEL_PROBLEM" | "OTHER";
export const INCIDENT_LABEL: Record<IncidentCategory, string> = {
    DAMAGE: "Damage", MISSING: "Missing item", SEAL_MISMATCH: "Seal mismatch", WRONG_ITEM: "Wrong item",
    DISPUTED_COLLECTION: "Disputed collection", LOCATION_MISMATCH: "Not where recorded", PROHIBITED_ITEM: "Prohibited item",
    LABEL_PROBLEM: "Label missing or damaged", OTHER: "Other",
};
export const INCIDENT_CATEGORIES = Object.keys(INCIDENT_LABEL) as IncidentCategory[];
/** What happens to the item when the exception is opened. */
export const INCIDENT_ITEM_STATUS: Partial<Record<IncidentCategory, ItemStatus>> = {
    DAMAGE: "DAMAGED_REVIEW", MISSING: "MISSING", SEAL_MISMATCH: "ON_HOLD", WRONG_ITEM: "ON_HOLD",
    DISPUTED_COLLECTION: "ON_HOLD", LOCATION_MISMATCH: "ON_HOLD", PROHIBITED_ITEM: "ON_HOLD",
};
export type IncidentStatus = "OPEN" | "INVESTIGATING" | "RESOLVED" | "CLOSED";
export const INCIDENT_STATUS_LABEL: Record<IncidentStatus, string> = { OPEN: "Open", INVESTIGATING: "Investigating", RESOLVED: "Resolved", CLOSED: "Closed" };
export type Severity = "LOW" | "MEDIUM" | "HIGH";
export const incidentSeverity = (c: IncidentCategory): Severity =>
    c === "MISSING" || c === "DISPUTED_COLLECTION" || c === "PROHIBITED_ITEM" ? "HIGH" : c === "DAMAGE" || c === "SEAL_MISMATCH" || c === "WRONG_ITEM" ? "MEDIUM" : "LOW";

export const incidentProblems = (i: { category: IncidentCategory | ""; description: string; itemIds: string[]; bookingId?: string | null }) => {
    const e: Record<string, string> = {};
    if (!i.category) e.category = "Choose what happened.";
    if (i.description.trim().length < 10) e.description = "Describe what happened (at least 10 characters).";
    if (!i.itemIds.length && !i.bookingId) e.itemIds = "Link the item or booking.";
    return e;
};
/** Item statuses a resolution can set. */
export const RESOLUTION_ITEM_STATUSES: ItemStatus[] = ["IN_STORAGE", "READY_FOR_COLLECTION", "MISSING", "RELEASED", "DECLINED"];
export const resolutionProblems = (r: { resolution: string; itemStatus: ItemStatus | "" }) => {
    const e: Record<string, string> = {};
    if (r.resolution.trim().length < 10) e.resolution = "Explain how it was resolved (at least 10 characters).";
    if (!r.itemStatus) e.itemStatus = "Choose what happens to the item.";
    return e;
};

// ── Overrides (high-risk actions need a supervisor and a reason; SRS 3) ─
export type OverrideKind = "RELEASE" | "REVERSE_RELEASE" | "LIFT_HOLD" | "WAIVE_FEES" | "DELETE_REQUEST";
export const OVERRIDE_LABEL: Record<OverrideKind, string> = {
    RELEASE: "Release despite a failed check", REVERSE_RELEASE: "Reverse a release", LIFT_HOLD: "Lift a hold",
    WAIVE_FEES: "Waive fees", DELETE_REQUEST: "Delete a record",
};
export const overrideReasonProblem = (reason: string) => (reason.trim().length < 15 ? "Give a reason of at least 15 characters. It goes in the audit log." : null);

// ── Stock counts (FR-022) ────────────────────────────────────────
export interface CountLine { itemId: string; ref: string; expectedLocationId: string | null; scannedLocationId: string | null }
/**
 * Compares what the system says should be in the counted locations with what was scanned.
 * missing = expected but not scanned; unexpected = scanned but recorded elsewhere or not held; misplaced = scanned in a different counted location.
 */
export const countDiscrepancies = (
    expected: { itemId: string; ref: string; locationId: string | null }[],
    scanned: { itemId: string; ref: string; locationId: string; recordedLocationId: string | null; held: boolean }[],
    countedLocationIds: string[],
) => {
    const scannedIds = new Set(scanned.map((s) => s.itemId));
    const missing = expected.filter((e) => !scannedIds.has(e.itemId));
    const misplaced = scanned.filter((s) => s.held && s.recordedLocationId && countedLocationIds.includes(s.recordedLocationId) && s.recordedLocationId !== s.locationId);
    const unexpected = scanned.filter((s) => !s.held || !s.recordedLocationId || !countedLocationIds.includes(s.recordedLocationId));
    const matched = scanned.filter((s) => s.held && s.recordedLocationId === s.locationId);
    return { matched, missing, misplaced, unexpected };
};

// ── Custody events (append-only; BR-04, BR-08) ──────────────────
export type CustodyEventType =
    | "BOOKED" | "RECEIVED" | "PHOTO_ADDED" | "LABEL_PRINTED" | "PLACED" | "MOVED" | "STATUS_CHANGED" | "COUNTED"
    | "EXCEPTION_OPENED" | "EXCEPTION_RESOLVED" | "RELEASED" | "RELEASE_REVERSED" | "CORRECTION" | "DETAILS_EDITED";
export const EVENT_LABEL: Record<CustodyEventType, string> = {
    BOOKED: "Booked", RECEIVED: "Received", PHOTO_ADDED: "Photo added", LABEL_PRINTED: "Label printed", PLACED: "Put away",
    MOVED: "Moved", STATUS_CHANGED: "Status changed", COUNTED: "Counted", EXCEPTION_OPENED: "Exception opened",
    EXCEPTION_RESOLVED: "Exception resolved", RELEASED: "Released", RELEASE_REVERSED: "Release reversed", CORRECTION: "Correction", DETAILS_EDITED: "Details edited",
};
export interface CustodyEvent {
    id: string;
    itemId: string;
    bookingId: string;
    type: CustodyEventType;
    at: number;
    byId: string;
    byName: string;
    fromLocationId?: string | null;
    toLocationId?: string | null;
    fromStatus?: ItemStatus | null;
    toStatus?: ItemStatus | null;
    note?: string | null;
    /** For a CORRECTION: the event it corrects (the original is never changed). */
    correctsEventId?: string | null;
    deviceId?: string | null;
}

// ── Codes ───────────────────────────────────────────────────────
/**
 * What staff typed or scanned. QR labels hold a link with an opaque token (…/storage/scan?c=<token>), never personal details.
 * Item refs look like SH-FAC01-000482-01, booking refs like SH-2026-00482.
 */
export const parseScan = (raw: string): { kind: "TOKEN" | "ITEM_REF" | "BOOKING_REF" | "PHONE" | "TEXT"; value: string } => {
    const s = (raw ?? "").trim();
    try {
        if (/^https?:\/\//i.test(s)) {
            const u = new URL(s);
            const c = u.searchParams.get("c");
            if (c) return { kind: "TOKEN", value: c };
        }
    } catch { /* not a URL */ }
    const up = s.toUpperCase();
    if (/^SH-[A-Z0-9]{2,10}-\d{4,8}-\d{2}$/.test(up)) return { kind: "ITEM_REF", value: up };
    if (/^SH-\d{4}-\d{3,8}$/.test(up)) return { kind: "BOOKING_REF", value: up };
    if (/^(sq|sl)_[A-Za-z0-9]{8,}$/.test(s)) return { kind: "TOKEN", value: s };
    if (normPhone(s) && /^[+\d\s-]+$/.test(s)) return { kind: "PHONE", value: normPhone(s)! };
    return { kind: "TEXT", value: s };
};
export const qrLink = (token: string, origin = typeof window !== "undefined" ? window.location.origin : "") => `${origin}/storage/scan?c=${encodeURIComponent(token)}`;

// ── Dashboard (SRS 11.1) ─────────────────────────────────────────
export interface StorageKpis {
    held: number;
    receivedToday: number;
    releasedToday: number;
    readyForCollection: number;
    dueSoon: number;
    overdue: number;
    uncollected: number;
    onHold: number;
    missing: number;
    damaged: number;
    incompleteIntake: number;
    openExceptions: number;
    pendingOverrides: number;
    capacity: number | null;
}
