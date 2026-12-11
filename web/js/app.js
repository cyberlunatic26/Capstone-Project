const loginForm = document.getElementById("login-form");
const emailInput = document.getElementById("email");
const passwordInput = document.getElementById("password");
const registerForm = document.getElementById("register-form");
const regNameInput = document.getElementById("reg-name");
const regEmailInput = document.getElementById("reg-email");
const regPasswordInput = document.getElementById("reg-password");

const searchForm = document.getElementById("search-form");
const originInput = document.getElementById("origin");
const destinationInput = document.getElementById("destination");
const maxFareInput = document.getElementById("max-fare");
const quickRoutesEl = document.getElementById("quick-routes");

const messageEl = document.getElementById("message");
const tripListEl = document.getElementById("trip-list");
const resultsMetaEl = document.getElementById("results-meta");

const paginationBar = document.getElementById("pagination-bar");
const prevPageBtn = document.getElementById("prev-page-btn");
const nextPageBtn = document.getElementById("next-page-btn");
const pageInfoEl = document.getElementById("page-info");

const authButtonsEl = document.getElementById("auth-buttons");
const userPillEl = document.getElementById("user-pill");
const userPillTextEl = document.getElementById("user-pill-text");
const signoutBtn = document.getElementById("signout-btn");

const authModalEl = document.getElementById("auth-modal");
const openSigninBtn = document.getElementById("open-signin-btn");
const openSignupBtn = document.getElementById("open-signup-btn");
const closeModalBtn = document.getElementById("close-modal-btn");
const switchSigninBtn = document.getElementById("switch-signin-btn");
const switchSignupBtn = document.getElementById("switch-signup-btn");
const modalTitleEl = document.getElementById("modal-title");

const viewTabsEl = document.getElementById("view-tabs");
const tabBookingsBtn = document.getElementById("tab-bookings-btn");
const tabOperatorBtn = document.getElementById("tab-operator-btn");
const tabConductorBtn = document.getElementById("tab-conductor-btn");
const bookingsCountEl = document.getElementById("bookings-count");

const bookingsListEl = document.getElementById("bookings-list");
const refreshBookingsBtn = document.getElementById("refresh-bookings-btn");

const operatorKpisEl = document.getElementById("operator-kpis");
const operatorBookingsEl = document.getElementById("operator-bookings-list");
const releaseHoldsBtn = document.getElementById("release-holds-btn");
const refreshOperatorBtn = document.getElementById("refresh-operator-btn");

const conductorForm = document.getElementById("conductor-form");
const conductorBookingIdInput = document.getElementById("conductor-booking-id");
const conductorStatusSelect = document.getElementById("conductor-status");
const conductorFeedbackEl = document.getElementById("conductor-feedback");

const aiSearchForm = document.getElementById("ai-search-form");
const aiQueryInput = document.getElementById("ai-query");
const aiParsedTagsEl = document.getElementById("ai-parsed-tags");
const aiResultsEl = document.getElementById("ai-results");

const advisoryForm = document.getElementById("advisory-form");
const advisoryQueryInput = document.getElementById("advisory-query");
const advisoryResultsEl = document.getElementById("advisory-results");

let currentPage = 1;
let totalPages = 1;
let currentUser = null;

function clearElement(el) {
  while (el.firstChild) {
    el.removeChild(el.firstChild);
  }
}

function showMessage(text) {
  messageEl.textContent = text;
  messageEl.classList.remove("toast-show");
  void messageEl.offsetWidth;
  messageEl.classList.add("toast-show");
}

function openAuthModal(mode) {
  authModalEl.classList.remove("hidden");
  setAuthMode(mode || "signin");
}

function closeAuthModal() {
  authModalEl.classList.add("hidden");
}

function setAuthMode(mode) {
  if (mode === "signup") {
    loginForm.classList.add("hidden");
    registerForm.classList.remove("hidden");
    switchSigninBtn.classList.remove("active");
    switchSignupBtn.classList.add("active");
    modalTitleEl.textContent = "Create your SeatDesk account";
  } else {
    registerForm.classList.add("hidden");
    loginForm.classList.remove("hidden");
    switchSignupBtn.classList.remove("active");
    switchSigninBtn.classList.add("active");
    modalTitleEl.textContent = "Sign in to hold your seat";
  }
}

