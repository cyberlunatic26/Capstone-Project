# SeatDesk: A Secured Seat-Booking Desk for Intercity Bus Travel

SeatDesk is an end-to-end intercity bus seat-inventory database, secured FastAPI booking desk, offline algorithms toolkit and assistant layer, and vanilla HTML/CSS/JavaScript browser client.

## 1. Run

Run these exact commands in order from a clean clone:

```bash
python -m venv .venv
source .venv/bin/activate
# On Windows PowerShell: .venv\Scripts\Activate.ps1
pip install -r requirements.txt
cp .env.example .env
python load_seed.py
uvicorn main:app --port 8000
```

In a second terminal, serve the browser client from inside the `web/` directory on port `5500`:

```bash
cd web
python -m http.server 5500
```

Then open `http://localhost:5500` in your browser (the API runs at `http://127.0.0.1:8000` and allows CORS requests from `http://localhost:5500`).

## 2. Configuration

The `.env` file (created by copying `.env.example` to `.env`) controls the runtime configuration:

| Variable | Default in `.env.example` | Purpose |
| :--- | :--- | :--- |
| `DATABASE_URL` | `sqlite:///./seatdesk.db` | SQLAlchemy database connection URL. Defaults to a local SQLite database file (`seatdesk.db`) requiring no external server or account. |
| `JWT_SECRET` | `seatdesk_dev_secret_key_for_local_testing_2026` | HMAC-SHA256 signing secret (at least 32 characters long so PyJWT does not emit `InsecureKeyLengthWarning`). |
| `JWT_EXPIRE_MINUTES` | `60` | Token expiration lifetime in minutes, evaluated against the real UTC wall clock (`datetime.now(timezone.utc)`). |
| `LLM_MODE` | `mock` | Assistant mode. Defaults to `mock`, which uses `mock_llm.py` completely offline with no API key or network. Setting `LLM_MODE=gemini` switches `llm_client.py` to use `google-genai`. |
| `GEMINI_API_KEY` | *(blank)* | Optional API key used only when `LLM_MODE=gemini`. Never committed to Git. |

**Switching to PostgreSQL:** To use a PostgreSQL database instead of SQLite, set `DATABASE_URL=postgresql+psycopg://user:password@host:5432/dbname` in `.env`. Because inserting rows with explicit `id` values does not advance PostgreSQL serial sequences automatically, `load_seed.py` runs `SELECT setval(pg_get_serial_sequence('<table>', 'id'), (SELECT MAX(id) FROM <table>));` across all five tables (`users`, `routes`, `trips`, `bookings`, `ledger`) whenever `DATABASE_URL` starts with `postgresql`.

**Demo Credentials (all seeded accounts use password `SeatDesk@2026`):**
- **Operator:** `ops.manager@seatdesk.test`, `ops.lead@seatdesk.test`
- **Conductor:** `conductor.one@seatdesk.test`, `conductor.two@seatdesk.test`
- **Passenger:** `aarav@mail.test`, `diya@mail.test` (and 14 other `<firstname>@mail.test` accounts)

## 3. Endpoint table

