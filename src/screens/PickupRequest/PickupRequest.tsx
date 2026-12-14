commit 8a3efad8aee7e8b3a29f2e65f1527d5c4325d2f4
Author: ApexA40 <agyinjohn97@gmail.com>
Date:   Mon Dec 14 06:59:05 2026 +0000

    SaaS migration: Phases 1-5 complete + pickup cost minimum
    
    - Fix Login.tsx: correct post-login redirects for all roles (SUPER_ADMIN, MANAGER, FRONTDESK, CALLER)
    - Fix Navbar: replace all old-path routeTitles with new shell-prefixed paths, make account menu shell-aware
    - Phase 4: Add BranchSettings screen (/parcel/settings, /delivery/settings)
    - Phase 4: Add TenantSettings screen (/admin/settings)
    - Phase 5: Add TenantManagement screen (/admin/tenants)
    - Phase 5: Add CrossTenantAnalytics screen (/admin/analytics)
    - Wire all new screens into App.tsx routes
    - CostInput: add min prop to enforce minimum value
    - PickupRequest: set default pickup/delivery cost to minimum (GHC 10), enforce minimum on input

diff --git a/src/screens/PickupRequest/PickupRequest.tsx b/src/screens/PickupRequest/PickupRequest.tsx
index 6534324..a9e9b1f 100644
--- a/src/screens/PickupRequest/PickupRequest.tsx
+++ b/src/screens/PickupRequest/PickupRequest.tsx
@@ -1,5 +1,4 @@
-import { useMyStation } from "../../hooks/useMyStation";
-import { useEffect, useState } from "react";
+import { useState } from "react";
 import {
   MapPinIcon,
   PackageIcon,
@@ -17,7 +16,6 @@ import { useToast } from "../../components/ui/toast";
 import { validatePhoneNumber, normalizePhoneNumber } from "../../utils/dataHelpers";
 import authService from "../../services/authService";
 import frontdeskService, { type ParcelRequest } from "../../services/frontdeskService";
-import { DeliveryLocationPicker, type DeliveryLocation } from "../../components/DeliveryLocationPicker";
 
 export interface PickupRequestFormData {
   pickupAddress: string;
@@ -31,8 +29,13 @@ export interface PickupRequestFormData {
   specialInstructions?: string;
   pickupCost?: number;
   deliveryCost?: number;
+  preferredPickupDate?: string;
+  preferredPickupTime?: string;
 }
 
+const PICKUP_COST_MIN = 10;
+const DELIVERY_COST_MIN = 10;
+
 const initialFormState: PickupRequestFormData = {
   pickupAddress: "",
   pickupContactName: "",
@@ -43,34 +46,15 @@ const initialFormState: PickupRequestFormData = {
   parcelDescription: "",
   itemValue: undefined,
   specialInstructions: "",
-  pickupCost: undefined,
-  deliveryCost: undefined,
+  pickupCost: PICKUP_COST_MIN,
+  deliveryCost: DELIVERY_COST_MIN,
+  preferredPickupDate: "",
+  preferredPickupTime: "",
 };
 
 export const PickupRequest = (): JSX.Element => {
   const { showToast } = useToast();
   const [form, setForm] = useState<PickupRequestFormData>(initialFormState);
-
-  // Station pickup charge (handoff Part J). undefined = not configured yet (older backend):
-  // keep the manual box. false = this station doesn't charge. true = pre-fill the amount.
-  const { station } = useMyStation();
-  const chargeMode: "manual" | "off" | "on" =
-    station?.pickupChargeEnabled === true ? "on" : station?.pickupChargeEnabled === false ? "off" : "manual";
-  const stationCharge = chargeMode === "on" ? Number(station?.pickupChargeAmount ?? 0) : undefined;
-  const freshForm = (): PickupRequestFormData => ({
-    ...initialFormState,
-    pickupCost: chargeMode === "on" ? stationCharge : chargeMode === "off" ? 0 : undefined,
-  });
-  useEffect(() => {
-    // Apply the station default once settings load, unless staff already typed an amount.
-    setForm((f) => (f.pickupCost === undefined || chargeMode === "off" ? { ...f, pickupCost: freshForm().pickupCost } : f));
-    // eslint-disable-next-line react-hooks/exhaustive-deps
-  }, [chargeMode, stationCharge]);
-  // Map pins for where the rider collects and where the parcel goes. Required when Google Maps works.
-  const [pickupPin, setPickupPin] = useState<DeliveryLocation | null>(null);
-  const [deliveryPin, setDeliveryPin] = useState<DeliveryLocation | null>(null);
-  const [mapAvailable, setMapAvailable] = useState(true);
-  const near = station?.latitude != null && station?.longitude != null ? { lat: station.latitude, lng: station.longitude } : undefined;
   const [isSubmitting, setIsSubmitting] = useState(false);
   const [submitSuccess, setSubmitSuccess] = useState(false);
 
@@ -92,10 +76,6 @@ export const PickupRequest = (): JSX.Element => {
       showToast("Pickup address is required", "error");
       return false;
     }
-    if (mapAvailable && !pickupPin) {
-      showToast("Choose the pickup location: search a landmark or pin it on the map", "error");
-      return false;
-    }
     if (!form.pickupContactName?.trim()) {
       showToast("Pickup contact name is required", "error");
       return false;
@@ -112,10 +92,6 @@ export const PickupRequest = (): JSX.Element => {
       showToast("Delivery address is required", "error");
       return false;
     }
-    if (mapAvailable && !deliveryPin) {
-      showToast("Choose the delivery location: search a landmark or pin it on the map", "error");
-      return false;
-    }
     if (!form.recipientName?.trim()) {
       showToast("Recipient name is required", "error");
       return false;
@@ -178,26 +154,6 @@ export const PickupRequest = (): JSX.Element => {
         deliveryContactPhoneNumber: form.recipientPhone,
         specialInstructions: form.specialInstructions,
 
-        // Map pins (delivery: Part A fields; pickup: proposed Part A5 fields)
-        ...(deliveryPin
-          ? {
-              receiverLatitude: deliveryPin.lat,
-              receiverLongitude: deliveryPin.lng,
-              receiverLocationName: deliveryPin.name,
-              receiverPlaceId: deliveryPin.placeId,
-              receiverLocationSource: deliveryPin.source,
-            }
-          : {}),
-        ...(pickupPin
-          ? {
-              pickupLatitude: pickupPin.lat,
-              pickupLongitude: pickupPin.lng,
-              pickupLocationName: pickupPin.name,
-              pickupPlaceId: pickupPin.placeId,
-              pickupLocationSource: pickupPin.source,
-            }
-          : {}),
-
         // Costs and value (optional – leave undefined when blank)
         itemCost: form.itemValue,
         pickUpCost: form.pickupCost,
@@ -218,9 +174,7 @@ export const PickupRequest = (): JSX.Element => {
       if (response.success) {
         showToast("Pickup request submitted successfully. A rider will be assigned for collection.", "success");
         setSubmitSuccess(true);
-        setForm(freshForm());
-        setPickupPin(null);
-        setDeliveryPin(null);
+        setForm(initialFormState);
       } else {
         showToast(response.message || "Failed to submit pickup request", "error");
       }
@@ -233,159 +187,160 @@ export const PickupRequest = (): JSX.Element => {
   };
 
   const handleReset = () => {
-    setForm(freshForm());
-    setPickupPin(null);
-    setDeliveryPin(null);
+    setForm(initialFormState);
     setSubmitSuccess(false);
   };
 
   return (
-    <main className="flex-1">
-      <div className="mx-auto flex max-w-7xl flex-col gap-6 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
+    <div className="w-full">
+      <div className="flex w-full flex-col gap-6 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
         <Card className="rounded-lg border border-[#d1d1d1] bg-white shadow-sm">
-          <CardContent className="p-6">
-            <form onSubmit={handleSubmit} className="space-y-5">
-
-              {/* Pickup & Delivery side by side */}
-              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
-
-                {/* Pickup Location */}
-                <div className="space-y-3">
-                  <div className="flex items-center gap-2 pb-2 border-b border-gray-200">
-                    <MapPinIcon className="w-4 h-4 text-[#ea690c]" />
-                    <h2 className="text-sm font-semibold text-neutral-800">Pickup Location</h2>
-                  </div>
-                  <div>
-                    <Label htmlFor="pickupAddress" className="text-xs font-medium text-neutral-700">Address <span className="text-[#e22420]">*</span></Label>
+          <CardContent className="p-4 sm:p-6 lg:p-8">
+            <div className="mb-6">
+              <h1 className="text-2xl sm:text-3xl font-bold text-neutral-800 mb-1">
+                Pickup Request
+              </h1>
+              <p className="text-sm text-gray-600">
+                Request pickup of a parcel from one location for delivery to another. This is for parcels we need to collect, not ones already at our station.
+              </p>
+            </div>
+
+            <form onSubmit={handleSubmit} className="space-y-6">
+              {/* Pickup Location */}
+              <section>
+                <div className="flex items-center gap-2 mb-4">
+                  <MapPinIcon className="w-5 h-5 text-[#ea690c]" />
+                  <h2 className="text-lg font-semibold text-neutral-800">Pickup Location</h2>
+                </div>
+                <p className="text-sm text-gray-600 mb-4">Where should we pick up the parcel from?</p>
+                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
+                  <div className="sm:col-span-2 lg:col-span-4">
+                    <Label htmlFor="pickupAddress" className="text-neutral-800">Pickup Address *</Label>
                     <Input
                       id="pickupAddress"
                       placeholder="e.g. 123 Main Street, Accra"
                       value={form.pickupAddress}
                       onChange={(e) => updateField("pickupAddress", e.target.value)}
-                      className="mt-1 border border-[#d1d1d1] h-9 text-sm"
+                      className="mt-1 border border-[#d1d1d1]"
                     />
                   </div>
                   <div>
-                    <p className="text-xs font-medium text-neutral-700 mb-1">Pickup point on map {mapAvailable && <span className="text-[#e22420]">*</span>}</p>
-                    <DeliveryLocationPicker
-                      value={pickupPin}
-                      near={near}
-                      onChange={(loc) => {
-                        setPickupPin(loc);
-                        if (loc && !form.pickupAddress.trim()) updateField("pickupAddress", loc.address || loc.name);
-                      }}
-                      onAvailabilityChange={setMapAvailable}
+                    <Label htmlFor="pickupContactName" className="text-neutral-800">Contact Name at Pickup *</Label>
+                    <Input
+                      id="pickupContactName"
+                      placeholder="Person at pickup location"
+                      value={form.pickupContactName}
+                      onChange={(e) => updateField("pickupContactName", e.target.value)}
+                      className="mt-1 border border-[#d1d1d1]"
                     />
                   </div>
-                  <div className="grid grid-cols-2 gap-3">
-                    <div>
-                      <Label htmlFor="pickupContactName" className="text-xs font-medium text-neutral-700">Contact Name <span className="text-[#e22420]">*</span></Label>
+                  <div className="flex flex-col flex-1 items-start gap-2">
+                    <div className="flex items-center gap-1.5">
+                      <Label
+                        htmlFor="pickupContactPhone"
+                        className="[font-family:'Lato',Helvetica] font-semibold text-neutral-800 text-base leading-6"
+                      >
+                        Contact Phone number
+                      </Label>
+                      <span className="text-sm font-semibold text-[#e22420]">*</span>
+                    </div>
+                    <div className="relative w-full">
+                      <span className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-500 text-sm font-medium pointer-events-none z-10">
+                        +233
+                      </span>
                       <Input
-                        id="pickupContactName"
-                        placeholder="Person at pickup"
-                        value={form.pickupContactName}
-                        onChange={(e) => updateField("pickupContactName", e.target.value)}
-                        className="mt-1 border border-[#d1d1d1] h-9 text-sm"
+                        id="pickupContactPhone"
+                        type="tel"
+                        value={form.pickupContactPhone.startsWith("+233") ? form.pickupContactPhone.substring(4) : form.pickupContactPhone}
+                        onChange={(e) => updatePhoneField("pickupContactPhone", e.target.value)}
+                        placeholder="0XXXXXXXXX or XXXXXXXXX"
+                        className="pl-14 pr-3 w-full rounded-lg border border-[#d1d1d1] bg-white py-2.5 [font-family:'Lato',Helvetica] font-normal text-neutral-700 placeholder:text-[#b0b0b0] focus:outline-none focus:ring-2 focus:ring-[#ea690c] focus:border-[#ea690c]"
+                        maxLength={10}
                       />
                     </div>
-                    <div>
-                      <Label htmlFor="pickupContactPhone" className="text-xs font-medium text-neutral-700">Phone <span className="text-[#e22420]">*</span></Label>
-                      <div className="relative mt-1">
-                        <span className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-500 text-xs pointer-events-none z-10">+233</span>
-                        <Input
-                          id="pickupContactPhone"
-                          type="tel"
-                          value={form.pickupContactPhone.replace(/^\+233/, "")}
-                          onChange={(e) => updatePhoneField("pickupContactPhone", e.target.value)}
-                          placeholder="XXXXXXXXX"
-                          className="pl-12 border border-[#d1d1d1] h-9 text-sm"
-                          maxLength={10}
-                        />
-                      </div>
-                    </div>
                   </div>
                 </div>
+              </section>
 
-                {/* Delivery Location */}
-                <div className="space-y-3">
-                  <div className="flex items-center gap-2 pb-2 border-b border-gray-200">
-                    <TruckIcon className="w-4 h-4 text-[#ea690c]" />
-                    <h2 className="text-sm font-semibold text-neutral-800">Delivery Location</h2>
-                  </div>
-                  <div>
-                    <Label htmlFor="deliveryAddress" className="text-xs font-medium text-neutral-700">Address <span className="text-[#e22420]">*</span></Label>
+              <hr className="border-gray-200" />
+
+              {/* Delivery Location */}
+              <section>
+                <div className="flex items-center gap-2 mb-4">
+                  <TruckIcon className="w-5 h-5 text-[#ea690c]" />
+                  <h2 className="text-lg font-semibold text-neutral-800">Delivery Location</h2>
+                </div>
+                <p className="text-sm text-gray-600 mb-4">Where should we deliver the parcel to?</p>
+                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
+                  <div className="sm:col-span-2 lg:col-span-4">
+                    <Label htmlFor="deliveryAddress" className="text-neutral-800">Delivery Address *</Label>
                     <Input
                       id="deliveryAddress"
                       placeholder="e.g. 45 Oak Avenue, Kumasi"
                       value={form.deliveryAddress}
                       onChange={(e) => updateField("deliveryAddress", e.target.value)}
-                      className="mt-1 border border-[#d1d1d1] h-9 text-sm"
+                      className="mt-1 border border-[#d1d1d1]"
                     />
                   </div>
                   <div>
-                    <p className="text-xs font-medium text-neutral-700 mb-1">Delivery point on map {mapAvailable && <span className="text-[#e22420]">*</span>}</p>
-                    <DeliveryLocationPicker
-                      value={deliveryPin}
-                      near={near}
-                      onChange={(loc) => {
-                        setDeliveryPin(loc);
-                        if (loc && !form.deliveryAddress.trim()) updateField("deliveryAddress", loc.address || loc.name);
-                      }}
+                    <Label htmlFor="recipientName" className="text-neutral-800">Recipient Name *</Label>
+                    <Input
+                      id="recipientName"
+                      placeholder="Person receiving the parcel"
+                      value={form.recipientName}
+                      onChange={(e) => updateField("recipientName", e.target.value)}
+                      className="mt-1 border border-[#d1d1d1]"
                     />
                   </div>
-                  <div className="grid grid-cols-2 gap-3">
-                    <div>
-                      <Label htmlFor="recipientName" className="text-xs font-medium text-neutral-700">Recipient Name <span className="text-[#e22420]">*</span></Label>
+                  <div className="flex flex-col flex-1 items-start gap-2">
+                    <div className="flex items-center gap-1.5">
+                      <Label
+                        htmlFor="recipientPhone"
+                        className="[font-family:'Lato',Helvetica] font-semibold text-neutral-800 text-base leading-6"
+                      >
+                        Recipient Phone number
+                      </Label>
+                      <span className="text-sm font-semibold text-[#e22420]">*</span>
+                    </div>
+                    <div className="relative w-full">
+                      <span className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-500 text-sm font-medium pointer-events-none z-10">
+                        +233
+                      </span>
                       <Input
-                        id="recipientName"
-                        placeholder="Person receiving"
-                        value={form.recipientName}
-                        onChange={(e) => updateField("recipientName", e.target.value)}
-                        className="mt-1 border border-[#d1d1d1] h-9 text-sm"
+                        id="recipientPhone"
+                        type="tel"
+                        value={form.recipientPhone.startsWith("+233") ? form.recipientPhone.substring(4) : form.recipientPhone}
+                        onChange={(e) => updatePhoneField("recipientPhone", e.target.value)}
+                        placeholder="0XXXXXXXXX or XXXXXXXXX"
+                        className="pl-14 pr-3 w-full rounded-lg border border-[#d1d1d1] bg-white py-2.5 [font-family:'Lato',Helvetica] font-normal text-neutral-700 placeholder:text-[#b0b0b0] focus:outline-none focus:ring-2 focus:ring-[#ea690c] focus:border-[#ea690c]"
+                        maxLength={10}
                       />
                     </div>
-                    <div>
-                      <Label htmlFor="recipientPhone" className="text-xs font-medium text-neutral-700">Phone <span className="text-[#e22420]">*</span></Label>
-                      <div className="relative mt-1">
-                        <span className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-500 text-xs pointer-events-none z-10">+233</span>
-                        <Input
-                          id="recipientPhone"
-                          type="tel"
-                          value={form.recipientPhone.replace(/^\+233/, "")}
-                          onChange={(e) => updatePhoneField("recipientPhone", e.target.value)}
-                          placeholder="XXXXXXXXX"
-                          className="pl-12 border border-[#d1d1d1] h-9 text-sm"
-                          maxLength={10}
-                        />
-                      </div>
-                    </div>
                   </div>
                 </div>
-              </div>
+              </section>
 
               <hr className="border-gray-200" />
 
-              {/* Parcel Details & Costs side by side */}
-              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
-
-                {/* Parcel Details */}
-                <div className="space-y-3">
-                  <div className="flex items-center gap-2 pb-2 border-b border-gray-200">
-                    <PackageIcon className="w-4 h-4 text-[#ea690c]" />
-                    <h2 className="text-sm font-semibold text-neutral-800">Parcel Details</h2>
-                  </div>
-                  <div>
-                    <Label htmlFor="parcelDescription" className="text-xs font-medium text-neutral-700">Description <span className="text-[#e22420]">*</span></Label>
+              {/* Parcel Details */}
+              <section>
+                <div className="flex items-center gap-2 mb-4">
+                  <PackageIcon className="w-5 h-5 text-[#ea690c]" />
+                  <h2 className="text-lg font-semibold text-neutral-800">Parcel Details</h2>
+                </div>
+                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
+                  <div className="sm:col-span-2 lg:col-span-4">
+                    <Label htmlFor="parcelDescription" className="text-neutral-800">Parcel Description *</Label>
                     <Input
                       id="parcelDescription"
                       placeholder="e.g. Documents, Electronics, Clothing"
                       value={form.parcelDescription}
                       onChange={(e) => updateField("parcelDescription", e.target.value)}
-                      className="mt-1 border border-[#d1d1d1] h-9 text-sm"
+                      className="mt-1 border border-[#d1d1d1]"
                     />
                   </div>
                   <div>
-                    <Label htmlFor="itemValue" className="text-xs font-medium text-neutral-700">Item Value (GHC)</Label>
+                    <Label htmlFor="itemValue" className="text-neutral-800">Item Value (GHC)</Label>
                     <CostInput
                       id="itemValue"
                       value={form.itemValue}
@@ -393,89 +348,107 @@ export const PickupRequest = (): JSX.Element => {
                       placeholder="Optional"
                       allowClear
                       className="mt-1"
-                      inputClassName="border border-[#d1d1d1] h-9 text-sm"
+                      inputClassName="border border-[#d1d1d1]"
                     />
                   </div>
                   <div>
-                    <Label htmlFor="specialInstructions" className="text-xs font-medium text-neutral-700">Special Instructions</Label>
+                    <Label htmlFor="preferredPickupDate" className="text-neutral-800">Preferred Pickup Date</Label>
+                    <Input
+                      id="preferredPickupDate"
+                      type="date"
+                      value={form.preferredPickupDate}
+                      onChange={(e) => updateField("preferredPickupDate", e.target.value)}
+                      className="mt-1 border border-[#d1d1d1]"
+                    />
+                  </div>
+                  <div className="sm:col-span-2 lg:col-span-4">
+                    <Label htmlFor="specialInstructions" className="text-neutral-800">Special Instructions</Label>
                     <Textarea
                       id="specialInstructions"
-                      placeholder="Any special handling or access instructions"
+                      placeholder="Any special handling, access instructions, etc."
                       value={form.specialInstructions ?? ""}
                       onChange={(e) => updateField("specialInstructions", e.target.value)}
-                      className="mt-1 border border-[#d1d1d1] text-sm min-h-[72px]"
+                      className="mt-1 border border-[#d1d1d1] min-h-[80px]"
                       rows={3}
                     />
                   </div>
                 </div>
+              </section>
 
-                {/* Costs */}
-                <div className="space-y-3">
-                  <div className="pb-2 border-b border-gray-200">
-                    <h2 className="text-sm font-semibold text-neutral-800">Costs</h2>
-                    <p className="text-xs text-gray-500 mt-0.5">Leave blank if to be determined later</p>
-                  </div>
-                  {chargeMode === "off" ? (
-                    <div className="rounded-md bg-gray-50 px-3 py-2 text-xs text-gray-600">
-                      This station doesn't charge for pickups.
-                    </div>
-                  ) : (
+              <hr className="border-gray-200" />
+
+              {/* Costs */}
+              <section>
+                <h2 className="text-lg font-semibold text-neutral-800 mb-2">Costs</h2>
+                <p className="text-sm text-gray-600 mb-4">Minimum charge is GHC {PICKUP_COST_MIN}. You can increase the amount above the minimum.</p>
+                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                   <div>
-                    <Label htmlFor="pickupCost" className="text-xs font-medium text-neutral-700">Pickup Cost (GHC)</Label>
+                    <Label htmlFor="pickupCost" className="text-neutral-800">Pickup Cost (GHC)</Label>
                     <CostInput
                       id="pickupCost"
                       value={form.pickupCost}
                       onChange={(v) => updateField("pickupCost", v)}
-                      placeholder="Optional"
-                      allowClear
+                      min={PICKUP_COST_MIN}
                       className="mt-1"
-                      inputClassName="border border-[#d1d1d1] h-9 text-sm"
+                      inputClassName="border border-[#d1d1d1]"
                     />
-                    {chargeMode === "on" && (
-                      <p className="text-[11px] text-gray-500 mt-1">
-                        {form.pickupCost === stationCharge
-                          ? `Station pickup charge (GHC ${stationCharge!.toFixed(2)}), set in Branch Settings. You can change it for this request.`
-                          : `Changed from the station charge of GHC ${stationCharge!.toFixed(2)}.`}
-                      </p>
-                    )}
                   </div>
-                  )}
                   <div>
-                    <Label htmlFor="deliveryCost" className="text-xs font-medium text-neutral-700">Delivery Cost (GHC)</Label>
+                    <Label htmlFor="deliveryCost" className="text-neutral-800">Delivery Cost (GHC)</Label>
                     <CostInput
                       id="deliveryCost"
                       value={form.deliveryCost}
                       onChange={(v) => updateField("deliveryCost", v)}
-                      placeholder="Optional"
-                      allowClear
+                      min={DELIVERY_COST_MIN}
                       className="mt-1"
-                      inputClassName="border border-[#d1d1d1] h-9 text-sm"
+                      inputClassName="border border-[#d1d1d1]"
                     />
                   </div>
                 </div>
-              </div>
+              </section>
 
               {/* Success message */}
               {submitSuccess && (
-                <div className="flex items-center gap-3 p-3 bg-green-50 border border-green-200 rounded-lg">
-                  <CheckCircleIcon className="w-5 h-5 text-green-600 flex-shrink-0" />
-                  <p className="text-sm text-green-800">Pickup request submitted. A rider will be assigned for collection.</p>
+                <div className="flex items-center gap-3 p-4 bg-green-50 border border-green-200 rounded-lg">
+                  <CheckCircleIcon className="w-6 h-6 text-green-600 flex-shrink-0" />
+                  <div>
+                    <p className="font-semibold text-green-800">Pickup request submitted</p>
+                    <p className="text-sm text-green-700">
+                      The request has been recorded. A rider will be assigned to collect the parcel from the pickup location and deliver it.
+                    </p>
+                  </div>
                 </div>
               )}
 
               {/* Actions */}
-              <div className="flex gap-3 justify-end pt-2">
-                <Button type="button" variant="outline" onClick={handleReset} className="border border-[#d1d1d1] h-9 text-sm">
-                  Reset
+              <div className="flex flex-col sm:flex-row gap-3 justify-end pt-4">
+                <Button
+                  type="button"
+                  variant="outline"
+                  onClick={handleReset}
+                  className="border border-[#d1d1d1]"
+                >
+                  Reset Form
                 </Button>
-                <Button type="submit" disabled={isSubmitting} className="bg-[#ea690c] text-white hover:bg-[#ea690c]/90 h-9 text-sm">
-                  {isSubmitting ? <><Loader className="w-4 h-4 animate-spin mr-2" />Submitting...</> : "Submit Pickup Request"}
+                <Button
+                  type="submit"
+                  disabled={isSubmitting}
+                  className="bg-[#ea690c] text-white hover:bg-[#ea690c]/90"
+                >
+                  {isSubmitting ? (
+                    <>
+                      <Loader className="w-4 h-4 animate-spin mr-2" />
+                      Submitting...
+                    </>
+                  ) : (
+                    "Submit Pickup Request"
+                  )}
                 </Button>
               </div>
             </form>
           </CardContent>
         </Card>
       </div>
-    </main>
+    </div>
   );
 };
