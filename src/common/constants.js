
/**
 * @typedef {object} STATE
 * @property {number} CONNECTING
 * @property {number} OPEN
 * @property {number} SERVER_READY
 * @property {number} AUTH_REQ
 * @property {number} AUTH_RES
 * @property {number} AUTH_FAIL
 * @property {number} AUTH_CLEAR
 * @property {number} CID_REQ
 * @property {number} CID_RES
 * @property {number} READY
 * @property {number} CLOSING
 * @property {number} CLOSED
 * @property {number} STOP
 * @property {number} REDIRECTING
 */
// Client STATE: name and number
export const STATE = {
  CONNECTING:    0,
  OPEN:          1,
  SERVER_READY: 10,
  AUTH_REQ:     11,
  AUTH_RES:     12,
  AUTH_FAIL:    13,
  AUTH_CLEAR:   14,

  CID_REQ:      17,
  CID_RES:      18,
  READY:        19,
  CLOSING:       2,
  CLOSED:        3,
  STOP:          4,
  REDIRECTING:   5
}
for (let c in STATE) { STATE[STATE[c]] = c }


/**
 * @typedef {object} ENC_MODE
 * @property {number} NO
 * @property {number} YES
 * @property {number} AUTO
 */
export let ENC_MODE = {
  NO: 0,
  YES: 1,
  AUTO: 2
}

for (let c in ENC_MODE) { ENC_MODE[ENC_MODE[c]] = c }


/**
 * @typedef {object} SIZE_LIMIT
 * @property {number} TAG_LEN1
 * @property {number} TAG_LEN2
 * @property {number} CONNECTION_CHECKER_PERIOD
 * @property {number} CLIENT_PING_PERIOD
 * @property {number} PONG_TIMEOUT
 * @property {number} ACTIVE_PING_PERIOD
 * @property {number} PONG_BUSY_TIMEOUT
 * @property {number} SEND_STALL_TIMEOUT
 * @property {number} RECONNECT_JITTER
 * @property {number} RECONNECT_BASE
 * @property {number} RECONNECT_MAX
 * @property {number} SERVER_HELLO_TIMEOUT
 * @property {number} PROMISE_TIMEOUT
 * @property {number} DID
 * @property {number} CID
 */
export const SIZE_LIMIT = {
  TAG_LEN1: 255,
  TAG_LEN2: 65535,
  CONNECTION_CHECKER_PERIOD: 3000,
  CLIENT_PING_PERIOD: 40000,
  // After a client PING (sent when nothing was received for CLIENT_PING_PERIOD): with no message
  // from the server in this time the connection is taken as dead and closed, so the client
  // reconnects. A lost Wi-Fi or mobile link may leave a socket open for many minutes otherwise.
  PONG_TIMEOUT: 15000,
  // With pongCheck (the browser client): only a PONG answers a PING, since other messages show that
  // the server reaches the client, not that what the client sends reaches the server. A client that
  // sent something pings ACTIVE_PING_PERIOD after the last PONG even while messages keep coming in.
  // While messages keep coming in, the PONG may wait behind them (a camera stream to a slow phone),
  // so the client waits up to PONG_BUSY_TIMEOUT before it closes; with nothing coming in, PONG_TIMEOUT.
  ACTIVE_PING_PERIOD: 20000,
  PONG_BUSY_TIMEOUT: 60000,
  // With pongCheck: data waiting to go out and not one byte leaving for this long closes the connection.
  SEND_STALL_TIMEOUT: 10000,
  // Reconnecting (autoReconnect): the first attempt after a connection closes waits a random time
  // up to RECONNECT_JITTER, so the clients of a restarted server do not all return at once; each
  // further attempt without reaching ready waits RECONNECT_BASE, doubled each time up to
  // RECONNECT_MAX (each +-20%). Reaching ready starts over.
  RECONNECT_JITTER: 1000,
  RECONNECT_BASE: 3000,
  RECONNECT_MAX: 30000,
  // From starting a connection to the server's hello (SERVER_TIME_NONCE). A connection that hangs
  // longer is closed, so the client reconnects to its own URL (after a redirect: the original one).
  SERVER_HELLO_TIMEOUT: 15000,
  PROMISE_TIMEOUT: 5000,
  DID: 8,
  CID: 12
}

/**
 * @typedef {object} PAYLOAD_TYPE
 * @property {number} EMPTY
 * @property {number} TEXT
 * @property {number} BINARY
 * @property {number} OBJECT
 * @property {number} MJSON
 * @property {number} MBA
 */
