import { useMyStation } from "../../hooks/useMyStation";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  MapPinIcon,
  PackageIcon,
  TruckIcon,
  Loader,
  CheckCircleIcon,
} from "lucide-react";
import { Card, CardContent } from "../../components/ui/card";
import { Button } from "../../components/ui/button";
import { Input } from "../../components/ui/input";
import { Label } from "../../components/ui/label";
import { CostInput } from "../../components/ui/CostInput";
import { Textarea } from "../../components/ui/textarea";
import { useToast } from "../../components/ui/toast";
import { validatePhoneNumber } from "../../utils/dataHelpers";
import pricingService from "../../services/pricingService";
import type { DeliveryPriceTable } from "../../utils/deliveryPricing";
import { ghPhoneInput, samePlace, tripKm, tripQuote } from "./pickupRules";
import authService from "../../services/authService";
import frontdeskService, { type ParcelRequest } from "../../services/frontdeskService";
import { DeliveryLocationPicker, type DeliveryLocation } from "../../components/DeliveryLocationPicker";

export interface PickupRequestFormData {
  pickupAddress: string;
  pickupContactName: string;
  pickupContactPhone: string;
  deliveryAddress: string;
  recipientName: string;
  recipientPhone: string;
  parcelDescription: string;
  itemValue?: number;
  specialInstructions?: string;
  pickupCost?: number;
  deliveryCost?: number;
}

// The pickup minimum is the station's own charge (Branch Settings → Charges), not a fixed amount.
const DELIVERY_COST_MIN = 10;

const initialFormState: PickupRequestFormData = {
  pickupAddress: "",
  pickupContactName: "",
  pickupContactPhone: "",
  deliveryAddress: "",
  recipientName: "",
  recipientPhone: "",
  parcelDescription: "",
  itemValue: undefined,
  specialInstructions: "",
  // Left empty so the station's pickup charge fills it in once the station's settings load.
  pickupCost: undefined,
  deliveryCost: DELIVERY_COST_MIN,
};

