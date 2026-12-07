// Anonymous CIDs made from the client's address, and resuming one after a reconnect
// (server option anonymousCid, mode 'address').
//
// CID: '?' + 10 lowercase Crockford base32 characters of scramble(IPv4 4 bytes ‖ index u16 LE).
// The scramble is a keyed permutation of 48 bits (Feistel, 4 rounds, halves of 24 bits; the round
// function is the first 3 bytes of HMAC-SHA256(secret, [round] ‖ half)), so the server can read the
// address and the index back from a CID and nobody else can. Clients treat the CID as a plain string.
//
// Resume: a client that asked for CAPS.RESUME gets CID_KEY [0xCA][id 6 bytes][key 22 bytes] after
// CID_RES. When it connects again it logs in (Boho) with the 8-byte ID '?' ‖ id ‖ 0 and that key and
// gets the same CID back. A reservation outlives its connection by graceMs; a server restart loses all.
import { createHmac, randomBytes } from 'node:crypto'
import { performance } from 'node:perf_hooks'
import Boho from 'boho'
import { IOMsg, CAPS } from '../common/constants.js'

const ALPHABET = '0123456789abcdefghjkmnpqrstvwxyz'
const ROUNDS = 4
const INDEXES = 0x10000
const SWEEP_MS = 60 * 1000
const MAX_ADDRESS_COUNTERS = 100000

/** First byte of a resume login ID. No registered login ID may start with it (checkLoginId). */
export const RESUME_ID_MARK = 0x3F // '?'

function roundValue(secret, round, half) {
  return createHmac('sha256', secret).update(Buffer.from([round, half[0], half[1], half[2]])).digest()
}

/** The keyed permutation of 6 bytes. @returns {Buffer} 6 bytes */
export function scramble(secret, bytes6) {
  let left = Buffer.from(bytes6.subarray(0, 3)), right = Buffer.from(bytes6.subarray(3, 6))
  for (let round = 0; round < ROUNDS; round++) {
    const f = roundValue(secret, round, right)
    const next = Buffer.from([left[0] ^ f[0], left[1] ^ f[1], left[2] ^ f[2]])
    left = right
    right = next
  }
  return Buffer.concat([left, right])
}

/** The inverse of scramble(). @returns {Buffer} 6 bytes */
export function unscramble(secret, bytes6) {
  let left = Buffer.from(bytes6.subarray(0, 3)), right = Buffer.from(bytes6.subarray(3, 6))
  for (let round = ROUNDS - 1; round >= 0; round--) {
    const f = roundValue(secret, round, left)
    const previous = Buffer.from([right[0] ^ f[0], right[1] ^ f[1], right[2] ^ f[2]])
    right = left
    left = previous
  }
  return Buffer.concat([left, right])
}

/** 6 bytes (a 48-bit big endian number, two zero bits in front) → '?' + 10 characters. */
export function cidOfBytes(bytes6) {
  let value = 0n
  for (const byte of bytes6) value = value << 8n | BigInt(byte)
  let cid = ''
  for (let i = 0; i < 10; i++) {
    cid = ALPHABET[Number(value & 31n)] + cid
    value >>= 5n
  }
  return '?' + cid
}

/** '?' + 10 characters → 6 bytes, or null when it is not such a CID. */
export function bytesOfCid(cid) {
  if (typeof cid !== 'string' || cid.length !== 11 || cid[0] !== '?') return null
  let value = 0n
  for (let i = 1; i < 11; i++) {
    const digit = ALPHABET.indexOf(cid[i])
    if (digit < 0) return null
    value = value << 5n | BigInt(digit)
  }
  if (value >> 48n) return null
  const bytes = Buffer.alloc(6)
  for (let i = 5; i >= 0; i--) { bytes[i] = Number(value & 255n); value >>= 8n }
  return bytes
}

