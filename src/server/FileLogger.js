import fs from 'fs'
import { randomBytes } from 'node:crypto'

const MIB = 1024 * 1024
const DAY_MS = 24 * 60 * 60 * 1000
const EXPIRE_CHECK_MS = 60 * 60 * 1000
const RETRY_MS = 60 * 1000 // after a write error, lines are dropped this long before trying again

/**
 * Appends lines to a file, with size-based rotation. A write error never throws: it is reported
 * once, lines are dropped for a minute, then writing is tried again (a full disk may recover).
 *
 * Rotation: when the file reaches maxBytes it becomes `path.1` (`.1` → `.2` …, at most keep old
 * files) and a new file is started. maxBytes 0 turns rotation off. Another process may rotate the
 * same path (or logrotate may move it): the logger then reopens the path instead of rotating again.
 * With logrotate, `copytruncate` also works (writes append at the current end).
 *
 * maxDays: no line is kept longer than this. The file is also rotated every maxDays / (keep + 1) days, and
 * an old file is deleted before its first line gets too old. Checked once an hour while the logger is used
 * (expire()); 0 keeps files until keep pushes them out.
 */
export class FileLogger {
  /**
   * @param {string} path
   * @param {{ maxBytes?: number, keep?: number, maxDays?: number, mode?: number }} [options] defaults: 10 MiB,
   *   5 old files, no age limit; mode: permissions of a new file (default by umask)
   */
  constructor(path, { maxBytes = 10 * MIB, keep = 5, maxDays = 0, mode = 0o666 } = {}) {
    this.path = path
    this.maxBytes = Number.isFinite(maxBytes) && maxBytes > 0 ? maxBytes : 0
    this.keep = Number.isInteger(keep) && keep > 0 ? keep : 1
    this.maxAgeMs = Number.isFinite(maxDays) && maxDays > 0 ? maxDays * DAY_MS : 0
    this.mode = mode
    this.startedAt = 0  // when the current file was made
    this.expireAt = 0   // when to look at the files' age again
    this.file = -1      // file descriptor; -1 while closed
    this.ino = 0
    this.size = 0       // bytes in the file, as far as this logger knows
    this.retryAt = 0    // after a write error: when to try again
    this.dropped = 0    // lines dropped since the last error
    this.#open()
  }

  #open() {
    try {
      this.file = fs.openSync(this.path, 'a', this.mode)
      const stat = fs.fstatSync(this.file)
      this.ino = stat.ino
      this.size = stat.size
      this.startedAt = stat.birthtimeMs > 0 ? stat.birthtimeMs : Date.now() // 0: the file system does not tell
      return true
    } catch (error) {
      this.file = -1
      this.#failed(error)
      return false
    }
  }

  #failed(error) {
    if (!this.retryAt) console.error(`FileLogger ${this.path}: ${error?.code ?? error?.message ?? error}; lines are dropped for ${RETRY_MS / 1000}s`)
    this.retryAt = Date.now() + RETRY_MS
  }

  #closeFile() {
    if (this.file < 0) return
    try { fs.closeSync(this.file) } catch { }
    this.file = -1
  }

  // Before a write that would pass maxBytes: rotate, or follow a rotation done elsewhere.
  #rotateIfNeeded(adding) {
    if (!this.maxBytes || this.size + adding <= this.maxBytes) return
    let stat = null
    try { stat = fs.statSync(this.path) } catch { }
    if (!stat || stat.ino !== this.ino) { // moved or rotated by another writer: start on the new file
      this.#closeFile()
      this.#open()
      if (this.size + adding <= this.maxBytes) return
    } else if (stat.size + adding <= this.maxBytes) { // truncated elsewhere (copytruncate)
      this.size = stat.size
      return
    }
    this.#rotate()
  }

  #rotate() {
    this.#closeFile()
    try {
      for (let i = this.keep - 1; i >= 1; i--) {
        if (fs.existsSync(`${this.path}.${i}`)) fs.renameSync(`${this.path}.${i}`, `${this.path}.${i + 1}`)
      }
      fs.renameSync(this.path, `${this.path}.1`)
    } catch (error) {
      console.error(`FileLogger ${this.path}: rotation failed: ${error?.code ?? error?.message ?? error}`)
    }
    this.#open()
  }

  /** maxDays: rotates a current file that is old enough and deletes old files that are too old. */
  expire(now = Date.now()) {
    if (!this.maxAgeMs || now < this.expireAt) return
    this.expireAt = now + EXPIRE_CHECK_MS
    const period = this.maxAgeMs / (this.keep + 1)
    if (this.file >= 0 && this.size > 0 && now - this.startedAt >= period) this.#rotate()
    // An old file's first line is up to one period older than its last write.
    for (let i = 1; i <= this.keep; i++) {
      const old = `${this.path}.${i}`
      try {
        if (now - fs.statSync(old).mtimeMs >= this.maxAgeMs - period - EXPIRE_CHECK_MS) fs.unlinkSync(old)
      } catch (error) {
        if (error?.code !== 'ENOENT') console.error(`FileLogger ${old}: ${error?.code ?? error?.message ?? error}`)
      }
    }
  }

  /** Appends one line (a newline is added). Returns false when the line was dropped. */
  writeLine(line) {
    const text = String(line).replace(/[\r\n]+/g, ' ') + '\n'
    if (this.retryAt) {
      if (Date.now() < this.retryAt) { this.dropped++; return false }
      this.retryAt = 0
      if (this.file < 0 && !this.#open()) { this.dropped++; return false }
    }
    if (this.file < 0) { this.dropped++; return false }
    const bytes = Buffer.byteLength(text)
    try {
      this.expire()
      this.#rotateIfNeeded(bytes)
      if (this.file < 0) { this.dropped++; return false }
      if (this.dropped) {
        const note = `${new Date().toISOString()} [FileLogger] ${this.dropped} lines dropped after a write error\n`
        this.dropped = 0
        this.size += fs.writeSync(this.file, note)
      }
      this.size += fs.writeSync(this.file, text)
      return true
    } catch (error) {
      this.dropped++
      this.#failed(error)
      return false
    }
  }

  /** Appends a text line, prefixed with the time (ISO 8601, UTC). */
  log(msg) {
    return this.writeLine(`${new Date().toISOString()} ${msg}`)
  }

  /** Opens the path again, e.g. after logrotate moved the file without copytruncate. */
  reopen() {
    this.#closeFile()
    this.retryAt = 0
    this.#open()
  }

  close() {
    this.#closeFile()
  }
}