| Method and path | Who may call it | Success status | Failure statuses |
| :--- | :--- | :--- | :--- |
| `GET /health` | anyone | `200` `{"status": "ok"}` | — |
| `POST /auth/register` | anyone | `201` `{"access_token": "...", "token_type": "bearer"}` | `400` email already registered; `422` password shorter than 8 characters or longer than 72 bytes, or missing field |
| `POST /auth/login` | anyone | `200` `{"access_token": "...", "token_type": "bearer"}` | `401` `{"detail": "Wrong email or password"}` |
| `GET /auth/me` | any signed-in user | `200` `{id, email, full_name, role}` | `401` missing, invalid, or expired token |
| `GET /trips` | anyone | `200` `{items, total, page, limit}` | `422` invalid query parameter values |
| `GET /trips/{trip_id}` | anyone | `200` `{id, origin, destination, operator, departure_at, bus_type, fare_inr, seats_left}` | `404` unknown trip |
| `POST /bookings` | `passenger` | `201` `{id, trip_id, passenger_id, seats, amount_inr, status, created_at}` | `401` unauthenticated; `403` non-passenger role; `422` seats outside 1..6; `404` unknown trip; `400` departed trip or insufficient seats left |
| `GET /bookings` | `passenger` (own) and `operator` (all) | `200` `{items, total, page, limit}` | `401` unauthenticated; `403` `conductor` role |
| `POST /bookings/{booking_id}/pay` | `passenger` who owns it | `200` booking (`status: "confirmed"`) | `401` unauthenticated; `403` not owner or wrong role; `400` booking not `held`; `404` unknown booking |
| `PATCH /bookings/{booking_id}/status` | `operator`, `conductor` | `200` updated booking | `401` unauthenticated; `403` `passenger` role; `400` invalid transition; `422` status other than `boarded` or `completed`; `404` unknown booking |
| `POST /bookings/{booking_id}/cancel` | `passenger` who owns it | `200` `{id, status: "cancelled", refund_inr}` | `401` unauthenticated; `403` not owner or wrong role; `400` booking not `held` or `confirmed`; `404` unknown booking |
| `GET /operator/summary` | `operator` | `200` `{revenue_inr, bookings_by_status, busiest_route, busiest_route_seats}` | `401` unauthenticated; `403` other roles |
| `POST /operator/release-stale-holds` | `operator` | `200` `{released, booking_ids}` | `401` unauthenticated; `403` other roles |
| `GET /routes/{route_id}/timetable` | anyone | `200` merged list of `{trip_id, operator, departure_at}` | `404` unknown route; `422` missing `operator_a` or `operator_b` |
| `POST /ai/search` | anyone | `200` `{parsed, total, trips}` | `422` invalid body; `502` empty or invalid model reply |
| `GET /advisories/search` | anyone | `200` ranked list of `{id, title, text, score}` | `422` `q` missing or shorter than 3 characters, or `top_k` outside 1..8 |

## 4. Algorithms

| Function | Time Complexity | Measured Operations (50 seeded trips) | Approach |
| :--- | :--- | :--- | :--- |
| `merge_sorted(a, b, key)` | `O(n + m)` | — | Two pointers in a single pass; ties take from `a` first without `sort` or `sorted`. |
| `second_highest_fare(fares)` | `O(n)` | — | Single pass tracking the largest and second-largest distinct values without sorting. |
| `duplicate_bookings(bookings)` | `O(n + k log k)` | — | Single pass counting `(passenger_id, trip_id)` pairs in a hash map, sorting the `k` duplicate pairs. |
| `pairs_for_budget_nested(fares, budget)` | `O(n^2)` | `1225` comparisons (`50 * 49 / 2`) | Two nested index loops comparing every pair `(i, j)` with `i < j`. |
| `pairs_for_budget_hashed(fares, budget)` | `O(n)` pass (plus sorting short output) | `50` dictionary lookups | Single pass storing seen fares in a hash dictionary and performing 1 complement lookup per fare. |

A dictionary lookup computes the key's hash and jumps directly to its hash bucket in `O(1)` average time, so checking whether a complement fare exists takes a single step regardless of how many items are stored in the list.

## 5. Verification log

### Part A — Seed Loader & SQL Reports (R1–R5)

Running `python load_seed.py` twice in a row:

```text
$ python load_seed.py
loaded: users=20 routes=10 trips=50 bookings=110 ledger=102
$ python load_seed.py
loaded: users=20 routes=10 trips=50 bookings=110 ledger=102
```

#### R1 — Route booking totals (non-cancelled bookings, 10 rows)

| origin | destination | bookings | seats | amount_inr |
| :--- | :--- | :--- | :--- | :--- |
| Bengaluru | Chennai | 6 | 24 | 16440 |
| Bengaluru | Hyderabad | 11 | 27 | 33070 |
| Chennai | Bengaluru | 9 | 21 | 12230 |
| Goa | Mumbai | 16 | 38 | 37440 |
| Hyderabad | Bengaluru | 7 | 21 | 27900 |
| Hyderabad | Pune | 10 | 18 | 14220 |
| Mumbai | Goa | 7 | 17 | 15450 |
| Mumbai | Pune | 10 | 29 | 9730 |
| Pune | Goa | 8 | 24 | 22100 |
| Pune | Mumbai | 8 | 21 | 6620 |

