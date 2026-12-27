# PARKER — handoff for a new Claude session (28 Nov 2026)

**LIVE since 28 Nov 2026, 8:00 pm IST (owner said "go live"):** migrations 202611280001 (history tables renamed parking_ticket_history / parking_payment_history because old empty parking_tickets/parking_payments exist) and 202611280002 applied; Edge Function v8 = commit d04db1f; website = d04db1f. APK update button still 3.9; release APK 3.14 (versionCode 35) sent to the owner for a POS test — publish it on the update button only after the owner confirms the scanner works.

Work branch: `claude/receipts`. Live site = branch `codex/pay-parking-live` (Cloudflare Pages). **Do not push to the live branch, deploy the Edge Function, or apply new migrations until the owner has tested and says "go live".**

## Live now
- App 3.9 (update button), website with occupancy ring + Daily Summary, Scanned/Typed labels, scan pictures saved.
- Supabase project `uovkdgrloqenejnskeer` (Mumbai), Edge Function `parking` v7 (stub importing commit 61cdbe4).

## Customer website (27 Dec 2026, branch `claude/project-thread-p2fn5s`, NOT live)
- Code: `src/customer/web/` (computer = `Floor.tsx`, phone up to 700 px = `Phone.tsx`), rules `src/customer/account.ts`. `live.ts` talks to the server, `demo.ts` is sample data with no server. A website of its own, apart from the gate and Owner app.
- Builds: `npm run build:site` → `dist-site/` (real). Test page: `SINGLEFILE=1 CUSTOMER_PREVIEW=site npx vite build --mode demo` → `dist-customer/site.html`.
- Works against the server once deployed: slip scan (camera or photo), bill and Razorpay payment, Google/Apple login (a button shows only when that provider is on in Supabase), email login with a code (hidden until the build has `VITE_EMAIL_LOGIN=true`; first set custom SMTP and put `{{ .Token }}` in the "Magic link or OTP" and "Confirm sign up" templates, and keep the Email provider on: gate logins use it too), "Is this your car?", saved receipts, complaints. Someone's car coming in shows only while the site is open; no push messages yet.
- **Booking and passes are sample only** (`extras: false` in `live.ts` hides them). Still needed: server storage, payment, and the check on the POS/ANPR. Prices are samples.
- Pass: `pass3d.ts` (three.js, loaded only when a pass shows). Owner's choice: 8 designs, `tyre` is the main one, turned by hand, design changed with a separate button. Vehicle models: `mockups/render/glb.py` then `pack.py`.
- Typed number (owner's decision, 27 Dec 2026, replaces "needs one slip scan"; NOT live yet): after login, adding a vehicle number opens all its FINISHED visits at every site, old history included. A visit still going on opens only with its slip, because its token is the QR the exit gate scans. The link of a finished visit never proves the car (`answerCar`), otherwise it would open the running visit. Known price: anyone who logs in and types a number can see that vehicle's past times, sites and amounts, and a complaint text on that bill (the complainer's name is not sent). Server change + website change, no migration.
- PR 6 also contains `fix/security-phase-1` (owner asked for the leftover changes, 27 Dec 2026): gates see recent tickets only, scan pictures only from approved POS machines, request limits, and only our own web addresses may call the server (`allowedOrigin`: add any new address there).
- Go live: migration `202612270001_customer_accounts.sql` → Edge Function → Google/Apple in Supabase with `https://parkerparking.com/**` and `https://www.parkerparking.com/**` in Redirect URLs → publish `dist-site` on `parkerparking.com` (www redirects there). The slip QR address (`ticketUrl`) also has to move to that domain.

## Built, not live (test only)
- APK 3.12 release (new YOLOX finder + 4-corner straightening, auto focus, auto light). 3.13/3.14 ideas (multi-frame vote, night brightening) exist as debug builds from another session.
- Step 1 SKC numbers: `src/numbers.ts` (SKC-GA1-YYMM-NNNNN-C, receipts SKC-R-YYMM-NNNNNN), tests `tests/numbers.test.ts`.
- Step 2+3 history tables + nightly backup: `supabase/migrations/202611280001_parking_history.sql` — tested on a local Postgres copy, NOT applied to the live project.
- Step 4 (done): SKC logo (`public/skc.png`) on slips/receipts, feedback line on receipts, Owner → Tickets: ticket detail with tabs Entry slip / Receipt / History / All visits, search by full/short/old ticket number with check-digit warning, "Search the permanent history too".
  Server actions `ticketHistory`, `vehicleHistory`, `searchHistory` (Owner only) read `parking_events` / `parking_tickets`; until migration 202611280001 is applied they answer from the live state row (`source: 'live'`).
- Step 5 Reports & export (`src/reports.ts`, Owner → Reports): Tickets / Payments & GST / Vehicles / Day closing / Complaints & feedback / Activity log, date range with presets, preview, CSV (BOM, formula-safe), printed A4 PDF with letterhead + check code + QR. Server action `issueReport` builds the report itself, stores code + totals + SHA-256 of the CSV in `db.reports`; public page `#/verify/CODE` (action `verifyReport`). GST split 18% (9+9, SAC 9967) only when a GSTIN is set.
- Step 6 Day closing (`src/closing.ts`, Owner → Day closing): counts notes/coins against all cash not yet counted (shift-style, since the last close); a difference needs a note; saving stamps those payments with `closeId` (locked, never counted twice) and the close record is permanent. Offline cash sent late lands in the next close and is flagged "sent late". Owner only.
- Step 7 Complaints (`src/complaints.ts`, `src/CustomerCare.tsx`, Owner → Complaints + yellow card on Overview): ticket page has smileys (one rating per ticket), "Raise a complaint" bottom sheet (type chips, message, ≤3 photos shrunk to JPEG ≤1280 px, name, mobile, consent), complaint numbers SKC-C-YYMM-NNN, conversation on the ticket page, customer can write back (reopens a resolved one). Owner: monthly summary, list, detail with Call / WhatsApp, linked ticket, photos viewer (5-min signed links), reply / reply & resolve, status, internal notes (never sent to the customer).
  Privacy: complaints, ratings, reports and cash closes are stripped from every non-Owner snapshot and from the ticket page (`publishState`, `customerView`); the activity log only records complaint number + type. Retention: resolved → closed after 7 quiet days; closed → deleted with photos after 180 days (Edge Function `ping` → `tidyComplaints`).
  Public pages `#/privacy`, `#/terms` (DPDP Act wording, grievance officer from Settings → Grievance officer), links in the ticket page footer.
  Migration `202611280002_parking_complaints.sql` (private `complaints` storage bucket) — written, NOT applied.
- 26 Dec 2026 (branch `claude/project-thread-n9asjq`, NOT live): written feedback (`FeedbackSheet`, `ratings[].comment`, Owner → Complaints → Written feedback) and `#/complaint` status check by complaint number + mobile (public server action `findComplaint` returns the ticket token). Go live: Edge Function first, then the site. No migration.
- Tests: `tests/closing-complaints-reports.test.ts`, `tests/server-care.test.ts` (all 28 pass: `node --test --experimental-strip-types tests/*.test.ts`).

## To go live (only after the owner tests and says "go live")
1. Apply migrations 202611280001 (history tables, cron backup) and 202611280002 (complaints bucket).
2. Deploy the Edge Function `parking` (stub pointing at the new commit).
3. Merge `claude/receipts` into `codex/pay-parking-live` (Cloudflare Pages publishes).
Until the bucket exists, complaints with photos fail with "photos could not be saved" (without photos they work).

## Still to build (owner approved, later)
Staff roles, WhatsApp/SMS (paid), desktop layout, auto zoom for far plates, training on gate scans. Per-close 58 mm print slip (now printed from Reports → Day closing). Owner to review the privacy/terms wording (e.g. "we reply within 7 days").

## Owner still has to send
Business name, address, GSTIN, grievance-officer name + phone/email (for receipts, reports and privacy policy).

## Rules
Commits end with the Co-Authored-By/Claude-Session lines the session gives. Never commit secrets. Training: see `training/README.md`. iOS app is not set up (Android/Capacitor only).

## Live since 27 Dec 2026 (release PR 6)
- Mumbai function `parking` v14 = commit e96bfd3, a plain one-line stub, no wrapper. Previous version: commit c0309a0 (see /mnt/project-files/parking/backups).
- UPI fault, confirmed in the server log of 26 Dec: the copied QR text had the wrong merchant code (7349, Razorpay's own: 7523) and the wrong payment number (`tr` is no longer the QR's id).
- Customer website: second Cloudflare Pages project, branch `codex/pay-parking-live`. Build command `npm run build:site && rm -rf dist && mv dist-site dist`, output `dist`
  (wrangler.jsonc sets the output folder to `dist` for every Pages project of this repository).


## Passes and booking (27 Dec 2026)
- Rules: `src/passes.ts` (shared by server, gates and the sample site). Bought on parkerparking.com, paid through Razorpay orders kept in `customer_orders`.
- Nothing is sold until the Owner sets prices or spaces in Owner → Passes & booking.
- The vehicle number is the pass, for one vehicle type. A slip is still printed; time inside the pass costs nothing.
- Booking money moves to the ticket at entry ("Paid in booking"). Cancelled before the start: full refund. No-show: no refund.
- If a page is closed before it can tell us about the payment, the webhook, the keep-awake ping or the next visit settles the order.
- Pass money is shown only on that Owner page, not in the day closing or the reports.

## Several sites: Calangute (GA1) and MLCP (GA2) (LIVE since 27 Dec 2026: PR 11, function v16)
- Rules in `src/sites.ts`; Owner screens in `src/OwnerSites.tsx`. GA1 stays in `parking_runtime`; other sites are rows in `parking_site_runtime`, each with its own rates, tickets, passes, booking spaces and history. Numbers of other sites carry the digit: `SKC-GA2-…`, `SKC-R2-…`, `SKC-P2-…`.
- A POS belongs to one site (`parking_devices.site`). The Owner sends `site` with each request. The website asks for the site before a pass or a booking; a pass works at its own site only.
- The Owner adds MLCP in Owner, "Add a site", sets its rates, passes and booking, and turns on "Show this site to customers".
- MLCP spaces (owner): ground 87, 1st to 3rd 85 each, terrace 87, inside the compound 22, along the road 11 = 462 cars; open bus parking 20. MLCP's address, map link, and rates are still needed; the test copy uses Calangute's rates.

## Live booking spaces (27 Dec 2026, built, NOT live)
- The owner's rule: half of the free spaces can be booked online, and the number follows the real count. All of it is in `src/spaces.ts` (read the top comment), used by the server, the website, the Owner page and the gate.
- Left to book = half of (spaces - inside now) - bookings for that time not in yet. More than 12 hours ahead: half of all spaces - bookings. Example: 462 spaces, 300 inside, 81 online; 20 booked, 61 left.
- POS offline: each POS call saves `parking_devices.last_seen` (at most once a minute). One silent for 10 minutes: a quarter instead of half. None heard for 1 hour: times in the next 3 hours cannot be booked. A POS silent for 12 hours is left out. Bookings already made always stay.
- `db.bookingOpen` (types that can be booked) replaces the never-used `bookingSpaces`. A type needs spaces of its kind (cars, buses, two-wheelers) in Settings, Floors and yards. The website asks `bookingLeft` every 10 s while the form is open.
- To go live: 1) migration `202612270004_pos_seen.sql`, 2) deploy the `parking` function, 3) merge.

## Slips and the website (27 Dec 2026, built, NOT live)
- One slip layout for every site (`Slip`, `ReceiptCopy` in `src/Gate.tsx`): the site's name is the big line; an empty address or phone is left out; a box for parkerparking.com names passes and booking only when that site sells them (`onlineAt` in `src/passes.ts`, sent to the gates as `db.online`).
- The QR opens `VITE_CUSTOMER_SITE` (`.env.production`) + `/#/t/<token>`. The exit gate reads only the token, so slips with the old address still work. An old slip opened in a browser on the pages.dev address is sent to the website; not in the Android app.
- Before going live: parkerparking.com must be on the website list in Razorpay and one real website payment must have worked, because every slip's payment then runs there.
