const API_BASE = "http://127.0.0.1:8000";

function parseJsonResponse(res) {
  return res.json().then((data) => ({ status: res.status, ok: res.ok, data: data }));
}

function fetchTrips(origin, destination, maxFare, page) {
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
  if (page && page > 1) {
    params.push("page=" + encodeURIComponent(page));
  }
  const queryString = params.length > 0 ? "?" + params.join("&") : "";
  return fetch(API_BASE + "/trips" + queryString).then(parseJsonResponse);
}

function loginUser(email, password) {
  return fetch(API_BASE + "/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: email, password: password }),
  }).then(parseJsonResponse);
}

function registerUser(fullName, email, password) {
  return fetch(API_BASE + "/auth/register", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ full_name: fullName, email: email, password: password }),
  }).then(parseJsonResponse);
}

function fetchCurrentUser(token) {
  return fetch(API_BASE + "/auth/me", {
    headers: { Authorization: "Bearer " + token },
  }).then(parseJsonResponse);
}

function bookTripSeat(tripId, token) {
  return fetch(API_BASE + "/bookings", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer " + token,
    },
    body: JSON.stringify({ trip_id: Number(tripId), seats: 1 }),
  }).then(parseJsonResponse);
}

function fetchBookings(token, limit) {
  const q = limit ? "?limit=" + encodeURIComponent(limit) : "?limit=50";
  return fetch(API_BASE + "/bookings" + q, {
    headers: { Authorization: "Bearer " + token },
  }).then(parseJsonResponse);
}

function payBooking(bookingId, token) {
  return fetch(API_BASE + "/bookings/" + encodeURIComponent(bookingId) + "/pay", {
    method: "POST",
    headers: { Authorization: "Bearer " + token },
  }).then(parseJsonResponse);
}

function cancelBooking(bookingId, token) {
  return fetch(API_BASE + "/bookings/" + encodeURIComponent(bookingId) + "/cancel", {
    method: "POST",
    headers: { Authorization: "Bearer " + token },
  }).then(parseJsonResponse);
}

function updateBookingStatus(bookingId, status, token) {
  return fetch(API_BASE + "/bookings/" + encodeURIComponent(bookingId) + "/status", {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer " + token,
    },
    body: JSON.stringify({ status: status }),
  }).then(parseJsonResponse);
}

function fetchOperatorSummary(token) {
  return fetch(API_BASE + "/operator/summary", {
    headers: { Authorization: "Bearer " + token },
  }).then(parseJsonResponse);
}

function releaseStaleHolds(token) {
  return fetch(API_BASE + "/operator/release-stale-holds", {
    method: "POST",
    headers: { Authorization: "Bearer " + token },
  }).then(parseJsonResponse);
}

function runAiSearch(queryText) {
  return fetch(API_BASE + "/ai/search", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ query: queryText }),
  }).then(parseJsonResponse);
}

function searchAdvisories(queryText) {
  return fetch(API_BASE + "/advisories/search?q=" + encodeURIComponent(queryText) + "&top_k=3")
    .then(parseJsonResponse);
}
