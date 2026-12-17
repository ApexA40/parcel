/** Shown when someone is signed in but hasn't been given any module they can open. */
import { LockKeyhole } from "lucide-react";
import { useStation } from "../contexts/StationContext";
import { confirmLogout } from "../utils/unsavedGuard";

export const NoAccess = () => {
    const { logout, currentUser } = useStation();
    return (
        <div className="flex min-h-screen items-center justify-center bg-gray-50 px-4">
            <div className="w-full max-w-sm rounded-2xl border bg-white p-6 text-center">
                <LockKeyhole className="mx-auto h-8 w-8 text-[#ea690c]" />
                <h1 className="mt-3 text-lg font-semibold">No access yet</h1>
                <p className="mt-2 text-sm text-[#6b7280]">{currentUser?.name ? `${currentUser.name}, your` : "Your"} account isn't set up for any part of the system yet. Ask your administrator to give you access.</p>
                <button onClick={() => { if (confirmLogout()) { logout(); window.location.href = "/login"; } }} className="mt-5 rounded-lg bg-[#ea690c] px-4 py-2 text-sm font-semibold text-white hover:bg-[#ff7a1a]">Log out</button>
            </div>
        </div>
    );
};
