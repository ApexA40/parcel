# Contact centre: calls through a phone provider

For the backend developer, with a matching part for the frontend developer (part C of `docs/CONTACT_CENTRE_FRONTEND_TICKET.md`).

This spec adds real calling to the contact centre. It covers:
- outgoing calls placed from the app,
- incoming calls to each station's number,
- live call status on the agent's screen and on the supervisor's board, and
- recordings.

It builds on `docs/CONTACT_CENTRE_BACKEND_SPEC.md`, the main spec. Everything there still applies, and this document replaces its section 9.

**What changes for agents.** Agents no longer dial on their own phones. They press **Call** in the app, talk through a headset in the browser (or on their work phone, if they choose), and incoming calls ring in the app with the customer's details already open.

The `tel:` link stays only as an emergency fallback for when the provider is down (section 10).

---

## 1. How a call passes through the system

There are four parties:

| Party | What it does |
|---|---|
| **Agent's app** (browser) | Shows the call and its state. In browser mode it also carries the agent's voice, using the provider's calling kit. It **never** talks to the provider's API directly, and never holds provider keys. |
| **Our backend** | Decides who is called, from which number, and who gets an incoming call. Keeps the call record. Receives the provider's notifications and passes them on to the app. Holds all provider keys. |
| **Phone provider** | Connects the calls to the phone network. Asks our backend what to do at each step and reports each change of state. |
| **Customer** | Any phone. Sees the station's number. |

```
Agent's app ───── REST ─────▶ Our backend
  ▲    ▲                       │      ▲
  │    └───── live events ─────┘      │
  │                   API call │      │ notifications
  │                            ▼      │
  │                        Phone provider
  │                            ▲      │
  └──── voice (browser mode) ──┘      │ phone network
                                      ▼
                                  Customer
```

**Two rules hold throughout:**

1. **The server decides who is called.** The app sends a task, ticket or call id, never a number for the provider to dial. When the provider asks "what now?", the backend looks up the call record and answers with the number stored there. This stops anyone from using our account to call premium numbers (toll fraud).
2. **The server owns the call record.** The app shows what the server says. If the app and the provider disagree, the provider's notification wins.

---

## 2. Choosing the provider (do this first)

We checked the candidates in December 2026 (sources at the end of this spec). No provider has yet confirmed in writing everything below for Ghana, so ask these questions in writing before writing code:

| Question | Why it matters |
|---|---|
| Can we get a Ghana number for each station, for incoming **and** outgoing calls? Fixed-line or mobile? | Customers call back the number they see. |
| What paperwork is needed? | Expect the business registration certificate and a director's Ghana Card. Twilio also wants a Ghana business address and a signed letter of authorisation. |
| Does our number show as caller ID on MTN, Telecel and AirtelTigo? | Twilio lists domestic outgoing caller ID in Ghana as "non-guaranteed". If it doesn't show, customers won't answer. |
| Is there a calling kit for the browser (WebRTC), and is it maintained? | Needed for browser mode. Without it, only phone mode works. |
| Can it ring a Ghana mobile and connect it to the customer? | Needed for phone mode. |
| Queues, hold music, voicemail and call recording? | Needed for incoming calls and quality reviews. |
| Are notifications signed? | Section 9. |
| How many calls at once? | Sets how many agents can be on calls together. |
| Do you hold an NCA licence or authorisation for voice in Ghana? | The Electronic Communications Act (Act 775) needs one to provide voice telephony. We are the customer; the provider must hold it. |
| Price per minute (to mobiles and landlines, and incoming), per number per month, and for recording. Billed in cedis or dollars? | For the client's budget. |

**Candidates:**

