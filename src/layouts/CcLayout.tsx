/**
 * The contact centre: its own area (/cc/…) for call-centre agents, branch managers (supervising their station) and HQ.
 */
import React from "react";
import { AreaLayout } from "./AreaLayout";
import { useStation } from "../contexts/StationContext";
import { CC_SECTIONS, ccRoleOf } from "../screens/Contact/ccSections";

export const CcLayout: React.FC<{ children: React.ReactNode }> = ({ children }) => {
    const { userRole } = useStation();
    const r = ccRoleOf(userRole);
    return (
        <AreaLayout base="/cc" areaName="Contact centre" sections={CC_SECTIONS.filter((s) => s.audience === "all" || r.isSupervisor)}
            module="CONTACT_CENTRE" keepParams={r.isAdmin ? ["office"] : []}>
            {children}
        </AreaLayout>
    );
};
