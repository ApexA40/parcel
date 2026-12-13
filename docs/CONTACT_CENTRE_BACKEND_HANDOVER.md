# Contact centre: what the app needs from the backend

For the backend developer. The frontend for the contact centre is finished on sample data: the agent workspace, complaints, supervision, QA, scripts and templates (main spec), and calls through a phone provider (telephony spec). This note lists what the app expects from the server, and where we had to decide something the specs left open.

**The specs still apply.** [CONTACT_CENTRE_BACKEND_SPEC.md](CONTACT_CENTRE_BACKEND_SPEC.md) and [CONTACT_CENTRE_TELEPHONY_SPEC.md](CONTACT_CENTRE_TELEPHONY_SPEC.md) describe the behaviour. We updated both, alongside this note, wherever the app needed something different or more precise. Section 3 below lists every change, so you don't have to diff them.

---

## 1. How to see what the app expects

- **Run it on sample data:** `npm run dev:mock`, then log in with any password:

  | Phone | Role |
  |---|---|
  | 0200000001 | Admin (HQ, all stations) |
  | 0200000002 | Manager (one station, supervisor) |
  | 0200000004 | Call centre agent (Esi Addo) |

  Nothing leaves the browser in this mode. On the workspace, "Sample phone provider" can ring the agent with an incoming call, or make the provider fail.
- **Reference backend.** The sample backend runs in the browser and follows the specs. Use it as a worked example of each endpoint, including validation and error messages:
  - [src/mocks/contactMock.ts](../src/mocks/contactMock.ts): main spec;
  - [src/mocks/telephonyMock.ts](../src/mocks/telephonyMock.ts): calls, offers, queue, recordings.
- **Field names and types.** These files are the contract:
  - [src/utils/ccRules.ts](../src/utils/ccRules.ts): tasks, tickets, interactions, settings, outcomes;
  - [src/utils/ccCalls.ts](../src/utils/ccCalls.ts): `Call`, events, call figures, telephony settings;
  - [src/services/contactService.ts](../src/services/contactService.ts): every request and response shape.

  The rule functions in `ccRules.ts` (`dispositionProblems`, `settingsProblems`, `resolveProblems`, `kpisOf` and the others) are plain TypeScript. Port them as they are, so the server and the app agree.

---

## 2. What we need, in order

### Stage 1: the main spec (ticket part B)

Everything under `/api-call-center/contact`, with the Bearer token. Until these exist, the app stays on the old call-centre screens for everyone (`VITE_CONTACT_CENTRE` is off).

| Area | Endpoints the app calls |
|---|---|
| Settings | `GET /settings`, `PUT /settings` |
| Queue and tasks | `GET /queue`, `POST /queue/next`, `POST /tasks/{id}/claim`, `/release`, `/attempt`, `/cancel`, `POST /tasks` |
| Customers | `GET /lookup`, `GET /customers/{phone}`, `POST /interactions/inbound`, `GET /interactions`, `POST /messages` |
| Tickets | `GET /tickets`, `GET /tickets/{id}`, `POST /tickets`, `POST /tickets/{id}/notes`, `/assign`, `/status`, `/priority`, `/escalate`, `/resolve`, `/reopen`, `/csat` |
| Agents | `GET /agents`, `GET /agents/me`, `POST /agents/me/status` |
| Board and reports | `GET /board`, `GET /reports` |
| QA | `GET /qa`, `GET /qa/sample`, `POST /qa`, `POST /qa/{id}/acknowledge`, `/dispute`, `/decide` |
| Knowledge and templates | `GET /articles`, `POST /articles`, `PUT /articles/{id}`, `DELETE /articles/{id}`; the same for `/templates` |

Plus the jobs in section 5 of the main spec (queue work from failed deliveries, pre-delivery calls, storage reminders, follow-ups, claim expiry, SMS).

**Errors.** The app shows the server's `message` to the agent word for word, so write it for them ("Esi Addo is working on this.", not "Task locked"). For a 400, put field errors in `data` as `{ field: message }`; the app shows each one under its field. A 404 on any contact-centre path makes the app say "The contact centre isn't available on the server yet."

### Stage 2: calls through the phone provider

The provider is **Africa's Talking** (telephony spec, section 2). Section 8.4 of that spec maps each step onto its call instructions. The app works without this stage: agents call from their own phones and record the outcome, as today.

| Area | Endpoints the app calls |
|---|---|
| Agent | `GET /agents/me` (with the call fields below), `PUT /agents/me/device`, `POST /telephony/token` |
| Calls | `POST /calls/outbound`, `POST /calls/{id}/hangup`, `/hold`, `/decline`, `/recording`, `/digits` |
| Call records | `GET /calls`, `GET /calls/{id}`, `GET /calls/{id}/recording`, `GET /calls/{id}/voicemail`, `GET /calls/live`, `GET /calls/stats` |
| Station numbers | `GET /phone-lines`, `POST /phone-lines`, `PUT /phone-lines/{id}`, `DELETE /phone-lines/{id}` (HQ only) |
| Live events | WebSocket `/ws/contact` (section 3.3 below) |
| Existing endpoints | `callId` on `/tasks/{id}/attempt`, `/interactions/inbound` and `/tickets/{id}/notes` |

