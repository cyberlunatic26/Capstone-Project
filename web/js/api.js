const API_BASE = "http://127.0.0.1:8000";

function fetchTrips(origin, destination, maxFare) {
  const params = [];
  if (origin) {
    params.push("origin=" + encodeURIComponent(origin));
  }
  if (destination) {
    params.push("destination=" + encodeURIComponent(destination));
  }
  if (maxFare) {
    params.push("max_fare=" + encodeURIComponent(maxFare));
  }
  const queryString = params.length > 0 ? "?" + params.join("&") : "";
  return fetch(API_BASE + "/trips" + queryString).then((res) =>
    res.json().then((data) => ({ status: res.status, ok: res.ok, data: data }))
  );
}

function loginUser(email, password) {
  return fetch(API_BASE + "/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: email, password: password }),
  }).then((res) =>
    res.json().then((data) => ({ status: res.status, ok: res.ok, data: data }))
  );
}

function bookTripSeat(tripId, token) {
  return fetch(API_BASE + "/bookings", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer " + token,
    },
    body: JSON.stringify({ trip_id: Number(tripId), seats: 1 }),
  }).then((res) =>
    res.json().then((data) => ({ status: res.status, ok: res.ok, data: data }))
  );
}