/** 'a.b.c.d' → 4 bytes, or null when it is not an IPv4 address. */
export function ipv4Bytes(ip) {
  if (typeof ip !== 'string') return null
  const parts = ip.split('.')
  if (parts.length !== 4) return null
  const bytes = Buffer.alloc(4)
  for (let i = 0; i < 4; i++) {
    if (!/^\d{1,3}$/.test(parts[i]) || Number(parts[i]) > 255) return null
    bytes[i] = Number(parts[i])
  }
  return bytes
}

export function addressCid(secret, ip4, index) {
  return cidOfBytes(scramble(secret, Buffer.from([ip4[0], ip4[1], ip4[2], ip4[3], index & 255, index >>> 8 & 255])))
}

/** What an operator may read back from a CID of this server: { ip, index }, or null. */
export function readAddressCid(secret, cid) {
  const bytes = bytesOfCid(cid)
  if (!bytes) return null
  const plain = unscramble(secret, bytes)
  return { ip: `${plain[0]}.${plain[1]}.${plain[2]}.${plain[3]}`, index: plain[4] | plain[5] << 8 }
}

export class AnonymousCid {
  /**
   * @param {object} manager
   * @param {{ mode: string, secret: string|Uint8Array|null, resume: boolean, graceMs: number,
   *   maxReservedPerAddress: number|null }} options  checked by the Server
   */
  constructor(manager, options) {
    this.manager = manager
    this.mode = options.mode
    this.secret = options.secret == null ? null : Buffer.from(options.secret)
    this.resume = this.mode === 'address' && options.resume === true
    this.graceMs = options.graceMs
    this.maxReservedPerAddress = options.maxReservedPerAddress ?? null
    this.nextIndex = new Map()    // ip → the index to try next
    this.reservations = new Map() // cid → { key, ip, id, remote, expiresAt, tags }
    this.waiting = new Map()      // ip → Set of cids without a connection (in grace), oldest first
    this.counters = { issued: 0, resumed: 0, resumeFailed: 0, expired: 0 }
    this.timer = null
    if (this.resume) {
      this.timer = setInterval(() => this.sweep(), SWEEP_MS)
      this.timer.unref?.()
    }
  }

  /** CAPS bits this adds to what the server offers. */
  get caps() {
    return this.resume ? CAPS.RESUME : 0
  }

  /** A CID for this connection from its address, or null (not IPv4, or every index is taken): the caller issues a random one. */
  issue(remote) {
    if (this.mode !== 'address') return null
    const ip4 = ipv4Bytes(remote.ip)
    if (!ip4) return null
    const ip = remote.ip
    let index = this.nextIndex.get(ip) ?? 0
    for (let i = 0; i < INDEXES; i++, index = (index + 1) % INDEXES) {
      const cid = addressCid(this.secret, ip4, index)
      if (this.manager.cid2remote.has(cid) || this.reservations.has(cid)) continue
      if (this.nextIndex.size >= MAX_ADDRESS_COUNTERS && !this.nextIndex.has(ip)) this.nextIndex.clear()
      this.nextIndex.set(ip, (index + 1) % INDEXES)
      this.counters.issued++
      return cid
    }
    return null
  }

  /**
   * After CID_RES: a resume key for an anonymous connection that asked for it and holds an address CID.
   * The key itself is not kept, only what Boho derives from it.
   */
  sendKey(remote) {
    if (!this.resume || !(remote.caps & CAPS.RESUME) || remote.resumed || !remote.isAnonymous) return
    if (this.reservations.has(remote.cid)) return
    const id = bytesOfCid(remote.cid)
    if (!id || !ipv4Bytes(remote.ip)) return
    const key = randomBytes(16).toString('base64url') // 22 characters
    this.reservations.set(remote.cid, {
      key: Boho.deriveKey(key), ip: remote.ip, id, remote, expiresAt: null, tags: new Set()
    })
    remote.send(Buffer.concat([Buffer.from([IOMsg.CID_KEY]), id, Buffer.from(key, 'latin1')]))
  }

