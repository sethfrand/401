const { existsSync } = require("fs");
const { join } = require("path");

const { readJsonFile, writeJsonFileAtomic } = require("./fs");

const DATA_DIR = join(__dirname, "..", "data");
const RUNTIME_ACTIVITY_PATH = join(DATA_DIR, "runtime-activity.json");

function nowMs() {
  return Date.now();
}

function mkId(prefix) {
  const rnd = Math.random().toString(16).slice(2, 10);
  return `${prefix}_${Date.now().toString(16)}_${rnd}`;
}

class ActivityStore {
  constructor({ maxEvents = 200 } = {}) {
    this._loaded = false;
    this._events = [];
    this._maxEvents = Math.max(50, Math.min(1000, Number(maxEvents) || 200));
  }

  async _loadOnce() {
    if (this._loaded) return;
    if (existsSync(RUNTIME_ACTIVITY_PATH)) {
      const doc = await readJsonFile(RUNTIME_ACTIVITY_PATH);
      this._events = Array.isArray(doc?.events) ? doc.events : [];
    } else {
      this._events = [];
    }
    this._loaded = true;
  }

  async list() {
    await this._loadOnce();
    return this._events.slice().sort((a, b) => b.at - a.at);
  }

  async append({ level = "info", text, at } = {}) {
    await this._loadOnce();
    const evt = {
      id: mkId("evt"),
      at: typeof at === "number" ? at : nowMs(),
      level: String(level || "info"),
      text: String(text || ""),
    };
    this._events.unshift(evt);
    if (this._events.length > this._maxEvents) this._events.length = this._maxEvents;
    // Atomic write avoids corrupting runtime JSON if the process is interrupted.
    await writeJsonFileAtomic(
      RUNTIME_ACTIVITY_PATH,
      { version: 1, updatedAt: new Date().toISOString(), events: this._events },
      { mode: 0o600 },
    );
    return evt;
  }
}

module.exports = { ActivityStore, paths: { RUNTIME_ACTIVITY_PATH } };
