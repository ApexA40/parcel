/**
 * The public booking site's API (/book). No sign-in: passengers book as guests (passenger US-03).
 *
 * A separate client from ticketingService on purpose: it never sends a staff login token, and a 401 here must
 * not log a member of staff out if they happen to have the booking site open in the same browser.
 */
import axios from "axios";
import { API_ENDPOINTS } from "../config/api";
import type { Result } from "./fleetService";
import type { Booking, Passenger, Route, SeatLayout, SeatNumbering, TicketingPolicy, Trip, TripOffer } from "../utils/ticketingRules";

const client = axios.create({ baseURL: `${API_ENDPOINTS.TICKETING}/public`, headers: { "Content-Type": "application/json", "ngrok-skip-browser-warning": "true" }, timeout: 30000 });

async function call<T>(method: "get" | "post", path: string, body?: unknown, params?: Record<string, unknown>): Promise<Result<T>> {
    try {
        const r = method === "get" ? await client.get<T>(path, { params }) : await client.post<T>(path, body);
        const d: any = r.data;
        return { success: true, data: (d && typeof d === "object" && !Array.isArray(d) && "data" in d && ("message" in d || "success" in d) ? d.data : d) as T };
    } catch (e: any) {
        const status = e?.response?.status;
        const body = e?.response?.data;
        if (!e?.response) return { success: false, message: "Couldn't reach the booking service. Check your connection and try again." };
        const fieldErrors = status === 400 && body?.data && typeof body.data === "object" ? (body.data as Record<string, string>) : undefined;
        return { success: false, status, message: body?.message || "Something went wrong. Please try again.", fieldErrors };
    }
}

export type PublicOffer = TripOffer & { operatorName: string; brandColour: string | null; fee: number; boardingPoint: string; dropPoint: string; conditions: string[] };
export interface PublicHold { bookingIds: string[]; seats: (string | null)[]; fare: number; fee: number; holdExpiresAt: number; numbering: SeatNumbering; passengerFields: TicketingPolicy["passengerFields"] }
/** A passenger's own ticket. Holds only their own details. */
export interface PublicTicket {
    booking: Pick<Booking, "ref" | "status" | "seatLabel" | "fare" | "fromStopId" | "toStopId" | "qrCode" | "paymentMethod" | "issue" | "printCount"> & { passenger: Pick<Passenger, "name" | "phone"> };
    trip: Pick<Trip, "id" | "routeId" | "departureAt" | "delayMinutes" | "status" | "kind">;
    route: Route;
    operatorName: string;
    brandColour: string | null;
    vehicleReg: string | null;
    numbering: SeatNumbering;
    refundIfCancelled: number;
    change: { ok: true; fee: number } | { ok: false; message: string };
    conditions: string[];
    refunds: { amount: number; status: string }[];
}

export const publicBookingService = {
    stops: () => call<string[]>("get", "/stops"),
    search: (q: { from: string; to: string; date: string; passengers: number }) => call<PublicOffer[]>("get", "/search", undefined, q),
    seats: (tripId: string) => call<{ layout: SeatLayout | null; seats: { label: string; free: boolean }[] }>("get", `/trips/${tripId}/seats`),
    hold: (h: { tripId: string; fromStopId: string; toStopId: string; seats?: string[]; count?: number }) => call<PublicHold>("post", "/holds", h),
    release: (bookingIds: string[]) => call<{ released: number }>("post", "/holds/release", { bookingIds }),
    pay: (p: { bookingIds: string[]; passengers: Passenger[]; method: "MOMO" | "CARD"; payerPhone?: string; network?: string }) => call<{ paymentId: string; status: string; amount: number }>("post", "/payments", p),
    checkPayment: (id: string) => call<{ status: "PENDING" | "SUCCESS" | "FAILED"; failureReason: string | null; tickets: PublicTicket[] }>("get", `/payments/${id}`),
    find: (ref: string, phone: string) => call<PublicTicket>("get", "/booking", undefined, { ref, phone }),
    cancel: (ref: string, phone: string, reason?: string) => call<PublicTicket>("post", "/booking/cancel", { ref, phone, reason }),
    reschedule: (ref: string, phone: string, tripId: string) => call<PublicTicket>("post", "/booking/reschedule", { ref, phone, tripId }),
};
