/** Bulk SMS (POST /api-call-center/sms): limits, the pasted-list splitter and SMS page counts. */
export const SMS_MAX_CHARS = 918;
export const SMS_MAX_NUMBERS = 1000;
export const SMS_PAGE_CHARS = 160;

/** Split a pasted list on commas, semicolons, spaces or new lines. The backend normalises each number to +233. */
export const parsePhoneList = (text: string): string[] =>
    text.split(/[\s,;]+/).map((s) => s.trim()).filter(Boolean);

/** Rough local check so obvious typos show before sending; the backend decides what's valid. */
export const looksLikeGhanaNumber = (n: string) => /^(\+?233|0)?[2-9]\d{8}$/.test(n.replace(/[()-]/g, ""));

/** Same number written differently (0241…, 233241…, +233241…) counts once. */
export const canonical = (n: string) => {
    const d = n.replace(/\D/g, "");
    if (d.startsWith("233")) return d.slice(3);
    if (d.startsWith("0")) return d.slice(1);
    return d;
};

export const listSummary = (numbers: string[]) => {
    const seen = new Set<string>();
    let duplicates = 0;
    const suspicious: string[] = [];
    numbers.forEach((n) => {
        const c = canonical(n);
        if (seen.has(c)) duplicates++;
        else seen.add(c);
        if (!looksLikeGhanaNumber(n)) suspicious.push(n);
    });
    return { total: numbers.length, unique: seen.size, duplicates, suspicious };
};

export const smsPages = (message: string) => (message.length === 0 ? 0 : Math.ceil(message.length / SMS_PAGE_CHARS));

export interface BulkSmsResponse {
    accepted: boolean;
    recipients: string[];
    invalidNumbers: string[];
    duplicatesRemoved: number;
    providerStatus?: string;
    providerCode?: string;
    providerMessage?: string;
    totalSent?: number | null;
    totalRejected?: number | null;
    numbersSent?: string[] | null;
    creditUsed?: number | null;
    creditLeft?: number | null;
}

/** What to tell the user about a 200 response. */
export const describeResult = (r: BulkSmsResponse) => {
    const sent = r.totalSent ?? r.recipients?.length ?? 0;
    return {
        ok: !!r.accepted,
        headline: r.accepted ? `Message sent to ${sent} number(s)` : r.providerMessage || "The SMS service didn't accept the message.",
        rejectedWarning: r.accepted && (r.totalRejected ?? 0) > 0 ? `${r.totalRejected} number(s) were rejected by the SMS service.` : null,
        notSent: r.invalidNumbers ?? [],
        duplicatesNote: (r.duplicatesRemoved ?? 0) > 0 ? `${r.duplicatesRemoved} duplicate number(s) removed, so each person gets the message once.` : null,
    };
};