| Provider | What we found (Dec 2026) | To check |
|---|---|---|
| **Africa's Talking** (Voice) | Voice is live in Ghana (its help centre lists Ghana with Kenya, Uganda, Tanzania, South Africa, Nigeria, Rwanda and Zambia). Its pricing page shows, in cedis: outgoing **GHS 0.20 a minute**, incoming GHS 0.009, toll-free incoming GHS 0.20, SIP agent outgoing GHS 0.03, conference GHS 0.06; a number costs GHS 500 to set up and GHS 300 a month, plus 15% VAT. Our server answers each call with XML actions (Dial, Record, Enqueue/Dequeue, GetDigits, Say/Play, Redirect, Reject) and gets status notifications, which fits sections 4 and 5. Has a browser kit (`africastalking-client`, WebRTC). | The Ghana rates in writing (we read them on AT's Tanzania site); the type of Ghana number; caller ID; whether the browser kit is maintained; recording price; how many calls at once. Notifications are not known to be signed: use the secret address in section 9. |
| **Twilio** | Ghana **mobile** numbers only, $27 a month. Outgoing within Ghana costs **$0.5318 a minute to mobiles** and $0.4915 to landlines; incoming $0.1355; recording $0.0025; browser kit $0.004 (pricing page, Oct 2026). Mature browser kit (Voice JavaScript SDK) and signed notifications. | The paperwork (Ghana address, letter of authorisation) and caller ID, listed as non-guaranteed for domestic calls. Billed in dollars, at roughly 25 to 40 times AT's rate per minute. |
| **A local SIP trunk** (DLP Africa, Telecel SIP Connect, MTN SIP Trunk) | Ghana numbers straight from a licensed carrier. DLP Africa lists GHS 2,500 setup, GHS 150 per channel (one call at a time each) and GHS 120 per number a month, outgoing GHS 0.165 a minute, incoming free. Telecel needs a static IP address. | Needs our own phone server (Asterisk or FreeSWITCH) and a browser SIP phone (JsSIP or SIP.js), and we would write the queues ourselves. Far more work, so only if Africa's Talking fails the checks or call volumes grow large. |

**Ruled out for now:**
- **Arkesel VoiceConnect.** Ghanaian and billed in cedis, but it is a hosted call centre with its own agent screen. We found no API that lets our server control calls, so it would replace our workspace instead of powering it.
- **SautiKit (HelloDuty).** A good fit on paper, but Ghana is "coming soon"; only Kenya is live.
- **Telnyx.** Sells Ghana numbers and added Ghana outgoing routes in May 2025, but publishes no Ghana per-minute prices or caller-ID rules. Ask only if the first two routes fail.
- **Vonage, Infobip, Africala.** We could not confirm Ghana voice details.

**Recommendation.** Choose **Africa's Talking**, if it confirms in writing: a Ghana number for incoming and outgoing calls, caller ID on all three networks, the GHS rates, and its NCA licence. Keep a local SIP trunk as the backup and Twilio as the last resort. If AT's browser kit turns out to be unmaintained, start agents in phone mode; the app already supports it.

Either way, build behind the provider interface in section 8, so a later switch touches one class.

---

## 3. How agents take calls

Each agent chooses one mode in the app. It is stored on the agent (`PUT /agents/me/device`).

| Mode | How it works | When |
|---|---|---|
| `BROWSER` (default) | The agent talks through a headset on the computer. The app runs the provider's calling kit with a short-lived token from our backend (section 6.1). | The normal setup. Needs a headset, a microphone permission and a steady connection. |
| `PHONE` | For each call, the provider first rings the agent's work phone. When the agent answers, it connects the customer. | Weak internet, or a supervisor working away from a desk. Costs two call legs per call. |

**Emergency fallback.** If the provider is down, agents use their own phones with the `tel:` link as before, and record the outcome by hand (section 10).

Agents choose their mode at the start of a shift. A manager or admin can see each agent's mode on the board.

---

## 4. Outgoing call, step by step

Example: an agent works a `FAILED_DELIVERY` task in browser mode.

1. **Agent presses Call.**
   - The app sends `POST /calls/outbound { taskId }`. For a ticket it sends `{ ticketId }`; to call the alternative number it adds `{ useAltPhone: true }`.
   - The backend checks:
     - the agent can work this task, and it is claimed by them (409 otherwise, as in the main spec);
     - it is within calling hours (`callingHoursProblems`). Return the same message as the main spec;
     - the number is a valid Ghana number (`+233…`). Other countries are refused unless a setting allows them;
     - the agent has no other live call (409 "You're already on a call.");
     - the daily spend cap isn't reached (section 9).
   - It creates a `Call` with `status: INITIATED`, `direction: OUTBOUND`, the task, ticket and parcel, the customer number, and the station's line as `fromNumber`.
   - It sets the agent to `ON_CALL` with `currentCallId`.
   - It returns the `Call`.
