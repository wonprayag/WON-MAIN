/**
 * MongoDB-backed project store for Won Originals Admin Panel.
 * Reads MONGODB_URI and MONGODB_DB from .env or process.env.
 */
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { MongoClient, ObjectId } = require("mongodb");

const ROOT = __dirname;
const ENV_PATH = path.join(ROOT, ".env");
const UPLOAD_DIR = path.join(ROOT, "assets", "images", "uploads");

function loadEnv() {
  if (!fs.existsSync(ENV_PATH)) return;
  const lines = fs.readFileSync(ENV_PATH, "utf-8").split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    let val = trimmed.slice(eq + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (!process.env[key]) process.env[key] = val;
  }
}

loadEnv();

const DEFAULT_PROJECTS = [
  {
    title: "PIET Student Portal",
    category: "Web & App",
    location: "Panipat, India",
    badge: "Education",
    metier: "web",
    description: "Student portal for Panipat Institute of Engineering and Technology.",
    link: "/en/work/",
    posterUrl: "/assets/images/cover-piet.svg",
    featured: true,
    order: 0,
  },
  {
    title: "Genzauth",
    category: "Web & Software",
    location: "Developer Tool",
    badge: "Auth",
    metier: "web",
    description: "Authentication made easy for developers.",
    link: "/en/work/",
    posterUrl: "/assets/images/cover-genzauth.svg",
    featured: true,
    order: 1,
  },
  {
    title: "PlayersKrowd",
    category: "Web & App",
    location: "Global",
    badge: "Gaming",
    metier: "app",
    description: "A gaming platform built for players and communities.",
    link: "/en/work/",
    posterUrl: "/assets/images/cover-playerskrowd.svg",
    featured: true,
    order: 2,
  },
  {
    title: "SysShark",
    category: "Software Engineering",
    location: "Security",
    badge: "Anti-Cheat",
    metier: "web",
    description: "An anti-cheat system for games that detects cheats.",
    link: "/en/work/",
    posterUrl: "/assets/images/cover-sysshark.svg",
    featured: true,
    order: 3,
  },
  {
    title: "Tribex Esports",
    category: "Brand & Web",
    location: "Esports",
    badge: "Website",
    metier: "web",
    description: "A brand website built for Tribex Esports.",
    link: "/en/work/",
    posterUrl: "/assets/images/cover-tribex.svg",
    featured: true,
    order: 4,
  },
];

let client = null;
let db = null;
let lastError = null;
let connectingPromise = null;

function getUri() {
  loadEnv();
  return process.env.MONGODB_URI || "mongodb://127.0.0.1:27017/won_originals";
}