  reserved(cid) {
    return this.reservations.has(cid)
  }

  /**
   * A login whose ID starts with '?'. True: the connection now holds its old CID (remote.resumed) and
   * AUTH_RES was sent. False: nothing changed; the caller answers AUTH_FAIL at once.
   */
  tryResume(remote, authReq) {
    if (!this.resume || remote.cid || authReq.length !== Boho.MetaSize.AUTH_REQ || authReq[8] !== 0) return this.failed()
    const cid = cidOfBytes(authReq.subarray(2, 8))
    const reservation = this.reservations.get(cid)
    if (!reservation || reservation.ip !== remote.ip) return this.failed()
    if (reservation.expiresAt !== null && reservation.expiresAt <= performance.now()) return this.failed()
    remote.boho.copy_key(reservation.key)
    const authRes = remote.boho.verify_auth_req(authReq)
    if (!authRes) {
      remote.boho.clearAuth()
      return this.failed()
    }
    remote._challengeUsed = true

    const old = reservation.remote
    reservation.remote = remote
    reservation.expiresAt = null
    this.waiting.get(reservation.ip)?.delete(cid)
    remote.resumed = true
    remote.cid = cid
    this.manager.cid2remote.set(cid, remote)
    // The connection this one takes over is still open (its close was not noticed yet): it goes, as
    // an older duplicate login does. It no longer owns the CID, so its close tells nobody.
    if (old && old !== remote) this.manager.replaceRemote(old)
    this.counters.resumed++
    remote.setQuota(remote.quotaName, true)
    remote.send(authRes)
    return true
  }

  failed() {
    this.counters.resumeFailed++
    return false
  }

  /**
   * The connection that owned a reserved CID closed: the reservation waits graceMs for it to come
   * back. retainedTags: the CID tags it had retained; their channels keep their subscribers
   * meanwhile and go when the reservation ends.
   * @returns {boolean} true when the CID stays reserved
   */
  release(remote, retainedTags) {
    const reservation = this.reservations.get(remote.cid)
    if (!reservation) return false
    for (const tag of retainedTags) reservation.tags.add(tag)
    if (reservation.remote !== remote) return true // taken over by a newer connection
    if (!(this.graceMs > 0)) {
      this.drop(remote.cid)
      return false
    }
    reservation.remote = null
    reservation.expiresAt = performance.now() + this.graceMs
    let waiting = this.waiting.get(reservation.ip)
    if (!waiting) this.waiting.set(reservation.ip, waiting = new Set())
    waiting.add(remote.cid)
    if (this.maxReservedPerAddress !== null) {
      for (const cid of waiting) {
        if (waiting.size <= this.maxReservedPerAddress) break
        this.drop(cid)
      }
    }
    return this.reservations.has(remote.cid)
  }

  /** Ends a reservation and removes the CID channels kept for it. */
  drop(cid) {
    const reservation = this.reservations.get(cid)
    if (!reservation) return
    this.reservations.delete(cid)
    const waiting = this.waiting.get(reservation.ip)
    if (waiting?.delete(cid) && waiting.size === 0) this.waiting.delete(reservation.ip)
    reservation.key.fill(0)
    if (this.manager.cid2remote.has(cid)) return // still connected: its channels are in use
    for (const tag of reservation.tags) this.manager.channel_map.delete(this.manager.CID_PREFIX + cid + '@' + tag)
  }

  sweep(now = performance.now()) {
    for (const [cid, reservation] of this.reservations) {
      if (reservation.expiresAt !== null && reservation.expiresAt <= now) {
        this.counters.expired++
        this.drop(cid)
      }
    }
  }

  close() {
    if (this.timer) clearInterval(this.timer)
    this.timer = null
    this.reservations.clear()
    this.waiting.clear()
    this.nextIndex.clear()
  }
}
