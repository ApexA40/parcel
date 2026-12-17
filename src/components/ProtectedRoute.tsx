import { Navigate, useLocation } from "react-router-dom";
import { useStation } from "../contexts/StationContext";
import { homePathFor } from "../utils/homePath";

interface ProtectedRouteProps {
    children: React.ReactNode;
    allowedRoles?: string[];
}

export const ProtectedRoute: React.FC<ProtectedRouteProps> = ({ children, allowedRoles }) => {
    const { isAuthenticated, userRole, currentUser } = useStation();

    const location = useLocation();
    if (!isAuthenticated) return <Navigate to="/login" replace />;

    // A storage-only organisation has no parcel pages, whatever its platform role (its admin is ADMIN).
    const products = currentUser?.products;
    if (products && products.includes("STORAGE") && !products.includes("PARCEL") && !location.pathname.startsWith("/storage"))
        return <Navigate to="/storage/dashboard" replace />;

    if (allowedRoles && userRole && !allowedRoles.includes(userRole)) {
        const fallback = homePathFor(userRole, currentUser?.products);
        return <Navigate to={fallback} replace />;
    }

    return <>{children}</>;
};