function getDbName(uri) {
  if (process.env.MONGODB_DB) return process.env.MONGODB_DB;
  try {
    const parsed = new URL(uri.replace(/^mongodb\+srv:/, "https:").replace(/^mongodb:/, "http:"));
    const name = (parsed.pathname || "").replace(/^\//, "").split("/")[0];
    return name || "won_originals";
  } catch {
    return "won_originals";
  }
}

function maskUri(uri) {
  return uri.replace(/\/\/([^:@]+):([^@]+)@/, "//$1:***@");
}

async function connect() {
  if (db) return db;
  if (connectingPromise) return connectingPromise;

  const uri = getUri();
  const dbName = getDbName(uri);

  connectingPromise = (async () => {
    try {
      const nextClient = new MongoClient(uri, {
        serverSelectionTimeoutMS: 3500,
        connectTimeoutMS: 3500,
      });
      await nextClient.connect();
      await nextClient.db(dbName).command({ ping: 1 });
      client = nextClient;
      db = nextClient.db(dbName);
      lastError = null;

      // Auto-seed default projects if collection is empty
      const col = db.collection("projects");
      const count = await col.countDocuments();
      if (count === 0) {
        const now = new Date().toISOString();
        await col.insertMany(
          DEFAULT_PROJECTS.map((p) => ({
            ...p,
            createdAt: now,
            updatedAt: now,
          }))
        );
      }

      // Auto-seed default admin user if admin_users collection is empty
      const adminCol = db.collection("admin_users");
      const adminCount = await adminCol.countDocuments();
      if (adminCount === 0) {
        const defaultEmail = (process.env.ADMIN_EMAIL || "admin@wonoriginals.com").toLowerCase().trim();
        const defaultPassword = process.env.ADMIN_PASSWORD || "won2026";
        const { salt, hash } = hashPassword(defaultPassword);
        await adminCol.insertOne({
          email: defaultEmail,
          salt,
          hash,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        });
      }
      return db;
    } catch (err) {
      lastError = err && err.message ? err.message : String(err);
      db = null;
      client = null;
      return null;
    } finally {
      connectingPromise = null;
    }
  })();

  return connectingPromise;
}

async function disconnect() {
  if (client) {
    try {
      await client.close();
    } catch {}
  }
  client = null;
  db = null;
}

async function reconnect() {
  await disconnect();
  return connect();
}

function serialize(doc) {
  if (!doc) return null;
  return {
    id: String(doc._id),
    title: doc.title || "",
    category: doc.category || "Web & Software",
    location: doc.location || "",
    badge: doc.badge || "Project",
    metier: doc.metier || "web",
    description: doc.description || "",
    link: doc.link || "/en/work/",
    posterUrl: doc.posterUrl || "/assets/images/cover-genzauth.svg",
    featured: doc.featured !== false,
    order: typeof doc.order === "number" ? doc.order : 0,
    createdAt: doc.createdAt || null,
    updatedAt: doc.updatedAt || null,
  };
}

function sanitizeProjectInput(input, isUpdate = false) {
  const out = {};
  if (!isUpdate || input.title !== undefined) out.title = String(input.title || "").trim();
  if (!isUpdate || input.category !== undefined) out.category = String(input.category || "Web & Software").trim();
  if (!isUpdate || input.location !== undefined) out.location = String(input.location || "").trim();
  if (!isUpdate || input.badge !== undefined) out.badge = String(input.badge || "Project").trim();
  if (!isUpdate || input.metier !== undefined) {
    const allowed = ["web", "app", "editing", "research", "pr"];
    const m = String(input.metier || "web").toLowerCase().trim();
    out.metier = allowed.includes(m) ? m : "web";
  }
  if (!isUpdate || input.description !== undefined) out.description = String(input.description || "").trim();
  if (!isUpdate || input.link !== undefined) out.link = String(input.link || "/en/work/").trim();
  if (!isUpdate || input.posterUrl !== undefined) out.posterUrl = String(input.posterUrl || "").trim();
  if (!isUpdate || input.featured !== undefined) out.featured = Boolean(input.featured);
  if (!isUpdate || input.order !== undefined) {
    const n = Number(input.order);
    out.order = Number.isFinite(n) ? n : 0;
  }
  return out;
}

async function getHealth() {
  const database = await connect();
  const uri = getUri();
  const dbName = getDbName(uri);
  if (!database) {
    return {
      ok: true,
      dbConnected: false,
      dbName,
      uriMasked: maskUri(uri),
      projectCount: 0,
      error: lastError || "Could not connect to MongoDB",
    };
  }
  const projectCount = await database.collection("projects").countDocuments();
  return {
    ok: true,
    dbConnected: true,
    dbName,
    uriMasked: maskUri(uri),
    projectCount,
    error: null,
  };
}

async function listProjects() {
  const database = await connect();
  if (!database) {
    const err = new Error(lastError || "MongoDB is not connected");
    err.status = 503;
    throw err;
  }
  const docs = await database
    .collection("projects")
    .find({})
    .sort({ order: 1, createdAt: -1 })
    .toArray();
  return docs.map(serialize);
}

async function createProject(input) {
  const database = await connect();
  if (!database) {
    const err = new Error(lastError || "MongoDB is not connected");
    err.status = 503;
    throw err;
  }
  const data = sanitizeProjectInput(input, false);
  if (!data.title) {
    const err = new Error("Project title is required");
    err.status = 400;
    throw err;
  }
  if (!data.posterUrl) data.posterUrl = "/assets/images/cover-genzauth.svg";

  const col = database.collection("projects");
  if (input.order === undefined || input.order === null || input.order === "") {
    const last = await col.find({}).sort({ order: -1 }).limit(1).toArray();
    data.order = last.length ? (Number(last[0].order) || 0) + 1 : 0;
  }

  const now = new Date().toISOString();
  const doc = { ...data, createdAt: now, updatedAt: now };
  const result = await col.insertOne(doc);
  return serialize({ ...doc, _id: result.insertedId });
}

async function updateProject(id, input) {
  const database = await connect();
  if (!database) {
    const err = new Error(lastError || "MongoDB is not connected");
    err.status = 503;
    throw err;
  }
  if (!ObjectId.isValid(id)) {
    const err = new Error("Invalid project ID");
    err.status = 400;
    throw err;
  }
  const data = sanitizeProjectInput(input, true);
  if (data.title !== undefined && !data.title) {
    const err = new Error("Project title cannot be empty");
    err.status = 400;
    throw err;
  }
  data.updatedAt = new Date().toISOString();

  const col = database.collection("projects");
  const result = await col.findOneAndUpdate(
    { _id: new ObjectId(id) },
    { $set: data },
    { returnDocument: "after" }
  );
  if (!result) {
    const err = new Error("Project not found");
    err.status = 404;
    throw err;
  }
  return serialize(result);
}

async function deleteProject(id) {
  const database = await connect();
  if (!database) {
    const err = new Error(lastError || "MongoDB is not connected");
    err.status = 503;
    throw err;
  }
  if (!ObjectId.isValid(id)) {
    const err = new Error("Invalid project ID");
    err.status = 400;
    throw err;
  }
  const result = await database.collection("projects").deleteOne({ _id: new ObjectId(id) });
  if (!result.deletedCount) {
    const err = new Error("Project not found");
    err.status = 404;
    throw err;
  }
  return { deleted: true, id };
}

async function reorderProjects(orderedIds) {
  const database = await connect();
  if (!database) {
    const err = new Error(lastError || "MongoDB is not connected");
    err.status = 503;
    throw err;
  }
  if (!Array.isArray(orderedIds)) {
    const err = new Error("orderedIds must be an array");
    err.status = 400;
    throw err;
  }
  const col = database.collection("projects");
  const ops = orderedIds
    .filter((id) => ObjectId.isValid(id))
    .map((id, idx) => ({
      updateOne: {
        filter: { _id: new ObjectId(id) },
        update: { $set: { order: idx, updatedAt: new Date().toISOString() } },
      },
    }));
  if (ops.length) await col.bulkWrite(ops);
  return listProjects();
}

async function seedDefaults(force = false) {
  const database = await connect();
  if (!database) {
    const err = new Error(lastError || "MongoDB is not connected");
    err.status = 503;
    throw err;
  }
  const col = database.collection("projects");
  const count = await col.countDocuments();
  if (count > 0 && !force) {
    return { seeded: 0, projects: await listProjects() };
  }
  const now = new Date().toISOString();
  const docs = DEFAULT_PROJECTS.map((p) => ({
    ...p,
    createdAt: now,
    updatedAt: now,
  }));
  await col.insertMany(docs);
  return { seeded: docs.length, projects: await listProjects() };
}

function saveUploadedPoster(filename, dataUrl) {
  if (!dataUrl || typeof dataUrl !== "string") {
    const err = new Error("Missing image data");
    err.status = 400;
    throw err;
  }
  const match = dataUrl.match(/^data:(image\/[a-zA-Z0-9+.-]+);base64,(.+)$/);
  if (!match) {
    const err = new Error("Invalid image format (expected base64 data URL)");
    err.status = 400;
    throw err;
  }
  const mime = match[1].toLowerCase();
  const extMap = {
    "image/png": ".png",
    "image/jpeg": ".jpg",
    "image/jpg": ".jpg",
    "image/webp": ".webp",
    "image/gif": ".gif",
    "image/svg+xml": ".svg",
    "image/avif": ".avif",
  };
  const ext = extMap[mime];
  if (!ext) {
    const err = new Error("Unsupported image type: " + mime);
    err.status = 400;
    throw err;
  }
  const buf = Buffer.from(match[2], "base64");
  if (buf.length > 10 * 1024 * 1024) {
    const err = new Error("Image too large (max 10 MB)");
    err.status = 400;
    throw err;
  }

  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
  const base = path
    .basename(String(filename || "poster"), path.extname(String(filename || "")))
    .toLowerCase()
    .replace(/[^a-z0-9-_]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48) || "poster";
  const finalName = `${Date.now()}-${base}${ext}`;
  const outPath = path.join(UPLOAD_DIR, finalName);
  fs.writeFileSync(outPath, buf);
  return {
    ok: true,
    filename: finalName,
    url: `/assets/images/uploads/${finalName}`,
    size: buf.length,
  };
}

// --- Admin Authentication (scrypt + MongoDB admin_users + sessions) ---
const sessions = new Map();
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

function hashPassword(password, salt = crypto.randomBytes(16).toString("hex")) {
  const hash = crypto.scryptSync(String(password), salt, 64).toString("hex");
  return { salt, hash };
}

function verifyPassword(password, salt, expectedHash) {
  const derived = crypto.scryptSync(String(password), salt, 64);
  const expected = Buffer.from(expectedHash, "hex");
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

function createSession(email) {
  const token = crypto.randomBytes(32).toString("hex");
  const expiresAt = Date.now() + SESSION_TTL_MS;
  sessions.set(token, { email, expiresAt });
  return { token, expiresAt };
}

function verifySession(token) {
  if (!token) return null;
  const sess = sessions.get(token);
  if (!sess) return null;
  if (Date.now() > sess.expiresAt) {
    sessions.delete(token);
    return null;
  }
  return sess;
}

function logoutSession(token) {
  if (token) sessions.delete(token);
}

async function loginAdmin(email, password) {
  const database = await connect();
  if (!database) {
    const err = new Error(lastError || "MongoDB is not connected");
    err.status = 503;
    throw err;
  }
  const cleanEmail = String(email || "").toLowerCase().trim();
  const cleanPass = String(password || "");
  if (!cleanEmail || !cleanPass) {
    const err = new Error("Email and password are required");
    err.status = 400;
    throw err;
  }
  const user = await database.collection("admin_users").findOne({ email: cleanEmail });
  if (!user || !verifyPassword(cleanPass, user.salt, user.hash)) {
    const err = new Error("Invalid email or password");
    err.status = 401;
    throw err;
  }
  const session = createSession(user.email);
  return { email: user.email, token: session.token, expiresAt: session.expiresAt };
}

async function changeAdminPassword(email, currentPassword, newPassword) {
  const database = await connect();
  if (!database) {
    const err = new Error(lastError || "MongoDB is not connected");
    err.status = 503;
    throw err;
  }
  const cleanEmail = String(email || "").toLowerCase().trim();
  if (!newPassword || String(newPassword).length < 6) {
    const err = new Error("New password must be at least 6 characters");
    err.status = 400;
    throw err;
  }
  const col = database.collection("admin_users");
  const user = await col.findOne({ email: cleanEmail });
  if (!user || !verifyPassword(String(currentPassword || ""), user.salt, user.hash)) {
    const err = new Error("Current password is incorrect");
    err.status = 401;
    throw err;
  }
  const { salt, hash } = hashPassword(newPassword);
  await col.updateOne(
    { _id: user._id },
    { $set: { salt, hash, updatedAt: new Date().toISOString() } }
  );
  return { ok: true };
}

// --- Team Members CRUD (same database, `team` collection) ---
function serializeMember(doc) {
  if (!doc) return null;
  return {
    id: String(doc._id),
    name: doc.name || "",
    role: doc.role || "",
    photoUrl: doc.photoUrl || "",
    order: typeof doc.order === "number" ? doc.order : 0,
    createdAt: doc.createdAt || null,
    updatedAt: doc.updatedAt || null,
  };
}

async function listTeam() {
  const database = await connect();
  if (!database) {
    const err = new Error("Service unavailable");
    err.status = 503;
    throw err;
  }
  const docs = await database.collection("team").find({}).sort({ order: 1, createdAt: 1 }).toArray();
  return docs.map(serializeMember);
}

async function createTeamMember(input) {
  const database = await connect();
  if (!database) {
    const err = new Error("Service unavailable");
    err.status = 503;
    throw err;
  }
  const name = String(input.name || "").trim();
  if (!name) {
    const err = new Error("Name is required");
    err.status = 400;
    throw err;
  }
  const col = database.collection("team");
  let order = Number(input.order);
  if (input.order === undefined || input.order === null || input.order === "" || !Number.isFinite(order)) {
    const last = await col.find({}).sort({ order: -1 }).limit(1).toArray();
    order = last.length ? (Number(last[0].order) || 0) + 1 : 0;
  }
  const now = new Date().toISOString();
  const doc = {
    name,
    role: String(input.role || "").trim(),
    photoUrl: String(input.photoUrl || "").trim(),
    order,
    createdAt: now,
    updatedAt: now,
  };
  const result = await col.insertOne(doc);
  return serializeMember({ ...doc, _id: result.insertedId });
}

async function updateTeamMember(id, input) {
  const database = await connect();
  if (!database) {
    const err = new Error("Service unavailable");
    err.status = 503;
    throw err;
  }
  if (!ObjectId.isValid(id)) {
    const err = new Error("Invalid member ID");
    err.status = 400;
    throw err;
  }
  const data = { updatedAt: new Date().toISOString() };
  if (input.name !== undefined) {
    const n = String(input.name || "").trim();
    if (!n) throw Object.assign(new Error("Name cannot be empty"), { status: 400 });
    data.name = n;
  }
  if (input.role !== undefined) data.role = String(input.role || "").trim();
  if (input.photoUrl !== undefined) data.photoUrl = String(input.photoUrl || "").trim();
  if (input.order !== undefined && Number.isFinite(Number(input.order))) data.order = Number(input.order);

  const result = await database.collection("team").findOneAndUpdate(
    { _id: new ObjectId(id) },
    { $set: data },
    { returnDocument: "after" }
  );
  if (!result) throw Object.assign(new Error("Team member not found"), { status: 404 });
  return serializeMember(result);
}

async function deleteTeamMember(id) {
  const database = await connect();
  if (!database) {
    const err = new Error("Service unavailable");
    err.status = 503;
    throw err;
  }
  if (!ObjectId.isValid(id)) throw Object.assign(new Error("Invalid member ID"), { status: 400 });
  const result = await database.collection("team").deleteOne({ _id: new ObjectId(id) });
  if (!result.deletedCount) throw Object.assign(new Error("Team member not found"), { status: 404 });
  return { deleted: true, id };
}

async function reorderTeam(orderedIds) {
  const database = await connect();
  if (!database) throw Object.assign(new Error("Service unavailable"), { status: 503 });
  if (!Array.isArray(orderedIds)) throw Object.assign(new Error("orderedIds must be an array"), { status: 400 });
  const ops = orderedIds
    .filter((id) => ObjectId.isValid(id))
    .map((id, idx) => ({
      updateOne: {
        filter: { _id: new ObjectId(id) },
        update: { $set: { order: idx, updatedAt: new Date().toISOString() } },
      },
    }));
  if (ops.length) await database.collection("team").bulkWrite(ops);
  return listTeam();
}

// --- News Articles CRUD (same database, `news` collection) ---
function slugify(str) {
  return String(str || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80) || "article";
}

function serializeNews(doc) {
  if (!doc) return null;
  const slug = doc.slug || slugify(doc.title);
  return {
    id: String(doc._id),
    slug,
    title: doc.title || "",
    category: doc.category || "Article",
    date: doc.date || "",
    readTime: doc.readTime || "",
    summary: doc.summary || "",
    content: doc.content || "",
    imageUrl: doc.imageUrl || "",
    link: doc.link || "",
    order: typeof doc.order === "number" ? doc.order : 0,
    createdAt: doc.createdAt || null,
    updatedAt: doc.updatedAt || null,
  };
}

async function listNews() {
  const database = await connect();
  if (!database) throw Object.assign(new Error("Service unavailable"), { status: 503 });
  const docs = await database.collection("news").find({}).sort({ order: 1, createdAt: -1 }).toArray();
  return docs.map(serializeNews);
}

async function getNewsBySlug(slug) {
  const database = await connect();
  if (!database) throw Object.assign(new Error("Service unavailable"), { status: 503 });
  const clean = slugify(slug);
  let doc = await database.collection("news").findOne({ slug: clean });
  if (!doc) {
    // Fallback for articles created before slug field existed
    const all = await database.collection("news").find({}).toArray();
    doc = all.find((d) => slugify(d.slug || d.title) === clean) || null;
  }
  return serializeNews(doc);
}

async function ensureUniqueSlug(col, desiredSlug, excludeId) {
  let candidate = slugify(desiredSlug);
  let suffix = 2;
  while (true) {
    const query = { slug: candidate };
    if (excludeId && ObjectId.isValid(excludeId)) query._id = { $ne: new ObjectId(excludeId) };
    const existing = await col.findOne(query);
    if (!existing) return candidate;
    candidate = `${slugify(desiredSlug)}-${suffix++}`;
  }
}

async function createNews(input) {
  const database = await connect();
  if (!database) throw Object.assign(new Error("Service unavailable"), { status: 503 });
  const title = String(input.title || "").trim();
  if (!title) throw Object.assign(new Error("Title is required"), { status: 400 });
  const col = database.collection("news");
  let order = Number(input.order);
  if (input.order === undefined || input.order === null || input.order === "" || !Number.isFinite(order)) {
    const last = await col.find({}).sort({ order: -1 }).limit(1).toArray();
    order = last.length ? (Number(last[0].order) || 0) + 1 : 0;
  }
  const slug = await ensureUniqueSlug(col, input.slug || title, null);
  const now = new Date().toISOString();
  const doc = {
    slug,
    title,
    category: String(input.category || "Article").trim(),
    date: String(input.date || "").trim(),
    readTime: String(input.readTime || "").trim(),
    summary: String(input.summary || "").trim(),
    content: String(input.content || "").trim(),
    imageUrl: String(input.imageUrl || "").trim(),
    link: String(input.link || "").trim(),
    order,
    createdAt: now,
    updatedAt: now,
  };
  const result = await col.insertOne(doc);
  return serializeNews({ ...doc, _id: result.insertedId });
}

async function updateNews(id, input) {
  const database = await connect();
  if (!database) throw Object.assign(new Error("Service unavailable"), { status: 503 });
  if (!ObjectId.isValid(id)) throw Object.assign(new Error("Invalid article ID"), { status: 400 });
  const col = database.collection("news");
  const data = { updatedAt: new Date().toISOString() };
  if (input.title !== undefined) {
    const t = String(input.title || "").trim();
    if (!t) throw Object.assign(new Error("Title cannot be empty"), { status: 400 });
    data.title = t;
  }
  if (input.slug !== undefined && String(input.slug || "").trim()) {
    data.slug = await ensureUniqueSlug(col, input.slug, id);
  }
  if (input.category !== undefined) data.category = String(input.category || "Article").trim();
  if (input.date !== undefined) data.date = String(input.date || "").trim();
  if (input.readTime !== undefined) data.readTime = String(input.readTime || "").trim();
  if (input.summary !== undefined) data.summary = String(input.summary || "").trim();
  if (input.content !== undefined) data.content = String(input.content || "").trim();
  if (input.imageUrl !== undefined) data.imageUrl = String(input.imageUrl || "").trim();
  if (input.link !== undefined) data.link = String(input.link || "").trim();
  if (input.order !== undefined && Number.isFinite(Number(input.order))) data.order = Number(input.order);

  const result = await col.findOneAndUpdate(
    { _id: new ObjectId(id) },
    { $set: data },
    { returnDocument: "after" }
  );
  if (!result) throw Object.assign(new Error("Article not found"), { status: 404 });
  return serializeNews(result);
}

async function deleteNews(id) {
  const database = await connect();
  if (!database) throw Object.assign(new Error("Service unavailable"), { status: 503 });
  if (!ObjectId.isValid(id)) throw Object.assign(new Error("Invalid article ID"), { status: 400 });
  const result = await database.collection("news").deleteOne({ _id: new ObjectId(id) });
  if (!result.deletedCount) throw Object.assign(new Error("Article not found"), { status: 404 });
  return { deleted: true, id };
}

async function recordAnalyticsEvent(payload) {
  const database = await connect();
  if (!database) return { ok: false };
  const type = String(payload.type || "pageview").slice(0, 32);
  const allowed = { pageview: 1, consent: 1, cta: 1 };
  if (!allowed[type]) return { ok: false };

  const analyticsOn = !!(payload.consent && payload.consent.analytics);
  const marketingOn = !!(payload.consent && payload.consent.marketing);

  // Enforce consent strictly on the server too:
  if (type === "pageview" && !analyticsOn) return { ok: true, ignored: true };
  if (type === "cta" && !analyticsOn) return { ok: true, ignored: true };

  const doc = {
    type,
    path: analyticsOn ? String(payload.path || "/").slice(0, 180) : "",
    label: type === "cta" && analyticsOn ? String(payload.label || "").slice(0, 100) : "",
    device: analyticsOn && payload.device === "mobile" ? "mobile" : analyticsOn ? "desktop" : "",
    sessionId: analyticsOn ? String(payload.sessionId || "").slice(0, 48) : "",
    referrer: marketingOn ? String(payload.referrer || "").slice(0, 200) : "",
    utmSource: marketingOn ? String(payload.utmSource || "").slice(0, 80) : "",
    utmMedium: marketingOn ? String(payload.utmMedium || "").slice(0, 80) : "",
    utmCampaign: marketingOn ? String(payload.utmCampaign || "").slice(0, 120) : "",
    consent: { necessary: true, analytics: analyticsOn, marketing: marketingOn },
    ts: new Date().toISOString(),
  };
  await database.collection("analytics_events").insertOne(doc);
  return { ok: true };
}

async function getAnalyticsSummary(days = 30) {
  const database = await connect();
  if (!database) throw Object.assign(new Error("Service unavailable"), { status: 503 });
  const cutoff = new Date(Date.now() - days * 86400000).toISOString();
  const events = await database
    .collection("analytics_events")
    .find({ ts: { $gte: cutoff } })
    .sort({ ts: -1 })
    .limit(2000)
    .toArray();

  let totalViews = 0;
  let ctaClicks = 0;
  const sessions = new Set();
  const pageCounts = {};
  const deviceCounts = { desktop: 0, mobile: 0 };
  const refCounts = {};
  const campCounts = {};
  const consentStats = { acceptedAll: 0, analyticsOnly: 0, marketingOnly: 0, rejected: 0 };

  for (const e of events) {
    if (e.type === "pageview") {
      totalViews++;
      if (e.sessionId) sessions.add(e.sessionId);
      const p = e.path || "/";
      pageCounts[p] = (pageCounts[p] || 0) + 1;
      if (e.device === "mobile") deviceCounts.mobile++;
      else deviceCounts.desktop++;
      if (e.referrer) refCounts[e.referrer] = (refCounts[e.referrer] || 0) + 1;
      if (e.utmSource || e.utmCampaign) {
        const key = [e.utmSource || "direct", e.utmCampaign || e.utmMedium || "none"].join(" / ");
        campCounts[key] = (campCounts[key] || 0) + 1;
      }
    } else if (e.type === "cta") {
      ctaClicks++;
    } else if (e.type === "consent") {
      const a = !!(e.consent && e.consent.analytics);
      const m = !!(e.consent && e.consent.marketing);
      if (a && m) consentStats.acceptedAll++;
      else if (a) consentStats.analyticsOnly++;
      else if (m) consentStats.marketingOnly++;
      else consentStats.rejected++;
    }
  }

  const sortTop = (obj, limit = 8) =>
    Object.entries(obj)
      .sort((a, b) => b[1] - a[1])
      .slice(0, limit)
      .map(([name, count]) => ({ name, count }));

  return {
    days,
    totalViews,
    uniqueSessions: sessions.size,
    ctaClicks,
    devices: deviceCounts,
    consentStats,
    topPages: sortTop(pageCounts, 10),
    topReferrers: sortTop(refCounts, 8),
    campaigns: sortTop(campCounts, 8),
    recentEvents: events.slice(0, 20).map((e) => ({
      type: e.type,
      path: e.path || "",
      label: e.label || "",
      device: e.device || "",
      referrer: e.referrer || "",
      utmSource: e.utmSource || "",
      consent: e.consent || null,
      ts: e.ts,
    })),
  };
}

module.exports = {
  getHealth,
  reconnect,
  listProjects,
  createProject,
  updateProject,
  deleteProject,
  reorderProjects,
  seedDefaults,
  saveUploadedPoster,
  loginAdmin,
  verifySession,
  logoutSession,
  changeAdminPassword,
  listTeam,
  createTeamMember,
  updateTeamMember,
  deleteTeamMember,
  reorderTeam,
  listNews,
  getNewsBySlug,
  createNews,
  updateNews,
  deleteNews,
  recordAnalyticsEvent,
  getAnalyticsSummary,
  slugify,
  DEFAULT_PROJECTS,
};
