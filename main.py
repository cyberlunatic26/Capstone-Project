from datetime import datetime
import logging
import time
from fastapi import BackgroundTasks, Depends, FastAPI, HTTPException, Query, Request
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import func
from sqlalchemy.orm import Session

import advisories
import algo
from db import get_db
import llm_client
import mock_llm
from models import Booking, Ledger, Route, Trip, User
from schemas import (
    AISearchOut,
    AISearchRequest,
    AdvisoryResultOut,
    BookingCreate,
    BookingOut,
    BookingPage,
    CancelBookingOut,
    LoginRequest,
    OperatorSummaryOut,
    RegisterRequest,
    ReleaseHoldsOut,
    StatusUpdateRequest,
    TimetableItemOut,
    TokenResponse,
    TripOut,
    TripPage,
    UserOut,
)
from security import (
    create_access_token,
    get_current_user,
    hash_password,
    require_roles,
    verify_password,
)
from seed_data import DESK_NOW, FMT

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(message)s")
logger = logging.getLogger("seatdesk")

app = FastAPI(title="SeatDesk API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5500", "http://127.0.0.1:5500"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.middleware("http")
async def add_process_time_header(request: Request, call_next):
    start = time.perf_counter()
    response = await call_next(request)
    elapsed = time.perf_counter() - start
    response.headers["X-Process-Time"] = f"{elapsed:.6f}"
    logger.info("%s %s -> %s (%.6fs)", request.method, request.url.path, response.status_code, elapsed)
    return response


def hours_until(departure_at: str, now: str) -> float:
    return (datetime.strptime(departure_at, FMT) - datetime.strptime(now, FMT)).total_seconds() / 3600


def compute_seats_left(db: Session, trip: Trip) -> int:
    occupied = (
        db.query(func.coalesce(func.sum(Booking.seats), 0))
        .filter(
            Booking.trip_id == trip.id,
            Booking.status.in_(["held", "confirmed", "boarded", "completed"]),
        )
        .scalar()
    )
    return trip.total_seats - int(occupied or 0)


def serialize_trip(db: Session, trip: Trip) -> TripOut:
    return TripOut(
        id=trip.id,
        origin=trip.route.origin,
        destination=trip.route.destination,
        operator=trip.operator,
        departure_at=trip.departure_at,
        bus_type=trip.bus_type,
        fare_inr=trip.fare_inr,
        seats_left=compute_seats_left(db, trip),
    )


def write_booking_notification(booking_id: int, trip_id: int, passenger_id: int, seats: int, amount_inr: int):
    with open("notifications.log", "a", encoding="utf-8") as f:
        f.write(
            f"booking {booking_id}: trip={trip_id} passenger={passenger_id} "
            f"seats={seats} amount_inr={amount_inr}\n"
        )


@app.get("/health")
def health():
    return {"status": "ok"}


@app.post("/auth/register", response_model=TokenResponse, status_code=201)
def register(payload: RegisterRequest, db: Session = Depends(get_db)):
    existing = db.query(User).filter(User.email == payload.email).first()
    if existing:
        raise HTTPException(status_code=400, detail="Email already registered")
    user = User(
        email=payload.email,
        password_hash=hash_password(payload.password),
        full_name=payload.full_name,
        role="passenger",
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    token = create_access_token(user.id, user.role)
    return TokenResponse(access_token=token, token_type="bearer")


@app.post("/auth/login", response_model=TokenResponse)
def login(payload: LoginRequest, db: Session = Depends(get_db)):
    user = db.query(User).filter(User.email == payload.email).first()
    if user is None or not verify_password(payload.password, user.password_hash):
        raise HTTPException(status_code=401, detail="Wrong email or password")
    token = create_access_token(user.id, user.role)
    return TokenResponse(access_token=token, token_type="bearer")


@app.get("/auth/me", response_model=UserOut)
def auth_me(current_user: User = Depends(get_current_user)):
    return current_user


@app.get("/trips", response_model=TripPage)
def list_trips(
    origin: str | None = None,
    destination: str | None = None,
    bus_type: str | None = None,
    max_fare: int | None = Query(default=None, gt=0),
    page: int = Query(default=1, ge=1),
    limit: int = Query(default=10, ge=1, le=50),
    db: Session = Depends(get_db),
):
    query = (
        db.query(Trip)
        .join(Route, Trip.route_id == Route.id)
        .filter(Trip.departure_at >= DESK_NOW)
    )
    if origin is not None:
        query = query.filter(func.lower(Route.origin) == origin.lower())
    if destination is not None:
        query = query.filter(func.lower(Route.destination) == destination.lower())
    if bus_type is not None:
        query = query.filter(func.lower(Trip.bus_type) == bus_type.lower())
    if max_fare is not None:
        query = query.filter(Trip.fare_inr <= max_fare)

    query = query.order_by(Trip.id.asc())
    total = query.count()
    rows = query.offset((page - 1) * limit).limit(limit).all()
    items = [serialize_trip(db, t) for t in rows]
    return TripPage(items=items, total=total, page=page, limit=limit)


@app.get("/trips/{trip_id}", response_model=TripOut)
def get_trip(trip_id: int, db: Session = Depends(get_db)):
    trip = db.get(Trip, trip_id)
    if trip is None:
        raise HTTPException(status_code=404, detail="Trip not found")
    return serialize_trip(db, trip)


@app.post("/bookings", response_model=BookingOut, status_code=201)
def create_booking(
    payload: BookingCreate,
    background_tasks: BackgroundTasks,
    current_user: User = Depends(require_roles("passenger")),
    db: Session = Depends(get_db),
):
    trip = db.get(Trip, payload.trip_id)
    if trip is None:
        raise HTTPException(status_code=404, detail="Trip not found")
    if trip.departure_at < DESK_NOW:
        raise HTTPException(status_code=400, detail="Trip has already departed")

    left = compute_seats_left(db, trip)
    if payload.seats > left:
        raise HTTPException(status_code=400, detail=f"Only {left} seats are left")

    amount_inr = payload.seats * trip.fare_inr
    booking = Booking(
        trip_id=trip.id,
        passenger_id=current_user.id,
        seats=payload.seats,
        amount_inr=amount_inr,
        status="held",
        created_at=DESK_NOW,
    )
    db.add(booking)
    db.commit()
    db.refresh(booking)

    background_tasks.add_task(
        write_booking_notification,
        booking.id,
        booking.trip_id,
        booking.passenger_id,
        booking.seats,
        booking.amount_inr,
    )
    return booking


@app.get("/bookings", response_model=BookingPage)
def list_bookings(
    status: str | None = None,
    page: int = Query(default=1, ge=1),
    limit: int = Query(default=10, ge=1, le=50),
    current_user: User = Depends(require_roles("passenger", "operator")),
    db: Session = Depends(get_db),
):
    query = db.query(Booking)
    if current_user.role == "passenger":
        query = query.filter(Booking.passenger_id == current_user.id)
    if status is not None:
        query = query.filter(Booking.status == status)

    query = query.order_by(Booking.id.asc())
    total = query.count()
    rows = query.offset((page - 1) * limit).limit(limit).all()
    return BookingPage(items=rows, total=total, page=page, limit=limit)


@app.post("/bookings/{booking_id}/pay", response_model=BookingOut)
def pay_booking(
    booking_id: int,
    current_user: User = Depends(require_roles("passenger")),
    db: Session = Depends(get_db),
):
    booking = db.get(Booking, booking_id)
    if booking is None:
        raise HTTPException(status_code=404, detail="Booking not found")
    if booking.passenger_id != current_user.id:
        raise HTTPException(status_code=403, detail="Not your booking")
    if booking.status != "held":
        raise HTTPException(status_code=400, detail="Only held bookings can be paid")

    booking.status = "confirmed"
    db.add(Ledger(booking_id=booking.id, entry_type="charge", amount_inr=booking.amount_inr))
    db.commit()
    db.refresh(booking)
    return booking


@app.patch("/bookings/{booking_id}/status", response_model=BookingOut)
def update_booking_status(
    booking_id: int,
    payload: StatusUpdateRequest,
    current_user: User = Depends(require_roles("operator", "conductor")),
    db: Session = Depends(get_db),
):
    booking = db.get(Booking, booking_id)
    if booking is None:
        raise HTTPException(status_code=404, detail="Booking not found")

    valid_move = (booking.status == "confirmed" and payload.status == "boarded") or (
        booking.status == "boarded" and payload.status == "completed"
    )
    if not valid_move:
        raise HTTPException(
            status_code=400,
            detail=f"Invalid status transition from {booking.status} to {payload.status}",
        )

    booking.status = payload.status
    db.commit()
    db.refresh(booking)
    return booking


@app.post("/bookings/{booking_id}/cancel", response_model=CancelBookingOut)
def cancel_booking(
    booking_id: int,
    current_user: User = Depends(require_roles("passenger")),
    db: Session = Depends(get_db),
):
    booking = db.get(Booking, booking_id)
    if booking is None:
        raise HTTPException(status_code=404, detail="Booking not found")
    if booking.passenger_id != current_user.id:
        raise HTTPException(status_code=403, detail="Not your booking")
    if booking.status not in ("held", "confirmed"):
        raise HTTPException(status_code=400, detail="Booking cannot be cancelled")

    refund_inr = 0
    if booking.status == "confirmed":
        h = hours_until(booking.trip.departure_at, DESK_NOW)
        pct = 90 if h >= 24 else (50 if h >= 12 else 0)
        refund_inr = booking.amount_inr * pct // 100
        if refund_inr > 0:
            db.add(Ledger(booking_id=booking.id, entry_type="refund", amount_inr=refund_inr))

    booking.status = "cancelled"
    db.commit()
    return CancelBookingOut(id=booking.id, status="cancelled", refund_inr=refund_inr)


@app.get("/operator/summary", response_model=OperatorSummaryOut)
def operator_summary(
    current_user: User = Depends(require_roles("operator")),
    db: Session = Depends(get_db),
):
    charges = (
        db.query(func.coalesce(func.sum(Ledger.amount_inr), 0))
        .filter(Ledger.entry_type == "charge")
        .scalar()
    )
    refunds = (
        db.query(func.coalesce(func.sum(Ledger.amount_inr), 0))
        .filter(Ledger.entry_type == "refund")
        .scalar()
    )
    revenue_inr = int(charges or 0) - int(refunds or 0)

    status_rows = (
        db.query(Booking.status, func.count(Booking.id))
        .group_by(Booking.status)
        .all()
    )
    bookings_by_status = {status: count for status, count in status_rows if count > 0}

    routes = db.query(Route).order_by(Route.id.asc()).all()
    busiest_route = ""
    busiest_route_seats = -1
    for r in routes:
        seat_sum = (
            db.query(func.coalesce(func.sum(Booking.seats), 0))
            .join(Trip, Booking.trip_id == Trip.id)
            .filter(Trip.route_id == r.id, Booking.status != "cancelled")
            .scalar()
        )
        seat_total = int(seat_sum or 0)
        if seat_total > busiest_route_seats:
            busiest_route_seats = seat_total
            busiest_route = f"{r.origin} to {r.destination}"

    return OperatorSummaryOut(
        revenue_inr=revenue_inr,
        bookings_by_status=bookings_by_status,
        busiest_route=busiest_route,
        busiest_route_seats=busiest_route_seats,
    )


@app.post("/operator/release-stale-holds", response_model=ReleaseHoldsOut)
def release_stale_holds(
    current_user: User = Depends(require_roles("operator")),
    db: Session = Depends(get_db),
):
    stale_bookings = (
        db.query(Booking)
        .filter(Booking.status == "held")
        .order_by(Booking.id.asc())
        .all()
    )
    released_ids = []
    for b in stale_bookings:
        age_minutes = (
            datetime.strptime(DESK_NOW, FMT) - datetime.strptime(b.created_at, FMT)
        ).total_seconds() / 60
        if age_minutes > 15:
            b.status = "cancelled"
            released_ids.append(b.id)

    db.commit()
    return ReleaseHoldsOut(released=len(released_ids), booking_ids=released_ids)


@app.get("/routes/{route_id}/timetable", response_model=list[TimetableItemOut])
def route_timetable(
    route_id: int,
    operator_a: str = Query(...),
    operator_b: str = Query(...),
    db: Session = Depends(get_db),
):
    route = db.get(Route, route_id)
    if route is None:
        raise HTTPException(status_code=404, detail="Route not found")

    trips_a = (
        db.query(Trip)
        .filter(
            Trip.route_id == route_id,
            Trip.departure_at >= DESK_NOW,
            Trip.operator == operator_a,
        )
        .order_by(Trip.departure_at.asc(), Trip.id.asc())
        .all()
    )
    trips_b = (
        db.query(Trip)
        .filter(
            Trip.route_id == route_id,
            Trip.departure_at >= DESK_NOW,
            Trip.operator == operator_b,
        )
        .order_by(Trip.departure_at.asc(), Trip.id.asc())
        .all()
    )

    list_a = [
        {"trip_id": t.id, "operator": t.operator, "departure_at": t.departure_at}
        for t in trips_a
    ]
    list_b = [
        {"trip_id": t.id, "operator": t.operator, "departure_at": t.departure_at}
        for t in trips_b
    ]
    merged = algo.merge_sorted(list_a, list_b, key=lambda x: x["departure_at"])
    return merged


@app.post("/ai/search", response_model=AISearchOut)
def ai_trip_search(payload: AISearchRequest, db: Session = Depends(get_db)):
    try:
        parsed = llm_client.extract_trip_query(payload.query)
    except ValueError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc

    query = (
        db.query(Trip)
        .join(Route, Trip.route_id == Route.id)
        .filter(Trip.departure_at >= DESK_NOW)
    )
    if parsed.origin is not None:
        query = query.filter(func.lower(Route.origin) == parsed.origin.lower())
    if parsed.destination is not None:
        query = query.filter(func.lower(Route.destination) == parsed.destination.lower())
    if parsed.bus_type is not None:
        query = query.filter(func.lower(Trip.bus_type) == parsed.bus_type.lower())
    if parsed.max_fare_inr is not None:
        query = query.filter(Trip.fare_inr <= parsed.max_fare_inr)

    query = query.order_by(Trip.id.asc())
    total = query.count()
    rows = query.limit(5).all()
    trips = [serialize_trip(db, t) for t in rows]
    return AISearchOut(parsed=parsed, total=total, trips=trips)


@app.get("/advisories/search", response_model=list[AdvisoryResultOut])
def search_advisories(
    q: str = Query(..., min_length=3),
    top_k: int = Query(default=3, ge=1, le=8),
):
    q_vec = mock_llm.mock_embed(q)
    scored = []
    for adv in advisories.ADVISORIES:
        doc_text = f"{adv['title']} {adv['text']}"
        doc_vec = mock_llm.mock_embed(doc_text)
        score = round(algo.cosine_similarity(q_vec, doc_vec), 4)
        scored.append(
            AdvisoryResultOut(
                id=adv["id"],
                title=adv["title"],
                text=adv["text"],
                score=score,
            )
        )
    scored.sort(key=lambda item: (-item.score, item.id))
    return scored[:top_k]
