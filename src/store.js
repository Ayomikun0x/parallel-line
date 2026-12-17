'use strict';
/**
 * Per-caller persistence for The Parallel Line.
 * Privacy by design:
 *  - Callers are keyed by a SHA-256 hash of their phone number (+ optional
 *    HASH_SALT env). Raw numbers are never written to disk.
 *  - One JSON file (DATA_FILE env, default data/callers.json, gitignored).
 *    Swap for SQLite/Postgres later; the interface is deliberately tiny.
 *  - exportData() / deleteData() back the spoken "export my data" and
 *    "delete my data" commands.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

function callerKey(phone) {
  const salt = process.env.HASH_SALT || 'parallel-line';
  return crypto.createHash('sha256').update(`${salt}:${String(phone || 'anonymous')}`).digest('hex').slice(0, 32);
}

class Store {
  /** @param {string|null} file  null = in-memory only (tests, simulator) */
  constructor(file) {
    this.file = file === undefined
      ? (process.env.DATA_FILE || path.join(__dirname, '..', 'data', 'callers.json'))
      : file;
    this.data = {};
    if (this.file) {
      try { this.data = JSON.parse(fs.readFileSync(this.file, 'utf8')); }
      catch { this.data = {}; }
    }
  }

  get(key) { return this.data[key] || null; }

  put(key, record) {
    this.data[key] = record;
    this.flush();
    return record;
  }

  deleteData(key) {
    const existed = key in this.data;
    delete this.data[key];
    this.flush();
    return existed;
  }

  exportData(key) {
    const r = this.data[key];
    return r ? JSON.parse(JSON.stringify(r)) : null;
  }

  flush() {
    if (!this.file) return;
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    const tmp = `${this.file}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(this.data, null, 2));
    fs.renameSync(tmp, this.file); // atomic-ish: never leave a torn file
  }
}

module.exports = { Store, callerKey };
