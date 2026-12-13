/**
 * Local read-only mode, for exploring the app against the live backend
 * without changing any real data.
 *
 * Turn it on with VITE_READ_ONLY=true in .env.local, then restart `npm run dev`.
 * Every request that would change data (POST, PUT, PATCH, DELETE) is stopped
 * in the browser and answered with a fake 403, so screens show their usual
 * error toast. Reads (GET) and login still reach the server.
 *
 * Only runs in development (see src/index.tsx); production builds never call it.
 */

const READ_METHODS = ["GET", "HEAD", "OPTIONS"];
const ALLOWED_WRITES = [/\/api-user\/login$/];
const BLOCKED_MESSAGE = "Read-only mode: this change was NOT sent to the server.";

const requestInfo = new WeakMap<XMLHttpRequest, { method: string; url: string }>();

export const installReadOnlyGuard = (): void => {
    const proto = XMLHttpRequest.prototype;
    const originalOpen = proto.open;
    const originalSend = proto.send;

    proto.open = function (this: XMLHttpRequest, method: string, url: string | URL, ...rest: unknown[]) {
        requestInfo.set(this, { method: method.toUpperCase(), url: String(url) });
        return (originalOpen as (...args: unknown[]) => void).call(this, method, url, ...rest);
    } as typeof proto.open;

    proto.send = function (this: XMLHttpRequest, body?: Document | XMLHttpRequestBodyInit | null) {
        const { method, url } = requestInfo.get(this) ?? { method: "GET", url: "" };
        const path = new URL(url, window.location.href).pathname;

        if (READ_METHODS.includes(method) || ALLOWED_WRITES.some((pattern) => pattern.test(path))) {
            return originalSend.call(this, body);
        }

        console.warn(`[read-only] Blocked ${method} ${path}`, body);

        // Answer as if the server refused, without anything leaving the browser.
        const fakeResponse = JSON.stringify({ message: BLOCKED_MESSAGE });
        const fields: Record<string, unknown> = {
            readyState: 4,
            status: 403,
            statusText: "Read-only mode",
            responseText: fakeResponse,
            response: fakeResponse,
            getAllResponseHeaders: () => "content-type: application/json\r\n",
        };
        for (const [key, value] of Object.entries(fields)) {
            Object.defineProperty(this, key, { value, configurable: true });
        }
        setTimeout(() => {
            this.dispatchEvent(new Event("readystatechange"));
            this.dispatchEvent(new Event("loadend"));
        });
    };

    const badge = document.createElement("div");
    badge.textContent = "READ-ONLY · changes are not sent";
    badge.style.cssText =
        "position:fixed;bottom:12px;left:12px;z-index:99999;padding:4px 10px;border-radius:6px;" +
        "background:#1f2937;color:#fbbf24;font:600 12px system-ui,sans-serif;pointer-events:none;opacity:.9";
    document.body.appendChild(badge);
};
