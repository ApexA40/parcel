/**
 * Makes HR records from the server match what the screens expect, whichever shape the server sends.
 *
 * The first backend (checked against its published API listing, Dec 2026) sends:
 *  - training sessions as `employeeIds` + `attended` (ids) with a text `date`, not `attendees` with names;
 *  - critical roles without `holderName`, `backupName`, `officeName`;
 *  - moves without `fromOfficeName` / `toOfficeName`, exits without `officeName`.
 * We fill in only what's missing, so nothing changes if the server later sends the names itself.
 */
import type { CriticalRole, Exit, Movement, PeopleOverview, TrainingSession } from "./peopleService";

export interface NameLookup {
    employee: (id?: string | null) => string | undefined;
    office: (id?: string | null) => string | undefined;
}

/** Epoch ms from a number, a numeric string, or a date / date-time string. */
export const toMillis = (v: unknown): number | undefined => {
    if (typeof v === "number" && Number.isFinite(v)) return v;
    if (typeof v === "string" && v.trim()) {
        if (/^\d+$/.test(v.trim())) return Number(v);
        const t = Date.parse(/^\d{4}-\d{2}-\d{2}$/.test(v) ? `${v}T00:00:00` : v);
        return Number.isNaN(t) ? undefined : t;
    }
    return undefined;
};

export const normalizeSession = (raw: any, n: NameLookup): TrainingSession => {
    if (!raw || typeof raw !== "object") return raw;
    const s = { ...raw };
    if (Array.isArray(s.attendees) && Array.isArray(s.employeeIds) && !s.attendanceRecordedAt) {
        // The server's attendees carry attended: true/false, so "not taken yet" arrives as false for everyone.
        // Until attendanceRecordedAt is set, show them as not marked rather than absent.
        s.attendees = s.attendees.map((a: any) => ({ ...a, attended: null }));
    } else if (!Array.isArray(s.attendees)) {
        const ids: string[] = Array.isArray(s.employeeIds) ? s.employeeIds : [];
        // `attended` (ids) is empty until attendance is recorded; after that, anyone not in it was absent. Without
        // `attendanceRecordedAt`, a session where nobody came still reads as "not marked", which is harmless.
        const recorded = Array.isArray(s.attended) && (s.attended.length > 0 || !!s.attendanceRecordedAt);
        const attended: string[] | null = recorded ? s.attended : null;
        s.attendees = ids.map((employeeId) => ({ employeeId, name: n.employee(employeeId) ?? "Unknown staff member", attended: attended ? attended.includes(employeeId) : null }));
    }
    s.date = toMillis(s.date) ?? s.date;
    s.officeName ??= n.office(s.officeId);
    return s as TrainingSession;
};

export const normalizeCriticalRole = (raw: any, n: NameLookup): CriticalRole => {
    if (!raw || typeof raw !== "object") return raw;
    const r = { ...raw };
    r.holderName ??= n.employee(r.holderId);
    if (r.backupId) r.backupName ??= n.employee(r.backupId);
    r.officeName ??= n.office(r.officeId);
    return r as CriticalRole;
};

export const normalizeMovement = (raw: any, n: NameLookup): Movement => {
    if (!raw || typeof raw !== "object") return raw;
    const m = { ...raw };
    m.employeeName ??= n.employee(m.employeeId);
    m.fromOfficeName ??= n.office(m.fromOfficeId);
    m.toOfficeName ??= n.office(m.toOfficeId);
    return m as Movement;
};

export const normalizeExit = (raw: any, n: NameLookup): Exit => {
    if (!raw || typeof raw !== "object") return raw;
    const e = { ...raw };
    e.employeeName ??= n.employee(e.employeeId);
    e.officeName ??= n.office(e.officeId);
    return e as Exit;
};

/** Ids of staff a record mentions, to know whether names need loading. */
export const employeeIdsIn = (x: any): string[] => {
    if (!x || typeof x !== "object") return [];
    const ids = [x.employeeId, x.holderId, x.backupId, ...(Array.isArray(x.employeeIds) ? x.employeeIds : [])];
    return ids.filter((v): v is string => typeof v === "string" && !!v);
};

