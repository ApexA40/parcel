/**
 * Ticketing Hub API (docs/TICKETING_BACKEND_HANDOVER.md). One base path for everyone: /api-ticketing.
 *
 * The server works out the operator (bus company) from the login token, so no request names an operator: a
 * person can only ever see their own company's records. With `npm run dev:mock` the sample backend in
 * src/mocks/ticketingMock.ts answers instead.
 */
import axios from "axios";
import { API_ENDPOINTS } from "../config/api";
import authService from "./authService";
import type { Result } from "./fleetService";
import type { Fare, Operator, Route, SeatLayout, Terminal, TransportDriver, Vehicle, VehicleOwner } from "../utils/ticketingRules";

export type { Result };

/** Who is signed in, for which operator, and at which terminal. */
export interface TicketingMe {
    operator: Operator;
    /** The terminal this person works at, or null for people who cover every terminal (admin, finance, auditor). */
    terminal: Terminal | null;
    roles: string[];
}

/** Counts for the overview page. */
export interface TicketingSummary { terminals: number; routes: number; vehicles: number; seats: number; drivers: number }

const client = axios.create({ baseURL: API_ENDPOINTS.TICKETING, headers: { "Content-Type": "application/json", "ngrok-skip-browser-warning": "true" }, timeout: 30000 });
client.interceptors.request.use((config) => {
    const token = authService.getToken();
    if (token) config.headers.Authorization = `Bearer ${token}`;
    return config;
});

/** Turns any failure into a plain message the screen can show. */
const failure = (e: any): Result<never> => {
    const status = e?.response?.status;
    const body = e?.response?.data;
    if (!e?.response) return { success: false, message: "Couldn't reach the server. Check your connection and try again." };
    if (status === 401) {
        authService.logout();
        return { success: false, status, message: "Your session has expired. Please log in again." };
    }
    if (status === 403) return { success: false, status, message: body?.message || "You don't have permission to do that." };
    if (status === 404) return { success: false, status, message: body?.message || "Ticketing isn't available on the server yet." };
    const fieldErrors = status === 400 && body?.data && typeof body.data === "object" ? (body.data as Record<string, string>) : undefined;
    return { success: false, status, message: body?.message || "Something went wrong.", fieldErrors };
};

async function call<T>(method: "get" | "post" | "put" | "delete", path: string, body?: unknown, params?: Record<string, unknown>): Promise<Result<T>> {
    try {
        const clean = params ? Object.fromEntries(Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== "")) : undefined;
        const r = method === "get" || method === "delete" ? await client[method]<T>(path, { params: clean }) : await client[method]<T>(path, body, { params: clean });
        const d: any = r.data;
        // Accept both a bare record and the backend's usual { message, data } wrapper.
        return { success: true, data: (d && typeof d === "object" && !Array.isArray(d) && "data" in d && ("message" in d || "success" in d) ? d.data : d) as T };
    } catch (e) {
        return failure(e);
    }
}

export const ticketingService = {
    me: () => call<TicketingMe>("get", "/me"),
    summary: () => call<TicketingSummary>("get", "/summary"),

    // Set-up records (read here; editing arrives in phase 2)
    listTerminals: () => call<Terminal[]>("get", "/terminals"),
    listRoutes: () => call<Route[]>("get", "/routes"),
    listFares: (routeId: string) => call<Fare[]>("get", "/fares", undefined, { routeId }),
    listLayouts: () => call<SeatLayout[]>("get", "/seat-layouts"),
    listVehicles: () => call<Vehicle[]>("get", "/vehicles"),
    listOwners: () => call<VehicleOwner[]>("get", "/vehicle-owners"),
    listDrivers: () => call<TransportDriver[]>("get", "/drivers"),
};