The provider's notification endpoints (`/api-call-center/telephony/hooks/...`) are server-to-server; the app never calls them.

The Africa's Talking browser kit is already in the app ([src/services/softphone/africastalking.ts](../src/services/softphone/africastalking.ts)). It starts when `/telephony/token` returns `provider: "africastalking"`. Once the test server issues real tokens, we'll make a test call together.

---

## 3. What we decided, and changed in the specs

### 3.1 Agent status and `GET /agents/me`

1. **Status stays `POST /agents/me/status`**, as in the main spec. The telephony spec said `PUT`; we changed it to `POST`.
2. **`GET /agents/me` is now defined in the main spec** (it was only mentioned). It returns the agent's `AgentRow` plus:
   - `device`: `{ mode: "BROWSER" | "PHONE", phone }`;
   - `currentCall`: see point 3;
   - `missedOffersInRow`: a number;
   - `statusNote`: set when the server changed the status, for example `"Missed two calls"`; otherwise `null`.
3. **`currentCall` is not only the live call.** It's the first of these that applies:
   1. the call the agent is on;
   2. the ended call whose outcome they haven't saved yet. Keep it until the outcome is saved, so that after a refresh, or a closed tab, the app shows the outcome form for it (telephony spec, section 10, already says this);
   3. a call ringing for them right now (`status: OFFERED`, `offeredTo` = them).

   Case 3 matters when the office network blocks the WebSocket. The app then polls `GET /agents/me` every 3 seconds, and that's the only way it learns a call is ringing.
4. **Claiming a task still sets the agent `ON_CALL`** (main spec), whether or not the call then goes through the provider. So an agent with a task open gets no incoming calls. `POST /calls/outbound` then sets `currentCallId`.

### 3.2 The `Call` record and related records

- **`Call` gains:**
  - `officeName`;
  - `taskKind`, so after a refresh the app can rebuild the call panel with the right outcomes for the task;
  - `ticketRef`, shown on the incoming-call banner;
  - `onHold` (true/false). The spec tracked hold only in `holdSeconds`; the app needs to know if the call is on hold now;
  - `offeredTo` and `offerExpiresAt`, for the countdown on the incoming-call banner.
- **`CcTask` gains `callId` and `hasVoicemail`.** A `CALLBACK` created from a missed incoming call carries the call, so the agent can play the voicemail before calling back.
- **`Interaction`:** `recordingUrl` in the main spec (section 2.2) is replaced by:
  - `callId`, `answered`, `talkSeconds`, `recordingAvailable`, `outcomeMismatch` (as the telephony spec says);
  - `recordingConsent`, so QA can say "Customer asked not to record" instead of "Not recorded".

  Never store or send the provider's link.
- **`tpl-missed-inbound`** joins the system templates that can't be deleted.

### 3.3 Live events (WebSocket)

- **How the app logs in.** Browsers can't set an `Authorization` header on a WebSocket, so the app's **first frame** is `{ "type": "auth", "token": "<Bearer token>" }`. Close the socket if the token is invalid, or if nothing arrives within 5 seconds.
- **Plain JSON, not STOMP.** One event per frame: `{ type, at, call?, agent?, queue? }`. If you'd rather use STOMP, tell us before you build it; it's a small change in [src/services/callEvents.ts](../src/services/callEvents.ts).
- **Payloads the spec didn't give:**
  - `agent.updated`: `agent: { agentId, status, since, note }`;
  - `queue.updated`: `queue: { officeId, waiting, longestWaitSeconds }`.
- **When the socket fails.** If it doesn't open within 5 seconds, the app polls `GET /agents/me` every 3 seconds, and tries the socket again every 60 seconds.

### 3.4 Offers to agents

- **One offer at a time.** Don't offer a second call to an agent whose phone is already ringing.
- **Declines count as misses.** A declined offer and an offer left ringing both count towards "two missed offers in a row", as the telephony spec says. Answering resets the count, and so does the agent setting themselves available.
- **When an agent becomes free, offer them the waiting calls.** Do it:
  - when they come back from break;
  - when they save an outcome;
  - when an offer to them ends.

  A caller who rang while the agent's phone was ringing for someone else should go to that agent as soon as it stops. An agent coming back from break may be offered a call they missed before; otherwise, at a one-agent station, that caller would wait until the time runs out.
- **A declined call needs no outcome.** It goes back to the queue. The agent never owned it, so `GET /calls/{id}` gives them 403.

### 3.5 Outcomes linked to a call

