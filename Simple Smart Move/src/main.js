
import { auth } from "./firebase.js";
import {
  createUserWithEmailAndPassword, signInWithEmailAndPassword,
  signOut, onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/12.0.0/firebase-auth.js";
const BUSES = {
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
      ["Central Station", "6 min away (2.4 km)"],
    ],
    stops: [
      ["Oak Street Terminal", "Departs 09:24 am"],
      ["Grand Avenue Stop", "1 min away (0.4 km)"],
      ["Main Street Junction", "3 min away (1.1 km)"],
      ["Central Station", "Arrives 10:05 am"],
    ],
    map: {
      path: "M35 175 L85 130 L150 130 L150 100 L215 100 L215 60 L310 50 L345 28",
      start: [35, 175], startLabel: "Oak St",
      end: [345, 28], endLabel: "Central Station",
      bus: [215, 100], you: [185, 150],
      stops: [[150, 130], [215, 60]],
    },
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
      ["Metro Mall", "7 min away (5.1 km)"],
    ],
    stops: [
      ["Central Station", "Departs 09:30 am"],
      ["Riverside Plaza", "2 min away (0.7 km)"],
      ["University Road", "5 min away (3.0 km)"],
      ["Metro Mall", "Arrives 09:54 am"],
    ],
    map: {
      path: "M40 40 L110 40 L110 90 L200 90 L200 150 L300 150 L345 120",
      start: [40, 40], startLabel: "Central Stn",
      end: [345, 120], endLabel: "Metro Mall",
      bus: [200, 120], you: [130, 150],
      stops: [[110, 90], [300, 150]],
    },
  },
};

let currentBus = "24B";
let stack = []; // navigation history (screen ids)

/* ---------- Icons ---------- */
const ICON = {
  home: '<path d="M3 11l9-8 9 8v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1z"/>',
  explore: '<circle cx="12" cy="12" r="9"/><path d="M16 8l-2 6-6 2 2-6z"/>',
  bus: '<rect x="4" y="3" width="16" height="15" rx="3"/><path d="M4 11h16M8 21v-3M16 21v-3"/><circle cx="8.5" cy="14.5" r=".6"/><circle cx="15.5" cy="14.5" r=".6"/>',
  profile: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 4-6 8-6s8 2 8 6"/>',
};

/* ---------- Helpers ---------- */
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

let toastTimer;
function toast(msg) {
  const t = $("#toast");
  t.textContent = msg;
  t.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove("show"), 2200);
}

/* ---------- Navigation ---------- */
function show(id) {
  $$(".screen").forEach((s) => s.classList.toggle("active", s.id === id));
  const body = $(`#${id} .scroll`);
  if (body) body.scrollTop = 0;
}

function render(id) {
  if (id === "tracking") renderTracking();
  if (id === "details") renderDetails();
}

/** Go forward to a screen (keeps history so Back works). */
function go(id, busId) {
  if (busId) currentBus = busId;
  const current = stack[stack.length - 1];
  if (current !== id) stack.push(id);
  render(id);
  show(id);
}

/** Go back to the previous screen. */
function back() {
  if (stack.length > 1) stack.pop();
  const id = stack[stack.length - 1] || "home";
  if (!stack.length) stack.push("home");
  render(id);
  show(id);
}

/** Bottom bar: switch tab (Back from a tab returns to Home). */
function openTab(tab) {
  if (tab === "profile") return toast("Profile isn't available in this demo.");
  const target = { home: "home", explore: "details", tracking: "tracking" }[tab];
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
    ["profile", "Profile", ICON.profile],
  ];
  const activeMap = { home: "home", details: "explore", tracking: "tracking" };
  $$(".tabbar").forEach((bar) => {
    const active = activeMap[bar.dataset.active];
    bar.innerHTML = tabs
      .map(
        ([key, label, svg]) => `
        <button class="tab ${key === active ? "active" : ""}" data-tab="${key}" aria-label="${label}">
          <svg viewBox="0 0 24 24">${svg}</svg><span>${label}</span>
        </button>`
      )
      .join("");
  });
}

