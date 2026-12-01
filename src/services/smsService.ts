/**
 * Bulk SMS for ADMIN, MANAGER and CALLCENTER users: POST /api-call-center/sms.
 * Never retried automatically: a retry could send the same message twice.
 */
import axios, { AxiosInstance } from "axios";
import authService from "./authService";
import { API_ENDPOINTS } from "../config/api";
import type { BulkSmsResponse } from "../utils/smsMath";
import type { AudienceSource } from "../utils/smsAudience";

const AUDIENCE_PAGE = 200;
const AUDIENCE_MAX_PAGES = 15; // up to 3,000 parcels per import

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
    private lists: Record<AudienceSource["api"], AxiosInstance>;

    constructor() {
        const make = (baseURL: string) => {
            const c = axios.create({ baseURL, headers: { "Content-Type": "application/json", "ngrok-skip-browser-warning": "true" }, timeout: 30000 });
            c.interceptors.request.use((config) => {
                const token = authService.getToken();
                if (token) config.headers.Authorization = `Bearer ${token}`;
                return config;
            });
            return c;
        };
        this.lists = { admin: make(API_ENDPOINTS.ADMIN), frontdesk: make(API_ENDPOINTS.FRONTDESK), callcenter: make(API_ENDPOINTS.CALL_CENTER) };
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

    /**
     * Every parcel in one category list (all pages, up to 3,000). Reading lists is safe to retry,
     * unlike sending.
     */
    async loadAudience(source: AudienceSource, officeId?: string): Promise<{ success: true; parcels: any[]; truncated: boolean } | { success: false; message: string }> {
        const parcels: any[] = [];
        try {
            for (let page = 0; page < AUDIENCE_MAX_PAGES; page++) {
                const r = await this.lists[source.api].get<any>(source.path, {
                    params: { ...(source.params ?? {}), ...(officeId ? { officeId } : {}), page, size: AUDIENCE_PAGE },
                });
                const d = r.data;
                const content: any[] = Array.isArray(d) ? d : d?.content ?? d?.data ?? [];
                parcels.push(...content);
                const last = Array.isArray(d) || d?.last === true || content.length < AUDIENCE_PAGE || (d?.totalPages != null && page >= d.totalPages - 1);
                if (last) return { success: true, parcels, truncated: false };
            }
            return { success: true, parcels, truncated: true };
        } catch (e: any) {
            const status = e?.response?.status;
            return {
                success: false,
                message: status === 403 ? "You don't have permission to read that list." : e?.response?.data?.message || "Couldn't load the parcels.",
            };
        }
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