2. **The app starts the call.**
   - Browser mode: the app asks the calling kit to connect, passing only `{ callId }`.
   - Phone mode: the backend asks the provider to ring the agent's work phone, passing the `callId` in its notification address.
3. **The provider asks our backend what to do** (`POST …/hooks/{provider}/voice`). The backend:
   - checks the notification is genuine (section 9);
   - finds the `Call` by `callId`; if it's missing or not `INITIATED`, tells the provider to hang up;
   - answers with instructions:
     1. if recording is on: play the recording notice and start recording (section 7);
     2. dial the customer number stored on the `Call`, with the station line as caller ID, ringing for `ringTimeoutSeconds` (default 30);
     3. send status notifications to `…/hooks/{provider}/status`.
   - It sets `status: RINGING`.
4. **Status notifications update the call.** Each one is saved, moves the `Call` forward (section 5) and is pushed to the agent's app as a `call.updated` event (section 6.3):
   - customer answers: `IN_PROGRESS`, `answeredAt`;
   - customer hangs up or agent presses Hang up: `COMPLETED`, `endedAt`, `talkSeconds`, `hangupBy`;
   - no answer, busy, network failure: `NO_ANSWER`, `BUSY` or `FAILED`, with the provider's reason.
5. **The call ends; wrap-up starts.**
   - The agent goes to `WRAP_UP`.
   - The app opens the outcome form with:
     - the outcome chosen from the provider's result when the customer wasn't reached: `NO_ANSWER` for no answer, `BUSY` for busy, `SWITCHED_OFF` or `WRONG_NUMBER` when the provider's reason says so (otherwise `NO_ANSWER`). The agent can change it;
     - the times taken from the call, not the agent's timer.
   - The agent can't start another call until the outcome is saved, as today.
6. **Agent saves the outcome.**
   - The app sends `POST /tasks/{id}/attempt` as in the main spec, adding `callId`.
   - The backend:
     - takes `startedAt` and `endedAt` from the `Call` (`answeredAt` or `createdAt`, and `endedAt`), not from the app;
     - links the interaction to the call (`interaction.callId`, `call.interactionId`);
     - stores `answered: true/false` on the interaction from the provider.
       - If the provider says the call was answered for 20 seconds or more but the agent chose an unreached outcome (such as `NO_ANSWER`), save it anyway, but mark it `outcomeMismatch: true`.
       - Mismatched calls go first in the QA sample.
   - It applies the outcome's effects as before, and sets the agent back to `AVAILABLE`.

**Wrap-up limit.** If the outcome isn't saved within `wrapUpSeconds` (default 120), the app reminds the agent. The agent stays in `WRAP_UP` and gets no incoming calls until it's saved. The board shows long wrap-ups.

**Calling about a ticket or a lookup.**
- `POST /calls/outbound { ticketId }` works the same way. The outcome is saved as a ticket note with `contacted: true` (main spec section 4.4), adding `callId`.
- Calling a number from a customer lookup with no task: `POST /calls/outbound { phone, parcelId }`, which needs a supervisor. Agents call through tasks and tickets, so every call has a reason.

---

## 5. Incoming call, step by step

Example: a customer calls the Kumasi station number.

1. **The provider asks our backend what to do** (`…/hooks/{provider}/voice`, incoming). The backend:
   - finds the `PhoneLine` (station) for the number dialled;
   - creates a `Call` with `direction: INBOUND`, `status: QUEUED`, the customer number and the station;
   - looks the number up as `GET /customers/{phone}` does, and stores `customerName`, the latest open `parcelId` and any open `ticketId`.
2. **Out of hours.** If the line is outside its opening hours (`PhoneLine.hours`, default the company calling hours):
   - play the closed message, with the opening hours;
   - set `status: AFTER_HOURS`;
   - create a `CALLBACK` task for the next opening time (reason "Called after hours");
   - send `tpl-missed-inbound`: "We missed your call. We'll call you back after 8:00."
3. **Recording notice and menu.**
   - If recording is on, play the notice (section 7).
   - Optionally play a short menu: "1: a parcel you're expecting or sent; 2: a complaint; 0: anything else". Store the choice as `reason`.
   - Keep it to one level; the agent sees the customer's parcels anyway.
