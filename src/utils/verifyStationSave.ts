import locationService from "../services/locationService";

export interface StationChargeFields {
    pickupChargeEnabled?: boolean | null;
    pickupChargeAmount?: number | null;
    driverPayPolicy?: string | null;
}

const describe = (f: StationChargeFields) =>
    f.pickupChargeEnabled ? `pickup charge ON, GHC ${Number(f.pickupChargeAmount ?? 0).toFixed(2)}` : "pickup charge OFF";

/**
 * After the server says a station's charges were saved, read the station back and check they stuck.
 * Returns null when they match, or a message saying what the server returns instead.
 */
export const verifyStationCharges = async (stationId: string, stationName: string, sent: StationChargeFields): Promise<string | null> => {
    const st = await locationService.getStationFresh(stationId);
    if (!st) return `Saved, but ${stationName} isn't in the station list the server returns, so it couldn't be checked.`;
    const got = st as StationChargeFields;
    const sameEnabled = !!got.pickupChargeEnabled === !!sent.pickupChargeEnabled;
    const sameAmount = !sent.pickupChargeEnabled || Math.abs(Number(got.pickupChargeAmount ?? 0) - Number(sent.pickupChargeAmount ?? 0)) < 0.005;
    const samePolicy = sent.driverPayPolicy == null || (got.driverPayPolicy ?? "ON_COLLECTION") === sent.driverPayPolicy;
    if (sameEnabled && sameAmount && samePolicy) return null;
    console.error("Station save didn't stick", { stationId, sent, got });
    return `The server said it saved, but it still returns ${describe(got)}${samePolicy ? "" : ` and driver pay "${got.driverPayPolicy ?? "not set"}"`} for ${stationName} (you set ${describe(sent)}). This is a backend problem; please report it.`;
};