#### R2 — Bus types with non-cancelled booking amount > 60000 (2 rows)

| bus_type | amount_inr |
| :--- | :--- |
| AC Seater | 67750 |
| AC Sleeper | 70000 |

#### R3 — Trips with zero bookings of any status (4 rows)

| id | origin | destination | bookings |
| :--- | :--- | :--- | :--- |
| 13 | Bengaluru | Hyderabad | 0 |
| 17 | Hyderabad | Bengaluru | 0 |
| 20 | Hyderabad | Bengaluru | 0 |
| 50 | Hyderabad | Pune | 0 |

**Interpretation of R3:** (a) An `INNER JOIN` between `trips` and `bookings` would return **46** of the 50 trips (the 46 trips that have at least one booking, excluding empty trips 13, 17, 20, and 50). (b) Using `COUNT(*)` instead of `COUNT(b.id)` would report **1** for each of the four empty trips in R3 because a `LEFT JOIN` still produces one joined output row filled with `NULL` values on the `bookings` side for an unmatched trip, and `COUNT(*)` counts rows regardless of `NULL`s whereas `COUNT(b.id)` counts only non-NULL booking primary keys.

#### R4 — Stale held bookings created before `2026-12-01 08:45:00` (12 rows)

| id | created_at |
| :--- | :--- |
| 8 | 2026-12-01 08:40:00 |
| 11 | 2026-12-01 08:02:00 |
| 14 | 2026-12-01 08:34:00 |
| 25 | 2026-12-01 08:02:00 |
| 28 | 2026-12-01 08:07:00 |
| 58 | 2026-12-01 08:41:00 |
| 63 | 2026-12-01 08:44:00 |
| 78 | 2026-12-01 08:29:00 |
| 104 | 2026-12-01 08:36:00 |
| 105 | 2026-12-01 08:09:00 |
| 106 | 2026-12-01 08:20:00 |
| 107 | 2026-12-01 08:21:00 |

#### R5 — Ledger totals by entry_type (2 rows)

| entry_type | entries | amount_inr |
| :--- | :--- | :--- |
| charge | 90 | 195670 |
| refund | 12 | 12965 |

### Part B — Reference Walkthrough (W01–W28) & CORS Evidence

Run sequentially on a freshly loaded database (`python load_seed.py`):

