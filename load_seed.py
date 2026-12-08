import bcrypt
from sqlalchemy import text
from db import DATABASE_URL, Base, SessionLocal, engine
from models import Booking, Ledger, Route, Trip, User
import seed_data


def load():
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)

    data = seed_data.build()
    pw_bytes = data["demo_password"].encode("utf-8")

    db = SessionLocal()
    try:
        for u in data["users"]:
            hashed = bcrypt.hashpw(pw_bytes, bcrypt.gensalt()).decode("utf-8")
            db.add(
                User(
                    id=u["id"],
                    email=u["email"],
                    password_hash=hashed,
                    full_name=u["full_name"],
                    role=u["role"],
                )
            )
        db.flush()

        for r in data["routes"]:
            db.add(
                Route(
                    id=r["id"],
                    origin=r["origin"],
                    destination=r["destination"],
                    distance_km=r["distance_km"],
                )
            )
        db.flush()

        for t in data["trips"]:
            db.add(
                Trip(
                    id=t["id"],
                    route_id=t["route_id"],
                    operator=t["operator"],
                    departure_at=t["departure_at"],
                    bus_type=t["bus_type"],
                    fare_inr=t["fare_inr"],
                    total_seats=t["total_seats"],
                )
            )
        db.flush()

        for b in data["bookings"]:
            db.add(
                Booking(
                    id=b["id"],
                    trip_id=b["trip_id"],
                    passenger_id=b["passenger_id"],
                    seats=b["seats"],
                    amount_inr=b["amount_inr"],
                    status=b["status"],
                    created_at=b["created_at"],
                )
            )
        db.flush()

        for idx, l in enumerate(data["ledger"], start=1):
            db.add(
                Ledger(
                    id=l.get("id", idx),
                    booking_id=l["booking_id"],
                    entry_type=l["entry_type"],
                    amount_inr=l["amount_inr"],
                )
            )
        db.commit()

        if DATABASE_URL.startswith("postgresql"):
            for table in ("users", "routes", "trips", "bookings", "ledger"):
                db.execute(
                    text(
                        f"SELECT setval(pg_get_serial_sequence('{table}', 'id'), "
                        f"(SELECT MAX(id) FROM {table}));"
                    )
                )
            db.commit()

        print(
            f"loaded: users={len(data['users'])} routes={len(data['routes'])} "
            f"trips={len(data['trips'])} bookings={len(data['bookings'])} "
            f"ledger={len(data['ledger'])}"
        )
    finally:
        db.close()


if __name__ == "__main__":
    load()