4. **Choosing an agent** (`routeInbound`):
   1. **The same agent again.** If an open ticket for this number has an owner who is `AVAILABLE`, offer the call to them first.
   2. **Otherwise the agent waiting longest.** Pick the `AVAILABLE` agent for this station (or any station, if `inboundAnyStation` is on) whose `since` is oldest.
   3. **Offer the call.** Tell the provider to ring that agent (browser identity, or work phone in phone mode) for `offerSeconds` (default 20). Push `call.incoming` to their app. Set `status: OFFERED`, `offeredTo` and `offerExpiresAt`. An agent is offered one call at a time: skip agents whose phone is already ringing.
   4. **Declined or not answered.** Try the next agent. Both count as a missed offer. Two missed offers in a row put the agent on `BREAK` with the note "Missed two calls". The app tells them so, and they set themselves back to available. Answering, or setting themselves available, resets the count. A declined call needs no outcome.
   5. **Nobody available.** Put the call in the station's queue with hold music, and play the caller's place in line every 60 seconds. Whenever an agent becomes free, offer them the longest-waiting call first: when they come back from break, when they save an outcome, and when an offer to them ends. An agent coming back from break may be offered a call they missed before; otherwise, at a one-agent station, that caller would wait until `maxWaitSeconds`.
   6. **Waited too long.** After `maxWaitSeconds` (default 180), offer: "Press 1 to leave a message, or hang up and we'll call you back." Either way, create a `CALLBACK` task and set `status: MISSED`.
5. **The agent answers.**
   - The provider notifies `IN_PROGRESS`. The backend sets `answeredAt` and `agentId`, and moves the agent to `ON_CALL`.
   - The app opens the inbound panel with the customer view already loaded, using the `Call`'s phone, name and parcel.
6. **The call ends.** As in outgoing steps 5 and 6. The outcome is saved with `POST /interactions/inbound`, adding `callId`.

**Abandoned calls.** If the caller hangs up while queued or ringing, set `status: MISSED`.
- Create one `CALLBACK` task per number per day (reason "Missed incoming call", due now). If one is open, update it instead.
- Close it automatically if the customer calls again and is answered, or an agent calls them and gets through.
- Send `tpl-missed-inbound` once per number per day.

**Voicemail.** Store the voicemail on the `Call` (`voicemailKey`), and link the call to the `CALLBACK` task (`callId`, `hasVoicemail: true`) so the agent can listen before calling back. Voicemail recordings are always kept, whether or not call recording is on; the greeting tells the caller they're leaving a message.

---

## 6. Endpoints

All endpoints are under `/api-call-center/contact`, with a Bearer token, unless marked **public**. Roles are as in the main spec; supervisors see only their own station's calls.

### 6.1 For the agent's app

| Endpoint | Who | What |
|---|---|---|
| `POST /telephony/token` | All | Returns `{ provider, token, identity, expiresAt }` for the browser calling kit. `identity` is `agent-{userId}`. The token lasts at most 1 hour, allows incoming calls for that identity only, and outgoing calls only through our voice notification address. The app asks for a new one before it expires. 409 "Calls through the system aren't switched on." if `telephonyEnabled` is off. |
| `PUT /agents/me/device` | All | `{ mode: "BROWSER" \| "PHONE", phone }`. `phone` is required for `PHONE` and must be a valid Ghana mobile. |
| `GET /agents/me` | All | As in the main spec, with `device`, `currentCall`, `missedOffersInRow` and `statusNote`. `currentCall` is the first that applies: the call the agent is on; the ended call whose outcome isn't saved yet (kept until it is); a call ringing for them (`OFFERED`). Otherwise `null`. The app reads it on load, so a refresh mid-call shows the call or its outcome form again, and polls it when the WebSocket is blocked, so it must show a ringing call. |
| `POST /agents/me/status` | All | As in the main spec. Refuse `AVAILABLE` while an outcome is still due: 409 "Save the outcome of your last call first." |
| `POST /calls/outbound` | All | Section 4. Body: `{ taskId }`, `{ ticketId }` or, supervisors only, `{ phone, parcelId }`; optional `useAltPhone`. Returns the `Call`. |
| `POST /calls/{id}/hangup` | Call's agent, supervisor | Asks the provider to end the call. The status notification then ends it. |
| `POST /calls/{id}/hold` | Call's agent | `{ on: true \| false }`. Plays hold music to the customer. Hold time is stored. |
| `POST /calls/{id}/decline` | Offered agent | Declines an incoming offer at once, so the next agent is tried without waiting for the timeout. |
| `POST /calls/{id}/recording` | Call's agent | `{ action: "STOP" }` when the customer asks not to be recorded. Stops recording and deletes what was recorded of this call. Sets `recordingConsent: false`. |
| `POST /calls/{id}/digits` | Call's agent | `{ digits }`, for menus when calling a business. Phone mode only; the browser kit sends digits itself. |

