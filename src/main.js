const API = "/api"; // Vite forwards this to the Node server

async function apiRequest(path, options = {}) {
  const response = await fetch(`${API}${path}`, {
    ...options,
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
      ...(options.headers || {})
    }
  });

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(data.message || "Something went wrong. Please try again.");
  }

  return data;
}

function escapeHTML(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[char]);
}

/* ---------- Demo map information ---------- */

const DEMO_BUSES = {
  "24B": {
    id: "24B",
    title: "Express 24B-DownTime Line",
    from: "Oak Street Terminal",
    to: "Central Station",
    destination: "Central Station",
    travelTime: "31min",
    distance: "2.4 km",
    frequency: "Every 10 min",
    status: "Available & On Time",
    seats: "Moderate ( 64% Full )",
    arriving: "3min",
    eta: "6 MIN",
    via: "Via Main ST → 2.4 km remaining",
    speed: "28 km/h",
    next: "Central Station",
    total: "2.4 km",
    upcoming: [
      ["Grand Avenue Stop", "1 min away (0.4 km)"],
      ["Main Street Junction", "3 min away (1.1 km)"],
      ["Central Station", "6 min away (2.4 km)"]
    ],
    stops: [
      ["Oak Street Terminal", "Departs 09:24 am"],
      ["Grand Avenue Stop", "1 min away (0.4 km)"],
      ["Main Street Junction", "3 min away (1.1 km)"],
      ["Central Station", "Arrives 10:05 am"]
    ],
    map: {
      path: "M35 175 L85 130 L150 130 L150 100 L215 100 L215 60 L310 50 L345 28",
      start: [35, 175],
      startLabel: "Oak St",
      end: [345, 28],
      endLabel: "Central Station",
      bus: [215, 100],
      you: [185, 150],
      stops: [[150, 130], [215, 60]]
    }
  },

  "108": {
    id: "108",
    title: "Route 108 - Metro Mall Line",
    from: "Central Station",
    to: "Metro Mall",
    destination: "Metro Mall",
    travelTime: "24min",
    distance: "5.1 km",
    frequency: "Every 15 min",
    status: "Available & On Time",
    seats: "Plenty ( 38% Full )",
    arriving: "7min",
    eta: "7 MIN",
    via: "Via Grand Ave → 5.1 km remaining",
    speed: "34 km/h",
    next: "Riverside Plaza",
    total: "5.1 km",
    upcoming: [
      ["Riverside Plaza", "2 min away (0.7 km)"],
      ["University Road", "5 min away (3.0 km)"],
      ["Metro Mall", "7 min away (5.1 km)"]
    ],
    stops: [
      ["Central Station", "Departs 09:30 am"],
      ["Riverside Plaza", "2 min away (0.7 km)"],
      ["University Road", "5 min away (3.0 km)"],
      ["Metro Mall", "Arrives 09:54 am"]
    ],
    map: {
      path: "M40 40 L110 40 L110 90 L200 90 L200 150 L300 150 L345 120",
      start: [40, 40],
      startLabel: "Central Stn",
      end: [345, 120],
      endLabel: "Metro Mall",
      bus: [200, 120],
      you: [130, 150],
      stops: [[110, 90], [300, 150]]
    }
  }
};

let BUSES = {}; // only real buses from the database
let databaseRoutes = [];
let databaseStops = [];
let databaseBuses = [];
let databaseRouteStops = [];

let currentBus = "";
let stack = [];

/* ---------- Icons ---------- */

const ICON = {
  home: '<path d="M3 11l9-8 9 8v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1z"/>',
  explore: '<circle cx="12" cy="12" r="9"/><path d="M16 8l-2 6-6 2 2-6z"/>',
  bus: '<rect x="4" y="3" width="16" height="15" rx="3"/><path d="M4 11h16M8 21v-3M16 21v-3"/><circle cx="8.5" cy="14.5" r=".6"/><circle cx="15.5" cy="14.5" r=".6"/>',
  profile: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 4-6 8-6s8 2 8 6"/>'
};

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

let toastTimer;

function toast(msg) {
  const t = $("#toast");
  t.textContent = msg;
  t.classList.add("show");

  clearTimeout(toastTimer);

  toastTimer = setTimeout(() => {
    t.classList.remove("show");
  }, 2200);
}

/* ---------- Database integration ---------- */

function makeDefaultMap(id) {
  if (id === "108") {
    return JSON.parse(JSON.stringify(DEMO_BUSES["108"].map));
  }

  return JSON.parse(JSON.stringify(DEMO_BUSES["24B"].map));
}

function createBusFromDatabase(bus, route, stops) {
  const id = String(bus.bus_number);
  const old = DEMO_BUSES[id] || {};

  const startingPoint = route?.starting_point || old.from || "Starting point";
  const destination = route?.destination || old.to || "Destination";

  const orderedStops = [...stops]
    .sort((a, b) => Number(a.stop_order || 0) - Number(b.stop_order || 0))
    .map((stop) => stop.stop_name)
    .filter(Boolean);

  const stopList = orderedStops.length
    ? orderedStops
    : [startingPoint, destination];

  const upcoming = stopList.slice(1).map((name, index) => [
    name,
    "Upcoming stop"
  ]);

  const detailsStops = stopList.map((name, index) => [
    name,
    index === 0
      ? "Starting point"
      : index === stopList.length - 1
        ? "Destination"
        : "Route stop"
  ]);

  return {
    id,
    distance: `${bus.distance_km} km`,
    travelTime: `${bus.travel_min} min`,
    frequency: `Every ${bus.frequency_min} min`,
    total: `${bus.distance_km} km`,
    cycle: (Number(bus.travel_min) + (bus.status === "Delayed" ? Number(bus.delay_min) : 0)) * 60,
    routeId: route?.route_id,
    title: route?.route_name || old.title || `Route ${id}`,
    from: startingPoint,
    to: destination,
    destination,
    status: bus.status || old.status || "Available",
    via: `From ${startingPoint} to ${destination}`,
    next: stopList[1] || destination,
    upcoming,
    stops: detailsStops,
    map: old.map || makeDefaultMap(id)
  };
}

let userName = "";
let userId = "";

function setUser({ name, email, role, user_id }) {
  userId = user_id || "";
  userName = (name || "").trim();
  const initial = (userName || email || "?").charAt(0).toUpperCase();

  $("#userName").textContent = userName.split(/\s+/)[0] || "there";
  $("#avatarBtn").textContent = initial;
  $("#profileAvatar").textContent = initial;
  $("#profileName").textContent = userName || "Add your name";
  $("#profileEmail").textContent = email || "";
  $("#profileRole").textContent = role === "admin" ? "Administrator" : "Passenger";
}

$("#nameForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const name = $("#pName").value.trim();
  setError("pNameField", "pNameErr", name ? "" : "Enter your name.");
  if (!name) return;

  $("#nameBtn").disabled = true;
  try {
    await apiRequest("/profile", { method: "PUT", body: JSON.stringify({ name }) });
    setUser(await apiRequest("/profile"));
    toast("Name saved.");
  } catch (err) {
    setError("pNameField", "pNameErr", err.message);
  } finally {
    $("#nameBtn").disabled = false;
  }
});

