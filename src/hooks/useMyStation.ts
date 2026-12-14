import { useEffect, useState } from "react";
import { useStation } from "../contexts/StationContext";
import { useLocation as useLocations } from "../contexts/LocationContext";
import authService from "../services/authService";

/**
 * The signed-in user's own station, with its settings (pickup charge, driver pay policy…).
 * Taken from the stations list when it's there; otherwise from the station returned at login,
 * which the app updates after a save. A station without a location is missing from
 * GET /api/offices/locations, so the list alone isn't enough.
 */
export const useMyStation = () => {
    const { userOfficeId } = useStation();
    const { stations } = useLocations();
    const [stored, setStored] = useState<any>(() => authService.getUser()?.office ?? null);
    useEffect(() => {
        const update = () => setStored(authService.getUser()?.office ?? null);
        window.addEventListener("pf-office-updated", update);
        return () => window.removeEventListener("pf-office-updated", update);
    }, []);
    const fromList = stations.find((st) => st.id === userOfficeId);
    const fromLogin = stored && stored.id === userOfficeId ? stored : null;
    return { station: (fromList ?? fromLogin ?? undefined) as (typeof stations)[number] | undefined, inStationList: !!fromList };
};
