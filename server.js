const express = require("express");
const path = require("path");
const sqlite3 = require("sqlite3").verbose();
const crypto = require("crypto");
require("dotenv").config();

const app = express();
const port = process.env.PORT || 3000;
const dbPath = path.join(__dirname, "data.db");
const db = new sqlite3.Database(dbPath);

function parseAuthUsers(raw) {
  return String(raw || "")
    .split(",")
    .map((entry) => entry.trim())
    .filter(Boolean)
    .map((entry) => {
      const idx = entry.indexOf(":");
      if (idx <= 0) return null;
      return {
        username: entry.slice(0, idx).trim(),
        password: entry.slice(idx + 1).trim(),
      };
    })
    .filter((user) => user && user.username && user.password);
}

function safeEqual(a, b) {
  const first = Buffer.from(String(a));
  const second = Buffer.from(String(b));
  if (first.length !== second.length) return false;
  return crypto.timingSafeEqual(first, second);
}

const authUsers = parseAuthUsers(process.env.FAMILY_USERS);
const authEnabled = process.env.AUTH_ENABLED !== "false";

function basicAuth(req, res, next) {
  if (!authEnabled) return next();
  if (req.path === "/health") return next();

  const header = req.headers.authorization || "";
  if (!header.startsWith("Basic ")) {
    res.set("WWW-Authenticate", 'Basic realm="Lista Familiar"');
    return res.status(401).send("Autenticación requerida");
  }

  const base64 = header.slice(6);
  let decoded = "";
  try {
    decoded = Buffer.from(base64, "base64").toString("utf8");
  } catch {
    res.set("WWW-Authenticate", 'Basic realm="Lista Familiar"');
    return res.status(401).send("Credenciales inválidas");
  }

  const separator = decoded.indexOf(":");
  if (separator < 0) {
    res.set("WWW-Authenticate", 'Basic realm="Lista Familiar"');
    return res.status(401).send("Credenciales inválidas");
  }

  const username = decoded.slice(0, separator);
  const password = decoded.slice(separator + 1);
  const valid = authUsers.some((user) => safeEqual(user.username, username) && safeEqual(user.password, password));

  if (!valid) {
    res.set("WWW-Authenticate", 'Basic realm="Lista Familiar"');
    return res.status(401).send("Usuario o contraseña incorrectos");
  }

  return next();
}

if (authEnabled && authUsers.length === 0) {
  // eslint-disable-next-line no-console
  console.error("ERROR: AUTH_ENABLED está activo pero FAMILY_USERS está vacío. Configura .env antes de iniciar.");
  process.exit(1);
}

app.use(express.json());
app.use(basicAuth);
app.use(express.static(__dirname));

app.get("/health", (_req, res) => {
  res.json({ ok: true });
});

db.serialize(() => {
  db.run(`
    CREATE TABLE IF NOT EXISTS lists (
      code TEXT PRIMARY KEY,
      created_at TEXT NOT NULL
    )
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      list_code TEXT NOT NULL,
      name TEXT NOT NULL,
      area TEXT NOT NULL,
      quantity INTEGER NOT NULL,
      priority TEXT NOT NULL,
      requested_by TEXT,
      notes TEXT,
      bought INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      FOREIGN KEY (list_code) REFERENCES lists(code)
    )
  `);
});

function run(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.run(sql, params, function onResult(err) {
      if (err) reject(err);
      else resolve(this);
    });
  });
}

function all(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.all(sql, params, (err, rows) => {
      if (err) reject(err);
      else resolve(rows);
    });
  });
}

function get(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.get(sql, params, (err, row) => {
      if (err) reject(err);
      else resolve(row);
    });
  });
}

function generateCode(length = 6) {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let result = "";
  for (let i = 0; i < length; i += 1) {
    result += chars[Math.floor(Math.random() * chars.length)];
  }
  return result;
}

async function ensureList(code) {
  const normalized = String(code || "").trim().toUpperCase();
  if (!normalized || normalized.length < 3) {
    throw new Error("Código de lista inválido");
  }

  const existing = await get("SELECT code FROM lists WHERE code = ?", [normalized]);
  if (!existing) {
    await run("INSERT INTO lists(code, created_at) VALUES(?, ?)", [normalized, new Date().toISOString()]);
  }
  return normalized;
}

