import { Navigate } from "react-router-dom";
import { useStation } from "../contexts/StationContext";
import { TICKETING_ROLES, rolesOf, ticketingHome } from "../utils/ticketingRules";

interface ProtectedRouteProps {
    children: React.ReactNode;
    allowedRoles?: string[];
}

const roleDefaultPath: Record<string, string> = {
    SUPER_ADMIN: "/admin/dashboard",
    ADMIN:       "/admin/dashboard",
    MANAGER:     "/delivery/search",
    FRONTDESK:   "/parcel/search",
    CALLER:      "/delivery/call-center",
    RIDER:       "/rider/dashboard",
    VENDOR:      "/partner",
};

export const ProtectedRoute: React.FC<ProtectedRouteProps> = ({ children, allowedRoles }) => {
    const { isAuthenticated, userRole, currentUser } = useStation();

    if (!isAuthenticated) return <Navigate to="/login" replace />;

    // Someone may hold several roles (Ticketing Hub): any one of them opens the page.
    const roles = rolesOf(currentUser);
    if (allowedRoles && userRole && !roles.some((r) => allowedRoles.includes(r))) {
        const fallback = roleDefaultPath[userRole] ?? ((TICKETING_ROLES as readonly string[]).includes(userRole) ? ticketingHome(roles) : "/parcel/intake");
        return <Navigate to={fallback} replace />;
    }

    return <>{children}</>;
};