```text
W01: GET /health
Status: 200
Body: {"status": "ok"}

W02: POST /auth/login (aarav@mail.test with wrong password)
Status: 401
Body: {"detail": "Wrong email or password"}

W03: GET /auth/me (as aarav@mail.test)
Status: 200
Body: {"id": 5, "email": "aarav@mail.test", "full_name": "Aarav Rao", "role": "passenger"}
(password_hash is absent; tampering with the JWT payload or signature returns 401: {"detail": "Invalid or expired token"})

W04: GET /auth/me (no token)
Status: 401
Body: {"detail": "Not authenticated"}

W05: POST /auth/register {"email": "new.user@mail.test", "password": "Passw0rd!", "full_name": "New User"}
Status: 201
Body: {"access_token": "<jwt>", "token_type": "bearer"}

W06: POST /auth/register (same registration again)
Status: 400
Body: {"detail": "Email already registered"}

W07: POST /auth/register (with "password": "short")
Status: 422

W08: GET /trips
Status: 200 (X-Process-Time header present)
Body: total=40, page=1, limit=10, ids=[2, 3, 4, 5, 7, 8, 9, 10, 12, 13]
First item: {"id": 2, "origin": "Bengaluru", "destination": "Chennai", "operator": "Highway Kings", "departure_at": "2026-12-01 18:00:00", "bus_type": "AC Sleeper", "fare_inr": 920, "seats_left": 26}

W09: GET /trips?origin=Pune&destination=Goa
Status: 200
Body: total=4, ids=[42, 43, 44, 45]

W10: GET /trips?max_fare=600
Status: 200
Body: total=12, ids=[5, 8, 9, 10, 22, 23, 24, 25, 27, 28]

W11: GET /trips?origin=pune&destination=goa&max_fare=800
Status: 200
Body: total=2, ids=[42, 43]

W12: GET /trips?page=2&limit=15
Status: 200
Body: total=40, page=2, limit=15, ids=[20, 22, 23, 24, 25, 27, 28, 29, 30, 32, 33, 34, 35, 37, 38]

W13: GET /trips?max_fare=0 ; GET /trips?limit=51
Status: 422 ; 422

W14: GET /trips/22 ; GET /trips/999
Status: 200 {"id": 22, "origin": "Pune", "destination": "Mumbai", "operator": "Highway Kings", "departure_at": "2026-12-01 18:00:00", "bus_type": "AC Seater", "fare_inr": 280, "seats_left": 35} ; 404

W15: GET /operator/summary (as aarav@mail.test)
Status: 403

W16: GET /operator/summary (as ops.manager@seatdesk.test)
Status: 200
Body: {"revenue_inr": 182705, "bookings_by_status": {"cancelled": 18, "completed": 16, "confirmed": 62, "held": 14}, "busiest_route": "Goa to Mumbai", "busiest_route_seats": 38}

W17: POST /operator/release-stale-holds (as ops.manager), then again
Status: 200 {"released": 12, "booking_ids": [8, 11, 14, 25, 28, 58, 63, 78, 104, 105, 106, 107]} ; then 200 {"released": 0, "booking_ids": []}

W18: GET /operator/summary (as ops.manager)
Status: 200
Body: {"revenue_inr": 182705, "bookings_by_status": {"cancelled": 30, "completed": 16, "confirmed": 62, "held": 2}, "busiest_route": "Goa to Mumbai", "busiest_route_seats": 34}

W19: POST /bookings {"trip_id": 22, "seats": 3} (as aarav)
Status: 201
Body: {"id": 111, "trip_id": 22, "passenger_id": 5, "seats": 3, "amount_inr": 840, "status": "held", "created_at": "2026-12-01 09:00:00"}
notifications.log line: booking 111: trip=22 passenger=5 seats=3 amount_inr=840
GET /trips/22 now shows seats_left: 32

W20: Invalid bookings: seats=0 (422); seats=7 (422); trip_id=999 (404); trip_id=1 already departed (400); as ops.manager (403); no token (401)
Statuses: 422; 422; 404; 400; 403; 401

W21: POST /bookings {"trip_id": 15, "seats": 6} four times (as aarav), GET /trips/15, then POST /bookings {"trip_id": 15, "seats": 1}
Statuses: 201 four times (ids 112, 113, 114, 115, amount_inr 8940 each); GET /trips/15 shows seats_left: 0; 5th booking returns 400 {"detail": "Only 0 seats are left"}

W22: POST /bookings/111/pay as diya (403), then as aarav (200 status="confirmed"), then as aarav again (400)
Statuses: 403; 200; 400

W23: GET /operator/summary (as ops.manager)
Status: 200
Body: {"revenue_inr": 183545, "bookings_by_status": {"cancelled": 30, "completed": 16, "confirmed": 63, "held": 6}, "busiest_route": "Bengaluru to Hyderabad", "busiest_route_seats": 47}

W24: PATCH /bookings/111/status as aarav {"status": "boarded"} (403); as conductor.one {"status": "completed"} (400); as conductor.one {"status": "held"} (422); as conductor.one {"status": "boarded"} (200 boarded); again {"status": "boarded"} (400); {"status": "completed"} (200 completed); POST /bookings/111/cancel as aarav (400)
Statuses: 403; 400; 422; 200; 400; 200; 400

W25: POST /bookings/3/cancel as dev (200 refund_inr=740); POST /bookings/18/cancel as ishaan (200 refund_inr=2034); POST /bookings/1/cancel as rohan (200 refund_inr=0), then again (400); POST /bookings/6/cancel as kabir (200 refund_inr=0); POST /bookings/2/cancel as rohan (403)
Statuses: 200 (refund_inr 740); 200 (refund_inr 2034); 200 (refund_inr 0); 400; 200 (refund_inr 0); 403

W26: GET /bookings?status=held (as ops.manager)
Status: 200
Body: total=5, ids=[38, 112, 113, 114, 115]

W27: GET /bookings as aarav (200 total=15, first page ids=[22, 27, 28, 35, 41, 62, 72, 82, 91, 106]); as conductor.one (403); as ops.manager (200 total=115)

W28: GET /operator/summary (as ops.manager)
Status: 200
Body: {"revenue_inr": 180771, "bookings_by_status": {"cancelled": 34, "completed": 17, "confirmed": 59, "held": 5}, "busiest_route": "Bengaluru to Hyderabad", "busiest_route_seats": 45}
After W28, the ledger table holds 105 rows, 14 of them refunds.
```

