/**
 * Warn before the user loses work that isn't saved yet. A screen registers a message while it has some;
 * logout buttons ask confirmLogout() first.
 */
let pending: { message: string; discard: () => void } | null = null;

export const setUnsaved = (message: string | null, discard: () => void = () => {}) => {
    pending = message ? { message, discard } : null;
};

export const unsavedMessage = () => pending?.message ?? null;

/** True when it's fine to log out. On a confirmed logout the unsaved work is thrown away. */
export const confirmLogout = () => {
    if (!pending) return true;
    if (!window.confirm(pending.message)) return false;
    pending.discard();
    pending = null;
    return true;
};