### 6.2 Call records and recordings

| Endpoint | Who | What |
|---|---|---|
| `GET /calls?agentId&officeId&direction&status&from&to&phone` | Agents: own calls. Supervisors | Call log, newest first. Until a paging format is agreed, at most 200 rows. |
| `GET /calls/{id}` | As above | One `Call`. |
| `GET /calls/{id}/recording` | Supervisors; the agent for their own call | Streams the audio (`audio/mpeg`) from **our** storage. Log every play (user, time). 404 with `{ message }` if there's none, or it was deleted. The app fetches it with the Bearer token; never put a token or signed link in a URL for the app. |
| `GET /calls/{id}/voicemail` | Supervisors; the agent who has claimed the callback task for this call | As above, for the voicemail. A missed call has no agent of its own, so check the task's claim. |
| `GET /calls/live?officeId` | Supervisors | Calls in progress, waiting and offered, plus each agent's state. For the board. |
| `GET /calls/stats?officeId&from&to` | Supervisors | Section 6.4. |

### 6.3 Live events

The app needs to hear about a call within a second.

- **Main channel: WebSocket** at `/ws/contact`. Browsers can't set headers on a WebSocket, so the app's first frame is `{ "type": "auth", "token": "<Bearer token>" }`. Close the socket if the token is invalid or no auth frame arrives within 5 seconds. Frames are plain JSON, one event per frame (not STOMP).
- **Fallback: polling.** If the WebSocket doesn't open within 5 seconds (some office networks block it), the app polls `GET /agents/me` every 3 seconds, and tries the socket again every 60 seconds. Polling alone must be enough for an agent to work.

Events are `{ type, at, call?, agent?, queue? }`. `agent` is `{ agentId, status, since, note }`; `queue` is `{ officeId, waiting, longestWaitSeconds }`.

| `type` | Sent to | When |
|---|---|---|
| `call.incoming` | Offered agent | An incoming call is offered. `call` includes `customerName`, `parcelId`, `ticketRef`, `reason` and `offerExpiresAt`. |
| `call.offer_ended` | Offered agent | The offer was taken by someone else, timed out or the caller hung up. |
| `call.updated` | Call's agent, station supervisors | Any status change. |
| `agent.updated` | The agent, station supervisors | Agent status changed, including by the server (for example `BREAK` after missed calls). |
| `queue.updated` | Station's agents and supervisors | Waiting count and longest wait changed. |

Events can arrive twice or out of order. The app keeps the call with the newest `updatedAt`.

### 6.4 Notifications from the provider (public)