#### CORS Preflight Evidence

```text
Request 1:
OPTIONS /bookings HTTP/1.1
Origin: http://localhost:5500
Access-Control-Request-Method: POST

Response 1:
HTTP/1.1 200 OK
access-control-allow-origin: http://localhost:5500
access-control-allow-methods: DELETE, GET, HEAD, OPTIONS, PATCH, POST, PUT
access-control-allow-credentials: true

Request 2:
OPTIONS /bookings HTTP/1.1
Origin: http://evil.test
Access-Control-Request-Method: POST

Response 2:
HTTP/1.1 400 Bad Request
(no access-control-allow-origin header present; body: Disallowed CORS origin)
```

### Part C — Algorithms, Timetable, AI Search & Advisory Search Checkpoints

```text
C1 Algorithms Toolkit:
- merge_sorted([360, 540, 1320], [375, 540, 900]) -> [360, 375, 540, 540, 900, 1320]
- merge_sorted([], [5]) -> [5]
- merge_sorted([(1, 'a'), (2, 'a')], [(1, 'b'), (2, 'b')], key=lambda t: t[0]) -> [(1, 'a'), (1, 'b'), (2, 'a'), (2, 'b')]
- second_highest_fare([920, 700, 920, 690, 700]) -> 700
- second_highest_fare([500, 500]) -> None ; second_highest_fare([]) -> None
- second_highest_fare(seeded_fares) -> 1500
- duplicate_bookings(sample) -> [(1, 2)]
- duplicate_bookings(seeded_bookings) -> [(6, 15), (15, 48), (18, 47), (20, 43)]
- pairs_for_budget_nested(seeded_fares, 1000) -> ([(0, 25), (2, 24), (23, 42), (27, 42)], 1225)
- pairs_for_budget_hashed(seeded_fares, 1000) -> ([(0, 25), (2, 24), (23, 42), (27, 42)], 50)
- pairs_for_budget_nested(seeded_fares, 1500) -> ([(0, 34), (2, 33), (17, 29), (20, 30), (20, 43), (25, 40), (35, 45), (35, 47), (42, 44), (45, 46), (46, 47)], 1225)
- pairs_for_budget_hashed(seeded_fares, 1500) -> ([(0, 34), (2, 33), (17, 29), (20, 30), (20, 43), (25, 40), (35, 45), (35, 47), (42, 44), (45, 46), (46, 47)], 50)
- cosine_similarity unit values: ([1, 0], [1, 0]) -> 1.0; ([1, 0], [0, 1]) -> 0.0; ([0, 0], [1, 1]) -> 0.0; ([1, 2, 3], [2, 4, 6]) -> 1.0; ([1, 1, 0], [1, 0, 1]) -> 0.5

C2 Timetable (GET /routes/{route_id}/timetable):
- GET /routes/1/timetable?operator_a=Coastline%20Express&operator_b=Highway%20Kings -> 200, trip_ids [2, 3, 4, 5] with operators [Highway Kings, Coastline Express, Highway Kings, Coastline Express] and departures [2026-12-01 18:00:00, 2026-12-02 06:15:00, 2026-12-02 21:45:00, 2026-12-03 10:00:00]
- Swapping operator_a and operator_b returns the identical list [2, 3, 4, 5]
- GET /routes/1/timetable?operator_a=Highway%20Kings&operator_b=Nobody -> 200, trip_ids [2, 4]
- GET /routes/999/timetable?operator_a=Coastline%20Express&operator_b=Highway%20Kings -> 404

C3 Free-Text Trip Search (POST /ai/search):
- "Pune to Goa under 800" -> 200, parsed={origin: "Pune", destination: "Goa", max_fare_inr: 800, bus_type: null}, total=2, trip_ids=[42, 43]
- "I need an AC sleeper from Mumbai to Goa below INR 1,200" -> 200, parsed={origin: "Mumbai", destination: "Goa", max_fare_inr: 1200, bus_type: "AC Sleeper"}, total=0, trip_ids=[]
- "non ac bus Hyderabad to Pune" -> 200, parsed={origin: "Hyderabad", destination: "Pune", max_fare_inr: null, bus_type: "Non-AC Seater"}, total=2, trip_ids=[47, 48]
- "anything leaving Chennai" -> 200, parsed={origin: "Chennai", destination: null, max_fare_inr: null, bus_type: null}, total=4, trip_ids=[7, 8, 9, 10]
- "cheap bus to Bengaluru within 600 rupees" -> 200, parsed={origin: null, destination: "Bengaluru", max_fare_inr: 600, bus_type: null}, total=3, trip_ids=[8, 9, 10]
- "hello there" -> 502
- "Delhi to Jaipur under 500" -> 502

C4 Policy Search (GET /advisories/search):
- q="refund for cancelling a ticket" -> 200: 1 Cancellation and refund policy (0.4042); 3 Boarding time (0.3397); 8 Delayed departure (0.2981)
- q="luggage kg allowance" -> 200: 2 Luggage allowance (0.6236); 6 Rest stops (0.2722); 3 Boarding time (0.2265)
- q="pay seat hold within minutes" -> 200: 5 Seat hold timer (0.6025); 7 Child fares (0.2683); 3 Boarding time (0.2631)
- q="child ticket" -> 200: 7 Child fares (0.4243); 3 Boarding time (0.2774); 8 Delayed departure (0.1826)
- GET /advisories/search?q=ab -> 422
```