/**
 * Date-only fields the app keeps as epoch ms. The spec asks for epoch ms, but the first backend sends `yyyy-mm-dd`
 * text for these, so accept both when reading. (Attendance `date` and leave `from`/`to` are text by design and are
 * not in this list.)
 */
export const DATE_ONLY_FIELDS = new Set([
    "startDate", "endDate", "probationEndOn", "nextCheckInOn", "effectiveOn", "endsOn", "reviewOn", "noticeOn", "finalDay",
    "refresherDueOn", "startOn", "endOn", "dueOn", "expiresOn",
]);

/** Converts `yyyy-mm-dd` text in date-only fields to epoch ms, anywhere in a response. Returns the same object when nothing changes. */
export const datesToMillis = <T>(x: T, depth = 0): T => {
    if (depth > 8 || x == null || typeof x !== "object") return x;
    if (Array.isArray(x)) {
        let changed = false;
        const out = x.map((v) => { const n = datesToMillis(v, depth + 1); if (n !== v) changed = true; return n; });
        return (changed ? out : x) as T;
    }
    let out: Record<string, unknown> | null = null;
    for (const [k, v] of Object.entries(x as Record<string, unknown>)) {
        let n: unknown = v;
        if (DATE_ONLY_FIELDS.has(k) && typeof v === "string" && /^\d{4}-\d{2}-\d{2}/.test(v)) n = toMillis(v) ?? v;
        else if (v && typeof v === "object") n = datesToMillis(v, depth + 1);
        if (n !== v) { out ??= { ...(x as Record<string, unknown>) }; out[k] = n; }
    }
    return (out ?? x) as T;
};

const obj = (v: unknown): Record<string, any> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, any>) : {});
const arr = <T>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : []);
const num = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) ? v : 0);
const rate = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

/**
 * The HR overview with every part the dashboards read filled in. The live backend has sent an overview
 * without `attendance30`, which crashed the admin dashboard; a missing part now shows as "—" or 0.
 */
export const normalizeOverview = (raw: unknown): PeopleOverview => {
    const o = obj(raw);
    const att = obj(o.attendance30);
    const tr = obj(o.training);
    const a = obj(o.attention);
    const ch = o.charts == null ? undefined : obj(o.charts);
    return {
        ...o,
        headcount: num(o.headcount),
        byStatus: obj(o.byStatus),
        byRole: obj(o.byRole),
        attendance30: { ...att, attendanceRate: rate(att.attendanceRate), punctualityRate: rate(att.punctualityRate), absences: num(att.absences), lates: num(att.lates) },
        training: { ...tr, required: num(tr.required), authorised: num(tr.authorised), assessed: num(tr.assessed), passed: num(tr.passed) },
        exitsLast12Months: num(o.exitsLast12Months),
        charts: ch && {
            ...ch,
            attendanceByDay: arr(ch.attendanceByDay),
            trainingBySkill: arr(ch.trainingBySkill),
            leaveByType: arr(ch.leaveByType),
            reviewBands: arr(ch.reviewBands),
        },
        attention: {
            ...a,
            checkInsDue: arr(a.checkInsDue),
            readyToSignOff: arr(a.readyToSignOff),
            refreshersDue: arr(a.refreshersDue),
            untrainedWorking: arr(a.untrainedWorking),
            leavePending: num(a.leavePending),
            openCases: num(a.openCases),
            exitsOpen: arr(a.exitsOpen),
            filesIncomplete: num(a.filesIncomplete),
            contractsEnding: arr(a.contractsEnding),
            lateToday: num(a.lateToday),
            absentToday: num(a.absentToday),
            backupsMissing: num(a.backupsMissing),
            attendanceConcerns: arr(a.attendanceConcerns),
        },
    } as PeopleOverview;
};