| Endpoint | What |
|---|---|
| `POST /api-call-center/telephony/hooks/{provider}/voice` | The provider asks what to do with a new call (outgoing from the kit or the agent's phone, or incoming). Answer with the provider's instructions (Twilio: TwiML; Africa's Talking: its XML actions). |
| `POST /api-call-center/telephony/hooks/{provider}/status` | Call status changes. |
| `POST /api-call-center/telephony/hooks/{provider}/recording` | A recording or voicemail is ready. |
| `POST /api-call-center/telephony/hooks/{provider}/queue` | Hold music and queue position messages, if the provider asks for them by address. |

These have **no Bearer token**; the provider can't send one. Today every path on our servers returns 403 without a login, so these paths must be allowed through the security filter, and checked as section 9 says instead.

They must answer within 2 seconds; the provider gives up after a few. Do slow work (lookups for the board, SMS, tasks) after answering.

### 6.5 Changes to existing endpoints (main spec)

- `POST /tasks/{id}/attempt`, `POST /interactions/inbound` and `POST /tickets/{id}/notes` accept `callId`. For notes this includes `contacted: false`: the agent called about the ticket and nobody answered. When it's given:
  - the call must belong to this agent and be ended (409 "End the call before saving the outcome." otherwise);
  - the call times replace `startedAt`/`endedAt` from the app;
  - a call can be linked to one outcome only (409 "This call already has an outcome.").
- `Interaction` gains `callId`, `answered`, `talkSeconds`, `recordingAvailable`, `recordingConsent` and `outcomeMismatch`.
- `CcTask` gains `callId` and `hasVoicemail`.
- The board (`GET /board`) gains the figures in 6.6. Reports gain call cost and service level per station and agent.
- The QA sample prefers calls with `outcomeMismatch`, and shows the recording when there is one.

### 6.6 Figures for the board and reports (`/calls/stats`)

| Figure | Meaning |
|---|---|
| `waiting`, `longestWaitSeconds` | Incoming calls waiting now. |
| `incoming`, `answered`, `missed`, `afterHours` | Counts for the period. |
| `answeredWithin20sPct` | Service level: share of incoming calls answered within 20 seconds of joining the queue. Target to agree with the client; 80 % is common. |
| `abandonedPct` | Callers who hung up while waiting, out of all incoming. |
| `averageWaitSeconds`, `averageTalkSeconds`, `averageWrapUpSeconds` | |
| `outgoing`, `outgoingAnswered` | The reach rate, now measured by the provider. |
| `costTotal`, `currency` | From the provider's notifications. |
| `byStation[]`, `byAgent[]` | The same figures per station (`officeId`, `officeName`) and per agent (`agentId`, `name`), for the reports page. The shape is `CallStats` in `ccCalls.ts`. |

---

## 7. Recordings

**Off by default.** Act 843 is not clear on recording consent. Get Ghanaian legal advice before switching recording on (`recordingEnabled`), and record the date and adviser in the settings note.

When it is on:
1. **Notice first.** Play `recordingNotice` before the agent or customer is connected, on every recorded call, outgoing and incoming. The notice says how to opt out (tell the agent).
2. **Opting out.** The agent presses "Customer doesn't want recording". The backend:
   - stops the recording through the provider;
   - deletes the part already recorded;
   - sets `recordingConsent: false`.
3. **Our storage.** When the recording notification arrives:
   - download the file into our own storage (the same private storage as staff documents in HR);
   - then delete it at the provider. Provider recording links are often open to anyone who has the link, so **never** store or show the provider's link.
4. **Who can listen.** Supervisors for their station's calls, and the agent for their own calls. Log every play.
5. **How long.** Keep recordings `recordingRetentionDays` (default 90). After that a nightly job deletes them, except recordings linked to a ticket that's still open, or a QA review that's disputed. Those are deleted 30 days after the ticket closes or the dispute is decided.

---

## 8. Data and the provider interface

### 8.1 Call

| Field | Notes |
|---|---|
| `id` | Ours. Passed to the provider in every address, so notifications find the call. |
| `provider`, `providerCallId`, `providerLegIds[]` | The provider's ids, for support questions. |
| `direction` | `OUTBOUND`, `INBOUND`. |
| `status` | See below. |
| `officeId`, `officeName`, `lineId`, `fromNumber`, `toNumber`, `customerPhone` | |
| `agentId`, `agentName`, `agentMode` | `agentMode`: `BROWSER` or `PHONE`. |
| `taskId`, `taskKind`, `ticketId`, `ticketRef`, `parcelId`, `customerName`, `reason` | `taskKind` lets the app rebuild the call panel after a refresh; `ticketRef` shows on the incoming-call banner. |
| `createdAt`, `queuedAt`, `ringingAt`, `answeredAt`, `endedAt` | Epoch ms. |
| `waitSeconds`, `talkSeconds`, `holdSeconds`, `wrapUpSeconds` | |
| `hangupBy` (`AGENT`, `CUSTOMER`, `SYSTEM`), `endReason` | `endReason` is the provider's reason, kept as sent. |
| `offers[]` | `{ agentId, at, result: "ANSWERED" \| "DECLINED" \| "TIMED_OUT" \| "CANCELLED" }` |
| `offeredTo`, `offerExpiresAt` | While `OFFERED`: who it's ringing for, and until when (the banner's countdown). |
| `onHold` | True while on hold. |
| `recordingConsent`, `recordingKey`, `voicemailKey` | Keys into our storage, never provider links. |
| `cost`, `currency` | |
| `interactionId` | Set when the outcome is saved. |
| `updatedAt` | For ordering events. |

**Status changes.** A call only moves forward. Ignore a notification that would move it backwards (they arrive out of order).

```
OUTBOUND:  INITIATED → RINGING → IN_PROGRESS → COMPLETED
                         └──────→ NO_ANSWER | BUSY | FAILED | CANCELLED

INBOUND:   QUEUED ⇄ OFFERED → IN_PROGRESS → COMPLETED
             └──────────────→ MISSED | AFTER_HOURS
```

- `CANCELLED`: the agent hung up before the customer answered.
- `ON_HOLD` is not a status; hold is `onHold` now and `holdSeconds` in total.

### 8.2 Other records

- **`PhoneLine`**: `id`, `officeId`, `number`, `label`, `provider`, `inboundEnabled`, `hours` (per weekday, default the company calling hours), `closedMessage`, `menuEnabled`. Admins edit them (`GET/PUT /phone-lines`). Outgoing calls use the line of the task's station.
- **Agent**: add `device: { mode, phone }`, `currentCallId`, `missedOffersInRow`, and `statusNote` (set when the server changes the status, for example "Missed two calls").
- **Settings (`CcSettings`)**: add
  - `telephonyEnabled` (false),
  - `provider`,
  - `ringTimeoutSeconds` (30),
  - `offerSeconds` (20),
  - `maxWaitSeconds` (180),
  - `wrapUpSeconds` (120),
  - `inboundAnyStation` (false),
  - `menuEnabled` (false),
  - `recordingEnabled` (false),
  - `recordingRetentionDays` (90),
  - `allowInternational` (false),
  - `dailySpendCap` (agree with the client).

  Validate with `settingsProblems`: `ringTimeoutSeconds` and `offerSeconds` 10–60, `maxWaitSeconds` 30–900, `wrapUpSeconds` 30–600, `recordingRetentionDays` 7–365, `dailySpendCap` 0 or more.
- **Templates**: add `tpl-missed-inbound`, and refuse to delete it like the other system templates.
- **Notification log**: every provider notification as received, with `receivedAt`, `providerEventId` and the result, kept for 30 days. Needed for support and to ignore repeats.

### 8.3 Provider interface

Keep provider details in one class each, behind one interface, so the rest of the code never names a provider:

```
interface TelephonyProvider {
  clientToken(identity, ttlSeconds): { token, expiresAt }
  ringAgentPhone(call, agentPhone): providerCallId           // phone mode
  answerOutbound(call, line, settings): ProviderResponse      // dial the customer
  answerInbound(call, line, decision): ProviderResponse      // closed / menu / offer / queue / voicemail
  hangup(call); hold(call, on); stopRecording(call); sendDigits(call, digits)
  verify(request): boolean                                    // section 9
  parse(request): { event, providerCallId, callId, status, at, durationSeconds, cost, recordingUrl, digits, ... }
  downloadRecording(url): stream
}
```

---

## 9. Security and reliability

- **Keys stay on the server.** Provider keys and secrets live in the backend's configuration only. The app gets the short-lived token from `POST /telephony/token` and nothing else.
- **Check every notification.**
  - **Twilio:** check the `X-Twilio-Signature` header against our auth token and the full address.
  - **Providers that don't sign** (check Africa's Talking): put a long random secret in the notification address (`…/hooks/{provider}/{secret}/voice`) and keep it out of logs. Also check that the call exists and matches the provider's call id.
  - Refuse anything else with 403.
