const path = require("path");
const express = require("express");
const mysql = require("mysql2/promise");
const cors = require("cors");
const bcrypt = require("bcrypt");
const jwt = require("jsonwebtoken");
const cookieParser = require("cookie-parser");
require("dotenv").config();

const app = express();
const PORT = process.env.PORT || 3000;
const origins = (process.env.CORS_ORIGIN || "http://localhost:5173")
    .split(",").map((o) => o.trim());
const cookieOptions = {
    httpOnly: true,
    secure: process.env.COOKIE_SECURE === "true",
    sameSite: "lax"
};

app.use(cors({ origin: origins, credentials: true }));
app.use(express.json());
app.use(cookieParser());

const db = mysql.createPool({
    host: process.env.DB_HOST,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
    port: process.env.DB_PORT,
    // Cloud databases require an encrypted connection
    ssl: process.env.DB_SSL === "true" ? { minVersion: "TLSv1.2" } : undefined
});

/* ---------- Helpers ---------- */

// Express 5 passes errors thrown in async handlers to the error handler below
function fail(status, message) {
    throw Object.assign(new Error(message), { status });
}

function toId(value, name = "ID") {
    const n = Number(value);
    if (!Number.isInteger(n) || n < 1 || n > 2147483647) {
        fail(400, `${name} must be a positive whole number.`);
    }
    return n;
}

function toText(value, name, max) {
    const text = typeof value === "string" ? value.trim() : "";
    if (!text) fail(400, `${name} is required.`);
    if (text.length > max) fail(400, `${name} must be ${max} characters or fewer.`);
    return text;
}

function newPasswordCheck(password) {
    if (typeof password !== "string" || password.length < 8) {
        fail(400, "Password must be at least 8 characters.");
    }
}

function setSession(res, userId) {
    const token = jwt.sign({ userId }, process.env.JWT_SECRET, { expiresIn: "1d" });
    res.cookie("token", token, { ...cookieOptions, maxAge: 24 * 60 * 60 * 1000 });
}

async function findUser(userId) {
    const [rows] = await db.query("SELECT * FROM users WHERE user_id = ?", [userId]);
    if (!rows.length) fail(404, "User not found.");
    return rows[0];
}

async function checkPassword(userId, password, message) {
    const user = await findUser(userId);
    if (typeof password !== "string" || !(await bcrypt.compare(password, user.password_hash))) {
        fail(401, message);
    }
}

/* ---------- Auth middleware ---------- */

function authenticateToken(req, res, next) {
    const token = req.cookies.token;
    if (!token) fail(401, "Please log in first.");
    try {
        req.userId = jwt.verify(token, process.env.JWT_SECRET).userId;
    } catch {
        fail(401, "Session expired. Please log in again.");
    }
    next();
}

// Role is read from the database, so removing admin rights works immediately
async function requireAdmin(req, res, next) {
    const user = await findUser(req.userId);
    if (user.role !== "admin") fail(403, "Only an admin can make this change.");
    next();
}

const admin = [authenticateToken, requireAdmin];

/* ---------- Accounts ---------- */

app.post("/api/register", async (req, res) => {
    const { email, password } = req.body || {};
    const cleanEmail = toText(email, "Email", 150).toLowerCase();
    const name = toText(req.body.name, "Name", 100);
    newPasswordCheck(password);
    const [found] = await db.query("SELECT user_id FROM users WHERE email = ?", [cleanEmail]);
    if (found.length) fail(409, "Email already registered.");
    await db.query("INSERT INTO users (name, email, password_hash) VALUES (?, ?, ?)",
        [name, cleanEmail, await bcrypt.hash(password, 12)]);
    res.status(201).json({ message: "Account created successfully!" });
});

app.post("/api/login", async (req, res) => {
    const { email, password } = req.body || {};
    const cleanEmail = toText(email, "Email", 150).toLowerCase();
    if (typeof password !== "string" || !password) fail(400, "Password is required.");
    const [[user]] = await db.query("SELECT * FROM users WHERE email = ?", [cleanEmail]);
    if (!user || !(await bcrypt.compare(password, user.password_hash))) {
        fail(401, "Invalid email or password.");
    }
    setSession(res, user.user_id);
    res.json({ message: "Login successful!", email: user.email });
});

app.get("/api/profile", authenticateToken, async (req, res) => {
    const { user_id, name, email, role } = await findUser(req.userId);
    res.json({ user_id, name, email, role });
});

