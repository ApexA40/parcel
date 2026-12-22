/**
 * "Import numbers from parcels" for the Send SMS screen: parcel categories per role, and turning a
 * list of parcels into receiver phone numbers. Each role only gets categories its endpoints allow:
 * ADMIN → /api-admin/parcels (any station), MANAGER → /api-frontdesk (own station),
 * CALLCENTER → /api-call-center/parcels/*.
 */
import { isReturnToSender } from "./returnRules";
import { canonical } from "./smsMath";

export type SmsRole = "ADMIN" | "MANAGER" | "CALLER";
export type Api = "admin" | "frontdesk" | "callcenter";

export interface AudienceSource {
    api: Api;
    path: string;
    params?: Record<string, string>;
}

export interface AudienceCategory {
    id: string;
    label: string;
    hint: string;
    /** Which list to load, per role. A role without an entry doesn't get the category. */
    sources: Partial<Record<SmsRole, AudienceSource>>;
    /** Extra filtering the list endpoint can't do. */
    keep?: (p: any, opts: { waitingDays: number }) => boolean;
    /** Shows the "waiting more than N days" input. */
    usesWaitingDays?: boolean;
}

const DAY = 864e5;
const done = (p: any) => !!p.delivered || !!p.pickedUp || !!p.returned || !!p.cancelled || isReturnToSender(p);
const atStation = (p: any) => !done(p) && !p.parcelAssigned && !p.riderInfo && (!!p.hasArrivedAtOffice || !!p.shelfName || !!p.shelfId);
const search = (params: Record<string, string>) => ({ admin: { api: "admin" as const, path: "/parcels", params }, frontdesk: { api: "frontdesk" as const, path: "/parcels", params } });

export const AUDIENCE_CATEGORIES: AudienceCategory[] = [
    {
        id: "waiting",
        label: "Waiting at the station",
        hint: "Arrived and not yet collected, delivered or with a rider.",
        sources: { ADMIN: search({ isDelivered: "false", isParcelAssigned: "false" }).admin, MANAGER: search({ isDelivered: "false", isParcelAssigned: "false" }).frontdesk },
        keep: atStation,
    },
    {
        id: "long-waiting",
        label: "Waiting a long time",
        hint: "Still at the station after the number of days you choose: a reminder to collect.",
        sources: { ADMIN: search({ isDelivered: "false", isParcelAssigned: "false" }).admin, MANAGER: search({ isDelivered: "false", isParcelAssigned: "false" }).frontdesk },
        keep: (p, { waitingDays }) => atStation(p) && !!p.createdAt && Date.now() - p.createdAt >= waitingDays * DAY,
        usesWaitingDays: true,
    },
    {
        id: "uncalled",
        label: "Not called yet",
        hint: "The receiver hasn't been called about the parcel.",
        sources: {
            ADMIN: search({ hasCalled: "false", isDelivered: "false" }).admin,
            MANAGER: search({ hasCalled: "false", isDelivered: "false" }).frontdesk,
            CALLER: { api: "callcenter", path: "/parcels/uncalled" },
        },
        keep: (p) => !done(p),
    },
    {
        id: "not-delivered-uncalled",
        label: "Not delivered and not called",
        hint: "Call-centre list of undelivered parcels nobody has called about.",
        sources: { CALLER: { api: "callcenter", path: "/parcels/not-delivered-uncalled" } },
        keep: (p) => !done(p),
    },
    {
        id: "home-delivery",
        label: "Booked for home delivery",
        hint: "Delivery requested, not yet with a rider.",
        sources: {
            ADMIN: search({ isDelivered: "false", isParcelAssigned: "false" }).admin,
            MANAGER: { api: "frontdesk", path: "/parcels/home-delivery" },
        },
        keep: (p) => !done(p) && !!p.homeDelivery && !p.parcelAssigned,
    },
    {
        id: "with-rider",
        label: "Out with a rider",
        hint: "Assigned to a rider and not yet delivered.",
        sources: { ADMIN: search({ isDelivered: "false", isParcelAssigned: "true" }).admin, MANAGER: search({ isDelivered: "false", isParcelAssigned: "true" }).frontdesk },
        keep: (p) => !done(p),
    },
    {
        id: "pod",
        label: "Pay on delivery, not delivered",
        hint: "The receiver still owes the item value.",
        sources: { ADMIN: search({ isPOD: "true", isDelivered: "false" }).admin, MANAGER: search({ isPOD: "true", isDelivered: "false" }).frontdesk },
        keep: (p) => !done(p),
    },
    {
        id: "delivered",
        label: "Delivered",
        hint: "Follow-up or feedback after delivery.",
        sources: { ADMIN: search({ isDelivered: "true" }).admin, MANAGER: search({ isDelivered: "true" }).frontdesk },
    },
    {
        id: "delivered-uncalled",
        label: "Delivered, not called yet",
        hint: "Call-centre follow-up list.",
        sources: { CALLER: { api: "callcenter", path: "/parcels/delivered-uncalled" } },
    },
];

export const categoriesFor = (role: SmsRole) => AUDIENCE_CATEGORIES.filter((c) => c.sources[role]);

export const receiverPhone = (p: any): string => String(p.recieverPhoneNumber ?? p.receiverPhoneNumber ?? "").trim();
export const altPhone = (p: any): string => String(p.alternativePhoneNumber ?? "").trim();

/** Registered within the last N days (0 = any time). */
export const registeredWithin = (p: any, days: number) => !days || (!!p.createdAt && Date.now() - p.createdAt <= days * DAY);

/** Numbers to text for the chosen parcels: one per person, optionally with their alternative number. */
export const phonesFor = (parcels: any[], includeAlternative: boolean): string[] => {
    const out: string[] = [];
    const seen = new Set<string>();
    const add = (n: string) => {
        if (!n) return;
        const c = canonical(n);
        if (!c || seen.has(c)) return;
        seen.add(c);
        out.push(n);
    };
    parcels.forEach((p) => {
        add(receiverPhone(p));
        if (includeAlternative) add(altPhone(p));
    });
    return out;
};

/** Add imported numbers to what's already typed, skipping ones already there. */
export const mergeNumbers = (existing: string[], incoming: string[]) => {
    const have = new Set(existing.map(canonical));
    const added = incoming.filter((n) => {
        const c = canonical(n);
        if (have.has(c)) return false;
        have.add(c);
        return true;
    });
    return { merged: [...existing, ...added], added: added.length, skipped: incoming.length - added.length };
};