// Show Database Management to admins only (the server enforces this too)
async function applyRole() {
  const entry = $(".management-entry");
  entry.style.display = "none";
  const profile = await apiRequest("/profile");
  setUser(profile);
  if (profile.role === "admin") entry.style.display = "";
}

// full = false reloads only the transit data (used by Live Tracking refresh)
async function loadTransitData({ full = true } = {}) {
  try {
    if (full) {
      await applyRole();
      await loadSaved();
    }

    const [routes, buses, routeStops] = await Promise.all([
      apiRequest("/routes"),
      apiRequest("/buses"),
      apiRequest("/route-stops")
    ]);

    databaseRoutes = Array.isArray(routes) ? routes : [];
    databaseBuses = Array.isArray(buses) ? buses : [];
    databaseRouteStops = Array.isArray(routeStops) ? routeStops : [];

    dataState = "ready";

    const updatedBuses = {};

    databaseBuses.forEach((bus) => {
      const route = databaseRoutes.find(
        (item) => Number(item.route_id) === Number(bus.route_id)
      );

      const stops = databaseRouteStops.filter(
        (item) => Number(item.route_id) === Number(bus.route_id)
      );

      if (bus.bus_number) {
        updatedBuses[String(bus.bus_number)] =
          createBusFromDatabase(bus, route, stops);
      }
    });

    BUSES = updatedBuses;

    if (!BUSES[currentBus]) {
      currentBus = Object.keys(BUSES)[0] || "";
    }

    renderNearbyBuses();

    if ($("#tracking").classList.contains("active")) {
      renderTracking();
    }
    if ($("#nearbyAll").classList.contains("active")) renderNearbyBuses();

    if ($("#details").classList.contains("active")) {
      renderDetails();
    }

    if ($("#management").classList.contains("active")) {
      renderManagement();
    }

    lastUpdatedAt = new Date().toLocaleTimeString();
    $("#lastUpdated").textContent = `Last updated ${lastUpdatedAt}`;
    return true;
  } catch (err) {
    console.error("Could not load database transport data:", err);
    $("#lastUpdated").textContent = lastUpdatedAt
      ? `Update failed. Showing ${lastUpdatedAt}`
      : "Update failed";
    if (!full) return false;
    dataState = "error";
    renderPlanner();
    renderSaved();
    toast("Could not load bus data from the database.");
    return false;
  }
}

/* ---------- Live Tracking refresh ---------- */

let lastUpdatedAt = "";
let refreshing = false;

async function refreshTracking() {
  if (refreshing) return;
  refreshing = true;

  const button = $("#refreshBtn");
  button.disabled = true;
  button.textContent = "Refreshing…";

  await loadTransitData({ full: false });

  refreshing = false;
  button.disabled = false;
  button.textContent = "Refresh";
}

$("#refreshBtn").addEventListener("click", refreshTracking);

$("#autoRefresh").addEventListener("change", (e) => {
  if (e.target.checked) refreshTracking();
});

// Poll only while the switch is on and the tracking screen is visible
setInterval(() => {
  if ($("#autoRefresh").checked && !document.hidden &&
      $("#tracking").classList.contains("active")) {
    refreshTracking();
  }
}, 15000);

/* ---------- Navigation ---------- */

function show(id) {
  $$(".screen").forEach((s) => {
    s.classList.toggle("active", s.id === id);
  });

  const body = $(`#${id} .scroll`);

  if (body) {
    body.scrollTop = 0;
  }
}

function render(id) {
  if (id === "home" || id === "nearbyAll") renderNearbyBuses();
  if (id === "explore") renderPlanner();
  if (id === "tracking") renderTracking();
  if (id === "details") renderDetails();
  if (id === "profile") renderProfile();
  if (id === "management") renderManagement();
}

function go(id, busId) {
  if (busId && BUSES[busId]) {
    currentBus = busId;
  }
  if (id === "tracking") trackView = currentBus;

  const current = stack[stack.length - 1];

  if (current !== id) {
    stack.push(id);
  }

  render(id);
  show(id);
}

function back() {
  if (stack.at(-1) === "tracking" && trackView && fromList) {
    trackView = null;
    return renderTracking();
  }
  if (stack.length > 1) {
    stack.pop();
  }

  const id = stack[stack.length - 1] || "home";

  if (!stack.length) {
    stack.push("home");
  }

  render(id);
  show(id);
}

function openTab(tab) {
  const target = {
    home: "home",
    explore: "explore",
    tracking: "tracking",
    profile: "profile"
  }[tab];

  if (tab === "tracking") trackView = null;
  stack = target === "home" ? ["home"] : ["home", target];

  render(target);
  show(target);
}

/* ---------- Bottom tab bars ---------- */

function buildTabbars() {
  const tabs = [
    ["home", "Home", ICON.home],
    ["explore", "Explore", ICON.explore],
    ["tracking", "Tracking", ICON.bus],
    ["profile", "Profile", ICON.profile]
  ];

  const activeMap = {
    home: "home",
    details: "explore",
    explore: "explore",
    tracking: "tracking",
    profile: "profile"
  };

  $$(".tabbar").forEach((bar) => {
    const active = activeMap[bar.dataset.active];

    bar.innerHTML = tabs.map(([key, label, svg]) => `
      <button class="tab ${key === active ? "active" : ""}"
        data-tab="${key}" aria-label="${label}">
        <svg viewBox="0 0 24 24">${svg}</svg>
        <span>${label}</span>
      </button>
    `).join("");
  });
}

/* ---------- Route planner ---------- */

let dataState = "loading";
let statusFilter = "All";

const clean = (value) => String(value ?? "").trim().toLowerCase();

// A route's full path: starting point, ordered stops, destination
function routePath(route) {
  const names = databaseRouteStops
    .filter((s) => Number(s.route_id) === Number(route.route_id))
    .sort((a, b) => a.stop_order - b.stop_order)
    .map((s) => s.stop_name);

  if (route.starting_point && clean(names[0]) !== clean(route.starting_point)) {
    names.unshift(route.starting_point);
  }
  if (route.destination && clean(names.at(-1)) !== clean(route.destination)) {
    names.push(route.destination);
  }
  return names;
}

// True when a stop matching "from" comes before a stop matching "to"
function servesTrip(path, from, to) {
  if (!from && !to) return true;
  const start = from ? path.findIndex((n) => clean(n).includes(from)) : 0;
  if (start < 0) return false;
  return path.some((n, i) => i > start && clean(n).includes(to));
}