/**
 * One JSON object per line ({"at": ISO time, ...record}), for jq and fail2ban. log(text) writes
 * {"at", "event": "note", "text"} so text callers keep working.
 */
export class JsonLinesLogger extends FileLogger {
  write(record) {
    let line
    try {
      line = JSON.stringify({ at: new Date().toISOString(), ...record })
    } catch (error) {
      line = JSON.stringify({ at: new Date().toISOString(), event: 'unserializable', error: String(error?.message ?? error) })
    }
    return this.writeLine(line)
  }

  log(msg) {
    return this.write({ event: 'note', text: String(msg) })
  }
}

/**
 * The connection log (serverOption.fileLogger.connection), JSON Lines. Every record has run (changes
 * when the server starts again, as ssid then starts at 1), ssid, ip, transport and cid.
 *   ready   the connection got its CID, or another one by logging in: login ('anonymous', 'resumed' or
 *           the role), cidReq (bytes of CID_REQ: 1 an old client, 5 with a receive size, 9 with
 *           capabilities), rxLimit and site (a browser's Origin host) when there are
 *   silent  silentMs after its CID it has not signaled, subscribed or called: a client that could not
 *           take the CID, or one that only waits for direct messages
 *   close   seconds it lasted, rx and tx (messages, heartbeats included), subs, used, reason
 * A connection that never got a CID has only 'close', with cid ''. Never a key, a tag or a payload.
 */
export class ConnectionLog extends JsonLinesLogger {
  constructor(path, options = {}) {
    super(path, { mode: 0o600, ...options })
    this.run = randomBytes(4).toString('hex')
    this.silentMs = options.silentMs ?? 60 * 1000
    this.waiting = new Map() // remote -> when to look; the same delay for all, so in time order
    this.timer = setInterval(() => this.sweep(), Math.min(10 * 1000, Math.max(20, this.silentMs / 4)))
    this.timer.unref?.()
  }

  #of(remote) {
    return { run: this.run, ssid: remote.ssid, ip: remote.ip, transport: remote.socketType === 'websocket' ? 'websocket' : 'tcp', cid: remote.cid }
  }

  ready(remote, cidReq) {
    if (remote._loggedCid === remote.cid) return // asked again
    remote._loggedCid = remote.cid
    this.write({
      event: 'ready', ...this.#of(remote), login: remote.resumed ? 'resumed' : remote.isMember ? remote.role : 'anonymous', cidReq,
      ...(remote.peerRxLimit !== null && { rxLimit: remote.peerRxLimit }), ...(remote.site && { site: remote.site })
    })
    this.waiting.delete(remote) // a new CID on the same connection: to the end of the line
    if (!remote.used && this.timer) this.waiting.set(remote, Date.now() + this.silentMs)
  }

  sweep(now = Date.now()) {
    this.expire(now)
    for (const [remote, at] of this.waiting) {
      if (at > now) break
      this.waiting.delete(remote)
      if (!remote.used && !remote._closing) this.write({ event: 'silent', ...this.#of(remote) })
    }
  }

  closed(remote, reason) {
    this.waiting.delete(remote)
    this.write({
      event: 'close', ...this.#of(remote), seconds: Math.round((Date.now() - remote.socket.openTime) / 1000),
      rx: remote.socket.rxCounter, tx: remote.socket.txCounter, subs: remote.channels.size, used: remote.used,
      reason: String(reason).replace(/[^\x20-\x7e]/g, '?').slice(0, 80)
    })
  }

  /** Ends the silent checks. Lines of connections that close later are still written. */
  stop() {
    clearInterval(this.timer)
    this.timer = null
    this.waiting.clear()
  }
}
