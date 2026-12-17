/**
 * Translates between the Storage Hub backend's field names (as built on backend-test) and the names the screens use.
 * Responses: accepts either form, so the mock and the real server both work. Requests: sends the backend's names.
 * See docs/STORAGE_HUB_BACKEND_REVIEW.md for each difference.
 */
import type { CustomerInput, PhotoRef, ReleaseInput } from "../utils/storageRules";

type Any = Record<string, any>;
const isObj = (v: unknown): v is Any => !!v && typeof v === "object" && !Array.isArray(v);
const arr = (v: unknown): any[] => (Array.isArray(v) ? v : []);

// ── Requests (frontend → backend) ──────────────────────────────────
/** Backend CustomerInput uses `name` and `hall`. */
export const customerOut = (c: Partial<CustomerInput> | undefined | null) => {
    if (!c) return c;
    const { fullName, hostelOrRoom, ...rest } = c;
    return { ...rest, ...(fullName !== undefined ? { name: fullName } : {}), ...(hostelOrRoom !== undefined ? { hall: hostelOrRoom } : {}) };
};
export const withCustomerOut = <T extends object>(b: T) => { const c = (b as { customer?: Partial<CustomerInput> | null }).customer; return c ? { ...b, customer: customerOut(c) } : b; };
/** Backend ReleaseInput uses `collectorType`; it works out payment itself, so `paymentSettled` is dropped. */
export const releaseOut = (r: ReleaseInput) => {
    const { collector, paymentSettled: _paid, ...rest } = r;
    return { ...rest, collectorType: collector };
};

// ── Responses (backend → frontend) ─────────────────────────────────
export const photoIn = (p: Any): PhotoRef & { url?: string } => ({ ...p, photoId: p.photoId ?? p.id, kind: p.kind, takenAt: p.takenAt } as PhotoRef & { url?: string });
export const customerIn = (c: any) => (isObj(c) ? { ...c, fullName: c.fullName ?? c.name ?? "", hostelOrRoom: c.hostelOrRoom ?? c.hall ?? null } : c);
export const itemIn = (i: any) => (isObj(i) ? { ...i, photos: arr(i.photos).map(photoIn), events: i.events } : i);

const linesToRefs = (lines: unknown) => arr(lines).map((l) => (isObj(l) ? l.ref : String(l)));
export const receiptIn = (r: any) => (isObj(r) ? { ...r, itemRefs: r.itemRefs ?? linesToRefs(r.items) } : r);

export const incidentIn = (x: any) => {
    if (!isObj(x)) return x;
    const at = x.reportedAt ?? x.openedAt;
    return {
        ...x,
        reportedAt: at,
        reportedByName: x.reportedByName ?? x.openedByName ?? "",
        itemIds: arr(x.itemIds),
        itemRefs: x.itemRefs ?? [],
        bookingRef: x.bookingRef ?? null,
        evidence: x.evidence ? arr(x.evidence).map(photoIn) : arr(x.evidencePhotoIds).map((id: string) => ({ photoId: id, kind: "EVIDENCE", takenAt: at })),
        actions: arr(x.actions),
    };
};
export const overrideIn = (o: any) => (isObj(o) ? { ...o, decisionNote: o.decisionNote ?? o.note ?? null, bookingRef: o.bookingRef ?? null, itemIds: arr(o.itemIds) } : o);

export const bookingIn = (b: any) => {
    if (!isObj(b)) return b;
    const out: Any = { ...b, customer: customerIn(b.customer) };
    if (Array.isArray(b.items)) out.items = b.items.map(itemIn);
    if (Array.isArray(b.incidents)) out.incidents = b.incidents.map(incidentIn);
    if (Array.isArray(b.receipts)) out.receipts = b.receipts.map(receiptIn);
    return out;
};
export const pageIn = <T,>(p: any, f: (x: any) => T) => (isObj(p) ? { ...p, items: arr(p.items).map(f), total: p.total ?? arr(p.items).length } : p);

export const lookupIn = (l: any) =>
    isObj(l)
        ? { ...l, bookings: arr(l.bookings ?? (l.booking ? [l.booking] : [])).map(bookingIn), item: l.item ? itemIn(l.item) : l.item }
        : l;

export const dashboardIn = (d: any) => (isObj(d) ? { ...d, kpis: d.kpis ?? {}, dueBookings: arr(d.dueBookings).map(bookingIn), recentMovements: arr(d.recentMovements), byLocation: arr(d.byLocation), incomplete: arr(d.incomplete) } : d);

/** Backend report lines carry only itemId/ref; paths and status are filled when the server sends them. */
const countLine = (l: any) => ({ ...l, locationPath: l.locationPath ?? null, recordedPath: l.recordedPath ?? null, foundPath: l.foundPath ?? null });
export const countIn = (c: any) => {
    if (!isObj(c)) return c;
    const r = c.report;
    return {
        ...c,
        locationNames: c.locationNames ?? arr(c.locationIds),
        scanned: c.scanned ?? arr(c.scans),
        report: isObj(r)
            ? { matched: typeof r.matched === "number" ? r.matched : arr(r.matched).length, missing: arr(r.missing).map(countLine), misplaced: arr(r.misplaced).map(countLine), unexpected: arr(r.unexpected).map(countLine) }
            : r ?? null,
    };
};

/** Backend report columns are `{key,label}` and rows are objects; the screens want labels and arrays. */
export const reportIn = (r: any) => {
    if (!isObj(r)) return r;
    const cols = arr(r.columns);
    if (!cols.length || typeof cols[0] === "string") return r;
    return { ...r, columns: cols.map((c: Any) => c.label ?? c.key), rows: arr(r.rows).map((row: any) => (Array.isArray(row) ? row : cols.map((c: Any) => row?.[c.key] ?? null))) };
};

export const publicReceiptIn = (p: any) =>
    isObj(p) ? { ...p, customerFirstName: p.customerFirstName ?? p.firstName ?? "", acceptedAt: p.acceptedAt ?? p.termsAcceptedAt ?? null, items: arr(p.items), authorisations: arr(p.authorisations) } : p;
