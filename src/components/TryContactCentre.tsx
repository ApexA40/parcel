/** On the classic call screens: a way into the new contact centre, once it's switched on. */
import { Link, useLocation } from "react-router-dom";
import { ArrowRight, Headphones } from "lucide-react";
import { useStation } from "../contexts/StationContext";
import { canOpen } from "../utils/modules";
import { CC_LIVE, ccRoleOf } from "../screens/Contact/ccSections";

export const TryContactCentre = () => {
    const { pathname } = useLocation();
    const { userRole, currentUser } = useStation();
    const role = ccRoleOf(userRole);
    if (!CC_LIVE || !canOpen(currentUser, userRole, "/cc/workspace") || !pathname.startsWith("/delivery/call-center") || !(role.isAgent || role.isSupervisor)) return null;
    return (
        <div className="mx-auto max-w-7xl px-4 pt-4 sm:px-6 lg:px-8">
            <Link to="/cc/workspace" className="flex items-center gap-2 rounded-lg border border-orange-200 bg-orange-50 px-3 py-2 text-sm font-medium text-[#c2570a] hover:bg-orange-100">
                <Headphones className="h-4 w-4 shrink-0" />
                Try the new contact centre
                <ArrowRight className="ml-auto h-4 w-4 shrink-0" />
            </Link>
        </div>
    );
};