function switchTab(panelId) {
  const panels = document.querySelectorAll(".tab-panel");
  panels.forEach((p) => {
    if (p.id === panelId) {
      p.classList.remove("hidden");
    } else {
      p.classList.add("hidden");
    }
  });
  const btns = viewTabsEl.querySelectorAll(".tab-btn");
  btns.forEach((b) => {
    if (b.getAttribute("data-tab") === panelId) {
      b.classList.add("active");
    } else {
      b.classList.remove("active");
    }
  });
}

function updateUserUI(user) {
  currentUser = user;
  if (!user) {
    authButtonsEl.classList.remove("hidden");
    userPillEl.classList.add("hidden");
    tabBookingsBtn.classList.add("hidden");
    tabOperatorBtn.classList.add("hidden");
    tabConductorBtn.classList.add("hidden");
    switchTab("trips-panel");
    return;
  }

  authButtonsEl.classList.add("hidden");
  userPillEl.classList.remove("hidden");
  userPillTextEl.textContent = user.full_name + " (#" + user.id + " · " + user.role + ")";

  tabBookingsBtn.classList.toggle("hidden", user.role !== "passenger");
  tabOperatorBtn.classList.toggle("hidden", user.role !== "operator");
  tabConductorBtn.classList.toggle("hidden", user.role !== "conductor");

  if (user.role === "passenger") {
    loadPassengerBookings();
  } else if (user.role === "operator") {
    loadOperatorDesk();
  }
}

function syncSession() {
  const token = localStorage.getItem("seatdesk_token");
  if (!token) {
    updateUserUI(null);
    return;
  }
  fetchCurrentUser(token)
    .then((result) => {
      if (result.ok) {
        updateUserUI(result.data);
      } else {
        localStorage.removeItem("seatdesk_token");
        updateUserUI(null);
      }
    })
    .catch(() => {
      updateUserUI(null);
    });
}

