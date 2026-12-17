import { Navigate, useLocation } from "react-router-dom";
import { useStation } from "../contexts/StationContext";
import { homePathFor } from "../utils/homePath";
import { canOpen } from "../utils/modules";
import { rolesOf } from "../utils/ticketingRules";

interface ProtectedRouteProps {
    children: React.ReactNode;
    allowedRoles?: string[];
}

/**
 * Signed in, the right role, and the page's module (Parcel, HR, Contact centre, Storage) switched on for the
 * company and given to this person. Access to one module never opens another (src/utils/modules.ts).
 * Someone may hold several roles (Ticketing Hub): any one of them opens the page.
 */
export const ProtectedRoute: React.FC<ProtectedRouteProps> = ({ children, allowedRoles }) => {
    const { isAuthenticated, userRole, currentUser } = useStation();
    const location = useLocation();
    if (!isAuthenticated) return <Navigate to="/login" replace />;

    const roles = rolesOf(currentUser);
    const roleOk = !allowedRoles || !userRole || roles.some((r) => allowedRoles.includes(r));
    if (!roleOk || !canOpen(currentUser, userRole, location.pathname)) {
        const fallback = homePathFor(userRole, currentUser);
        // Never bounce to the page we're on (that would loop); show the no-access page instead.
        return <Navigate to={fallback === location.pathname ? "/no-access" : fallback} replace />;
    }
    return <>{children}</>;
};
