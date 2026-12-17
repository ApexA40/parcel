/**
 * Storage Hub's own area (/storage/…). Its sidebar links only to the other modules the person has; for a
 * storage-only organisation it is the whole app. Pages the user's storage roles (GET /me) don't allow are left out.
 */
import React from "react";
import { AreaLayout } from "./AreaLayout";
import { STORAGE_SECTIONS } from "../screens/Storage/storageSections";
import storageService from "../services/storageService";
import { can } from "../utils/storageRules";
import { useLoad } from "../screens/Fleet/fleetUi";

export const StorageLayout: React.FC<{ children: React.ReactNode }> = ({ children }) => {
    const me = useLoad(() => storageService.meCached(), []);
    const roles = me.data?.roles ?? [];
    const sections = STORAGE_SECTIONS.filter((s) => !s.action || can(roles, s.action));
    return (
        <AreaLayout base="/storage" areaName="Storage Hub" sections={sections} keepParams={["f"]}
            module="STORAGE">
            {children}
        </AreaLayout>
    );
};