function renderTrips(items) {
  clearElement(tripListEl);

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

function renderPagination(total, page, limit) {
  currentPage = page;
  totalPages = Math.max(1, Math.ceil(total / limit));
  resultsMetaEl.textContent = total + " matching trip" + (total === 1 ? "" : "s");

  if (total > limit) {
    paginationBar.classList.remove("hidden");
    pageInfoEl.textContent = "Page " + currentPage + " of " + totalPages;
    prevPageBtn.disabled = currentPage <= 1;
    nextPageBtn.disabled = currentPage >= totalPages;
  } else {
    paginationBar.classList.add("hidden");
  }
}

function loadTrips(skipMessage, page) {
  const origin = originInput.value.trim();
  const destination = destinationInput.value.trim();
  const maxFare = maxFareInput.value.trim();

  if (maxFare !== "") {
    if (!/^[1-9]\d*$/.test(maxFare)) {
      showMessage("Max fare must be a positive whole number");
      return;
    }
  }

  const targetPage = page || 1;

  fetchTrips(origin, destination, maxFare, targetPage)
    .then((result) => {
      if (result.ok) {
        renderTrips(result.data.items);
        renderPagination(result.data.total, result.data.page, result.data.limit);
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

function renderBookingCards(container, items, role) {
  clearElement(container);
  if (!items || items.length === 0) {
    const emptyP = document.createElement("p");
    emptyP.className = "empty";
    emptyP.textContent = "No bookings found";
    container.appendChild(emptyP);
    return;
  }

  items.slice().reverse().forEach((b) => {
    const card = document.createElement("article");
    card.className = "booking-card";

    const top = document.createElement("div");
    top.className = "booking-top";

    const idEl = document.createElement("strong");
    idEl.textContent = "Booking #" + b.id + " · Trip #" + b.trip_id;
    top.appendChild(idEl);

    const badge = document.createElement("span");
    badge.className = "status-badge status-" + b.status;
    badge.textContent = b.status;
    top.appendChild(badge);
    card.appendChild(top);

    const meta = document.createElement("p");
    meta.textContent = b.seats + " seat(s) · INR " + b.amount_inr + " · Passenger #" + b.passenger_id;
    card.appendChild(meta);

    const created = document.createElement("p");
    created.textContent = "Created: " + b.created_at;
    card.appendChild(created);

    const actions = document.createElement("div");
    actions.className = "booking-actions";

    if (role === "passenger") {
      if (b.status === "held") {
        const payBtn = document.createElement("button");
        payBtn.className = "btn-primary action-pay-btn";
        payBtn.setAttribute("data-booking-id", String(b.id));
        payBtn.textContent = "Pay INR " + b.amount_inr;
        actions.appendChild(payBtn);
      }
      if (b.status === "held" || b.status === "confirmed") {
        const cancelBtn = document.createElement("button");
        cancelBtn.className = "btn-outline-dark action-cancel-btn";
        cancelBtn.setAttribute("data-booking-id", String(b.id));
        cancelBtn.textContent = "Cancel";
        actions.appendChild(cancelBtn);
      }
    } else if (role === "operator") {
      if (b.status === "confirmed") {
        const boardBtn = document.createElement("button");
        boardBtn.className = "btn-primary action-status-btn";
        boardBtn.setAttribute("data-booking-id", String(b.id));
        boardBtn.setAttribute("data-next-status", "boarded");
        boardBtn.textContent = "Mark Boarded";
        actions.appendChild(boardBtn);
      } else if (b.status === "boarded") {
        const completeBtn = document.createElement("button");
        completeBtn.className = "btn-accent action-status-btn";
        completeBtn.setAttribute("data-booking-id", String(b.id));
        completeBtn.setAttribute("data-next-status", "completed");
        completeBtn.textContent = "Mark Completed";
        actions.appendChild(completeBtn);
      }
    }

    if (actions.childNodes.length > 0) {
      card.appendChild(actions);
    }
    container.appendChild(card);
  });
}

function loadPassengerBookings() {
  const token = localStorage.getItem("seatdesk_token");
  if (!token) return;
  fetchBookings(token, 50)
    .then((result) => {
      if (result.ok) {
        bookingsCountEl.textContent = String(result.data.total);
        renderBookingCards(bookingsListEl, result.data.items, "passenger");
      }
    })
    .catch(() => {});
}

function loadOperatorDesk() {
  const token = localStorage.getItem("seatdesk_token");
  if (!token) return;

  fetchOperatorSummary(token)
    .then((result) => {
      if (!result.ok) return;
      clearElement(operatorKpisEl);
      const s = result.data;
      const metrics = [
        { label: "Net Revenue", value: "INR " + s.revenue_inr },
        { label: "Busiest Route", value: s.busiest_route + " (" + s.busiest_route_seats + " seats)" },
        { label: "Confirmed / Held", value: (s.bookings_by_status.confirmed || 0) + " / " + (s.bookings_by_status.held || 0) },
        { label: "Completed / Cancelled", value: (s.bookings_by_status.completed || 0) + " / " + (s.bookings_by_status.cancelled || 0) },
      ];
      metrics.forEach((m) => {
        const card = document.createElement("div");
        card.className = "kpi-card";
        const lbl = document.createElement("div");
        lbl.className = "kpi-label";
        lbl.textContent = m.label;
        const val = document.createElement("div");
        val.className = "kpi-value";
        val.textContent = m.value;
        card.appendChild(lbl);
        card.appendChild(val);
        operatorKpisEl.appendChild(card);
      });
    })
    .catch(() => {});

  fetchBookings(token, 50)
    .then((result) => {
      if (result.ok) {
        renderBookingCards(operatorBookingsEl, result.data.items, "operator");
      }
    })
    .catch(() => {});
}

/* Event Listeners */
openSigninBtn.addEventListener("click", () => openAuthModal("signin"));
openSignupBtn.addEventListener("click", () => openAuthModal("signup"));
closeModalBtn.addEventListener("click", closeAuthModal);
switchSigninBtn.addEventListener("click", () => setAuthMode("signin"));
switchSignupBtn.addEventListener("click", () => setAuthMode("signup"));

authModalEl.addEventListener("click", (event) => {
  if (event.target === authModalEl) {
    closeAuthModal();
  }
});

signoutBtn.addEventListener("click", () => {
  localStorage.removeItem("seatdesk_token");
  loginForm.reset();
  registerForm.reset();
  clearElement(bookingsListEl);
  clearElement(operatorKpisEl);
  clearElement(operatorBookingsEl);
  conductorFeedbackEl.textContent = "";
  bookingsCountEl.textContent = "0";
  updateUserUI(null);
  showMessage("Signed out");
});

viewTabsEl.addEventListener("click", (event) => {
  const btn = event.target.closest(".tab-btn");
  if (!btn) return;
  const tabId = btn.getAttribute("data-tab");
  switchTab(tabId);
  if (tabId === "bookings-panel") loadPassengerBookings();
  if (tabId === "operator-panel") loadOperatorDesk();
});

quickRoutesEl.addEventListener("click", (event) => {
  if (!event.target.classList.contains("route-chip")) return;
  originInput.value = event.target.getAttribute("data-origin") || "";
  destinationInput.value = event.target.getAttribute("data-destination") || "";
  maxFareInput.value = "";
  switchTab("trips-panel");
  loadTrips(false, 1);
});

searchForm.addEventListener("submit", (event) => {
  event.preventDefault();
  switchTab("trips-panel");
  loadTrips(false, 1);
});

prevPageBtn.addEventListener("click", () => {
  if (currentPage > 1) loadTrips(false, currentPage - 1);
});

nextPageBtn.addEventListener("click", () => {
  if (currentPage < totalPages) loadTrips(false, currentPage + 1);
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
        loginForm.reset();
        closeAuthModal();
        syncSession();
      } else if (typeof result.data.detail === "string") {
        showMessage(result.data.detail);
      }
    })
    .catch(() => {
      showMessage("Could not reach SeatDesk");
    });
});

registerForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const fullName = regNameInput.value.trim();
  const email = regEmailInput.value.trim();
  const password = regPasswordInput.value;

  registerUser(fullName, email, password)
    .then((result) => {
      if (result.status === 201 && result.data.access_token) {
        localStorage.setItem("seatdesk_token", result.data.access_token);
        showMessage("Account created for " + email);
        closeAuthModal();
        syncSession();
      } else if (typeof result.data.detail === "string") {
        showMessage(result.data.detail);
      } else {
        showMessage("Check password length (8-72 chars) and fields");
      }
    })
    .catch(() => {
      showMessage("Could not reach SeatDesk");
    });
});

