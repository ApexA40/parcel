import { describe, it, expect, beforeEach } from "vitest";
import { clearSmsDraft, loadSmsDraft, saveSmsDraft } from "./smsDraft";

const store = new Map<string, string>();
beforeEach(() => {
    store.clear();
    (globalThis as any).localStorage = {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => store.set(k, v),
        removeItem: (k: string) => store.delete(k),
    };
});

describe("SMS draft", () => {
    it("saves and restores per user", () => {
        saveSmsDraft("u1", "0241234567", "Hello");
        expect(loadSmsDraft("u1")).toMatchObject({ numbersText: "0241234567", message: "Hello" });
        expect(loadSmsDraft("u2")).toBeNull();
    });
    it("removes the draft when both boxes are empty, or when cleared", () => {
        saveSmsDraft("u1", "024", "Hi");
        saveSmsDraft("u1", "  ", "");
        expect(loadSmsDraft("u1")).toBeNull();
        saveSmsDraft("u1", "024", "Hi");
        clearSmsDraft("u1");
        expect(loadSmsDraft("u1")).toBeNull();
    });
    it("survives broken storage", () => {
        (globalThis as any).localStorage = { getItem: () => { throw new Error("blocked"); }, setItem: () => { throw new Error("blocked"); }, removeItem: () => {} };
        expect(saveSmsDraft("u1", "024", "Hi")).toBe(false);
        expect(loadSmsDraft("u1")).toBeNull();
    });
});