export const PickupRequest = (): JSX.Element => {
  const { showToast } = useToast();
  const [form, setForm] = useState<PickupRequestFormData>(initialFormState);

  // Station pickup charge (handoff Part J). undefined = not configured yet (older backend):
  // keep the manual box. false = this station doesn't charge. true = pre-fill the amount.
  const { station } = useMyStation();
  const chargeMode: "manual" | "off" | "on" =
    station?.pickupChargeEnabled === true ? "on" : station?.pickupChargeEnabled === false ? "off" : "manual";
  const stationCharge = chargeMode === "on" ? Number(station?.pickupChargeAmount ?? 0) : undefined;
  // The station charge is the minimum: staff can charge more on a request, not less. Blank means "decide later".
  const pickupBelowMinimum = stationCharge !== undefined && form.pickupCost !== undefined && form.pickupCost < stationCharge;
  const freshForm = (): PickupRequestFormData => ({
    ...initialFormState,
    pickupCost: chargeMode === "on" ? stationCharge : chargeMode === "off" ? 0 : undefined,
  });
  useEffect(() => {
    // Apply the station default once settings load, unless staff already typed an amount.
    setForm((f) => (f.pickupCost === undefined || chargeMode === "off" ? { ...f, pickupCost: freshForm().pickupCost } : f));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chargeMode, stationCharge]);
  // Map pins for where the rider collects and where the parcel goes. Required when Google Maps works.
  const [pickupPin, setPickupPin] = useState<DeliveryLocation | null>(null);
  const [deliveryPin, setDeliveryPin] = useState<DeliveryLocation | null>(null);
  const [mapAvailable, setMapAvailable] = useState(true);
  // Point to point: the station's own location plays no part. Searches favour places near the other
  // pin once it's set, else near this device (only if location is already allowed; we never prompt).
  const [here, setHere] = useState<{ lat: number; lng: number } | undefined>(undefined);
  useEffect(() => {
    let live = true;
    navigator.permissions?.query({ name: "geolocation" as PermissionName })
      .then((st) => {
        if (st.state !== "granted" || !live) return;
        navigator.geolocation.getCurrentPosition((pos) => live && setHere({ lat: pos.coords.latitude, lng: pos.coords.longitude }), () => {}, { maximumAge: 600_000, timeout: 8000 });
      })
      .catch(() => {});
    return () => { live = false; };
  }, []);
  const pickupNear = useMemo(() => (deliveryPin ? { lat: deliveryPin.lat, lng: deliveryPin.lng } : here), [deliveryPin?.lat, deliveryPin?.lng, here]);
  const deliveryNear = useMemo(() => (pickupPin ? { lat: pickupPin.lat, lng: pickupPin.lng } : here), [pickupPin?.lat, pickupPin?.lng, here]);
  // Addresses filled in from a pin follow the pin when it changes; typed addresses are left alone.
  const autoAddress = useRef<{ pickup: string; delivery: string }>({ pickup: "", delivery: "" });

  // Suggested delivery price: the station's price table over the pickup → delivery distance.
  const [priceTable, setPriceTable] = useState<DeliveryPriceTable | null>(null);
  useEffect(() => {
    let live = true;
    pricingService.getTable().then((r) => { if (live && r.success) setPriceTable(r.data); }).catch(() => {});
    return () => { live = false; };
  }, []);
  const trip = tripQuote(priceTable, pickupPin, deliveryPin);
  const tripSamePlace = samePlace(pickupPin, deliveryPin);
  const lastSuggested = useRef<number | null>(null);
  useEffect(() => {
    if (!trip) return;
    const suggested = Math.max(DELIVERY_COST_MIN, trip.price);
    setForm((f) => (f.deliveryCost === undefined || f.deliveryCost === DELIVERY_COST_MIN || f.deliveryCost === lastSuggested.current ? { ...f, deliveryCost: suggested } : f));
    lastSuggested.current = suggested;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trip?.price]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitSuccess, setSubmitSuccess] = useState(false);

  const updateField = <K extends keyof PickupRequestFormData>(
    key: K,
    value: PickupRequestFormData[K]
  ) => {
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  const updatePhoneField = (key: "pickupContactPhone" | "recipientPhone", value: string) => {
    setForm((prev) => ({ ...prev, [key]: ghPhoneInput(value) }));
  };

  const validate = (): boolean => {
    if (!form.pickupAddress?.trim()) {
      showToast("Pickup address is required", "error");
      return false;
    }
    if (mapAvailable && !pickupPin) {
      showToast("Choose the pickup location: search a landmark or pin it on the map", "error");
      return false;
    }
    if (!form.pickupContactName?.trim()) {
      showToast("Pickup contact name is required", "error");
      return false;
    }
    if (!form.pickupContactPhone?.trim()) {
      showToast("Pickup contact phone is required", "error");
      return false;
    }
    if (!validatePhoneNumber(form.pickupContactPhone)) {
      showToast("Invalid phone number format. Use 0XXXXXXXXX or XXXXXXXXX", "error");
      return false;
    }
    if (!form.deliveryAddress?.trim()) {
      showToast("Delivery address is required", "error");
      return false;
    }
    if (mapAvailable && !deliveryPin) {
      showToast("Choose the delivery location: search a landmark or pin it on the map", "error");
      return false;
    }
    if (tripSamePlace) {
      showToast("The pickup and delivery points are the same place. Check both pins.", "error");
      return false;
    }
    if (!form.recipientName?.trim()) {
      showToast("Recipient name is required", "error");
      return false;
    }
    if (!form.recipientPhone?.trim()) {
      showToast("Recipient phone is required", "error");
      return false;
    }
    if (!validatePhoneNumber(form.recipientPhone)) {
      showToast("Invalid phone number format. Use 0XXXXXXXXX or XXXXXXXXX", "error");
      return false;
    }
    if (!form.parcelDescription?.trim()) {
      showToast("Parcel description is required", "error");
      return false;
    }
    if (pickupBelowMinimum) {
      showToast(`Pickup cost can't be less than this station's minimum of GHC ${stationCharge!.toFixed(2)}`, "error");
      return false;
    }
    if (form.deliveryCost !== undefined && form.deliveryCost < DELIVERY_COST_MIN) {
      showToast(`Delivery cost must be at least GHC ${DELIVERY_COST_MIN}`, "error");
      return false;
    }
    return true;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validate()) return;

    const userData = authService.getUser();
    const officeId = (userData as any)?.office?.id;

    if (!officeId) {
      showToast("Office ID not found. Please ensure you are logged in with a valid account.", "error");
      return;
    }

    setIsSubmitting(true);
    setSubmitSuccess(false);

    try {
      // Map the pickup form into the backend parcel payload
      // Phones are stored with +233 prefix (normalizePhoneNumber) and sent as-is
      const payload: ParcelRequest = {
        officeId,
        typeofParcel: "PICKUP",

        // Treat pickup contact as sender
        senderName: form.pickupContactName,
        senderPhoneNumber: form.pickupContactPhone,

        // Treat delivery contact as receiver
        receiverName: form.recipientName,
        receiverAddress: form.deliveryAddress,
        recieverPhoneNumber: form.recipientPhone,

        parcelDescription: form.parcelDescription,

        // Pickup / delivery specific fields
        pickupAddress: form.pickupAddress,
        pickupContactName: form.pickupContactName,
        pickupContactPhoneNumber: form.pickupContactPhone,
        pickupInstructions: form.specialInstructions,
        deliveryAddress: form.deliveryAddress,
        deliveryContactName: form.recipientName,
        deliveryContactPhoneNumber: form.recipientPhone,
        specialInstructions: form.specialInstructions,

        // Map pins (delivery: Part A fields; pickup: proposed Part A5 fields)
        ...(deliveryPin
          ? {
              receiverLatitude: deliveryPin.lat,
              receiverLongitude: deliveryPin.lng,
              receiverLocationName: deliveryPin.name,
              receiverPlaceId: deliveryPin.placeId,
              receiverLocationSource: deliveryPin.source,
            }
          : {}),
        ...(pickupPin
          ? {
              pickupLatitude: pickupPin.lat,
              pickupLongitude: pickupPin.lng,
              pickupLocationName: pickupPin.name,
              pickupPlaceId: pickupPin.placeId,
              pickupLocationSource: pickupPin.source,
            }
          : {}),

        // Costs and value (optional – leave undefined when blank)
        itemCost: form.itemValue,
        pickUpCost: form.pickupCost,
        deliveryCost: form.deliveryCost,

        // Default flags for a new pickup request
        homeDelivery: true,
        pod: false,
        delivered: false,
        pickedUp: false,
        parcelAssigned: false,
        fragile: false,
        itemOwnerPaid: false,
      };

      const response = await frontdeskService.addParcel(payload);

      if (response.success) {
        showToast("Pickup request submitted successfully. A rider will be assigned for collection.", "success");
        setSubmitSuccess(true);
        setForm(freshForm());
        setPickupPin(null);
        setDeliveryPin(null);
        autoAddress.current = { pickup: "", delivery: "" };
        lastSuggested.current = null;
      } else {
        showToast(response.message || "Failed to submit pickup request", "error");
      }
    } catch (error) {
      console.error("Pickup request error:", error);
      showToast("Failed to submit pickup request. Please try again.", "error");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleReset = () => {
    setForm(freshForm());
    setPickupPin(null);
    setDeliveryPin(null);
    autoAddress.current = { pickup: "", delivery: "" };
    lastSuggested.current = null;
    setSubmitSuccess(false);
  };

  return (
    <main className="flex-1">
      <div className="mx-auto flex max-w-7xl flex-col gap-6 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
        <Card className="rounded-lg border border-[#d1d1d1] bg-white shadow-sm">
          <CardContent className="p-6">
            <form onSubmit={handleSubmit} className="space-y-5">

              {/* Pickup & Delivery side by side */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">

                {/* Pickup Location */}
                <div className="space-y-3">
                  <div className="flex items-center gap-2 pb-2 border-b border-gray-200">
                    <MapPinIcon className="w-4 h-4 text-[#ea690c]" />
                    <h2 className="text-sm font-semibold text-neutral-800">Pickup Location</h2>
                  </div>
                  <div>
                    <Label htmlFor="pickupAddress" className="text-xs font-medium text-neutral-700">Address <span className="text-[#e22420]">*</span></Label>
                    <Input
                      id="pickupAddress"
                      placeholder="e.g. 123 Main Street, Accra"
                      value={form.pickupAddress}
                      onChange={(e) => updateField("pickupAddress", e.target.value)}
                      className="mt-1 border border-[#d1d1d1] h-9 text-sm"
                    />
                  </div>
                  <div>
                    <p className="text-xs font-medium text-neutral-700 mb-1">Pickup point on map {mapAvailable && <span className="text-[#e22420]">*</span>}</p>
                    <DeliveryLocationPicker
                      value={pickupPin}
                      near={pickupNear}
                      onChange={(loc) => {
                        setPickupPin(loc);
                        const cur = form.pickupAddress.trim();
                        if (loc && (!cur || cur === autoAddress.current.pickup)) {
                          autoAddress.current.pickup = loc.address || loc.name;
                          updateField("pickupAddress", autoAddress.current.pickup);
                        }
                      }}
                      onAvailabilityChange={setMapAvailable}
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <Label htmlFor="pickupContactName" className="text-xs font-medium text-neutral-700">Contact Name <span className="text-[#e22420]">*</span></Label>
                      <Input
                        id="pickupContactName"
                        placeholder="Person at pickup"
                        value={form.pickupContactName}
                        onChange={(e) => updateField("pickupContactName", e.target.value)}
                        className="mt-1 border border-[#d1d1d1] h-9 text-sm"
                      />
                    </div>
                    <div>
                      <Label htmlFor="pickupContactPhone" className="text-xs font-medium text-neutral-700">Phone <span className="text-[#e22420]">*</span></Label>
                      <div className="relative mt-1">
                        <span className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-500 text-xs pointer-events-none z-10">+233</span>
                        <Input
                          id="pickupContactPhone"
                          type="tel"
                          value={form.pickupContactPhone.replace(/^\+233/, "")}
                          onChange={(e) => updatePhoneField("pickupContactPhone", e.target.value)}
                          placeholder="24 123 4567"
                          inputMode="tel"
                          autoComplete="off"
                          className="pl-12 border border-[#d1d1d1] h-9 text-sm"
                        />
                      </div>
                    </div>
                  </div>
                </div>

                {/* Delivery Location */}
                <div className="space-y-3">
                  <div className="flex items-center gap-2 pb-2 border-b border-gray-200">
                    <TruckIcon className="w-4 h-4 text-[#ea690c]" />
                    <h2 className="text-sm font-semibold text-neutral-800">Delivery Location</h2>
                  </div>
                  <div>
                    <Label htmlFor="deliveryAddress" className="text-xs font-medium text-neutral-700">Address <span className="text-[#e22420]">*</span></Label>
                    <Input
                      id="deliveryAddress"
                      placeholder="e.g. 45 Oak Avenue, Kumasi"
                      value={form.deliveryAddress}
                      onChange={(e) => updateField("deliveryAddress", e.target.value)}
                      className="mt-1 border border-[#d1d1d1] h-9 text-sm"
                    />
                  </div>
                  <div>
                    <p className="text-xs font-medium text-neutral-700 mb-1">Delivery point on map {mapAvailable && <span className="text-[#e22420]">*</span>}</p>
                    <DeliveryLocationPicker
                      value={deliveryPin}
                      near={deliveryNear}
                      onChange={(loc) => {
                        setDeliveryPin(loc);
                        const cur = form.deliveryAddress.trim();
                        if (loc && (!cur || cur === autoAddress.current.delivery)) {
                          autoAddress.current.delivery = loc.address || loc.name;
                          updateField("deliveryAddress", autoAddress.current.delivery);
                        }
                      }}
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <Label htmlFor="recipientName" className="text-xs font-medium text-neutral-700">Recipient Name <span className="text-[#e22420]">*</span></Label>
                      <Input
                        id="recipientName"
                        placeholder="Person receiving"
                        value={form.recipientName}
                        onChange={(e) => updateField("recipientName", e.target.value)}
                        className="mt-1 border border-[#d1d1d1] h-9 text-sm"
                      />
                    </div>
                    <div>
                      <Label htmlFor="recipientPhone" className="text-xs font-medium text-neutral-700">Phone <span className="text-[#e22420]">*</span></Label>
                      <div className="relative mt-1">
                        <span className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-500 text-xs pointer-events-none z-10">+233</span>
                        <Input
                          id="recipientPhone"
                          type="tel"
                          value={form.recipientPhone.replace(/^\+233/, "")}
                          onChange={(e) => updatePhoneField("recipientPhone", e.target.value)}
                          placeholder="24 123 4567"
                          inputMode="tel"
                          autoComplete="off"
                          className="pl-12 border border-[#d1d1d1] h-9 text-sm"
                        />
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {pickupPin && deliveryPin && (
                <div className={`flex flex-wrap items-center gap-x-2 gap-y-1 rounded-md px-3 py-2 text-xs ${tripSamePlace ? "bg-red-50 text-red-700" : "bg-orange-50 text-neutral-700"}`}>
                  <MapPinIcon className="h-3.5 w-3.5 text-[#ea690c]" />
                  {tripSamePlace ? (
                    <span>The pickup and delivery points are the same place. Check both pins.</span>
                  ) : (
                    <span>
                      Pickup <b>{pickupPin.name}</b> → delivery <b>{deliveryPin.name}</b>: about {tripKm(pickupPin, deliveryPin)} km by road (estimated).
                    </span>
                  )}
                </div>
              )}

              <hr className="border-gray-200" />

              {/* Parcel Details & Costs side by side */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">

                {/* Parcel Details */}
                <div className="space-y-3">
                  <div className="flex items-center gap-2 pb-2 border-b border-gray-200">
                    <PackageIcon className="w-4 h-4 text-[#ea690c]" />
                    <h2 className="text-sm font-semibold text-neutral-800">Parcel Details</h2>
                  </div>
                  <div>
                    <Label htmlFor="parcelDescription" className="text-xs font-medium text-neutral-700">Description <span className="text-[#e22420]">*</span></Label>
                    <Input
                      id="parcelDescription"
                      placeholder="e.g. Documents, Electronics, Clothing"
                      value={form.parcelDescription}
                      onChange={(e) => updateField("parcelDescription", e.target.value)}
                      className="mt-1 border border-[#d1d1d1] h-9 text-sm"
                    />
                  </div>
                  <div>
                    <Label htmlFor="itemValue" className="text-xs font-medium text-neutral-700">Item Value (GHC)</Label>
                    <CostInput
                      id="itemValue"
                      value={form.itemValue}
                      onChange={(v) => updateField("itemValue", v)}
                      placeholder="Optional"
                      allowClear
                      className="mt-1"
                      inputClassName="border border-[#d1d1d1] h-9 text-sm"
                    />
                  </div>
                  <div>
                    <Label htmlFor="specialInstructions" className="text-xs font-medium text-neutral-700">Special Instructions</Label>
                    <Textarea
                      id="specialInstructions"
                      placeholder="Any special handling or access instructions"
                      value={form.specialInstructions ?? ""}
                      onChange={(e) => updateField("specialInstructions", e.target.value)}
                      className="mt-1 border border-[#d1d1d1] text-sm min-h-[72px]"
                      rows={3}
                    />
                  </div>
                </div>

                {/* Costs */}
                <div className="space-y-3">
                  <div className="pb-2 border-b border-gray-200">
                    <h2 className="text-sm font-semibold text-neutral-800">Costs</h2>
                    <p className="text-xs text-gray-500 mt-0.5">Leave blank if to be determined later</p>
                  </div>
                  {chargeMode === "off" ? (
                    <div className="rounded-md bg-gray-50 px-3 py-2 text-xs text-gray-600">
                      This station doesn't charge for pickups.
                    </div>
                  ) : (
                  <div>
                    <Label htmlFor="pickupCost" className="text-xs font-medium text-neutral-700">Pickup Cost (GHC)</Label>
                    <CostInput
                      id="pickupCost"
                      value={form.pickupCost}
                      onChange={(v) => updateField("pickupCost", v)}
                      placeholder="Optional"
                      min={stationCharge ?? 0}
                      allowClear
                      className="mt-1"
                      inputClassName="border border-[#d1d1d1] h-9 text-sm"
                    />
                    {chargeMode === "on" && (
                      <p className={`text-[11px] mt-1 ${pickupBelowMinimum ? "text-red-600" : "text-gray-500"}`}>
                        {pickupBelowMinimum
                          ? `Below this station's minimum pickup charge of GHC ${stationCharge!.toFixed(2)}, set in Branch Settings.`
                          : form.pickupCost === undefined
                          ? `Left blank, to be set later. This station's minimum is GHC ${stationCharge!.toFixed(2)}.`
                          : form.pickupCost === stationCharge
                          ? `This station's minimum pickup charge (GHC ${stationCharge!.toFixed(2)}), set in Branch Settings. You can charge more for this request.`
                          : `Raised from the station's minimum of GHC ${stationCharge!.toFixed(2)}.`}
                      </p>
                    )}
                  </div>
                  )}
                  <div>
                    <Label htmlFor="deliveryCost" className="text-xs font-medium text-neutral-700">Delivery Cost (GHC)</Label>
                    <CostInput
                      id="deliveryCost"
                      value={form.deliveryCost}
                      onChange={(v) => updateField("deliveryCost", v)}
                      placeholder="Optional"
                      min={DELIVERY_COST_MIN}
                      allowClear
                      className="mt-1"
                      inputClassName="border border-[#d1d1d1] h-9 text-sm"
                    />
                    {trip && !tripSamePlace && (
                      <p className="text-[11px] mt-1 text-gray-500">
                        Suggested GHC {Math.max(DELIVERY_COST_MIN, trip.price).toFixed(2)} for {trip.distanceKm} km from the pickup point to the delivery point (this station's delivery prices).
                        {lastSuggested.current != null && form.deliveryCost !== lastSuggested.current && form.deliveryCost !== undefined && (
                          <button type="button" className="ml-1 text-[#ea690c] underline" onClick={() => updateField("deliveryCost", lastSuggested.current!)}>Use it</button>
                        )}
                      </p>
                    )}
                  </div>
                </div>
              </div>

              {/* Success message */}
              {submitSuccess && (
                <div className="flex items-center gap-3 p-3 bg-green-50 border border-green-200 rounded-lg">
                  <CheckCircleIcon className="w-5 h-5 text-green-600 flex-shrink-0" />
                  <p className="text-sm text-green-800">Pickup request submitted. A rider will be assigned for collection.</p>
                </div>
              )}

              {/* Actions */}
              <div className="flex gap-3 justify-end pt-2">
                <Button type="button" variant="outline" onClick={handleReset} className="border border-[#d1d1d1] h-9 text-sm">
                  Reset
                </Button>
                <Button type="submit" disabled={isSubmitting} className="bg-[#ea690c] text-white hover:bg-[#ea690c]/90 h-9 text-sm">
                  {isSubmitting ? <><Loader className="w-4 h-4 animate-spin mr-2" />Submitting...</> : "Submit Pickup Request"}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      </div>
    </main>
  );
};
