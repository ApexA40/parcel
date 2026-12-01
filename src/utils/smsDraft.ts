/** Send SMS draft kept in this browser, per user, so leaving the page doesn't lose it. */
export interface SmsDraft {
    numbersText: string;
    message: string;
    savedAt: number;
}

const key = (userId?: string | null) => `pf-sms-draft:${userId || "anon"}`;

export const loadSmsDraft = (userId?: string | null): SmsDraft | null => {
    try {
        const raw = localStorage.getItem(key(userId));
        if (!raw) return null;
        const d = JSON.parse(raw);
        return typeof d?.numbersText === "string" && typeof d?.message === "string" ? d : null;
    } catch {
        return null;
    }
};

export const saveSmsDraft = (userId: string | null | undefined, numbersText: string, message: string) => {
    try {
        if (!numbersText.trim() && !message.trim()) localStorage.removeItem(key(userId));
        else localStorage.setItem(key(userId), JSON.stringify({ numbersText, message, savedAt: Date.now() }));
        return true;
    } catch {
        return false;
    }
};

export const clearSmsDraft = (userId?: string | null) => {
    try {
        localStorage.removeItem(key(userId));
    } catch {
        /* storage unavailable */
    }
};
