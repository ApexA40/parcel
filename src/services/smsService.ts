/**
 * Bulk SMS for ADMIN, MANAGER and CALLCENTER users: POST /api-call-center/sms.
 * Never retried automatically: a retry could send the same message twice.
 */
import axios, { AxiosInstance } from "axios";
import authService from "./authService";
import { API_ENDPOINTS } from "../config/api";
import type { BulkSmsResponse } from "../utils/smsMath";

export type SmsResult =
    | { success: true; data: BulkSmsResponse }
    | {
          success: false;
          status?: number;
          message: string;
          /** 400: each field mapped to its error. */
          fieldErrors?: Record<string, string>;
          /** No reply (timeout or dropped connection): the message may or may not have gone out. */
          unknownOutcome?: boolean;
      };

class SmsService {
    private api: AxiosInstance;

    constructor() {
        this.api = axios.create({
            baseURL: API_ENDPOINTS.CALL_CENTER,
            headers: { "Content-Type": "application/json", "ngrok-skip-browser-warning": "true" },
            timeout: 60000,
        });
        this.api.interceptors.request.use((config) => {
            const token = authService.getToken();
            if (token) config.headers.Authorization = `Bearer ${token}`;
            return config;
        });
    }

    async send(message: string, phoneNumbers: string[]): Promise<SmsResult> {
        try {
            const r = await this.api.post<BulkSmsResponse>("/sms", { message, phoneNumbers });
            return { success: true, data: r.data };
        } catch (e: any) {
            const status: number | undefined = e?.response?.status;
            const body = e?.response?.data;
            if (!e?.response) {
                return {
                    success: false,
                    unknownOutcome: true,
                    message: "No reply from the server, so we can't tell whether the SMS went out. Check with a recipient before sending again.",
                };
            }
            if (status === 401) {
                authService.logout();
                window.location.href = "/login";
                return { success: false, status, message: "Your session has expired. Please sign in again." };
            }
            const fieldErrors = status === 400 && body?.data && typeof body.data === "object" ? (body.data as Record<string, string>) : undefined;
            const fallback =
                status === 403 ? "You don't have permission to send SMS."
                : status === 502 ? "The SMS service can't be reached right now. Try again later."
                : status === 400 ? "Please check the message and the numbers."
                : "Couldn't send the SMS.";
            return { success: false, status, message: body?.message || fallback, fieldErrors };
        }
    }
}

export default new SmsService();