function renderPlanner() {
  const box = $("#plannerResults");
  if (dataState !== "ready") {
    box.innerHTML = `<p class="plan-note">${dataState === "loading" ? "Loading routes…" : "Routes couldn’t load. Check that the server is running, then reload."}</p>`;
    return;
  }
  const from = clean($("#tripFrom").value);
  const to = clean($("#tripTo").value);
  const query = clean($("#exploreSearch").value);
  const matches = rankRoutes(query).map((route) => {
    const path = routePath(route);
    const buses = routeBuses(route).filter((b) => statusFilter === "All" || b.status === statusFilter);
    return servesTrip(path, from, to) && (statusFilter === "All" || buses.length) ? planCard(route, path, buses) : "";
  }).join("");
  const trip = from || to ? `<p class="plan-note">Showing your trip. <button type="button" class="link" id="clearTrip">Show all routes</button></p>` : "";
  box.innerHTML = trip + (matches || `<p class="plan-note">No routes match. Try another search or choose All.</p>`);
}

const routeBuses = (route) => databaseBuses.filter((b) => Number(b.route_id) === Number(route.route_id));

// Best matches first: route name start, name, bus number, then stops
function rankRoutes(query) {
  if (!query) return databaseRoutes;
  return databaseRoutes.map((route) => {
    const name = clean(route.route_name);
    const score = name.startsWith(query) ? 4 : name.includes(query) ? 3
      : routeBuses(route).some((b) => clean(b.bus_number).includes(query)) ? 2
      : routePath(route).some((s) => clean(s).includes(query)) ? 1 : 0;
    return { route, score };
  }).filter((m) => m.score).sort((a, b) => b.score - a.score).map((m) => m.route);
}

/* ---------- Saved routes ---------- */

let savedIds = new Set();
let savedError = false;

function saveButton(routeId) {
  const saved = savedIds.has(Number(routeId));
  return `<button type="button" class="save-btn" data-save="${Number(routeId)}"
    aria-pressed="${saved}">${saved ? "★ Saved" : "☆ Save"}</button>`;
}

async function loadSaved() {
  try {
    savedIds = new Set(await apiRequest("/saved-routes"));
    savedError = false;
  } catch (err) {
    console.error(err);
    savedError = true;
  }
}

function renderSaved() {
  const routes = databaseRoutes.filter((r) => savedIds.has(Number(r.route_id)));

  $("#savedRoutes").innerHTML = savedError
    ? `<p class="plan-note">Saved routes couldn’t load. Reload to try again.</p>`
    : dataState !== "ready"
      ? `<p class="plan-note">Loading saved routes…</p>`
      : routes.map((route) => planCard(
          route,
          routePath(route),
          databaseBuses.filter((b) => Number(b.route_id) === Number(route.route_id))
        )).join("") || `<p class="plan-note">No saved routes yet. Find a route and tap ☆ Save.</p>`;
}

document.addEventListener("click", async (e) => {
  const button = e.target.closest("[data-save]");
  if (!button) return;

  const id = Number(button.dataset.save);
  const remove = savedIds.has(id);
  button.disabled = true;

  try {
    await apiRequest(`/saved-routes/${id}`, { method: remove ? "DELETE" : "POST" });
    savedIds[remove ? "delete" : "add"](id);
    $$(`[data-save="${id}"]`).forEach((b) => { b.outerHTML = saveButton(id); });
    renderSaved();
    toast(remove ? "Route removed." : "Route saved.");
  } catch (err) {
    button.disabled = false;
    toast(err.message);
  }
});

function planCard(route, path, buses) {
  return `
    <article class="plan-card">
      <div class="plan-head"><h3>${escapeHTML(route.route_name)}</h3>${saveButton(route.route_id)}</div>
      <ol>${path.map((name) => `<li>${escapeHTML(name)}</li>`).join("")}</ol>
      ${buses.map((bus) => `
        <div class="plan-bus">
          <span><b>Bus ${escapeHTML(bus.bus_number)}</b> ${statusTag(bus.status)}</span>
          <button type="button" data-go="details" data-bus="${escapeHTML(bus.bus_number)}">Route details</button>
        </div>`).join("") || `<p class="plan-note">No bus assigned yet.</p>`}
    </article>`;
}

function renderStopOptions() {
  const names = new Set(databaseRoutes.flatMap(routePath));
  $("#stopList").innerHTML = [...names]
    .map((n) => `<option value="${escapeHTML(n)}"></option>`).join("");
}

function resetPlanner() {
  ["#tripFrom", "#tripTo", "#routeSearch", "#exploreSearch"].forEach((id) => { $(id).value = ""; });
  savedIds = new Set();
  setStatusFilter("All");
}

function setStatusFilter(status) {
  statusFilter = status;
  $$("[data-status]").forEach((b) => {
    b.setAttribute("aria-pressed", String(b.dataset.status === status));
  });
  renderPlanner();
}

$("#exploreSearch").addEventListener("input", renderPlanner);
["#tripFrom", "#tripTo"].forEach((id) => {
  $(id).addEventListener("keydown", (e) => { if (e.key === "Enter") go("explore"); });
});

$$("[data-status]").forEach((button) => {
  button.addEventListener("click", () => setStatusFilter(button.dataset.status));
});

$("#planBtn").addEventListener("click", () => go("explore"));

/* ---------- Nearby buses ---------- */

function renderNearbyBuses() {
  renderStopOptions();
  renderPlanner();
  renderSaved();
  const buses = Object.values(BUSES).filter((b) => b.status !== "Inactive")
    .sort((a, b) => secondsLeft(a) - secondsLeft(b));
  const card = (b) => `
    <button class="bus-card" data-go="details" data-bus="${escapeHTML(b.id)}">
      <span class="badge">Bus ${escapeHTML(b.id)}</span>
      <b>${escapeHTML(b.destination)}</b>
      <span class="via">From ${escapeHTML(b.from)}</span>
      ${timerChip(b)}
      ${statusTag(b.status)}
    </button>`;
  const none = `<p class="via">No buses are running nearby right now.</p>`;
  $(".nearby").innerHTML = buses.slice(0, 2).map(card).join("") || none;
  $("#allNearby").innerHTML = buses.map(card).join("") || none;
  $("#seeAll").hidden = buses.length <= 2;
}

/* ---------- Map ---------- */

