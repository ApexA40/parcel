import { Navigate, useLocation } from "react-router-dom";
import { useStation } from "../contexts/StationContext";
import { homePathFor } from "../utils/homePath";
import { canOpen } from "../utils/modules";

interface ProtectedRouteProps {
    children: React.ReactNode;
    allowedRoles?: string[];
}

/**
 * Signed in, the right role, and the page's module (Parcel, HR, Contact centre, Storage) switched on for the
 * company and given to this person. Access to one module never opens another (src/utils/modules.ts).
 */
export const ProtectedRoute: React.FC<ProtectedRouteProps> = ({ children, allowedRoles }) => {
    const { isAuthenticated, userRole, currentUser } = useStation();
    const location = useLocation();
    if (!isAuthenticated) return <Navigate to="/login" replace />;

    const roleOk = !allowedRoles || !userRole || allowedRoles.includes(userRole);
    if (!roleOk || !canOpen(currentUser, userRole, location.pathname)) {
        const fallback = homePathFor(userRole, currentUser);
        // Never bounce to the page we're on (that would loop); show the no-access page instead.
        return <Navigate to={fallback === location.pathname ? "/no-access" : fallback} replace />;
    }
    return <>{children}</>;
};
