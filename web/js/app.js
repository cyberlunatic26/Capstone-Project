const loginForm = document.getElementById("login-form");
const emailInput = document.getElementById("email");
const passwordInput = document.getElementById("password");

const searchForm = document.getElementById("search-form");
const originInput = document.getElementById("origin");
const destinationInput = document.getElementById("destination");
const maxFareInput = document.getElementById("max-fare");

const messageEl = document.getElementById("message");
const tripListEl = document.getElementById("trip-list");

function showMessage(text) {
  messageEl.textContent = text;
  messageEl.classList.remove("toast-show");
  void messageEl.offsetWidth;
  messageEl.classList.add("toast-show");
}

function renderTrips(items) {
  while (tripListEl.firstChild) {
    tripListEl.removeChild(tripListEl.firstChild);
  }

  if (!items || items.length === 0) {
    const emptyP = document.createElement("p");
    emptyP.className = "empty";
    emptyP.textContent = "No trips found";
    tripListEl.appendChild(emptyP);
    return;
  }

  items.forEach((trip) => {
    const card = document.createElement("article");
    card.className = "trip-card";

    const title = document.createElement("h3");
    title.textContent = trip.origin + " to " + trip.destination;
    card.appendChild(title);

    const opBus = document.createElement("p");
    opBus.textContent = trip.operator + " - " + trip.bus_type;
    card.appendChild(opBus);

    const dep = document.createElement("p");
    dep.textContent = trip.departure_at;
    card.appendChild(dep);

    const fare = document.createElement("p");
    fare.textContent = "INR " + trip.fare_inr;
    card.appendChild(fare);

    const seats = document.createElement("p");
    seats.textContent = trip.seats_left + " seats left";
    card.appendChild(seats);

    const btn = document.createElement("button");
    btn.className = "book-btn";
    btn.setAttribute("data-trip-id", String(trip.id));
    btn.textContent = "Book 1 Seat";
    card.appendChild(btn);

    tripListEl.appendChild(card);
  });
}

function loadTrips(skipMessage) {
  const origin = originInput.value.trim();
  const destination = destinationInput.value.trim();
  const maxFare = maxFareInput.value.trim();

  if (maxFare !== "") {
    if (!/^[1-9]\d*$/.test(maxFare)) {
      showMessage("Max fare must be a positive whole number");
      return;
    }
  }

  fetchTrips(origin, destination, maxFare)
    .then((result) => {
      if (result.ok) {
        renderTrips(result.data.items);
        if (!skipMessage) {
          showMessage(result.data.total + " trips found");
        }
      } else if (typeof result.data.detail === "string") {
        showMessage(result.data.detail);
      }
    })
    .catch(() => {
      showMessage("Could not reach SeatDesk");
    });
}

searchForm.addEventListener("submit", (event) => {
  event.preventDefault();
  loadTrips(false);
});

loginForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const email = emailInput.value.trim();
  const password = passwordInput.value;

  loginUser(email, password)
    .then((result) => {
      if (result.status === 200 && result.data.access_token) {
        localStorage.setItem("seatdesk_token", result.data.access_token);
        showMessage("Logged in as " + email);
      } else if (typeof result.data.detail === "string") {
        showMessage(result.data.detail);
      }
    })
    .catch(() => {
      showMessage("Could not reach SeatDesk");
    });
});

tripListEl.addEventListener("click", (event) => {
  const target = event.target;
  if (!target || !target.classList.contains("book-btn")) {
    return;
  }

  const tripId = target.getAttribute("data-trip-id");
  const token = localStorage.getItem("seatdesk_token");
  if (!token) {
    showMessage("Please log in first");
    return;
  }

  bookTripSeat(tripId, token)
    .then((result) => {
      if (result.status === 201) {
        showMessage(
          "Seat held: booking #" + result.data.id + ", INR " + result.data.amount_inr
        );
        loadTrips(true);
      } else if (typeof result.data.detail === "string") {
        showMessage(result.data.detail);
      }
    })
    .catch(() => {
      showMessage("Could not reach SeatDesk");
    });
});

document.addEventListener("DOMContentLoaded", () => {
  loadTrips(false);
});