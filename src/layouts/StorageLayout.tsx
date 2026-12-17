/**
 * Storage Hub's own area (/storage/…). Inside ParcelFlow it links back to the user's ParcelFlow home; for a
 * storage-only organisation it is the whole app. Pages the user's storage roles (GET /me) don't allow are left out.
 */
import React from "react";
import { AreaLayout } from "./AreaLayout";
import { useStation } from "../contexts/StationContext";
import { STORAGE_SECTIONS, isStorageOnly } from "../screens/Storage/storageSections";
import { homePathFor } from "../utils/homePath";
import storageService from "../services/storageService";
import { can } from "../utils/storageRules";
import { useLoad } from "../screens/Fleet/fleetUi";

export const StorageLayout: React.FC<{ children: React.ReactNode }> = ({ children }) => {
    const { userRole, currentUser } = useStation();
    const only = isStorageOnly(currentUser?.products) || userRole === "STORAGE";
    const me = useLoad(() => storageService.meCached(), []);
    const roles = me.data?.roles ?? [];
    const sections = STORAGE_SECTIONS.filter((s) => !s.action || can(roles, s.action));
    return (
        <AreaLayout base="/storage" areaName="Storage Hub" sections={sections} keepParams={["f"]}
            home={only ? "" : homePathFor(userRole, currentUser?.products)}>
            {children}
        </AreaLayout>
    );
};
