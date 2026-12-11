/** Keyboard shortcuts for agents. Single keys are ignored while typing or while a dialog is open. */
import { useEffect, useRef } from "react";

export const CC_SHORTCUTS: [string, string][] = [
    ["N", "Next call"],
    ["I", "Inbound call"],
    ["/", "Find a customer"],
    ["1 – 9", "Choose an outcome"],
    ["Ctrl + Enter", "Save the outcome"],
];

const isTyping = (el: EventTarget | null) =>
    el instanceof HTMLElement && (el.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName));

/** `handle` returns true when it used the key. */
export const useShortcuts = (handle: (e: KeyboardEvent, plain: boolean) => boolean) => {
    const ref = useRef(handle);
    ref.current = handle;
    useEffect(() => {
        const onKey = (e: KeyboardEvent) => {
            if (e.repeat || e.defaultPrevented || document.querySelector('[role="dialog"]')) return;
            const plain = !e.ctrlKey && !e.metaKey && !e.altKey && !isTyping(e.target);
            if (ref.current(e, plain)) e.preventDefault();
        };
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, []);
};