function mapSVG(bus, mini) {
  const m = bus.map;

  const bubble = mini
    ? ""
    : `<g transform="translate(-62 -52)">
         <rect width="116" height="30" rx="7" fill="#fff" stroke="#d4d7e6"/>
         <text x="58" y="13" text-anchor="middle" font-size="9" font-weight="700" fill="#1b1550">Bus ${escapeHTML(bus.id)} • En Route</text>
         <text x="58" y="24" text-anchor="middle" font-size="7" font-weight="700" fill="${{ Active: "#16a34a", Delayed: "#a16207" }[bus.status] || "#d6293e"}">${escapeHTML(bus.status === "Active" ? "ON TIME" : bus.status)}</text>
       </g>`;

  const you = mini
    ? ""
    : `<circle class="pulse" cx="${m.you[0]}" cy="${m.you[1]}" r="9" fill="#3b82f6" opacity=".35"/>
       <circle cx="${m.you[0]}" cy="${m.you[1]}" r="6" fill="#3b82f6" stroke="#fff" stroke-width="2.5"/>
       <g transform="translate(${m.you[0] + 12} ${m.you[1] - 8})">
         <rect width="62" height="16" rx="8" fill="#fff"/>
         <text x="31" y="11" text-anchor="middle" font-size="8" fill="#333">You are here</text>
       </g>`;

  return `
  <svg viewBox="0 0 390 200" preserveAspectRatio="xMidYMid slice"
    role="img" aria-label="Map showing route of bus ${escapeHTML(bus.id)}">
    <rect width="390" height="200" fill="#e8ebf3"/>
    <rect x="95" y="145" width="60" height="45" rx="6" fill="#d9ead9"/>
    <rect x="225" y="105" width="50" height="35" rx="6" fill="#d9ead9"/>
    <rect x="20" y="70" width="45" height="40" rx="6" fill="#f4f5fa"/>
    <rect x="335" y="140" width="45" height="50" rx="6" fill="#f4f5fa"/>
    <path d="M262 -10 C 238 60, 312 110, 276 210"
      stroke="#cbd6ee" stroke-width="26" fill="none"/>
    <g stroke="#fff" stroke-width="6" fill="none">
      <path d="M0 60H390M0 140H390M80 0V200M200 0V200M320 0V200"/>
      <path d="M0 190L200 0" stroke-width="5"/>
    </g>
    <path d="${m.path}" fill="none" stroke="#3b34d6"
      stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>
    ${m.stops.map(([x, y]) =>
      `<circle cx="${x}" cy="${y}" r="5" fill="#fff" stroke="#3b34d6" stroke-width="3"/>`
    ).join("")}
    <circle cx="${m.start[0]}" cy="${m.start[1]}" r="6"
      fill="#fff" stroke="#3b34d6" stroke-width="3.5"/>
    <text x="${m.start[0] + 10}" y="${m.start[1] + 14}"
      font-size="9" fill="#2b2d44">${escapeHTML(m.startLabel)}</text>
    <circle cx="${m.end[0]}" cy="${m.end[1]}" r="6"
      fill="#fff" stroke="#3b34d6" stroke-width="3.5"/>
    <text x="${m.end[0] - 8}" y="${m.end[1] - 12}"
      font-size="9" text-anchor="end" fill="#2b2d44">${escapeHTML(m.endLabel)}</text>
    <g class="bus-mark" data-mark="${escapeHTML(bus.id)}" transform="translate(${m.bus[0]} ${m.bus[1]})">
      <circle r="16" fill="#fff" stroke="#3b34d6" stroke-width="3"/>
      <circle r="11" fill="#3b34d6"/>
      <g transform="translate(-6 -6) scale(.5)" stroke="#fff"
        stroke-width="2.4" fill="none" stroke-linecap="round" stroke-linejoin="round">
        <rect x="2" y="1" width="20" height="17" rx="3"/>
        <path d="M2 10h20M7 22v-4M17 22v-4"/>
      </g>
    ${bubble}
    </g>
    ${you}
  </svg>`;
}

/* ---------- Live Tracking ---------- */

function renderTracking() {
  const box = $("#trackingBody");
  const b = BUSES[trackView];
  $(".refresh-bar").hidden = false;
  if (!b) {
    trackView = null;
    const list = readList("tracked").filter((id) => BUSES[id]);
    box.innerHTML = list.map((id) => {
      const bus = BUSES[id];
      return `<article class="track-item">
        <button type="button" class="track-open" data-open="${escapeHTML(id)}">
          <span class="badge">Bus ${escapeHTML(id)}</span> ${statusTag(bus.status)}
          <b>${escapeHTML(bus.from)} to ${escapeHTML(bus.to)}</b>${timerChip(bus)}
        </button>
        <button type="button" class="track-remove" data-untrack="${escapeHTML(id)}">Remove Bus from Tracking</button>
      </article>`;
    }).join("") || `<p class="empty">There is no bus in the tracking right now</p>`;
    return;
  }
  box.innerHTML = `
    <div class="map map-live">${mapSVG(b, false)}<span class="map-hint">Tap to expand</span></div>
    <div class="t-info">
      <div class="t-top"><span class="badge">Bus ${escapeHTML(b.id)}</span>${statusTag(b.status)}</div>
      <div class="t-main">
        <div><h2>${escapeHTML(b.destination)}</h2><p>${escapeHTML(b.via)}</p><p>${escapeHTML(b.distance)}</p></div>
        <div class="eta">${timerChip(b)}</div>
      </div>
    </div>
    <div class="panel"><h3>Upcoming Stops</h3>
      <ul class="timeline">${b.upcoming.map(([n]) => `<li><b>${escapeHTML(n)}</b></li>`).join("")}</ul>
    </div>`;
  tick();
}

/* ---------- Route Details ---------- */

function renderDetails() {
  const b = BUSES[currentBus];

  if (!b) {
    $("#detailsBody").innerHTML = "<p>No route information available.</p>";
    return;
  }

  $("#detailsBody").innerHTML = `
    <div class="d-wrap">
      <div class="d-card">
        <div class="d-title">
          <span class="badge">Bus ${escapeHTML(b.id)}</span>
          <b>${escapeHTML(b.title)}</b>
          ${b.routeId ? saveButton(b.routeId) : ""}
        </div>

        <div class="d-route">
          <div>
            <small>Starting:</small>
            <b>${escapeHTML(b.from)}</b>
          </div>
          <div class="mid">
            <svg viewBox="0 0 24 24">
              <circle cx="6" cy="18" r="2.5"/>
              <circle cx="18" cy="6" r="2.5"/>
              <path d="M8.5 18H15a3 3 0 0 0 0-6H9a3 3 0 0 1 0-6h6.5"/>
            </svg>
          </div>
          <div class="end">
            <small>Destination:</small>
            <b>${escapeHTML(b.to)}</b>
          </div>
        </div>

        <div class="d-stats">
          <div>
            <small>Travel Time:</small>
            <b>${escapeHTML(b.travelTime || "Not available")}</b>
          </div>
          <div>
            <small>Distance</small>
            <b>${escapeHTML(b.distance || "Not available")}</b>
          </div>
          <div>
            <small>Frequency</small>
            <b>${escapeHTML(b.frequency || "Not available")}</b>
          </div>
        </div>

        <div class="d-live">${statusTag(b.status)}${timerChip(b)}</div>
      </div>

      <div class="map map-mini">${mapSVG(b, true)}<span class="map-hint">Tap to expand</span></div>

      <div class="d-stops">
        <div class="d-stops-head">
          <h3>Route Stops (${b.stops.length} Stops)</h3>
          <span>Total ${escapeHTML(b.total)}</span>
        </div>
        <ul class="timeline">
          ${b.stops.map(([n, t], i) => `
            <li class="${i === 0 ? "ring" : i === 1 ? "done" : ""}">
              <b>${escapeHTML(n)}</b>
              <span>${escapeHTML(t)}</span>
            </li>
          `).join("")}
        </ul>
      </div>

      <div class="d-cta">
        <button class="btn-track" type="button" data-track="${escapeHTML(b.id)}">
          <svg viewBox="0 0 24 24">
            <rect x="4" y="3" width="16" height="15" rx="3"/>
            <path d="M4 11h16M8 21v-3M16 21v-3"/>
          </svg>
          Track This Bus
        </button>
        ${quickButton(b.id)}
      </div>
    </div>
  `;
}

