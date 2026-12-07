// Defaults, read when a Server is created; a Server never modifies them. Change one before
// creating servers to change the default for all of them, or pass the setting to new Server().

export const serverOption = {

  // --- Per Server: each of these can be given to new Server({ ... }) ---

  heartbeatInterval: 50000, // ms between liveness checks
  heartbeatGrace: 5000,     // extra ms a peer has to answer before it is closed
  // Max bytes for a single WebSocket message and CongSocket frame. Bounds pre-auth memory use per
  // connection (ws defaults to 100 MiB). A connection whose quota has a smaller maxMessageBytes is
  // held to that before a message is buffered; see Remote.rxFrameLimit().
  maxPayload: 32 * 1024 * 1024,
  // When to use X-Forwarded-For / X-Forwarded-Proto of a WebSocket request:
  // 'private' only if the connecting peer is a loopback/private address, e.g. a reverse proxy on
  // the same host or network; true always; false never; a number N trusts N proxy hops. The entry
  // appended by the last trusted proxy is used; earlier entries can be forged by the client.
  trustProxy: 'private',
  // A peer whose unsent data exceeds this many bytes (it stopped reading) is closed instead of
  // letting its send queue grow without limit.
  maxBufferedBytes: 64 * 1024 * 1024,
  // Only authenticated connections may send signals or subscribe; an anonymous one that tries
  // gets AUTH_CLEAR and is closed.
  membersOnly: false,
  // Who is on a channel: a subscriber of '<channel>$who' (also '#x$who' on the home channel) is told the
  // CIDs subscribed to <channel>: '=a,b' the list (continued with '&c,d'), then '+cid' and '-cid' as they
  // come and go; '*<n>' only the number while there are more than maxList. Only the server writes these
  // tags. Nothing is stored; a channel nobody watches costs one map lookup per (un)subscription.
  // Off by default (2026-12-07): every join and leave goes to every watcher, so a room whose members all
  // watch costs the square of its size, and the sender's quota does not count these messages. Off: an
  // ordinary retained channel tag.
  presence: {
    enabled: false,
    maxList: 500,
  },
  // A subscriber that reads slowly. coalesceBytes (on by default since 10.16.0; null: off): while a connection has more unsent bytes
  // than this, retained signals (tags with '$', such as a device's $state) are not written to it but
  // held, one per tag, the newest replacing the one before; they go out in the order first held once
  // its unsent bytes fall under half. It then gets the last value of each tag instead of every value in
  // between. Other signals are not held, so a held value may arrive after a later plain signal.
  // With null nothing is held: every value is queued and a connection over maxBufferedBytes is closed.
  // Keep it well under maxBufferedBytes (and a quota profile's), or the connection is closed first.
  slowPeer: {
    coalesceBytes: 256 * 1024,
  },
  // Protocol features a client may ask for in CID_REQ (see CAPS in constants.js). Features, not limits:
  // on by default. signalResult: SIGNAL_REQ is answered with SIGNAL_RES. sender: direct messages carry
  // their sender (SIGNAL_FROM). rxSkipNotice: a message skipped for the client's receive limit is told.
  capabilities: {
    signalResult: true,
    sender: true,
    rxSkipNotice: true,
  },
  // Anonymous CIDs. mode 'random' (default): '?' + 4 random characters, new on every connection.
  // mode 'address': '?' + 10 characters made from the client's IPv4 address and a per-address index with
  // secret (required: a string or bytes of 16 bytes or more; changing it changes every anonymous CID).
  // An old client (a one-byte CID_REQ: IOSignal Arduino before 9) gets a random CID in either mode: some of
  // them cannot take 11 characters.
  // resume (address mode only): a client that asks for it gets a key and takes its CID back when it
  // connects again from the same address within graceMs; subscribers of the CID's tags stay meanwhile.
  // maxReservedPerAddress: CIDs kept for disconnected clients of one address (null: no limit).
  anonymousCid: {
    mode: 'random',
    secret: null,
    resume: false,
    graceMs: 60 * 60 * 1000,
    maxReservedPerAddress: null,
  },
  // Connections per public address, checked when a socket is accepted (see AddressLimiter):
  // newPerAddressPerMin new connections, failedPerAddressPerMin connections that ended without a
  // CID (refused logins, Boho 2.x and broken clients) in windowMs, and maxPerAddress open at once.
  // Over a rate limit the address's new connections are closed at once until the window ends; open
  // ones are never touched. 0 turns a limit off. Loopback, private and exempt addresses are not
  // counted. A Server's connectionLimits option is merged over this (false: all off).
  // msgPerAddressPerSec, bytesPerAddressPerSec: what all the anonymous connections of one address may
  // send together (token bucket, 1 s burst); over: dropped and told once (quota_exceeded).
  // All off by default (2026-11-29): an operator turns on what the deployment needs.
  connectionLimits: {
    newPerAddressPerMin: 0,
    failedPerAddressPerMin: 0,
    maxPerAddress: 0,
    msgPerAddressPerSec: 0,
    bytesPerAddressPerSec: 0,
    msgBurstPerAddress: 0, // messages the address's bucket holds (0: one second of msgPerAddressPerSec)
    // Anonymous connections one address may use at a time. One counts from its first signal or
    // subscription until it logs in or closes; a further one is told (quota_exceeded) and closed
    // after auth.failCloseMs unless it logs in. Logins are never counted.
    maxAnonymousPerAddress: 0,
    // An address whose anonymous connections went over msg/bytesPerAddressPerSec in
    // anonymousPenaltyCount different seconds of windowMs gets no new anonymous connection for
    // anonymousPenaltyMs. Its open connections and its logins are not touched.
    anonymousPenaltyCount: 0,
    anonymousPenaltyMs: 10 * 60 * 1000,
    windowMs: 60000,
    exempt: []
  },
  // Observability. logMessages: log each received message (type and tag, never the payload).
  // logStats: print a one-line summary every N ms (0 = off).
  logMessages: false,
  logStats: 0,

  // Nested groups: a Server merges its own options over these.
  // Packet layouts remain unchanged.
  security: {
    maxClockSkewMs: 60000,
    authChallengeMaxAgeMs: 60000,
    maxReplayEntries: 65536,
    // true: a logged-in connection without TLS must send its signals, subscriptions and calls
    // encrypted (as clients do in ENC_MODE.AUTO); a plain one closes it (PLAINTEXT_AFTER_LOGIN).
    // Off by default: a client with encMode NO would be closed.
    requireEncryption: false
  },
  // Quota profiles: none by default, so every connection is unlimited (2026-11-29). An operator who
  // wants limits names its own profiles in the Server's quotas option and picks one with
  // anonymousQuota (connections that have not authenticated) and BohoAuth resolveQuota or a key
  // entry's quota (logins). null is unlimited; a running server's profiles can be adjusted
  // (server.quotas.<name>.fanout = 50).
  //   maxMessageBytes: largest message the connection may send (larger: OVER_SIZE, dropped)
  //   fanout:          most subscribers one channel publish is delivered to
  //   msgPerSec, bytesPerSec: sustained receive rate (token bucket, 1 s burst); over: dropped
  //   msgBurst:        messages the bucket holds instead of one second of msgPerSec (a start-up or a
  //                    page sends several at once)
  //   bytesBurst:      bytes the bucket holds instead of one second of bytesPerSec (low on average,
  //                    much at once: a page's first messages, a large retained value)
  //   maxConnections:  connections of one account (uid) at a time; over: the login fails
  //   maxSubscriptions: tags one connection may be subscribed to at a time; over: the tag is left out
  //   deliveriesPerSec: subscribers the connection's publishes reach per second in all (token bucket,
  //                    1 s burst; msgPerSec × fanout without it); over: a publish reaches fewer, like fanout
  //   maxBufferedBytes: unsent bytes after which the connection is closed (default: the Server's maxBufferedBytes)
  //   retainSize, retainTags, retainBytes: a retained value must be smaller than retainSize; the tags and
  //                    bytes one connection may retain under its CID, and again as channel values
  //                    (default: retain.limitSize, limitCounter/tagsPerOwner, bytesPerConnection/bytesPerOwner)
  //   retainAccountBytes: retained bytes of all connections of one account (uid) together
  quotas: {},
  anonymousQuota: null, // profile of a connection that has not authenticated (null: unlimited)

  // Delivery policy of an owned device (its login has a uid) that has none stored: null lets everyone
  // reach it ('open'). An operator may give a mode ('home', 'allowlist', 'denylist') or a whole
  // policy, see deliveryPolicy.js. Devices without an owner are never filtered.
  deliveryPolicy: null,

  retain: {
    enabled: true,
    // Budgets, null (unlimited) by default (2026-11-29); an operator sets what memory allows.
    limitSize: null,        // a retained message must be smaller than this many bytes
    limitCounter: null,     // channel retain tags per server, and CID retain tags per connection
    // A channel retain belongs to its last writer: an authenticated account (CID, shared by its
    // connections) or a live anonymous connection. Each owner holds at most tagsPerOwner tags and
    // bytesPerOwner bytes. An account's values stay until restart; a closed anonymous connection's
    // move to its network's grace pool (same budget) and are removed after anonymousGraceMs.
    tagsPerOwner: null,
    bytesPerOwner: null,
    anonymousGraceMs: 60 * 60 * 1000,
    // CID retains of one connection (removed with it), and all retained messages of the server.
    // A value over the writer's own budget is not stored, and removes the writer's value it would
    // have replaced. A value refused by a shared budget (below, bytesTotal, limitCounter) leaves the
    // stored one.
    bytesPerConnection: null,
    bytesTotal: null,
    // All anonymous connections of one public address together (CID and channel values, and what
    // they left in the grace pool); loopback, private and exempt addresses are not counted.
    bytesPerAddress: null,
    channelTagsPerAddress: null,
    // The share of bytesTotal and limitCounter that anonymous writers may hold: the rest stays
    // free for logins whatever anonymous connections do.
    bytesAnonymous: null,
    channelTagsAnonymous: null
  },

  // --- Process-wide: read directly where used, not per Server ---

  // File logs, off by default. Each file is rotated at maxBytes into path.1 … path.<keep>
  // (maxBytes 0: never). A write error is reported once and never stops the server.
  // maxDays: no line is kept longer than this many days (0, the default: no age limit).
  // connection: JSON Lines, who connected (address and CID), when and why it ended, see ConnectionLog;
  // readable by the server's user only. attack: text lines with an ISO time. auth: JSON Lines (one object per line), see
  // BohoAuth; level 'normal' writes logins, failed logins of known IDs, address blocks and the
  // failure summaries; 'all' also every failed attempt (unknown IDs, blocked addresses, bad packets).
  // A BohoAuth's fileLog option overrides auth for that instance.
  fileLogger: {
    connection: {
      use: false,
      path: 'connection.log',
      maxBytes: 10 * 1024 * 1024,
      keep: 5,
      maxDays: 0
    },
    auth: {
      use: false,
      path: 'auth.log',
      level: 'normal',
      maxBytes: 10 * 1024 * 1024,
      keep: 5,
      maxDays: 0
    },
    attack: {
      use: false,
      path: 'attack.log',
      maxBytes: 10 * 1024 * 1024,
      keep: 5,
      maxDays: 0
    }
  },

  auth: {
    failDelay: 600, // ms before AUTH_FAIL is sent
    // A refused connection has no CID: it is closed this long after AUTH_FAIL unless it logs in or
    // goes on anonymously (CID_REQ) meanwhile, so the client reconnects and tries again on its own
    // schedule instead of staying online unseen. 0 keeps it open.
    failCloseMs: 30000,
    // Wrong logins: a connection is closed after maxFailuresPerConnection; a public address with
    // maxFailuresPerAddress in failureWindowMs gets its next logins closed unchecked until the window
    // has passed (closed, not AUTH_FAIL, so a device with the right key there connects again).
    // Loopback and private addresses are not counted (a proxy, a LAN, tests).
    maxFailuresPerConnection: 5,
    maxFailuresPerAddress: 30,
    failureWindowMs: 60000,
    // Failed logins are counted by kind, address and login ID, and reported as one summary per
    // window (console line, or BohoAuth's onAuthSummary option). Nothing is written while no login
    // fails. 0 turns the summary off.
    summaryMs: 10 * 60 * 1000,
    // Default for BohoAuth, when the same authenticated CID is already online:
    // 'keepNew' replaces the old connection, 'keepOld' rejects the new login.
    // Override per BohoAuth with its duplicateLogin option, and per Server with options.duplicateLogin
    // (which wins, and applies only to that Server's connections).
    duplicateLogin: 'keepNew'
  },

  // Development aids.
  debug: {
    slow: false,    // delay handling of every received message by `delay` ms
    delay: 500,
    showAuthInfo: false // log auth results and state traces (never keys)
  }
}
