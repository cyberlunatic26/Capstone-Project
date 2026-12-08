-- R1: For every route: origin, destination, the number of bookings (bookings),
-- the sum of seats (seats) and the sum of amount_inr (amount_inr),
-- counting only bookings whose status is not cancelled.
SELECT
    r.origin,
    r.destination,
    COUNT(b.id) AS bookings,
    SUM(b.seats) AS seats,
    SUM(b.amount_inr) AS amount_inr
FROM bookings b
JOIN trips t ON b.trip_id = t.id
JOIN routes r ON t.route_id = r.id
WHERE b.status != 'cancelled'
GROUP BY r.id, r.origin, r.destination
ORDER BY r.origin, r.destination;

-- R2: The bus_type values whose summed amount_inr over non-cancelled bookings
-- is greater than 60000, with that sum.
SELECT
    t.bus_type,
    SUM(b.amount_inr) AS amount_inr
FROM bookings b
JOIN trips t ON b.trip_id = t.id
WHERE b.status != 'cancelled'
GROUP BY t.bus_type
HAVING SUM(b.amount_inr) > 60000
ORDER BY t.bus_type;

-- R3: Every trip that has no booking of any status: id, origin, destination
-- and bookings (which is 0). Start from trips and use a LEFT JOIN to bookings;
-- count with COUNT(b.id) on the booking side's own key.
SELECT
    t.id,
    r.origin,
    r.destination,
    COUNT(b.id) AS bookings
FROM trips t
JOIN routes r ON t.route_id = r.id
LEFT JOIN bookings b ON t.id = b.trip_id
GROUP BY t.id, r.origin, r.destination
HAVING COUNT(b.id) = 0
ORDER BY t.id;

-- R4: The id and created_at of bookings with status held created before
-- '2026-12-01 08:45:00' (more than 15 minutes before the desk clock).
SELECT
    id,
    created_at
FROM bookings
WHERE status = 'held'
  AND created_at < '2026-12-01 08:45:00'
ORDER BY id;

-- R5: For each entry_type in ledger: the number of entries (entries)
-- and the sum of amount_inr.
SELECT
    entry_type,
    COUNT(*) AS entries,
    SUM(amount_inr) AS amount_inr
FROM ledger
GROUP BY entry_type
ORDER BY entry_type;