/* ---------- Login validation ---------- */

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function setError(fieldId, errId, message) {
  $(`#${fieldId}`).classList.toggle("error", !!message);
  $(`#${errId}`).textContent = message || "";
}

function validateLogin() {
  const email = $("#email").value.trim();
  const pass = $("#password").value;

  let emailMsg = "";
  let passMsg = "";

  if (!email) {
    emailMsg = "Invalid email: please enter your email address.";
  } else if (!EMAIL_RE.test(email)) {
    emailMsg = "Invalid email: use a format like name@example.com.";
  }

  if (!pass) {
    passMsg = "Invalid password: please enter your password.";
  } else if (pass.length < 8) {
    passMsg = "Invalid password: use at least 8 characters.";
  }

  setError("emailField", "emailErr", emailMsg);
  setError("passField", "passErr", passMsg);

  const banner = $("#loginBanner");
  const ok = !emailMsg && !passMsg;

  banner.hidden = ok;

  if (!ok) {
    banner.textContent =
      "Invalid details. Enter a valid email and password to continue.";
  }

  return ok;
}

let mode = "signin";

$("#modeToggle").addEventListener("click", (e) => {
  e.preventDefault();

  mode = mode === "signin" ? "signup" : "signin";

  $("#submitLabel").textContent =
    mode === "signin" ? "Sign In" : "Create Account";

  $("#modeText").textContent =
    mode === "signin" ? "Don't have an account?" : "Already have an account?";

  $("#modeToggle").textContent =
    mode === "signin" ? "Sign Up" : "Sign In";

  $("#loginBanner").hidden = true;
  $("#nameField").hidden = mode !== "signup";
  $("#confirmField").hidden = mode !== "signup";
  $("#confirmPassword").value = "";
  setError("confirmField", "confirmErr", "");
});

$("#loginForm").addEventListener("submit", async (e) => {
  e.preventDefault();

  if (!validateLogin()) return;

  const email = $("#email").value.trim();
  const pass = $("#password").value;
  const btn = $("#signInBtn");
  const name = $("#userNameInput").value.trim();
  const needsName = mode === "signup" && !name;
  setError("nameField", "nameErr", needsName ? "Enter your name." : "");
  if (needsName) return;

  const mismatch = mode === "signup" && $("#confirmPassword").value !== $("#password").value;
  setError("confirmField", "confirmErr", mismatch ? "Passwords do not match." : "");
  if (mismatch) return;

  btn.disabled = true;

  try {
    if (mode === "signup") {
      await apiRequest("/register", {
        method: "POST",
        body: JSON.stringify({ name, email, password: pass })
      });

      await apiRequest("/login", {
        method: "POST",
        body: JSON.stringify({ email, password: pass })
      });

      toast("Account created successfully.");
    } else {
      await apiRequest("/login", {
        method: "POST",
        body: JSON.stringify({ email, password: pass })
      });

      toast("Login successful.");
    }

    $("#password").value = "";
    await busRide();
    stack = ["home"];
    show("home");
    await loadTransitData();

    if (!userName) {
      go("profile");
      toast("Add your name to finish your profile.");
    }
  } catch (err) {
    const banner = $("#loginBanner");
    banner.hidden = false;
    banner.textContent = err.message;
  } finally {
    btn.disabled = false;
  }
});

["email", "password"].forEach((id) => {
  $(`#${id}`).addEventListener("input", () => {
    if ($("#loginBanner").hidden) return;
    validateLogin();
  });
});

/* ---------- Global click handling ---------- */

document.addEventListener("click", (e) => {
  const el = e.target.closest(
    "[data-go], [data-back], [data-tab], [data-toast]"
  );

  if (!el) return;

  if (el.tagName === "A") {
    e.preventDefault();
  }

  if (el.dataset.back !== undefined) return back();
  if (el.dataset.tab) return openTab(el.dataset.tab);
  if (el.dataset.go) return go(el.dataset.go, el.dataset.bus);
  if (el.dataset.toast) return toast(el.dataset.toast);
});

/* ---------- Timers, tracking, map, search ---------- */

let trackView = null; // bus shown live; null shows the tracked list
let fromList = false;

const statusTag = (s) => `<span class="st s-${escapeHTML(s)}">${escapeHTML(s)}</span>`;

// Counts down from the trip time and restarts at zero (same on every screen)
const secondsLeft = (b) => b.cycle - (Math.floor(Date.now() / 1000) % b.cycle);
const clock = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

function timerChip(b) {
  if (b.status === "Inactive") return `<span class="st s-Inactive">The Bus is Not Available</span>`;
  return `<span class="timer s-${escapeHTML(b.status)}"><span class="st">Arriving in <b data-timer="${escapeHTML(b.id)}">${clock(secondsLeft(b))}</b></span>${b.status === "Delayed" ? "<small>The Bus is Delayed</small>" : ""}</span>`;
}

function tick() {
  $$("[data-timer]").forEach((el) => {
    const b = BUSES[el.dataset.timer];
    if (b) el.textContent = clock(secondsLeft(b));
  });
  // Moves each bus marker along its route line
  $$("[data-mark]").forEach((g) => {
    const b = BUSES[g.dataset.mark];
    const path = g.ownerSVGElement.querySelector('path[stroke="#3b34d6"]');
    const length = path?.getTotalLength();
    if (!b || b.status === "Inactive" || !length) return;
    const p = path.getPointAtLength(length * (1 - secondsLeft(b) / b.cycle));
    g.setAttribute("transform", `translate(${p.x} ${p.y})`);
  });
}
setInterval(tick, 1000);

// Tracked and quick buses are remembered per user in this browser
function readList(name) {
  try { return JSON.parse(localStorage.getItem(`sm_${name}_${userId}`)) || []; }
  catch { return []; }
}
function writeList(name, list) {
  try { localStorage.setItem(`sm_${name}_${userId}`, JSON.stringify(list)); }
  catch { toast("This browser can’t save your tracking."); }
}

function quickButton(id) {
  const quick = readList("quick").find((q) => BUSES[q]);
  return `<button type="button" class="btn-quick" data-quick="${escapeHTML(id)}">${quick === id ? "Remove from Quick Tracking" : "Add to Quick Tracking"}</button>`;
}

$("#quickBtn").addEventListener("click", () => {
  const id = readList("quick").find((q) => BUSES[q]);
  if (!id) return toast("Open a bus and tap Add to Quick Tracking first.");
  fromList = false;
  go("tracking", id);
});