/* Single delegated click listener on #trip-list (Part D3 requirement) */
tripListEl.addEventListener("click", (event) => {
  const target = event.target;
  if (!target || !target.classList.contains("book-btn")) {
    return;
  }

  const tripId = target.getAttribute("data-trip-id");
  const token = localStorage.getItem("seatdesk_token");
  if (!token) {
    showMessage("Please log in first");
    openAuthModal("signin");
    return;
  }

  bookTripSeat(tripId, token)
    .then((result) => {
      if (result.status === 201) {
        showMessage(
          "Seat held: booking #" + result.data.id + ", INR " + result.data.amount_inr
        );
        loadTrips(true, currentPage);
        if (currentUser && currentUser.role === "passenger") {
          loadPassengerBookings();
        }
      } else if (typeof result.data.detail === "string") {
        showMessage(result.data.detail);
      }
    })
    .catch(() => {
      showMessage("Could not reach SeatDesk");
    });
});

/* Delegated actions inside Passenger Bookings panel */
bookingsListEl.addEventListener("click", (event) => {
  const token = localStorage.getItem("seatdesk_token");
  if (!token) return;

  if (event.target.classList.contains("action-pay-btn")) {
    const id = event.target.getAttribute("data-booking-id");
    payBooking(id, token).then((res) => {
      if (res.ok) {
        showMessage("Booking #" + id + " confirmed!");
        loadPassengerBookings();
      } else if (typeof res.data.detail === "string") {
        showMessage(res.data.detail);
      }
    });
  } else if (event.target.classList.contains("action-cancel-btn")) {
    const id = event.target.getAttribute("data-booking-id");
    cancelBooking(id, token).then((res) => {
      if (res.ok) {
        showMessage("Booking #" + id + " cancelled · Refund INR " + res.data.refund_inr);
        loadPassengerBookings();
        loadTrips(true, currentPage);
      } else if (typeof res.data.detail === "string") {
        showMessage(res.data.detail);
      }
    });
  }
});