app.put("/api/profile", authenticateToken, async (req, res) => {
    const name = toText(req.body?.name, "Name", 100);
    await db.query("UPDATE users SET name = ? WHERE user_id = ?", [name, req.userId]);
    res.json({ message: "Name saved", name });
});

app.post("/api/logout", (req, res) => {
    res.clearCookie("token", cookieOptions);
    res.json({ message: "Logged out successfully." });
});

app.put("/api/change-password", authenticateToken, async (req, res) => {
    const { currentPassword, newPassword } = req.body || {};
    newPasswordCheck(newPassword);
    await checkPassword(req.userId, currentPassword, "Current password is incorrect.");
    await db.query("UPDATE users SET password_hash = ? WHERE user_id = ?",
        [await bcrypt.hash(newPassword, 12), req.userId]);
    setSession(res, req.userId);
    res.json({ message: "Password updated successfully." });
});

app.delete("/api/account", authenticateToken, async (req, res) => {
    await checkPassword(req.userId, req.body?.password, "Incorrect password.");
    await db.query("DELETE FROM users WHERE user_id = ?", [req.userId]);
    res.clearCookie("token", cookieOptions);
    res.json({ message: "Account deleted successfully." });
});

app.get("/api/health", async (req, res) => {
    await db.query("SELECT 1");
    res.json({ message: "MySQL connected successfully!" });
});

/* ---------- Routes, stops, buses ---------- */

// Table and column names below are fixed in code, never taken from requests
// Random trip details: 10-30 km, time follows from distance and speed
function tripDetails() {
    const rand = (min, max) => min + Math.floor(Math.random() * (max - min + 1));
    const distance = rand(10, 30);
    const travel = Math.round(distance / rand(22, 34) * 60);
    const frequency = distance <= 16 ? 10 : distance <= 23 ? 15 : 20;
    return { distance_km: distance, travel_min: travel, frequency_min: frequency, delay_min: rand(5, 10) };
}

function crud(path, table, key, label, read, onCreate = () => ({})) {
    app.get(path, async (req, res) => {
        const [rows] = await db.query(`SELECT * FROM ${table}`);
        res.json(rows);
    });
    app.post(path, admin, async (req, res) => {
        const [result] = await db.query(`INSERT INTO ${table} SET ?`, [{ ...read(req.body || {}), ...onCreate() }]);
        res.status(201).json({ message: `${label} added`, [key]: result.insertId });
    });
    app.put(`${path}/:id`, admin, async (req, res) => {
        const id = toId(req.params.id);
        const [result] = await db.query(`UPDATE ${table} SET ? WHERE ${key} = ?`,
            [read(req.body || {}), id]);
        if (!result.affectedRows) fail(404, `${label} not found.`);
        res.json({ message: `${label} updated` });
    });
    app.delete(`${path}/:id`, admin, async (req, res) => {
        const [result] = await db.query(`DELETE FROM ${table} WHERE ${key} = ?`,
            [toId(req.params.id)]);
        if (!result.affectedRows) fail(404, `${label} not found.`);
        res.json({ message: `${label} deleted` });
    });
}

crud("/api/routes", "routes", "route_id", "Route", (b) => ({
    route_name: toText(b.route_name, "Route name", 100),
    starting_point: toText(b.starting_point, "Starting point", 100),
    destination: toText(b.destination, "Destination", 100)
}));

crud("/api/stops", "stops", "stop_id", "Stop", (b) => ({
    stop_name: toText(b.stop_name, "Stop name", 100)
}));

crud("/api/buses", "buses", "bus_id", "Bus", (b) => {
    if (!["Active", "Inactive", "Delayed"].includes(b.status)) {
        fail(400, "Status must be Active, Inactive or Delayed.");
    }
    return {
        bus_number: toText(b.bus_number, "Bus number", 20),
        route_id: toId(b.route_id, "Route"),
        status: b.status
    };
}, tripDetails);

/* ---------- Route stops ---------- */

app.get("/api/route-stops", async (req, res) => {
    const [rows] = await db.query(
        `SELECT rs.route_id, rs.stop_id, rs.stop_order, r.route_name, s.stop_name
         FROM route_stops rs
         JOIN routes r ON rs.route_id = r.route_id
         JOIN stops s ON rs.stop_id = s.stop_id
         ORDER BY rs.route_id, rs.stop_order`);
    res.json(rows);
});

