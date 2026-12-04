import { describe, expect, it } from "vitest";
import {
    ALL_ITEMS, DAY_MS, DEFAULT_FLEET_SETTINGS, allowedDefectDispositions, approverFor, dispositionOf, docState, evaluateReadiness,
    fleetKpis, fuelConsumption, inspectionProblems, isAfterHours, readinessProblems, replacementReview, requiredDocStates, riderScore,
    serviceDue, workOrderTotal, type InspectionItemResult, type RiderMetrics,
} from "./fleetRules";

const NOW = new Date(2026, 11, 2, 9, 0).getTime();
const allOk = (): InspectionItemResult[] => ALL_ITEMS.map((i) => ({ key: i.key, result: "OK" }));

describe("inspection disposition", () => {
    it("passes when everything is OK", () => expect(dispositionOf(allOk())).toBe("PASS"));
    it("monitors a non-critical fault", () => {
        const items = allOk().map((i) => (i.key === "horn" ? { ...i, result: "FAIL" as const } : i));
        expect(dispositionOf(items)).toBe("PASS_WITH_MONITORING");
    });
    it("does not dispatch on a critical failure", () => {
        const items = allOk().map((i) => (i.key === "brake_front" ? { ...i, result: "FAIL" as const } : i));
        expect(dispositionOf(items)).toBe("DO_NOT_DISPATCH");
    });
    it("lists what's missing before submit", () => {
        const items = allOk().filter((i) => i.key !== "horn").map((i) => (i.key === "helmet" ? { ...i, result: "FAIL" as const } : i.key === "tread" ? { ...i, result: "NA" as const } : i));
        const p = inspectionProblems(items, 1200, 1500);
        expect(p.join("|")).toMatch(/1 item not checked/);
        expect(p.join("|")).toMatch(/Describe the problem with "Helmet/);
        expect(p.join("|")).toMatch(/Add a photo of "Helmet/);
        expect(p.join("|")).toMatch(/can't be marked not applicable/);
        expect(p.join("|")).toMatch(/lower than the last reading/);
        expect(inspectionProblems(allOk(), 1600, 1500)).toEqual([]);
    });
});

describe("documents", () => {
    it("classifies expiry", () => {
        expect(docState(undefined, NOW, 30)).toBe("MISSING");
        expect(docState({ expiresOn: NOW - 1 }, NOW, 30)).toBe("EXPIRED");
        expect(docState({ expiresOn: NOW + 10 * DAY_MS }, NOW, 30)).toBe("EXPIRING");
        expect(docState({ expiresOn: NOW + 90 * DAY_MS }, NOW, 30)).toBe("VALID");
        expect(docState({ expiresOn: null }, NOW, 30)).toBe("VALID");
    });
    it("ignores replaced documents", () => {
        const s = requiredDocStates("VEHICLE", "v1", [
            { id: "a", ownerType: "VEHICLE", ownerId: "v1", docType: "INSURANCE", expiresOn: NOW - DAY_MS, replacedById: "b" },
            { id: "b", ownerType: "VEHICLE", ownerId: "v1", docType: "INSURANCE", expiresOn: NOW + 200 * DAY_MS },
        ], NOW, 30);
        expect(s.find((x) => x.type === "INSURANCE")!.state).toBe("VALID");
        expect(s.find((x) => x.type === "ROADWORTHY")!.state).toBe("MISSING");
    });
});

describe("readiness", () => {
    const base = {
        riderId: "r", riderName: "R", vehicleId: "v", assetId: "MC-1", vehicleStatus: "ACTIVE" as const,
        inspection: { id: "i", disposition: "PASS" as const, status: "VERIFIED" as const, at: NOW },
        checkout: { id: "c", outAt: NOW }, licence: { expiresOn: NOW + 365 * DAY_MS }, vehicleDocsBlocking: [],
    };
    it("is ready when everything is in order", () => expect(evaluateReadiness(base, NOW, DEFAULT_FLEET_SETTINGS)).toEqual({ ready: true, blockers: [], warnings: [] }));
    it("blocks unverified inspection, expired licence and no vehicle", () => {
        expect(evaluateReadiness({ ...base, inspection: { ...base.inspection, status: "SUBMITTED" } }, NOW, DEFAULT_FLEET_SETTINGS).blockers).toContain("Inspection not verified yet");
        expect(evaluateReadiness({ ...base, licence: { expiresOn: NOW - 1 } }, NOW, DEFAULT_FLEET_SETTINGS).blockers).toContain("Driving licence expired");
        expect(evaluateReadiness({ ...base, vehicleId: null, checkout: null, inspection: null }, NOW, DEFAULT_FLEET_SETTINGS).ready).toBe(false);
    });
    it("warns on monitoring", () => {
        const r = evaluateReadiness({ ...base, inspection: { ...base.inspection, disposition: "PASS_WITH_MONITORING" } }, NOW, DEFAULT_FLEET_SETTINGS);
        expect(r.ready).toBe(true);
        expect(r.warnings).toContain("Vehicle passed with monitoring");
    });
    it("needs every required readiness answer", () => {
        expect(readinessProblems({ ppe: true, fit: true, phone: true, box_secure: true, load_ok: true })).toEqual([]);
        expect(readinessProblems({ ppe: true })).toHaveLength(4);
    });
});

describe("rules", () => {
    it("after hours window across midnight", () => {
        expect(isAfterHours(new Date(2026, 0, 1, 21, 0).getTime(), "20:00", "06:00")).toBe(true);
        expect(isAfterHours(new Date(2026, 0, 1, 5, 59).getTime(), "20:00", "06:00")).toBe(true);
        expect(isAfterHours(new Date(2026, 0, 1, 12, 0).getTime(), "20:00", "06:00")).toBe(false);
    });
    it("service due", () => {
        const d = { defaultServiceIntervalKm: 3000, defaultServiceIntervalDays: 90 };
        expect(serviceDue({ odometerKm: 1000 }, NOW, d).state).toBe("NO_BASELINE");
        expect(serviceDue({ odometerKm: 4100, lastServiceKm: 1000, lastServiceAt: NOW - 10 * DAY_MS }, NOW, d).state).toBe("OVERDUE");
        expect(serviceDue({ odometerKm: 3800, lastServiceKm: 1000, lastServiceAt: NOW - 10 * DAY_MS }, NOW, d).state).toBe("DUE_SOON");
        expect(serviceDue({ odometerKm: 1500, lastServiceKm: 1000, lastServiceAt: NOW - 10 * DAY_MS }, NOW, d)).toMatchObject({ state: "OK", dueKm: 4000, kmLeft: 2500 });
    });
    it("repair approval and totals", () => {
        expect(approverFor(500, 500)).toBe("MANAGER");
        expect(approverFor(501, 500)).toBe("ADMIN");
        expect(workOrderTotal([{ name: "pads", qty: 2, unitCost: 45.5 }], 60)).toBe(151);
        expect(allowedDefectDispositions("BRAKES", "HIGH")).toEqual(["REMOVE_FROM_SERVICE"]);
        expect(allowedDefectDispositions("ELECTRICAL", "HIGH")).toHaveLength(3);
    });
    it("fuel consumption flags poor fills", () => {
        const base = { vehicleId: "v", amount: 100 };
        const r = fuelConsumption([
            { ...base, id: "1", at: 1, litres: 5, odometerKm: 1000 },
            { ...base, id: "2", at: 2, litres: 5, odometerKm: 1200 },
            { ...base, id: "3", at: 3, litres: 5, odometerKm: 1400 },
            { ...base, id: "4", at: 4, litres: 5, odometerKm: 1500 },
        ], 25);
        expect(r.medianKmPerLitre).toBe(40);
        expect(r.rows.find((x) => x.id === "4")!.flagged).toBe(true);
        expect(r.rows.find((x) => x.id === "3")!.flagged).toBe(false);
        expect(r.costPerKm).toBe(0.6);
    });
    it("kpis", () => {
        const k = fleetKpis({ activeVehicles: 10, availableVehicles: 8, requiredInspections: 100, completedInspections: 95, servicesScheduled: 4, servicesOnTime: 3, breakdowns: 2, accidents: 1, distanceKm: 20000, maintenanceCost: 5000, fuelCost: 4000, downtimeHours: 30, vehicleDaysUsed: 200, vehicleDaysAvailable: 300, defectsRepaired: 10, repeatDefects: 1 });
        expect(k).toMatchObject({ availabilityPct: 80, inspectionCompliancePct: 95, pmCompliancePct: 75, breakdownsPer1000Km: 0.1, maintenanceCostPerAsset: 500, fuelCostPerKm: 0.2, utilisationPct: 66.7, accidentsPer10000Km: 0.5, repeatDefectPct: 10 });
        expect(fleetKpis({ ...{ activeVehicles: 0, availableVehicles: 0, requiredInspections: 0, completedInspections: 0, servicesScheduled: 0, servicesOnTime: 0, breakdowns: 0, accidents: 0, distanceKm: 0, maintenanceCost: 0, fuelCost: 0, downtimeHours: 0, vehicleDaysUsed: 0, vehicleDaysAvailable: 0, defectsRepaired: 0, repeatDefects: 0 } }).availabilityPct).toBeNull();
        expect(replacementReview({ purchasePrice: 10000, repairCost12m: 6000, breakdowns90d: 3, repeatDefects: 0 })).toHaveLength(2);
    });
});

describe("rider score", () => {
    const m: RiderMetrics = {
        riderId: "r", riderName: "R", assigned: 100, delivered: 100, onTime: 100, cashExpected: 1000, cashShort: 0, complaints: null,
        accidents: 0, nearMisses: 0, seriousHabits: 0, minorHabits: 0, workingDays: 20, inspectionsDone: 20, defectsReported: 1,
        defectsHidden: 0, fuelFlags: 0, fuelFills: 5, shiftsLate: null, shifts: null,
    };
    it("scales unmeasured parts out", () => {
        const s = riderScore(m);
        expect(s.total).toBe(100);
        expect(s.measuredMax).toBe(80);
        expect(s.parts.find((p) => p.key === "complaints")!.score).toBeNull();
    });
    it("caps riders with a serious risky habit at 60", () => {
        const s = riderScore({ ...m, seriousHabits: 1 });
        expect(s.total).toBe(60);
        expect(s.capped).toBe(true);
    });
    it("penalises cash shortages", () => {
        expect(riderScore({ ...m, cashShort: 50 }).parts.find((p) => p.key === "cash")!.score).toBe(7.5);
    });
});