refreshBookingsBtn.addEventListener("click", loadPassengerBookings);

/* Operator actions */
releaseHoldsBtn.addEventListener("click", () => {
  const token = localStorage.getItem("seatdesk_token");
  if (!token) return;
  releaseStaleHolds(token).then((res) => {
    if (res.ok) {
      showMessage("Released " + res.data.released + " stale hold(s)");
      loadOperatorDesk();
      loadTrips(true, currentPage);
    }
  });
});

refreshOperatorBtn.addEventListener("click", loadOperatorDesk);

operatorBookingsEl.addEventListener("click", (event) => {
  if (!event.target.classList.contains("action-status-btn")) return;
  const token = localStorage.getItem("seatdesk_token");
  if (!token) return;
  const id = event.target.getAttribute("data-booking-id");
  const nextStatus = event.target.getAttribute("data-next-status");
  updateBookingStatus(id, nextStatus, token).then((res) => {
    if (res.ok) {
      showMessage("Booking #" + id + " marked " + nextStatus);
      loadOperatorDesk();
    } else if (typeof res.data.detail === "string") {
      showMessage(res.data.detail);
    }
  });
});

/* Conductor form */
conductorForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const token = localStorage.getItem("seatdesk_token");
  if (!token) return;
  const id = conductorBookingIdInput.value.trim();
  const status = conductorStatusSelect.value;
  updateBookingStatus(id, status, token).then((res) => {
    if (res.ok) {
      const msg = "Booking #" + res.data.id + " updated to " + res.data.status;
      conductorFeedbackEl.textContent = msg;
      showMessage(msg);
    } else if (typeof res.data.detail === "string") {
      conductorFeedbackEl.textContent = res.data.detail;
      showMessage(res.data.detail);
    }
  });
});

/* AI Search & Policy Search */
aiSearchForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const q = aiQueryInput.value.trim();
  if (!q) return;
  runAiSearch(q).then((res) => {
    clearElement(aiParsedTagsEl);
    clearElement(aiResultsEl);
    if (!res.ok) {
      const errP = document.createElement("p");
      errP.className = "empty";
      errP.textContent = res.data.detail || "Could not parse query";
      aiResultsEl.appendChild(errP);
      return;
    }
    const p = res.data.parsed;
    ["origin", "destination", "bus_type", "max_fare_inr"].forEach((k) => {
      if (p[k] !== null && p[k] !== undefined) {
        const tag = document.createElement("span");
        tag.className = "tag-pill";
        tag.textContent = k + ": " + p[k];
        aiParsedTagsEl.appendChild(tag);
      }
    });
    if (res.data.trips.length === 0) {
      const noneP = document.createElement("p");
      noneP.className = "empty";
      noneP.textContent = "No matching trips found";
      aiResultsEl.appendChild(noneP);
      return;
    }
    res.data.trips.forEach((t) => {
      const item = document.createElement("div");
      item.className = "mini-item";
      const h = document.createElement("strong");
      h.textContent = t.origin + " to " + t.destination + " · INR " + t.fare_inr;
      const d = document.createElement("p");
      d.textContent = t.operator + " (" + t.bus_type + ") · " + t.departure_at + " · " + t.seats_left + " seats left";
      item.appendChild(h);
      item.appendChild(d);
      aiResultsEl.appendChild(item);
    });
  });
});

advisoryForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const q = advisoryQueryInput.value.trim();
  if (q.length < 3) {
    showMessage("Enter at least 3 characters for policy search");
    return;
  }
  searchAdvisories(q).then((res) => {
    clearElement(advisoryResultsEl);
    if (!res.ok) {
      showMessage(res.data.detail || "Policy search failed");
      return;
    }
    res.data.forEach((adv) => {
      const item = document.createElement("div");
      item.className = "mini-item";
      const h = document.createElement("strong");
      h.textContent = adv.title + " (score: " + adv.score + ")";
      const d = document.createElement("p");
      d.textContent = adv.text;
      item.appendChild(h);
      item.appendChild(d);
      advisoryResultsEl.appendChild(item);
    });
  });
});

document.addEventListener("DOMContentLoaded", () => {
  syncSession();
  loadTrips(false, 1);
});