/* ---------- Map (inline SVG) ---------- */
function mapSVG(bus, mini) {
  const m = bus.map;
  const bubble = mini
    ? ""
    : `<g transform="translate(${m.bus[0] - 62} ${m.bus[1] - 52})">
         <rect width="116" height="30" rx="7" fill="#fff" stroke="#d4d7e6"/>
         <text x="58" y="13" text-anchor="middle" font-size="9" font-weight="700" fill="#1b1550">Bus ${bus.id} • En Route</text>
         <text x="58" y="24" text-anchor="middle" font-size="7" font-weight="700" fill="#16a34a">ON TIME</text>
       </g>`;
  const you = mini
    ? ""
    : `<circle class="pulse" cx="${m.you[0]}" cy="${m.you[1]}" r="9" fill="#3b82f6" opacity=".35"/>
       <circle cx="${m.you[0]}" cy="${m.you[1]}" r="6" fill="#3b82f6" stroke="#fff" stroke-width="2.5"/>
       <g transform="translate(${m.you[0] + 12} ${m.you[1] - 8})"><rect width="62" height="16" rx="8" fill="#fff"/><text x="31" y="11" text-anchor="middle" font-size="8" fill="#333">You are here</text></g>`;

  return `
  <svg viewBox="0 0 390 200" preserveAspectRatio="xMidYMid slice" role="img" aria-label="Map showing route of bus ${bus.id}">
    <rect width="390" height="200" fill="#e8ebf3"/>
    <rect x="95" y="145" width="60" height="45" rx="6" fill="#d9ead9"/>
    <rect x="225" y="105" width="50" height="35" rx="6" fill="#d9ead9"/>
    <rect x="20" y="70" width="45" height="40" rx="6" fill="#f4f5fa"/>
    <rect x="335" y="140" width="45" height="50" rx="6" fill="#f4f5fa"/>
    <path d="M262 -10 C 238 60, 312 110, 276 210" stroke="#cbd6ee" stroke-width="26" fill="none"/>
    <g stroke="#fff" stroke-width="6" fill="none">
      <path d="M0 60H390M0 140H390M80 0V200M200 0V200M320 0V200"/>
      <path d="M0 190L200 0" stroke-width="5"/>
    </g>
    <path d="${m.path}" fill="none" stroke="#3b34d6" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>
    ${m.stops.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="5" fill="#fff" stroke="#3b34d6" stroke-width="3"/>`).join("")}
    <circle cx="${m.start[0]}" cy="${m.start[1]}" r="6" fill="#fff" stroke="#3b34d6" stroke-width="3.5"/>
    <text x="${m.start[0] + 10}" y="${m.start[1] + 14}" font-size="9" fill="#2b2d44">${m.startLabel}</text>
    <circle cx="${m.end[0]}" cy="${m.end[1]}" r="6" fill="#fff" stroke="#3b34d6" stroke-width="3.5"/>
    <text x="${m.end[0] - 8}" y="${m.end[1] - 12}" font-size="9" text-anchor="end" fill="#2b2d44">${m.endLabel}</text>
    <g transform="translate(${m.bus[0]} ${m.bus[1]})">
      <circle r="16" fill="#fff" stroke="#3b34d6" stroke-width="3"/>
      <circle r="11" fill="#3b34d6"/>
      <g transform="translate(-6 -6) scale(.5)" stroke="#fff" stroke-width="2.4" fill="none" stroke-linecap="round" stroke-linejoin="round">
        <rect x="2" y="1" width="20" height="17" rx="3"/><path d="M2 10h20M7 22v-4M17 22v-4"/>
      </g>
    </g>
    ${bubble}
    ${you}
  </svg>`;
}

/* ---------- Render: Live Tracking ---------- */
function renderTracking() {
  const b = BUSES[currentBus];
  $("#trackingBody").innerHTML = `
    <div class="map map-live">
      ${mapSVG(b, false)}
      <div class="map-ctrl">
        <button type="button" data-toast="Zoomed in" aria-label="Zoom in">+</button>
        <button type="button" data-toast="Zoomed out" aria-label="Zoom out">−</button>
      </div>
    </div>

    <div class="t-info">
      <div class="t-top">
        <span class="badge">Bus ${b.id}</span>
        <span class="pill-green">Arriving in ${b.arriving}</span>
      </div>
      <div class="t-main">
        <div>
          <h2>${b.destination}</h2>
          <p>${b.via}</p>
          <p class="on-time"><i class="live-dot"></i>On Time <span>Speed: ${b.speed}</span></p>
        </div>
        <div class="eta">
          <div>
            <svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>
            ${b.eta}
          </div>
          <small>Next: ${b.next}</small>
        </div>
      </div>
    </div>

    <div class="panel">
      <h3>Upcoming Stops</h3>
      <ul class="timeline">
        ${b.upcoming
          .map(([n, t], i) => `<li class="${i === 0 ? "done" : ""}"><b>${n}</b><span>${t}</span></li>`)
          .join("")}
      </ul>
    </div>`;
}

/* ---------- Render: Route Details ---------- */
function renderDetails() {
  const b = BUSES[currentBus];
  $("#detailsBody").innerHTML = `
    <div class="d-wrap">
      <div class="d-card">
        <div class="d-title"><span class="badge">Bus ${b.id}</span><b>${b.title}</b></div>

        <div class="d-route">
          <div><small>Starting:</small><b>${b.from}</b></div>
          <div class="mid"><svg viewBox="0 0 24 24"><circle cx="6" cy="18" r="2.5"/><circle cx="18" cy="6" r="2.5"/><path d="M8.5 18H15a3 3 0 0 0 0-6H9a3 3 0 0 1 0-6h6.5"/></svg></div>
          <div class="end"><small>Destination:</small><b>${b.to}</b></div>
        </div>

        <div class="d-stats">
          <div><small>Travel Time:</small><b>${b.travelTime}</b></div>
          <div><small>Distance</small><b>${b.distance}</b></div>
          <div><small>Frequency</small><b>${b.frequency}</b></div>
        </div>

        <span class="pill-green">${b.status}</span>
        <p class="seat"><i></i>Seat Availability: ${b.seats}</p>
      </div>

      <div class="map map-mini">${mapSVG(b, true)}</div>

      <div class="d-stops">
        <div class="d-stops-head">
          <h3>Route Stops (${b.stops.length} Stops)</h3>
          <span>Total ${b.total}</span>
        </div>
        <ul class="timeline">
          ${b.stops
            .map(([n, t], i) => `<li class="${i === 0 ? "ring" : i === 1 ? "done" : ""}"><b>${n}</b><span>${t}</span></li>`)
            .join("")}
        </ul>
      </div>

      <div class="d-cta">
        <button class="btn-track" type="button" data-go="tracking">
          <svg viewBox="0 0 24 24"><rect x="4" y="3" width="16" height="15" rx="3"/><path d="M4 11h16M8 21v-3M16 21v-3"/></svg>
          Track This Bus
        </button>
      </div>
    </div>`;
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

  if (!email) emailMsg = "Invalid email: please enter your email address.";
  else if (!EMAIL_RE.test(email)) emailMsg = "Invalid email: use a format like name@example.com.";

  if (!pass) passMsg = "Invalid password: please enter your password.";
  else if (pass.length < 6) passMsg = "Invalid password: use at least 6 characters.";

  setError("emailField", "emailErr", emailMsg);
  setError("passField", "passErr", passMsg);

  const banner = $("#loginBanner");
  const ok = !emailMsg && !passMsg;
  banner.hidden = ok;
  if (!ok) banner.textContent = "Invalid details. Enter a valid email and password to sign in.";
  return ok;
}

let mode = "signin"; // "signin" or "signup"

$("#modeToggle").addEventListener("click", (e) => {
  e.preventDefault();
  mode = mode === "signin" ? "signup" : "signin";
  $("#submitLabel").textContent = mode === "signin" ? "Sign In" : "Create Account";
  $("#modeText").textContent = mode === "signin" ? "Don't have an account?" : "Already have an account?";
  $("#modeToggle").textContent = mode === "signin" ? "Sign Up" : "Sign In";
  $("#loginBanner").hidden = true;
});

function friendlyError(code) {
  const messages = {
    "auth/invalid-credential": "Invalid email or password.",
    "auth/email-already-in-use": "An account with this email already exists.",
    "auth/weak-password": "Password must be at least 6 characters.",
    "auth/network-request-failed": "No internet connection. Please try again.",
  };
  return messages[code] || "Something went wrong. Please try again.";
}

$("#loginForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!validateLogin()) return;

  const email = $("#email").value.trim();
  const pass = $("#password").value;
  const btn = $("#signInBtn");
  btn.disabled = true;

  try {
    if (mode === "signup") await createUserWithEmailAndPassword(auth, email, pass);
    else await signInWithEmailAndPassword(auth, email, pass);
    $("#password").value = "";
    stack = ["home"];
    show("home");
  } catch (err) {
    const banner = $("#loginBanner");
    banner.hidden = false;
    banner.textContent = friendlyError(err.code);
  } finally {
    btn.disabled = false;
  }
});

// Clear an error as soon as the person starts fixing it
["email", "password"].forEach((id) =>
  $(`#${id}`).addEventListener("input", () => {
    if ($(`#loginBanner`).hidden) return;
    validateLogin();
  })
);