const mapDialog = $("#mapDialog");
let view = [0, 0, 390, 200];
const pointers = new Map();

function setView(x, y, w) {
  w = Math.min(390, Math.max(80, w));
  const h = w * 200 / 390;
  view = [Math.min(390 - w, Math.max(0, x)), Math.min(200 - h, Math.max(0, y)), w, h];
  $("#mapStage svg").setAttribute("viewBox", view.join(" "));
}
const zoom = (f) => {
  const w = Math.min(390, Math.max(80, view[2] * f));
  setView(view[0] + (view[2] - w) / 2, view[1] + (view[3] - w * 200 / 390) / 2, w);
};

const stage = $("#mapStage");
stage.addEventListener("wheel", (e) => { e.preventDefault(); zoom(e.deltaY < 0 ? 0.85 : 1.18); }, { passive: false });
stage.addEventListener("pointerdown", (e) => { stage.setPointerCapture(e.pointerId); pointers.set(e.pointerId, e); });
stage.addEventListener("pointermove", (e) => {
  const last = pointers.get(e.pointerId);
  if (!last) return;
  const other = [...pointers.values()].find((p) => p.pointerId !== e.pointerId);
  pointers.set(e.pointerId, e);
  if (other) {
    const gap = (p) => Math.hypot(p.clientX - other.clientX, p.clientY - other.clientY);
    return zoom(gap(last) / (gap(e) || 1));
  }
  const scale = $("#mapStage svg").getScreenCTM().a;
  setView(view[0] - (e.clientX - last.clientX) / scale, view[1] - (e.clientY - last.clientY) / scale, view[2]);
});
["pointerup", "pointercancel"].forEach((t) => stage.addEventListener(t, (e) => pointers.delete(e.pointerId)));

// Relevant suggestions under both search bars
["#routeSearch", "#exploreSearch"].forEach((sel) => {
  const input = $(sel);
  const list = document.createElement("div");
  list.className = "suggest";
  list.hidden = true;
  (input.closest("label") || input.parentElement).after(list);
  input.addEventListener("input", () => {
    const found = rankRoutes(clean(input.value)).slice(0, 5);
    list.hidden = !clean(input.value);
    list.innerHTML = found.map((r) => `<button type="button" data-suggest="${escapeHTML(r.route_name)}"><b>${escapeHTML(r.route_name)}</b><small>${escapeHTML(r.starting_point)} to ${escapeHTML(r.destination)}</small></button>`).join("") || `<p class="plan-note">No matching routes.</p>`;
  });
});

function showPassword(open) {
  $("#passwordForm").hidden = !open;
  $("#passToggle").setAttribute("aria-expanded", String(open));
}
$("#passToggle").addEventListener("click", () => showPassword($("#passwordForm").hidden));

function busRide() {
  const ride = $("#ride");
  ride.hidden = false;
  return new Promise((done) => setTimeout(() => { ride.hidden = true; done(); }, 1600));
}

document.addEventListener("click", (e) => {
  const el = e.target.closest("[data-track], [data-open], [data-untrack], [data-quick], [data-suggest], [data-zoom], #clearTrip, .map");
  if (!el) return;
  const { track, open, untrack, quick, suggest, zoom: z } = el.dataset;
  if (track) {
    writeList("tracked", [track, ...readList("tracked").filter((id) => id !== track)]);
    fromList = false;
    go("tracking", track);
  } else if (open) {
    fromList = true;
    trackView = open;
    renderTracking();
  } else if (untrack) {
    writeList("tracked", readList("tracked").filter((id) => id !== untrack));
    renderTracking();
  } else if (quick) {
    const current = readList("quick").find((id) => BUSES[id]);
    if (current && current !== quick) return toast(`Remove Bus ${current} from Quick Tracking first.`);
    writeList("quick", current ? [] : [quick]);
    renderDetails();
    toast(current ? "Removed from Quick Tracking." : "Added to Quick Tracking.");
  } else if (suggest) {
    $("#exploreSearch").value = suggest;
    $("#routeSearch").value = "";
    $$(".suggest").forEach((s) => { s.hidden = true; });
    go("explore");
  } else if (el.id === "clearTrip") {
    $("#tripFrom").value = $("#tripTo").value = "";
    renderPlanner();
  } else if (z === "close") {
    mapDialog.close();
  } else if (z !== undefined) {
    Number(z) ? zoom(Number(z)) : setView(0, 0, 390);
  } else if (el.classList.contains("map")) {
    stage.innerHTML = el.querySelector("svg").outerHTML;
    stage.firstElementChild.setAttribute("preserveAspectRatio", "xMidYMid meet");
    pointers.clear();
    mapDialog.showModal();
    setView(0, 0, 390);
    tick();
  }
});

/* ---------- Init ---------- */

(function init() {
  const h = new Date().getHours();

  $("#greeting").textContent =
    h < 12 ? "Good Morning" :
    h < 17 ? "Good Afternoon" :
    "Good Evening";

  buildTabbars();
  renderNearbyBuses();
})();

/* ---------- Profile menu + Log out ---------- */

const avatarBtn = $("#avatarBtn");
const profileMenu = $("#profileMenu");

function closeMenu() {
  profileMenu.hidden = true;
  avatarBtn.setAttribute("aria-expanded", "false");
}

avatarBtn.addEventListener("click", (e) => {
  e.stopPropagation();

  const willOpen = profileMenu.hidden;

  profileMenu.hidden = !willOpen;
  avatarBtn.setAttribute("aria-expanded", String(willOpen));
});

document.addEventListener("click", closeMenu);

document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") closeMenu();
});

$("#logoutBtn").addEventListener("click", async () => {
  try {
    await apiRequest("/logout", {
      method: "POST"
    });

    closeMenu();
    goToLogin();
    toast("Logged out successfully.");
  } catch (err) {
    toast(err.message);
  }
});

function goToLogin() {
  $("#loginForm").reset();
  if (mode === "signup") $("#modeToggle").click();
  setError("nameField", "nameErr", "");
  setUser({});
  resetPlanner();
  $("#autoRefresh").checked = false;
  lastUpdatedAt = "";
  $("#lastUpdated").textContent = "Not updated yet";

  setError("emailField", "emailErr", "");
  setError("passField", "passErr", "");

  $("#loginBanner").hidden = true;
  stack = [];
  show("login");
}

/* ---------- Profile ---------- */

async function renderProfile() {
  try {
    const data = await apiRequest("/profile");

    setUser(data);
    $("#pName").value = userName;
    setError("pNameField", "pNameErr", "");
    $("#passwordForm").reset();
    showPassword(false);

    ["curPass", "newPass", "confPass"].forEach((id) => {
      setError(`${id}Field`, `${id}Err`, "");
    });
  } catch (err) {
    goToLogin();
    toast("Please sign in again.");
  }
}

/* ---------- Change Password ---------- */

