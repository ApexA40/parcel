/**
 * The call in progress and its outcome form, kept in sessionStorage so that changing page or refreshing
 * doesn't lose what the agent typed. Keys are per user, so someone else logging in on the tab sees nothing.
 */
import { useEffect, useState } from "react";

const PREFIX = "cc-draft:";
export const draftScope = (userId: string) => `${PREFIX}${userId}:`;

export const readDraft = <T,>(key: string): T | undefined => {
    try {
        const raw = sessionStorage.getItem(key);
        return raw == null ? undefined : (JSON.parse(raw) as T);
    } catch {
        return undefined; // storage blocked or unreadable: carry on without a draft
    }
};

export const writeDraft = (key: string, value: unknown) => {
    try {
        if (value === undefined) sessionStorage.removeItem(key);
        else sessionStorage.setItem(key, JSON.stringify(value));
    } catch { /* storage full or blocked */ }
};

/** Removes every draft whose key starts with `prefix`. */
export const clearDrafts = (prefix: string) => {
    try {
        Object.keys(sessionStorage).filter((k) => k.startsWith(prefix)).forEach((k) => sessionStorage.removeItem(k));
    } catch { /* storage blocked */ }
};

/** useState that survives a remount or refresh. */
export function useDraft<T>(key: string, initial: T) {
    const [value, setValue] = useState<T>(() => readDraft<T>(key) ?? initial);
    useEffect(() => { writeDraft(key, value); }, [key, value]);
    return [value, setValue] as const;
}
