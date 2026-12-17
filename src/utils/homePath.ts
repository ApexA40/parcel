/**
 * Where a user lands after logging in, from their role and what their company uses.
 * A storage-only organisation (products ["STORAGE"]) goes straight to Storage Hub.
 */
export const homePathFor = (role: string | null | undefined, products?: string[] | null, ccLive = false): string => {
    const r = (role ?? "").toUpperCase();
    const storageOnly = !!products && products.includes("STORAGE") && !products.includes("PARCEL");
    if (r === "STORAGE" || (storageOnly && r !== "VENDOR" && r !== "RIDER")) return "/storage/dashboard";
    switch (r) {
        case "SUPER_ADMIN": case "ADMIN": return "/admin/dashboard";
        case "MANAGER": return "/delivery/search";
        case "FRONTDESK": return "/parcel/search";
        case "CALLER": return ccLive ? "/cc/workspace" : "/delivery/call-center";
        case "RIDER": return "/rider/dashboard";
        case "VENDOR": return "/partner";
        default: return "/parcel/intake";
    }
};