/* ---------- Global click handling ---------- */
document.addEventListener("click", (e) => {
  const el = e.target.closest("[data-go], [data-back], [data-tab], [data-toast]");
  if (!el) return;
  if (el.tagName === "A") e.preventDefault();

  if (el.dataset.back !== undefined) return back();
  if (el.dataset.tab) return openTab(el.dataset.tab);
  if (el.dataset.go) return go(el.dataset.go, el.dataset.bus);
  if (el.dataset.toast) return toast(el.dataset.toast);
});

/* ---------- Search bar: accepts input, shows no results ---------- */
$("#routeSearch").addEventListener("keydown", (e) => {
  if (e.key === "Enter") e.preventDefault();
});

/* ---------- Init ---------- */
(function init() {
  const h = new Date().getHours();
  $("#greeting").textContent = h < 12 ? "Good Morning" : h < 17 ? "Good Afternoon" : "Good Evening";
  buildTabbars();
})();
/* ---------- Profile menu + Log out ---------- */
const avatarBtn = $("#avatarBtn");
const profileMenu = $("#profileMenu");

function closeMenu() {
  profileMenu.hidden = true;
  avatarBtn.setAttribute("aria-expanded", "false");
}

// Open or close the menu when the profile button is pressed
avatarBtn.addEventListener("click", (e) => {
  e.stopPropagation();
  const willOpen = profileMenu.hidden;
  profileMenu.hidden = !willOpen;
  avatarBtn.setAttribute("aria-expanded", String(willOpen));
});

// Close it when clicking elsewhere or pressing Escape
document.addEventListener("click", closeMenu);
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") closeMenu();
});

// Log out: clear the login form and go back to the sign-in page
$("#logoutBtn").addEventListener("click", () => {
  signOut(auth);
  closeMenu();
  $("#loginForm").reset();
  setError("emailField", "emailErr", "");
  setError("passField", "passErr", "");
  $("#loginBanner").hidden = true;
  stack = [];
  show("login");
});
onAuthStateChanged(auth, (user) => {
  if (user && $("#login").classList.contains("active")) {
    stack = ["home"];
    show("home");
  }
});