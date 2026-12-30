// Creates or updates the admin account. Reads ADMIN_EMAIL and ADMIN_PASSWORD from .env
const mysql = require("mysql2/promise");
const bcrypt = require("bcrypt");
require("dotenv").config();

(async () => {
    const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
    const password = process.env.ADMIN_PASSWORD;
    if (!email || !password || password.length < 8) {
        throw new Error("Set ADMIN_EMAIL and ADMIN_PASSWORD (8+ characters) in .env");
    }
    const db = await mysql.createConnection({
        host: process.env.DB_HOST,
        user: process.env.DB_USER,
        password: process.env.DB_PASSWORD,
        database: process.env.DB_NAME,
        port: process.env.DB_PORT
    });
    try {
        const [role] = await db.query("SHOW COLUMNS FROM users LIKE 'role'");
        if (!role.length) await db.query("ALTER TABLE users ADD COLUMN role VARCHAR(30)");
        await db.query(
            `INSERT INTO users (email, password_hash, role) VALUES (?, ?, 'admin')
             ON DUPLICATE KEY UPDATE password_hash = VALUES(password_hash), role = 'admin'`,
            [email, await bcrypt.hash(password, 12)]);
        console.log(`Admin ready: ${email}`);
    } finally {
        await db.end();
    }
})().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
});