/**
 * Return-to-sender API, under /api-frontdesk/returns (docs/RETURNS_BACKEND_HANDOVER.md).
 * With `npm run dev:mock` the sample backend in src/mocks/returnsMock.ts answers instead.
 */
import axios from "axios";
import { API_ENDPOINTS } from "../config/api";
import authService from "./authService";
import type { Result } from "./fleetService";
import type { CounterPayment } from "../utils/counterPickup";
import type { ParcelReturn, ReturnCandidate, ReturnSettings, SendInput, StartReturnInput } from "../utils/returnRules";

const client = axios.create({ baseURL: `${API_ENDPOINTS.FRONTDESK}/returns`, headers: { "Content-Type": "application/json", "ngrok-skip-browser-warning": "true" }, timeout: 30000 });
client.interceptors.request.use((config) => {
    const token = authService.getToken();
    if (token) config.headers.Authorization = `Bearer ${token}`;
    return config;
});

/** Never throws: every failure comes back as a message the screen can show. */
async function call<T>(method: "get" | "post" | "put", path: string, body?: unknown): Promise<Result<T>> {
    try {
        const r = method === "get" ? await client.get(path) : await client[method](path, body);
        const d: any = r.data;
        // Accept both a bare record and the backend's usual { message, data } wrapper.
        return { success: true, data: (d && typeof d === "object" && !Array.isArray(d) && "data" in d && ("message" in d || "success" in d) ? d.data : d) as T };
    } catch (e: any) {
        const status = e?.response?.status;
        const res = e?.response?.data;
        if (!e?.response) return { success: false, message: "Couldn't reach the server. Check your connection and try again." };
        if (status === 401) {
            authService.logout();
            return { success: false, status, message: "Your session has expired. Please log in again." };
        }
        const fieldErrors = status === 400 && res?.data && typeof res.data === "object" ? (res.data as Record<string, string>) : undefined;
        return { success: false, status, message: res?.message || (status === 403 ? "You don't have permission to do that." : "Something went wrong."), fieldErrors };
    }
}

const at = (id: string, step: string) => `/${encodeURIComponent(id)}/${step}`;

export const returnsService = {
    /** Parcels at this station that may have to go back. */
    candidates: () => call<ReturnCandidate[]>("get", "/candidates"),
    /** The recipient still wants it: clears the failed delivery or refusal, so it can go out again. */
    deliverAgain: (parcelId: string) => call<{ message: string }>("post", `/candidates/${encodeURIComponent(parcelId)}/deliver-again`, {}),
    /** Returns leaving from or coming to this station, newest first. */
    list: () => call<ParcelReturn[]>("get", ""),
    start: (input: StartReturnInput) => call<ParcelReturn>("post", "", input),
    send: (id: string, input: SendInput) => call<ParcelReturn>("post", at(id, "send"), input),
    arrive: (id: string) => call<ParcelReturn>("post", at(id, "arrive"), {}),
    /** The payment fields are only needed when the return has a fee. */
    handOver: (id: string, input: { collectedByName: string; collectedByPhone: string } & Partial<CounterPayment>) =>
        call<ParcelReturn>("post", at(id, "hand-over"), input),
    cancel: (id: string, reason: string) => call<ParcelReturn>("post", at(id, "cancel"), { reason }),
    settings: () => call<ReturnSettings>("get", "/settings"),
    /** Managers only: the server refuses anyone else. */
    saveSettings: (returnFee: number) => call<ReturnSettings>("put", "/settings", { returnFee }),
};