$("#passwordForm").addEventListener("submit", async (e) => {
  e.preventDefault();

  const current = $("#curPass").value;
  const next = $("#newPass").value;

  const curMsg = current ? "" : "Enter your current password.";
  const newMsg = next.length >= 8 ? "" : "Use at least 8 characters.";
  const confMsg =
    $("#confPass").value === next ? "" : "Passwords don't match.";

  setError("curPassField", "curPassErr", curMsg);
  setError("newPassField", "newPassErr", newMsg);
  setError("confPassField", "confPassErr", confMsg);

  if (curMsg || newMsg || confMsg) return;

  const btn = $("#updateBtn");
  btn.disabled = true;

  try {
    await apiRequest("/change-password", {
      method: "PUT",
      body: JSON.stringify({
        currentPassword: current,
        newPassword: next
      })
    });

    $("#passwordForm").reset();
    toast("Password updated successfully.");
  } catch (err) {
    setError("curPassField", "curPassErr", err.message);
  } finally {
    btn.disabled = false;
  }
});

/* ---------- Delete Account ---------- */

const deleteDialog = $("#deleteDialog");
let deleting = false;

function setDeleting(on) {
  deleting = on;

  $("#deletingMsg").hidden = !on;
  $("#confirmDelete").disabled = on;
  $("#cancelDelete").disabled = on;
}

$("#deleteBtn").addEventListener("click", () => {
  $("#deleteForm").reset();
  setError("delPassField", "delPassErr", "");
  setDeleting(false);
  deleteDialog.showModal();
});

$("#cancelDelete").addEventListener("click", () => {
  deleteDialog.close();
});

deleteDialog.addEventListener("cancel", (e) => {
  if (deleting) e.preventDefault();
});

$("#deleteForm").addEventListener("submit", async (e) => {
  e.preventDefault();

  if (deleting) return;

  const password = $("#delPass").value;

  if (!password) {
    return setError(
      "delPassField",
      "delPassErr",
      "Enter your password."
    );
  }

  setError("delPassField", "delPassErr", "");
  setDeleting(true);

  try {
    await apiRequest("/account", {
      method: "DELETE",
      body: JSON.stringify({ password })
    });

    deleteDialog.close();
    goToLogin();
    toast("Your account has been deleted.");
  } catch (err) {
    setDeleting(false);
    setError("delPassField", "delPassErr", err.message);
  }
});

/* ---------- Check Existing Login ---------- */

async function checkLogin() {
  try {
    await apiRequest("/profile");

    stack = ["home"];
    show("home");
    await loadTransitData();
  } catch (err) {
    goToLogin();
  }
}

checkLogin();

/* ---------- Database Management ---------- */

let managementType = "buses";
let editingRecord = null;

async function refreshManagementData() {
  const [routes, buses, stops, routeStops] = await Promise.all([
    apiRequest("/routes"),
    apiRequest("/buses"),
    apiRequest("/stops"),
    apiRequest("/route-stops")
  ]);

  databaseRoutes = routes;
  databaseBuses = buses;
  databaseStops = stops;
  databaseRouteStops = routeStops;

  const updatedBuses = {};

  databaseBuses.forEach((bus) => {
    const route = databaseRoutes.find(
      (r) => Number(r.route_id) === Number(bus.route_id)
    );

    const stopsForRoute = databaseRouteStops.filter(
      (s) => Number(s.route_id) === Number(bus.route_id)
    );

    updatedBuses[String(bus.bus_number)] =
      createBusFromDatabase(bus, route, stopsForRoute);
  });

  BUSES = updatedBuses;

  if (!BUSES[currentBus]) {
    currentBus = Object.keys(BUSES)[0] || "";
  }

  renderNearbyBuses();
}

function managementError(message) {
  $("#managementContent").insertAdjacentHTML(
    "afterbegin",
    `<div class="management-error">${escapeHTML(message)}</div>`
  );
}

function renderManagement() {
  const content = $("#managementContent");

  if (!content) return;

  $$(".management-tab").forEach((button) => {
    button.classList.toggle(
      "active",
      button.dataset.managementTab === managementType
    );
  });

  const headings = {
    buses: "Manage Buses",
    routes: "Manage Routes",
    stops: "Manage Stops",
    "route-stops": "Manage Route Stops"
  };

  let html = `
    <div class="management-heading">
      <h2>${headings[managementType]}</h2>
      ${managementType === "route-stops" ? "" :
        `<button class="management-add" data-management-add>Add New +</button>`}
    </div>
  `;

  if (managementType === "buses") {
    html += databaseBuses.map((bus) => {
      const route = databaseRoutes.find(
        (r) => Number(r.route_id) === Number(bus.route_id)
      );

      return `
        <div class="management-card">
          <h3>Bus ${escapeHTML(bus.bus_number)}</h3>
          <p>Route: ${escapeHTML(route?.route_name || "Unknown route")}</p>
          <p>Starting: ${escapeHTML(route?.starting_point || "Not set")}</p>
          <p>Destination: ${escapeHTML(route?.destination || "Not set")}</p>
          <p>Status: ${statusTag(bus.status)}</p>
          <div class="management-actions">
            <button data-management-edit="${bus.bus_id}">Edit</button>
            <button class="delete-action" data-management-delete="${bus.bus_id}">Delete</button>
          </div>
        </div>
      `;
    }).join("") || `<p class="management-empty">No buses found.</p>`;
  }

  if (managementType === "routes") {
    html += databaseRoutes.map((route) => `
      <div class="management-card">
        <h3>${escapeHTML(route.route_name)}</h3>
        <p>Starting: ${escapeHTML(route.starting_point)}</p>
        <p>Destination: ${escapeHTML(route.destination)}</p>
        <div class="management-actions">
          <button data-management-edit="${route.route_id}">Edit</button>
          <button class="delete-action" data-management-delete="${route.route_id}">Delete</button>
        </div>
      </div>
    `).join("") || `<p class="management-empty">No routes found.</p>`;
  }

  if (managementType === "stops") {
    html += databaseStops.map((stop) => `
      <div class="management-card">
        <h3>${escapeHTML(stop.stop_name)}</h3>
        <div class="management-actions">
          <button data-management-edit="${stop.stop_id}">Edit</button>
          <button class="delete-action" data-management-delete="${stop.stop_id}">Delete</button>
        </div>
      </div>
    `).join("") || `<p class="management-empty">No stops found.</p>`;
  }

  if (managementType === "route-stops") {
    html += databaseRouteStops.map((item) => `
      <div class="management-card">
        <h3>${escapeHTML(item.route_name || "Route")}</h3>
        <p>Stop: ${escapeHTML(item.stop_name || "Unknown stop")}</p>
        <p>Stop order: ${escapeHTML(item.stop_order)}</p>
        <div class="management-actions">
          <button class="delete-action"
            data-management-remove-route-stop="${item.route_id},${item.stop_id}">
            Remove
          </button>
        </div>
      </div>
    `).join("") || `<p class="management-empty">No route stops found.</p>`;

    html += `
      <button class="management-add" data-management-add-route-stop>
        Add Stop to Route +
      </button>
    `;
  }

  content.innerHTML = html;

  if (editingRecord) {
    renderManagementForm();
  }
}