export let PAYLOAD_TYPE = {
  EMPTY: 0,
  TEXT: 1,
  BINARY: 2,
  OBJECT: 3, // one stringifiable object. it's string.
  MJSON: 4, // multiple stringifiable obejct. it's top-level array JSON string.
  MBA: 5  // "meta_buffer_arguments" arbitary types.  it's meta-buffer-pack.
}
for (let c in PAYLOAD_TYPE) { PAYLOAD_TYPE[PAYLOAD_TYPE[c]] = c }


/**
 * Order of the u32 values in a QUOTA message (after the type byte). Only ever append: a client reads
 * the fields it knows and an older client the first one.
 */
export const QUOTA_FIELDS = Object.freeze(['maxMessageBytes', 'msgPerSec', 'msgBurst', 'bytesPerSec', 'retainSize', 'retainTags', 'retainBytes', 'bytesBurst'])

/**
 * @typedef {object} IOMsg
 * @property {number} SERVER_READY
 * @property {number} CID_REQ
 * @property {number} CID_RES
 * @property {number} QUOTA
 * @property {number} AUTH_CLEAR
 * @property {number} SERVER_REDIRECT
 * @property {number} LOOP
 * @property {number} ECHO
 * @property {number} PING
 * @property {number} PONG
 * @property {number} CLOSE
 * @property {number} SIGNAL
 * @property {number} SIGNAL_REQ
 * @property {number} SIGNAL_E2E
 * @property {number} SUBSCRIBE
 * @property {number} SUBSCRIBE_REQ
 * @property {number} UNSUBSCRIBE
 * @property {number} SERVER_SIGNAL
 * @property {number} SERVER_CAPS
 * @property {number} RX_SKIPPED
 * @property {number} SIGNAL_FROM
 * @property {number} SIGNAL_RES
 * @property {number} IAM
 * @property {number} IAM_RES
 * @property {number} SET
 * @property {number} RESPONSE_CODE
 * @property {number} RESPONSE_MBP
 * @property {number} CALL
 * @property {number} RESPONSE
 * @property {number} FLOW_MODE
 * @property {number} WAIT
 * @property {number} RESUME
 * @property {number} TIME_OUT
 * @property {number} OVER_SIZE
 * @property {number} OVER_FLOW
 */
// IO message's one-byte headers.
export let IOMsg = {

  /* 
  * 0~127dec.  reserved. for text stream.
  * 0~31: control code
  * 32~126: ascii charactor
  * 127: DEL
  */

  // ADMIN_REQ: 0xA0,

  // DO NOT USE: 0xB0~ 0xBF
  // Boho module using this numbers.

  // reserved ~0xBF

  // C. IO status contorl.
  SERVER_READY: 0xC0,
  CID_REQ: 0xC1,
  CID_RES: 0xC2,
  // 0xC3: QUOTA_LEVEL before 9.0. Not reused: older clients would read QUOTA as a quota level.
  AUTH_CLEAR: 0xC4,
  SERVER_REDIRECT: 0xC5,
  QUOTA: 0xC6, // u32 LE values of the connection's quota, 0: unlimited. QUOTA_FIELDS gives their order: maxMessageBytes,
  // then (10.9.0) the rates and retain limits, then bytesBurst. A reader takes as many as came; older ones read the first only.
  // Client -> server, one byte ENC_MODE (NO or AUTO): how the server sends to this connection. Taken only
  // encrypted from a logged-in client, so a plain packet cannot turn encryption off; ignored with
  // security.requireEncryption. A client with encMode NO sends it after login (2026-12-03).
  ENC_MODE: 0xC7,
  // Capabilities (10.15.0). A client asks in CID_REQ: [CID_REQ][rxLimit u32 LE][caps u32 LE]. The server
  // answers [SERVER_CAPS][caps u32 LE] (what both sides have, see CAPS) before CID_RES, and only to a
  // CID_REQ of 9 bytes or more: an older client never sees it, and an older server never sends it.
  SERVER_CAPS: 0xC8,
  // Server -> client with CAPS.RX_SKIP_NOTICE: [RX_SKIPPED][size u32 LE], a message of that size was not
  // sent because it is larger than the receive limit the client gave in CID_REQ. At most one in 10 s.
  RX_SKIPPED: 0xC9,
  // Server → client, after CID_RES: [0xCA][id 6 bytes][key 22 bytes] the resume ID and key of this
  // anonymous CID (CAPS.RESUME). Logging in with ID '?' ‖ id ‖ 0 and the key on a later connection
  // from the same address gives the same CID back.
  CID_KEY: 0xCA,
  // ..
  LOOP: 0xCB,
  ECHO: 0xCC,
  PING: 0xCD,
  PONG: 0xCE,
  CLOSE: 0xCF,
  // ~CF


  // D. IO data signaling
  SIGNAL: 0xD0,
  SIGNAL_REQ: 0xD1,
  SIGNAL_E2E: 0xD2,
  SUBSCRIBE: 0xD3,
  SUBSCRIBE_REQ: 0xD4,
  UNSUBSCRIBE: 0xD5,
  SERVER_SIGNAL: 0xD6,
  // Server -> client with CAPS.SENDER, a direct message ('cid@topic') with its sender's CID:
  // [SIGNAL_FROM][fromLen u8][from][tagLen u8][tag][payloadType u8][payload]. Others get SIGNAL.
  SIGNAL_FROM: 0xD7,
  // The answer to SIGNAL_REQ ([SIGNAL_REQ][mid u16 LE] + a SIGNAL without its type byte), with
  // CAPS.SIGNAL_RESULT: [SIGNAL_RES][mid u16 LE][code u8][count u16 LE], see SIGNAL_CODE.
  SIGNAL_RES: 0xD8,

  // ..
  IAM: 0xD9,
  IAM_RES: 0xDA,

  //.. 
  SET: 0xDB,   // reserved: the store service used it (removed 2026-11-23); clients ignore it
  // RESPONSE_CODE: 0xDC,
  RESPONSE_MBP: 0xDD,
  CALL: 0xDE, // rpc call
  // RESPONSE: 0xDF,
  // ~DF


  // F. Framing Flow control related framing protocol.(CongPacket)
  FLOW_MODE: 0xF0,
  WAIT: 0xF1,
  RESUME: 0xF2,
  //..
  TIME_OUT: 0xFD,
  OVER_SIZE: 0xFE,
  OVER_FLOW: 0xFF

}