app.post("/api/route-stops", admin, async (req, res) => {
    const routeId = toId(req.body?.route_id, "Route");
    const stopId = toId(req.body?.stop_id, "Stop");
    const order = toId(req.body?.stop_order, "Stop order");
    const [taken] = await db.query(
        "SELECT 1 FROM route_stops WHERE route_id = ? AND stop_order = ?", [routeId, order]);
    if (taken.length) fail(409, `Stop order ${order} is already used on this route.`);
    await db.query("INSERT INTO route_stops (route_id, stop_id, stop_order) VALUES (?, ?, ?)",
        [routeId, stopId, order]);
    res.status(201).json({ message: "Route stop added" });
});

app.delete("/api/route-stops/:routeId/:stopId", admin, async (req, res) => {
    const [result] = await db.query("DELETE FROM route_stops WHERE route_id = ? AND stop_id = ?",
        [toId(req.params.routeId, "Route"), toId(req.params.stopId, "Stop")]);
    if (!result.affectedRows) fail(404, "Route stop not found.");
    res.json({ message: "Route stop deleted" });
});

/* ---------- Saved routes ---------- */

// The user ID always comes from the login cookie, never from the request
app.get("/api/saved-routes", authenticateToken, async (req, res) => {
    const [rows] = await db.query("SELECT route_id FROM saved_routes WHERE user_id = ?", [req.userId]);
    res.json(rows.map((row) => row.route_id));
});

app.post("/api/saved-routes/:routeId", authenticateToken, async (req, res) => {
    await db.query(
        `INSERT INTO saved_routes (user_id, route_id) VALUES (?, ?)
         ON DUPLICATE KEY UPDATE route_id = route_id`,
        [req.userId, toId(req.params.routeId, "Route")]);
    res.status(201).json({ message: "Route saved" });
});

app.delete("/api/saved-routes/:routeId", authenticateToken, async (req, res) => {
    await db.query("DELETE FROM saved_routes WHERE user_id = ? AND route_id = ?",
        [req.userId, toId(req.params.routeId, "Route")]);
    res.json({ message: "Route removed" });
});

/* ---------- Errors ---------- */

// Serves the built frontend (npm run build) from the same address as the API
app.use(express.static(path.join(__dirname, "..", "dist")));

app.use((req, res) => res.status(404).json({ message: "Not found." }));

app.use((error, req, res, next) => {
    const known = {
        ER_DUP_ENTRY: [409, "That record already exists."],
        ER_ROW_IS_REFERENCED_2: [409, "This record is in use. Remove its buses or route stops first."],
        ER_NO_REFERENCED_ROW_2: [404, "The selected route or stop no longer exists."]
    }[error.code];
    const status = known?.[0] || error.status || 500;
    if (status >= 500) console.error(error);
    res.status(status).json({
        message: known?.[1] || (status < 500 ? error.message : "Something went wrong on the server.")
    });
});

// Adds anything the database is still missing, then starts the server
async function start() {
    const [name] = await db.query("SHOW COLUMNS FROM users LIKE 'name'");
    if (!name.length) await db.query("ALTER TABLE users ADD COLUMN name VARCHAR(100)");
    await db.query(`CREATE TABLE IF NOT EXISTS saved_routes (
        user_id INT NOT NULL,
        route_id INT NOT NULL,
        PRIMARY KEY (user_id, route_id),
        FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE,
        FOREIGN KEY (route_id) REFERENCES routes(route_id) ON DELETE CASCADE
    )`);
    const [distance] = await db.query("SHOW COLUMNS FROM buses LIKE 'distance_km'");
    if (!distance.length) {
        await db.query("ALTER TABLE buses ADD COLUMN distance_km INT, ADD COLUMN travel_min INT, ADD COLUMN frequency_min INT, ADD COLUMN delay_min INT");
    }
    const [old] = await db.query("SELECT bus_id FROM buses WHERE distance_km IS NULL");
    for (const bus of old) await db.query("UPDATE buses SET ? WHERE bus_id = ?", [tripDetails(), bus.bus_id]);
    app.listen(PORT, () => console.log(`Smart Move server running on port ${PORT} (saved routes ready)`));
}

start().catch((error) => {
    console.error("Server could not start:", error.message);
    process.exit(1);
});