app.post("/api/lists", async (_req, res) => {
  try {
    let created = null;
    for (let i = 0; i < 8; i += 1) {
      const candidate = generateCode();
      const exists = await get("SELECT code FROM lists WHERE code = ?", [candidate]);
      if (!exists) {
        await run("INSERT INTO lists(code, created_at) VALUES(?, ?)", [candidate, new Date().toISOString()]);
        created = candidate;
        break;
      }
    }

    if (!created) {
      return res.status(500).json({ error: "No se pudo generar un código único" });
    }

    return res.json({ code: created });
  } catch (error) {
    return res.status(500).json({ error: error.message });
  }
});

app.get("/api/lists/:code/items", async (req, res) => {
  try {
    const code = await ensureList(req.params.code);
    const rows = await all(
      `
        SELECT
          id,
          name,
          area,
          quantity,
          priority,
          requested_by AS requestedBy,
          notes,
          bought,
          created_at AS createdAt
        FROM items
        WHERE list_code = ?
        ORDER BY bought ASC, priority DESC, created_at ASC
      `,
      [code]
    );

    return res.json({
      listCode: code,
      items: rows.map((row) => ({ ...row, bought: Boolean(row.bought) })),
    });
  } catch (error) {
    return res.status(400).json({ error: error.message });
  }
});

app.post("/api/lists/:code/items", async (req, res) => {
  try {
    const code = await ensureList(req.params.code);
    const name = String(req.body.name || "").trim();
    const area = req.body.area === "Farmacia" ? "Farmacia" : "Supermercado";
    const quantity = Number(req.body.quantity);
    const priority = req.body.priority === "Alta" ? "Alta" : "Normal";
    const requestedBy = String(req.body.requestedBy || "").trim();
    const notes = String(req.body.notes || "").trim();

    if (!name) return res.status(400).json({ error: "El nombre es obligatorio" });
    if (Number.isNaN(quantity) || quantity <= 0) {
      return res.status(400).json({ error: "Cantidad inválida" });
    }

    await run(
      `
        INSERT INTO items(list_code, name, area, quantity, priority, requested_by, notes, bought, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)
      `,
      [code, name, area, quantity, priority, requestedBy || null, notes || null, new Date().toISOString()]
    );

    return res.status(201).json({ ok: true });
  } catch (error) {
    return res.status(400).json({ error: error.message });
  }
});

app.patch("/api/lists/:code/items/:id/toggle", async (req, res) => {
  try {
    const code = await ensureList(req.params.code);
    const id = Number(req.params.id);
    if (Number.isNaN(id)) return res.status(400).json({ error: "ID inválido" });

    const item = await get("SELECT bought FROM items WHERE id = ? AND list_code = ?", [id, code]);
    if (!item) return res.status(404).json({ error: "Artículo no encontrado" });

    const next = item.bought ? 0 : 1;
    await run("UPDATE items SET bought = ? WHERE id = ? AND list_code = ?", [next, id, code]);
    return res.json({ ok: true, bought: Boolean(next) });
  } catch (error) {
    return res.status(400).json({ error: error.message });
  }
});

app.delete("/api/lists/:code/items/:id", async (req, res) => {
  try {
    const code = await ensureList(req.params.code);
    const id = Number(req.params.id);
    if (Number.isNaN(id)) return res.status(400).json({ error: "ID inválido" });

    await run("DELETE FROM items WHERE id = ? AND list_code = ?", [id, code]);
    return res.json({ ok: true });
  } catch (error) {
    return res.status(400).json({ error: error.message });
  }
});

app.delete("/api/lists/:code/items/bought", async (req, res) => {
  try {
    const code = await ensureList(req.params.code);
    await run("DELETE FROM items WHERE list_code = ? AND bought = 1", [code]);
    return res.json({ ok: true });
  } catch (error) {
    return res.status(400).json({ error: error.message });
  }
});

app.get("*", (_req, res) => {
  res.sendFile(path.join(__dirname, "index.html"));
});

app.listen(port, () => {
  // eslint-disable-next-line no-console
  console.log(`Lista Familiar disponible en http://localhost:${port}`);
  // eslint-disable-next-line no-console
  console.log(`Autenticación básica: ${authEnabled ? "ACTIVA" : "DESACTIVADA"}`);
});