for (let c in IOMsg) { IOMsg[IOMsg[c]] = c }
// console.log( IOMsg );


/**
 * Capability bits of CID_REQ and SERVER_CAPS. Only ever append.
 * SIGNAL_RESULT: the client sends SIGNAL_REQ and reads SIGNAL_RES (io.deliver()).
 * SENDER: the client reads SIGNAL_FROM (io.from).
 * RX_SKIP_NOTICE: the client reads RX_SKIPPED ('rx_skipped').
 * RESUME: the client reads CID_KEY and resumes its anonymous CID when it connects again (io.resumed).
 */
export const CAPS = Object.freeze({
  SIGNAL_RESULT: 1,
  SENDER: 2,
  RX_SKIP_NOTICE: 4,
  RESUME: 8
})

/**
 * The code of SIGNAL_RES: what the server did with a SIGNAL_REQ. OK means handed to that many
 * connections, not that a device acted on it. A CID blocked by its delivery policy answers NO_TARGET,
 * the same as one that is not connected.
 */
export const SIGNAL_CODE = {
  OK: 0,
  NO_TARGET: 1,      // no such CID online
  NO_SUBSCRIBER: 2,  // nobody subscribes to the channel
  TOO_BIG: 3,        // over the receiver's limit or the sender's maxMessageBytes
  RATE_LIMITED: 4,   // dropped by a quota
  DENIED: 5,         // a reserved tag, a host's tag or refusal, members only
  BAD_TAG: 6         // the tag is too long or the request is malformed
}
for (let c in SIGNAL_CODE) { SIGNAL_CODE[SIGNAL_CODE[c]] = c }

/**
 * @typedef {object} STATUS
 * @property {number} OK
 * @property {number} NOT_FOUND
 * @property {number} DENIED
 * @property {number} BAD_REQUEST
 * @property {number} RATE_LIMITED
 * @property {number} UNAVAILABLE
 * @property {number} ERROR
 */
// service response status code
export const STATUS = {
  OK: 0,
  //0~127: success
  //128~255: fail
  NOT_FOUND: 128,     // no such service (target) or topic
  DENIED: 129,        // not allowed for this connection
  BAD_REQUEST: 130,   // wrong arguments
  RATE_LIMITED: 131,  // over a limit; try later
  UNAVAILABLE: 132,   // a temporary failure
  ERROR: 255          // any other failure
}