### Part D — Browser Client Checkpoints (F1–F10)

Observed against a freshly loaded database (`python load_seed.py`) with the API at `http://127.0.0.1:8000` and browser client at `http://localhost:5500`:

| Step | Action | Observed Result |
| :--- | :--- | :--- |
| F1 | Open `http://localhost:5500` | Renders 10 trip cards in `#trip-list`; `#message` reads `40 trips found`. |
| F2 | Enter origin `Pune`, destination `Goa`, submit `#search-form` | Sends `GET http://127.0.0.1:8000/trips?origin=Pune&destination=Goa`; renders 4 cards; `#message` reads `4 trips found`; first card `<h3>` title reads `Pune to Goa`. |
| F3 | Enter max fare `abc`, submit; then enter `0`, submit | `#message` reads `Max fare must be a positive whole number` both times; no network request is sent. |
| F4 | Clear origin and destination, enter max fare `600`, submit | `#message` reads `12 trips found`; renders 10 cards (first page of 12 matches). |
| F5 | Enter origin `Delhi`, clear other fields, submit | Renders 0 cards; `#trip-list` contains a single `<p class="empty">No trips found</p>`; `#message` reads `0 trips found`. |
| F6 | Search `Pune` to `Goa` again while signed out, click Book button on first card | `#message` reads `Please log in first`; no network request is sent. |
| F7 | Sign in as `diya@mail.test` with a wrong password | `#message` reads `Wrong email or password`; `localStorage.getItem("seatdesk_token")` remains `null`. |
| F8 | Sign in as `diya@mail.test` with `SeatDesk@2026` | `#message` reads `Logged in as diya@mail.test`; a three-part JWT (`header.payload.signature` with two dots) is stored in `localStorage` under `seatdesk_token`. |
| F9 | Click the book button on the first `Pune to Goa` card (trip 42) | Posts `{"trip_id": 42, "seats": 1}` to `/bookings`, receives 201, reloads the search cards, and after the reload settles `#message` still reads `Seat held: booking #111, INR 620`. |
| F10 | Inspect the first `Pune to Goa` card (trip 42) after reload | `#message` still reads `Seat held: booking #111, INR 620` and the card's availability text has decreased from `41 seats left` to `40 seats left`. |