- **Repeats and order.** Use the provider's event id (or call id + status + time) to ignore repeats. Never move a call backwards (section 8.1).
- **Toll fraud.**
  - Dial only numbers stored on the `Call` (section 1).
  - Ghana numbers only, unless `allowInternational`.
  - At most 1 live call per agent.
  - A daily spend cap for the company: when it's reached, refuse new outgoing calls with "Today's call budget is used up. Ask an admin." and alert the admins.
- **Answer the provider fast.** Within 2 seconds. Do slow work after answering.
- **Stuck calls.** A job every minute asks the provider about any call that has been `RINGING` for over 2 minutes, or `IN_PROGRESS` for over 2 hours. It fixes the status. Agents left `ON_CALL` without a live call go to `WRAP_UP`.
- **Privacy.** Customer numbers appear in call logs, so the same rules apply as for `GET /customers/{phone}` (main spec section 7). Recordings follow section 7 above.

---

## 10. When things go wrong

| What happens | What the agent sees | What the backend does |
|---|---|---|
| The provider or its API is down | "Calls through the system aren't working right now. Call from your phone and record the outcome." with the `tel:` link | Return 503 from `/calls/outbound` and `/telephony/token` with that message. The outcome is saved without a `callId`, as today. Alert the admins. |
| The browser blocks the microphone | "Allow the microphone for this site, or switch to taking calls on your phone." with a link to the device settings | Nothing. |
| The agent's internet drops in a browser call | The call ends; on reconnect the app shows "Your call ended" and the outcome form | The provider reports the call ended. The agent goes to `WRAP_UP`. |
| The agent closes the tab during a call | On return, the outcome form for that call (from `GET /agents/me`) | Browser mode: the call ends. Phone mode: it carries on. |
| The customer's number is wrong or switched off | "The number couldn't be reached." The outcome form shows `SWITCHED_OFF` or `WRONG_NUMBER` when the provider's reason says so, otherwise `NO_ANSWER` | Store `FAILED` and the reason. |
| Two agents on one task | 409 from `/calls/outbound`, as for claims today | |

