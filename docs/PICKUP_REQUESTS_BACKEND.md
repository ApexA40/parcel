# Pickup requests: collect first, then deliver

Hi. Pickup requests now go from one point to another in the app. The rider is sent to the pickup point first, marks the parcel collected, and only then goes to the recipient. The station's location plays no part in this. Three things on the backend make it work.

## 1. Send the pickup fields to the rider

`GET /api-rider/assignments` returns `ParcelInfo` for each parcel. Please make sure these are filled in for pickup requests (they're already in the schema):

`typeofParcel`, `pickedUp`, `pickupAddress`, `pickupLatitude`, `pickupLongitude`, `pickupLocationName`, `pickupContactName`, `pickupContactPhoneNumber`, `pickupInstructions`

The same fields are needed in `GET /api-frontdesk/parcels/home-delivery`, so the manager's route plan can add the pickup stop.

## 2. "Collected" from the rider

When the rider collects the parcel, the app sends:

```
PUT /api-rider/assignments/{assignmentId}/status
{ "status": "PICKED_UP", "parcelId": "<parcelId>" }
```

For a parcel with `typeofParcel: "PICKUP"`, please:
- set the parcel's `pickedUp` to `true`;
- keep the assignment open (it isn't delivered yet);
- keep returning the parcel to the rider, with `pickedUp: true`, until it's delivered or returned.

The app treats a pickup request as collected when `pickedUp` is `true` or the assignment status is `PICKED_UP`.

## 3. Pickup stops in route plans

When a manager assigns a pickup request that hasn't been collected, the route plan has two stops for that parcel: `pickup:<parcelId>` for the pickup point, then `<parcelId>` for the delivery. These appear in `routePlan.stopOrder` and in `legs` (`from` / `to`).

Please store and return these ids exactly as sent. The parcel ids sent for the assignment itself (`parcelIds`) are unchanged.

## How to check

1. Create a pickup request with both points pinned, and assign it to a rider.
2. In the rider app, the job shows "Collect from …" and its directions go to the pickup pin.
3. Tap **Collected**. The assignment list then returns the parcel with `pickedUp: true`, and the job shows the recipient and the delivery pin.
4. Tap **Delivered** to finish as usual.