function renderManagementForm() {
  const content = $("#managementContent");
  let record = null;

  if (editingRecord) {
    const id = Number(editingRecord);

    if (managementType === "buses") {
      record = databaseBuses.find((item) => Number(item.bus_id) === id);
    }

    if (managementType === "routes") {
      record = databaseRoutes.find((item) => Number(item.route_id) === id);
    }

    if (managementType === "stops") {
      record = databaseStops.find((item) => Number(item.stop_id) === id);
    }
  }

  let fields = "";

  if (managementType === "buses") {
    fields = `
      <label>Bus Number</label>
      <input name="bus_number" required maxlength="20"
        value="${escapeHTML(record?.bus_number || "")}">

      <label>Route</label>
      <select name="route_id" required>
        <option value="">Select a route</option>
        ${databaseRoutes.map((route) => `
          <option value="${route.route_id}"
            ${Number(record?.route_id) === Number(route.route_id) ? "selected" : ""}>
            ${escapeHTML(route.route_name)}
          </option>
        `).join("")}
      </select>

      <label>Status</label>
      <select name="status" required>
        ${["Active", "Inactive", "Delayed"].map((status) => `
          <option value="${status}"
            ${record?.status === status ? "selected" : ""}>
            ${status}
          </option>
        `).join("")}
      </select>
    `;
  }

  if (managementType === "routes") {
    fields = `
      <label>Route Name</label>
      <input name="route_name" required maxlength="100"
        value="${escapeHTML(record?.route_name || "")}">

      <label>Starting Point</label>
      <input name="starting_point" required maxlength="100"
        value="${escapeHTML(record?.starting_point || "")}">

      <label>Destination</label>
      <input name="destination" required maxlength="100"
        value="${escapeHTML(record?.destination || "")}">
    `;
  }

  if (managementType === "stops") {
    fields = `
      <label>Stop Name</label>
      <input name="stop_name" required maxlength="100"
        value="${escapeHTML(record?.stop_name || "")}">
    `;
  }

  content.insertAdjacentHTML("afterbegin", `
    <form class="management-form" id="managementForm">
      <h3>${record ? "Edit" : "Add"} ${managementType.slice(0, -1)}</h3>
      ${fields}
      <button class="management-save" type="submit">Save</button>
      <button class="management-cancel" type="button"
        data-management-cancel>Cancel</button>
    </form>
  `);
}

document.addEventListener("click", async (e) => {
  const tab = e.target.closest("[data-management-tab]");

  if (tab) {
    managementType = tab.dataset.managementTab;
    editingRecord = null;

    try {
      await refreshManagementData();
      renderManagement();
    } catch (err) {
      renderManagement();
      managementError(err.message);
    }

    return;
  }

  if (e.target.closest("[data-management-add]")) {
    editingRecord = null;
    renderManagementForm();
    return;
  }

  if (e.target.closest("[data-management-cancel]")) {
    editingRecord = null;
    renderManagement();
    return;
  }

  const editButton = e.target.closest("[data-management-edit]");

  if (editButton) {
    editingRecord = editButton.dataset.managementEdit;
    renderManagementForm();
    return;
  }

  const deleteButton = e.target.closest("[data-management-delete]");

  if (deleteButton) {
    if (!confirm("Are you sure you want to delete this record?")) return;

    try {
      const id = deleteButton.dataset.managementDelete;

      const endpoint = {
        buses: `/buses/${id}`,
        routes: `/routes/${id}`,
        stops: `/stops/${id}`
      }[managementType];

      await apiRequest(endpoint, { method: "DELETE" });

      editingRecord = null;
      await refreshManagementData();
      renderManagement();
      toast("Record deleted successfully.");
    } catch (err) {
      toast(err.message);
    }

    return;
  }

  const removeButton = e.target.closest("[data-management-remove-route-stop]");

  if (removeButton) {
    if (!confirm("Remove this stop from the route?")) return;

    try {
      const [routeId, stopId] =
        removeButton.dataset.managementRemoveRouteStop.split(",");

      await apiRequest(`/route-stops/${routeId}/${stopId}`, {
        method: "DELETE"
      });

      await refreshManagementData();
      renderManagement();
      toast("Route stop removed.");
    } catch (err) {
      toast(err.message);
    }

    return;
  }

  if (e.target.closest("[data-management-add-route-stop]")) {
    renderRouteStopForm();
  }
});

document.addEventListener("submit", async (e) => {
  if (e.target.id !== "managementForm") return;

  e.preventDefault();

  const form = e.target;
  const values = Object.fromEntries(new FormData(form).entries());

  try {
    const id = editingRecord;

    const endpoint = {
      buses: id ? `/buses/${id}` : "/buses",
      routes: id ? `/routes/${id}` : "/routes",
      stops: id ? `/stops/${id}` : "/stops"
    }[managementType];

    await apiRequest(endpoint, {
      method: id ? "PUT" : "POST",
      body: JSON.stringify(values)
    });

    editingRecord = null;

    await refreshManagementData();
    renderManagement();

    toast("Record saved successfully.");
  } catch (err) {
    toast(err.message);
  }
});

async function renderRouteStopForm() {
  const content = $("#managementContent");

  content.insertAdjacentHTML("afterbegin", `
    <form class="management-form" id="routeStopForm">
      <h3>Add Stop to Route</h3>

      <label>Route</label>
      <select name="route_id" required>
        <option value="">Select a route</option>
        ${databaseRoutes.map((r) => `
          <option value="${r.route_id}">${escapeHTML(r.route_name)}</option>
        `).join("")}
      </select>

      <label>Stop</label>
      <select name="stop_id" required>
        <option value="">Select a stop</option>
        ${databaseStops.map((s) => `
          <option value="${s.stop_id}">${escapeHTML(s.stop_name)}</option>
        `).join("")}
      </select>

      <label>Stop Order</label>
      <input name="stop_order" type="number" min="1" required>

      <button class="management-save" type="submit">Save</button>
      <button class="management-cancel" type="button"
        data-management-cancel-route-stop>Cancel</button>
    </form>
  `);
}

document.addEventListener("click", (e) => {
  if (e.target.closest("[data-management-cancel-route-stop]")) {
    renderManagement();
  }
});

document.addEventListener("submit", async (e) => {
  if (e.target.id !== "routeStopForm") return;

  e.preventDefault();

  const values = Object.fromEntries(new FormData(e.target).entries());

  values.route_id = Number(values.route_id);
  values.stop_id = Number(values.stop_id);
  values.stop_order = Number(values.stop_order);

  try {
    await apiRequest("/route-stops", {
      method: "POST",
      body: JSON.stringify(values)
    });

    await refreshManagementData();
    renderManagement();
    toast("Stop added to route.");
  } catch (err) {
    toast(err.message);
  }
});