---

## 11. Build order

**T0 · Choose the provider (section 2).** Then:
- buy a test number;
- set up the account for the test server only, with its own notification addresses.

The live server gets its own account or sub-account. Never point test notifications at live.

**T1 · Outgoing calls in browser mode.** This alone gives real reach rates and call times.
- `Call` and its states;
- `/telephony/token`;
- `/calls/outbound`, `/calls/{id}/hangup`;
- the voice and status notifications;
- `callId` on outcomes;
- live events.

**T2 · Phone mode, hold and the call log.**

**T3 · Incoming calls.**
- `PhoneLine`;
- opening hours;
- routing, offers and the queue;
- missed and after-hours callbacks;
- `tpl-missed-inbound`.

**T4 · Board and report figures (6.6).**

**T5 · Recordings (section 7)**, only after legal advice. Voicemail can come with T3, since it's a message the caller chooses to leave.

**Later.**
- Transfer to another agent or the station manager.
- Supervisor listening in.
- Number masking between riders and customers (needs an international provider).
- WhatsApp (main spec section 10).

**Testing.** For each step:
- run the same scenarios on the test server with the test number, calling a team member's phone;
- add tests for routing, status order, repeats and the outcome mismatch rule, using recorded notification bodies from the provider.

Sources:
- Twilio Ghana voice pricing: https://www.twilio.com/en-us/voice/pricing/gh
- Twilio Ghana voice guidelines: https://www.twilio.com/en-us/guidelines/gh/ghana--voice-guidelines---twilio
- Twilio Ghana number requirements: https://www.twilio.com/en-us/guidelines/gh/regulatory
- Africa's Talking Voice API: https://learn.microsoft.com/en-us/connectors/africastalkingvoice
- Africa's Talking, what you need to build a call centre: https://help.africastalking.com/en/articles/2900658-what-you-need-to-build-a-call-center
- Africa's Talking, countries offering voice: https://help.africastalking.com/en/articles/11532624-countries-offering-voice-product
- Africa's Talking pricing (Ghana voice in cedis): https://africastalking.co.tz/pricing and https://africastalking.com/pricing
- Africa's Talking browser calling sample: https://github.com/at-voice-code-samples/browser_calls
- Telnyx Ghana number requirements: https://support.telnyx.com/en/articles/5466525-ghana-did-requirements
- DLP Africa SIP trunk (Ghana prices): https://dlp.africa/products/sip-trunk
- SIP providers in Ghana (overview): https://cenaly.com/en/docs/sip-trunks-ghana
- Arkesel VoiceConnect: https://arkesel.com/voice-connect/
- SautiKit coverage: https://sautikit.com/blog/voice-api-landscape-africa
- NCA draft Number Registration Regulations, 2025: https://nca.org.gh/wp-content/uploads/2025/10/Draft-Number-Registration-Regulations.pdf

Prices and coverage change. Confirm them with the provider before committing.