- **`POST /tickets/{id}/notes` accepts `callId` when `contacted` is false.** The agent called about a complaint and nobody answered: the note is linked to that call and logged as not reached.
- **Rules for `callId`** (all three endpoints):
  - the call must be the agent's own;
  - it must have ended: otherwise 409 "End the call before saving the outcome.";
  - it can have only one outcome: otherwise 409 "This call already has an outcome."

### 3.6 Recordings and voicemail

- **`GET /calls/{id}/voicemail`** is new, next to `/recording`.
  - Who: supervisors, and the agent who has claimed the callback task for that call (a missed call has no agent of its own).
  - If there's no voicemail: 404 with a JSON `{ message }`.
- **The app fetches audio with the Bearer token** and plays it from memory. Don't put tokens or signed links in a URL for the app.

### 3.7 Call figures

`GET /calls/stats` returns the figures in telephony spec 6.6, plus:
- `byStation[]`: the same figures, with `officeId` and `officeName`;
- `byAgent[]`: the same figures, with `agentId` and `name`.

The reports page shows a row for each. The shape is `CallStats` in `ccCalls.ts`.

`GET /calls` takes `agentId`, `officeId`, `direction`, `status`, `from`, `to` and `phone`, newest first. The app doesn't page yet. Return at most 200 rows, and tell us your paging format when you add one.

### 3.8 Settings checks

`settingsProblems` in `ccRules.ts` now checks the telephony settings. Please use the same limits, so the server and the app give the same answers:

| Field | Allowed |
|---|---|
| `ringTimeoutSeconds` | 10–60 |
| `offerSeconds` | 10–60 |
| `maxWaitSeconds` | 30–900 |
| `wrapUpSeconds` | 30–600 |
| `recordingRetentionDays` | 7–365 |
| `dailySpendCap` | 0 or more, or empty |

### 3.9 Errors the app expects from `/calls/outbound`

These are the sample backend's messages. Use the same status codes; the wording is up to you.

| Status | When |
|---|---|
| 503 | Provider or its API is down; also from `/telephony/token`. The app then switches to "call from your phone" with a `tel:` link. |
| 409 | Telephony is off; agent already on a call; outcome still owed; task finished; task claimed by someone else or not claimed; outside calling hours; daily budget used up. |
| 403 | An agent sends `{ phone }` (only supervisors may); ticket or call from another station. |
| 400 | No `taskId`, `ticketId` or `phone`; `useAltPhone` without an alternative number; a number outside Ghana while `allowInternational` is off. |
| 409 | Also: the station has no number for outgoing calls. |

### 3.10 Several numbers per station

Stations usually have more than one number, so `PhoneLine` changed (telephony spec 8.2):

- **New fields:** `outboundEnabled` (can be the caller ID) and `isDefault` (the station's main number for outgoing calls, one per station). HQ adds, edits and removes numbers on the rules page, so `POST` and `DELETE /phone-lines` are new.
- **Which number a customer sees** (`pickOutboundLine`): when calling back a caller, the number they rang; otherwise the station's main number.
- **`Call.lineLabel`** is new: the number's name. The agent sees it on incoming calls ("Kumasi Adum: Customer service"), and the call panel says "The customer rang 055 … (Customer service)" or "The customer sees 030 … (Main line)".

### 3.11 How the Africa's Talking kit is used

- **One rule:** the kit always dials our `callId`, for outgoing calls and to answer an offered incoming call. Your voice callback gets it as `clientDialedNumber`, and answers with `<Dial>` (outgoing) or `<Dequeue>` (incoming).
- **Incoming callers** each wait in a queue of their own, named after the call (`<Enqueue name="{callId}">`). Offers, declines and time-outs stay in our backend, as before.
- **Hold** happens in the browser kit, so `POST /calls/{id}/hold` only records it.
- **Recording** can't stop part-way with Africa's Talking. When the customer opts out, never store that call's recording.

Telephony spec 8.4 has the details, and the points to confirm on the test account.

---

## 4. Questions for the client, not for you

These are business decisions. We'll get answers from M&M and pass them on.

1. **Recording:** legal advice under Act 843 before `recordingEnabled` is switched on.
2. **Daily spend cap** for calls.
3. **Service level target:** for example, 80 % of incoming calls answered within 20 seconds.
4. **Station scope:**
   - should agents see every station's queue, or only their own?
   - should incoming calls go to any free agent (`inboundAnyStation`)?
5. **Outcome list:** the call-centre operations note (`FR-Call-Center-Operations.md`) has its own list of remarks. The contact centre uses the outcomes in `DISPOSITIONS`. We'd like M&M to confirm the new list replaces the old one.

---

## 5. How we'll wire it together

1. As each stage reaches the **test server** (`backend-test`), tell us which endpoints are ready.
2. We point the app at the test server, switch on `VITE_CONTACT_CENTRE` there, and go through the flows in the frontend ticket, writing back what doesn't match (like the HR review).
3. Telephony is tested only with the provider's test account and our own phones, never with the live account or real customers.
4. Nothing is tested against the live server. When we look at live data locally, the app blocks every request that would change anything (`VITE_READ_ONLY`).
