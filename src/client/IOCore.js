import MBP from 'meta-buffer-pack'
import { EventEmitter } from "eventemitter3";
import { IOMsg, PAYLOAD_TYPE, SIZE_LIMIT, ENC_MODE, STATE, QUOTA_FIELDS, CAPS, SIGNAL_CODE } from '../common/constants.js'
import { getSignalPack, decodeSignalArgs } from '../common/payload.js';
import Boho from "boho";

/**
 * @typedef {import('../common/constants.js').IOMsg} IOMsg
 * @typedef {import('../common/constants.js').PAYLOAD_TYPE} PAYLOAD_TYPE
 * @typedef {import('../common/constants.js').SIZE_LIMIT} SIZE_LIMIT
 * @typedef {import('../common/constants.js').ENC_MODE} ENC_MODE
 * @typedef {import('../common/constants.js').STATE} STATE
 
 * @typedef {import('boho').Buffer} Buffer
 */

const Buffer = MBP.Buffer;
const encoder = new TextEncoder()
const decoder = new TextDecoder()

// Wire tag lengths use one byte, regardless of JavaScript string length.
function encodeTag(tag, allowEmpty = true) {
  if (typeof tag !== 'string') throw TypeError('tag should be string.')
  const encoded = encoder.encode(tag)
  if ((!allowEmpty && encoded.byteLength === 0) || encoded.byteLength > SIZE_LIMIT.TAG_LEN1) {
    throw TypeError('tag UTF-8 byte length must be ' + (allowEmpty ? '0' : '1') + '~255')
  }
  return encoded
}

// Direct-receive tags are local event names, never server subscriptions.
function encodeSubscriptionTags(tag) {
  const encoded = encodeTag(tag)
  if (tag.split(',').some(part => part.startsWith('@'))) {
    throw TypeError("direct signal tags need no subscription; use on/listen/link and off/unlink")
  }
  return encoded
}

// Subscriptions are queued and sent together (queueSubscription): a page that links many tags at once
// (a device list) would otherwise send one message per tag, and a broker drops what is over the
// connection's msgPerSec quota (anonymous: 100), such as the #search sent right after them.
function sendSubscription(io, tag) {
  encodeSubscriptionTags(tag) // throws for an invalid tag here, not later in the flush
  queueSubscription(io, IOMsg.SUBSCRIBE, tag)
}

// Queues SUBSCRIBE / UNSUBSCRIBE of tags. Consecutive ones of the same kind become one comma-joined
// message (split at the one-byte tag length), in order. The queue is sent at the end of this turn,
// or first thing before any other encrypted message, so a signal sent after a link() still reaches
// the broker after the subscription. A queue left from an earlier connection is dropped (the new
// connection's subscriptions go out with subscribe_channels()).
function queueSubscription(io, type, tag) {
  const queue = io._subscriptionQueue
  if (queue.revision !== io._stateRevision) {
    queue.groups.length = 0
    queue.revision = io._stateRevision
  }
  const last = queue.groups.at(-1)
  if (last && last.type === type) last.tags.push(...tag.split(','))
  else queue.groups.push({ type, tags: tag.split(',') })
  if (!queue.scheduled) {
    queue.scheduled = true
    queueMicrotask(() => flushSubscriptions(io))
  }
}

function flushSubscriptions(io) {
  const queue = io._subscriptionQueue
  queue.scheduled = false
  if (queue.flushing || queue.groups.length === 0) return
  const groups = queue.revision === io._stateRevision ? queue.groups.splice(0) : (queue.groups.length = 0, [])
  queue.flushing = true
  try {
    for (const { type, tags } of groups) {
      let batch = []
      let bytes = 0
      const send = () => {
        const encoded = encodeTag(batch.join(','))
        io.send_enc_mode(Buffer.concat([MBP.NB('8', type), MBP.NB('8', encoded.byteLength), encoded]))
        batch = []
        bytes = 0
      }
      for (const tag of tags) {
        const size = encodeTag(tag).byteLength
        if (batch.length && bytes + 1 + size > SIZE_LIMIT.TAG_LEN1) send()
        bytes += (batch.length ? 1 : 0) + size
        batch.push(tag)
      }
      if (batch.length) send()
    }
  } finally {
    queue.flushing = false
  }
}

// Names the client emits itself. A signal or SERVER_SIGNAL with one of these as its tag is not
// emitted under that name, so nothing from the network can pose as a connection event (a signal
// on a channel called 'close' would otherwise run the client's own close handling).
const INTERNAL_EVENTS = new Set(['open', 'close', 'closed', 'socket_data', 'change', 'error', 'message',
  'connecting', 'closing', 'server_ready', 'auth_req', 'auth_res', 'auth_fail', 'auth_clear',
  'cid_req', 'cid_res', 'ready', 'stop', 'redirecting', 'pong', 'echo', 'iam_res', 'over_size',
  'text_message', 'rx_skipped'])

// [CID_REQ][rxLimit u32 LE: 0, no limit][caps u32 LE]; an older server reads the first five bytes only.
const cidReq = (caps) => Buffer.from([IOMsg.CID_REQ, 0, 0, 0, 0, caps & 0xff, caps >>> 8 & 0xff, caps >>> 16 & 0xff, caps >>> 24 & 0xff])

function byteToUrl(buffer) {
  //ipv4(4bytes) , port(2bytes)
  if (buffer.byteLength != 6) return
  let address = buffer[0].toString() + "." + buffer[1].toString()
    + "." + buffer[2].toString() + "." + buffer[3].toString();
  let port = (buffer[4] << 8) + buffer[5]
  return address + ':' + port.toString()
}

/**
 * Core class for handling WebSocket communication.
 * @augments {EventEmitter}
 */
export class IOCore extends EventEmitter {
  /**
   * @param {string} url - The WebSocket URL to connect to.
   */
  constructor(url) {
    super();
    /**
     * Client ID received from the server.
     * @type {string}
     */
    this.cid = ""   // get from the server  CID_RES
    /**
     * IP address received from the server.
     * @type {string}
     */
    this.ip = ""    // get from the server  IAM_RES message.
    /**
     * The WebSocket instance.
     * @type {WebSocket | null}
     */
    this.socket = null;
    /**
     * The default server URL.
     * @type {string}
     */
    this.url = url; // init default server url
    /**
     * Current connection state (number).
     * @type {number}
     */
    this.state = STATE.CLOSED;  // Number type
    /**
     * Current connection state (string).
     * @type {string}
     */
    this.stateName = this.getStateName() // String type
    this._stateRevision = 0;
    this._subscriptionQueue = { groups: [], revision: 0, scheduled: false, flushing: false };

    /**
     * Transmitted message counter.
     * @type {number}
     */
    this.txCounter = 0;
    /**
     * Received message counter.
     * @type {number}
     */
    this.rxCounter = 0;
    /**
     * Transmitted bytes counter.
     * @type {number}
     */
    this.txBytes = 0;
    /**
     * Received bytes counter.
     * @type {number}
     */
    this.rxBytes = 0;

    /**
     * Last transmit/receive time.
     * @type {number}
     */
    this.lastTxRxTime = Date.now();
    /**
     * Last time anything was received from the server (see keepAlive()).
     * @type {number}
     */
    this.lastRxTime = Date.now();
    /** @private Time of a PING that has had no answer yet; 0 when none is pending. */
    this._pingSentAt = 0;
    /**
     * How a PING is answered (keepAlive()). false: anything received answers it, which shows only
     * that the server reaches this client. true (the browser client): only a PONG answers it, a
     * client that sent something pings while messages keep coming in, and a send that does not
     * move is closed (see SIZE_LIMIT.ACTIVE_PING_PERIOD, PONG_BUSY_TIMEOUT, SEND_STALL_TIMEOUT).
     * @type {boolean}
     */
    this.pongCheck = false;
    /** @private With pongCheck: time of the last PONG (or of opening), and whether something besides PING/PONG went out since. */
    this._pongAt = Date.now();
    this._sentSinceAck = false;
    /** @private Connections closed since the last ready, and the earliest time of the next automatic attempt. */
    this._reconnectAttempts = 0;
    this._nextConnectAt = 0;
    /**
     * Period for connection checker.
     * @type {number}
     */
    this.connectionCheckerPeriod = SIZE_LIMIT.CONNECTION_CHECKER_PERIOD;
    /**
     * Interval ID for connection checker.
     * @type {ReturnType<typeof setInterval> | null}
     */
    this.connectionCheckerIntervalID = null;

    /**
     * Boho instance for encryption/decryption.
     * @type {Boho}
     */
    this.boho = new Boho()

    /** @type {import('buffer').Buffer} */
    this.serverTimeNonce = Buffer.alloc( Boho.MetaSize.SERVER_TIME_NONCE  );
    /**
     * Indicates if the connection is TLS (wss).
     * @type {boolean}
     */
    this.TLS = false // true if protocol is wss(TLS)
    this.encMode = ENC_MODE.AUTO; // accessor below: NO also tells the server after login
    /**
     * Indicates if authentication is used.
     * @type {boolean}
     */
    this.useAuth = false;

    /**
     * Nickname.
     * @type {string}
     */
    this.nick = "";
    /**
     * Set of subscribed channels.
     * @type {Set<string>}
     */
    this.channels = new Set()
    /**
     * Map of promises for message responses.
     * @type {Map<number, Array<Function>>}
     */
    this.promiseMap = new Map()
    /**
     * Timeout for message promises.
     * @type {number}
     */
    this.promiseTimeOut = SIZE_LIMIT.PROMISE_TIMEOUT
    /**
     * Message ID for promises.
     * @type {number}
     */
    this.mid = 0  // promise message id 

    /**
     * Capabilities this client asks the server for when it connects (CAPS bits). Set before the
     * connection opens to ask for fewer; 0 sends the plain one-byte CID_REQ of older clients.
     * @type {number}
     */
    this.wantCaps = CAPS.SIGNAL_RESULT | CAPS.SENDER | CAPS.RX_SKIP_NOTICE | CAPS.RESUME
    /**
     * True when this connection took back the anonymous CID of the one before it (CAPS.RESUME): io.cid
     * is unchanged and those who subscribed to its tags still receive them. Set before 'ready'.
     * @type {boolean}
     */
    this.resumed = false
    /**
     * Where the resume key of an anonymous CID is kept. 'memory' (default): this object, so the CID
     * survives a reconnect. 'session' (browsers): also over a reload of the page, through
     * sessionStorage. The key is written there only while the page is hidden away (pagehide) and taken
     * out when a page loads, so a duplicated tab never gets a copy and two tabs never fight for one
     * CID. Set before the connection opens. Without sessionStorage it is the same as 'memory'.
     * @type {'memory'|'session'}
     */
    this.resume = 'memory'
    /**
     * With resume 'session': tells the connections of one page to the same URL apart (each keeps its own
     * key). Give each a fixed name, e.g. 'light1'; the default '' is for a page's only connection.
     * @type {string}
     */
    this.resumeName = ''
    // { id: 6 bytes, key: string } the server gave for this anonymous CID (CID_KEY).
    this._resume = null
    this._resumeLoaded = false  // the stored key was looked for (once per object)
    this._resumeWatch = null    // page listeners of resume 'session'
    this._resuming = false   // a resume login is on its way on this connection
    this._resumeOk = false   // and it was accepted
    /**
     * Capabilities agreed with the server on this connection (CAPS bits); 0 with an older server and
     * while not connected. See can().
     * @type {number}
     */
    this.caps = 0
    /**
     * The CID that sent the direct message ('@topic') now being handled, when the server tells it
     * (CAPS.SENDER); null otherwise and outside a handler. Read it inside the handler, before any await.
     * @type {string|null}
     */
    this.from = null

    /**
     * This connection's quota as told by the server (QUOTA); null: no limit, or not told (also until
     * the server tells, and the fields after maxMessageBytes from a server before 10.9.0).
     * maxMessageBytes: largest message send() passes on. msgPerSec, bytesPerSec: what the server
     * accepts a second, msgBurst: messages it accepts at once (over these it drops messages),
     * bytesBurst: bytes it accepts at once (a server before bytesBurst: null, read bytesPerSec then).
     * retainSize, retainTags, retainBytes: one retained value, and the retained tags and bytes of
     * this connection.
     * @type {{ maxMessageBytes: number | null, msgPerSec: number | null, msgBurst: number | null, bytesPerSec: number | null, retainSize: number | null, retainTags: number | null, retainBytes: number | null, bytesBurst: number | null }}
     */
    this.quota = Object.fromEntries(QUOTA_FIELDS.map(key => [key, null]));
    /**
     * Server settings.
     * @type {object}
     */
    this.serverSet = {}
    /**
     * Map of linked channels.
     * @type {Map<string, Set<string>>}
     */
    this.linkMap = new Map()
    /** @private @type {Map<string, Map<string, Set<Function>>>} */
    this._linkHandlers = new Map()
    /** @private @type {Set<string>} */
    this._listenTags = new Set()
    this._readyDispatch = false // true while 'ready' handlers run; see listen()
    // The _stateRevision whose READY has had its stored subscriptions sent (see _subscribeNow()).
    this._channelsSentRevision = -1
    /** @private @type {Set<string>} */
    this._manualSubscriptions = new Set()

    /**
     * Indicates if auto-reconnect is enabled.
     * @type {boolean} 
     * @default true
     * */
    this.autoReconnect = true; // default true  

    /**
   * A flag to prevent duplicate close operations.
   * @type {boolean}
   * @private
   */
    this._closed = false; // 중복 close 방지

    this.on('open', this.onOpen.bind(this))
    this.on('close', this.onClose.bind(this))
    this.on('socket_data', this.onData.bind(this))
  }



  /**
   * Performs common cleanup for the connection. It rejects pending RPCs,
   * resets the socket reference, and sets the state to closed.
   * This method is guarded to only run once.
   * If autoReconnect is false, it also clears the keep-alive timer.
   */
  close() {
    // console.log('####### IOCOre.js close() called')
    this.clearHelloTimer();
    this._pingSentAt = 0;
    // If auto-reconnect is disabled, we must stop the keep-alive timer.
    if (this.autoReconnect === false) {
      clearInterval(this.connectionCheckerIntervalID);
      this.connectionCheckerIntervalID = null;
    }
    if (this._closed) return;
    this._closed = true;
    this.scheduleReconnect();

    // socket clean
    if (this.socket) {
      // For WebSockets, readyState are: 0-CONNECTING, 1-OPEN, 2-CLOSING, 3-CLOSED
      // Calling close() on a CONNECTING socket will cause a browser error.
      if (this.socket.readyState === 0) { // 0 is WebSocket.CONNECTING
        // To avoid the error, we wait for the connection to open, then immediately close it.
        // We also clear other handlers to prevent any other logic from running.
        const socket = this.socket;
        socket.onopen = () => { if (socket) socket.close(); };
        socket.onmessage = null;
        socket.onerror = null;
        socket.onclose = null;
      } else {
        try {
          // For other sockets (like TCP) or other WebSocket states, close directly.
          this.socket.close?.();
        } catch { }
      }
      this.socket = null;
    }
    const error = new Error('Connection closed');
    error.code = 'CONNECTION_CLOSED';
    for (const [, reject, timeoutId] of this.promiseMap.values()) {
      clearTimeout(timeoutId);
      reject(error);
    }
    this.promiseMap.clear();
    this._manualSubscriptions.clear();
    this.cid = '';
    this.caps = 0;
    if (this.boho) this.boho.isAuthorized = false;
    if (this.state !== STATE.STOP && this.stateChange('closed')) {
      this.emit('closed');
    }
  }
  
  /**
   * Disables auto-reconnect and closes the current connection.
   * The instance can be re-opened manually later. For complete cleanup, use destroy().
  */
 stop() {
   this.autoReconnect = false;
   this.close();
   this.cid = ''
   this.stateChange('stop','stop');
  }

  /**
   * Permanently destroys the instance, cleaning up all resources.
   * The instance will not be usable after this. Later signal()/publish()/subscribe()
   * calls are silently dropped, the same as sends while disconnected, and call()
   * rejects with code 'CONNECTION_CLOSED'.
   */
  destroy() {
    this.stop();
    this.unwatchResume();
    this.removeAllListeners();

    this.channels.clear();
    this.linkMap.clear();
    this._linkHandlers.clear();
    this._listenTags.clear();
    this._manualSubscriptions.clear();

    // Help GC
    this.boho = null;
  }

  /**
   * The core keep-alive logic. 
   * The specific logic for checking the socket's state and reconnecting
   * is implemented keepConnection() in the child classes (IOWS, IOCongSocket, etc.).
   */
  keepAlive() {
    if (Date.now() >= this._nextConnectAt) this.keepConnection();
    if (!this.isLinkUp()) return;
    const now = Date.now();
    // A PING the server did not answer: the connection is dead although the socket still looks
    // open (lost Wi-Fi, a sleeping phone, a NAT that dropped it), or with pongCheck dead one way.
    // Close it; with autoReconnect the next keepAlive() connects again. Without pongCheck anything
    // received clears _pingSentAt (onData), so this runs only when nothing came in.
    if (this._pingSentAt) {
      const waited = now - this._pingSentAt;
      const quiet = now - this.lastRxTime > SIZE_LIMIT.PONG_TIMEOUT;
      if (waited > SIZE_LIMIT.PONG_TIMEOUT && (!this.pongCheck || quiet || waited > SIZE_LIMIT.PONG_BUSY_TIMEOUT)) {
        this.emit('error', new Error(quiet
          ? 'no reply from the server in ' + SIZE_LIMIT.PONG_TIMEOUT / 1000 + ' s; reconnecting'
          : 'no PONG in ' + SIZE_LIMIT.PONG_BUSY_TIMEOUT / 1000 + ' s although messages keep coming in; reconnecting'));
        this.close();
        return;
      }
    }
    if (this.pongCheck && this.sendStalled(now)) {
      this.emit('error', new Error('nothing went out in ' + SIZE_LIMIT.SEND_STALL_TIMEOUT / 1000 + ' s; reconnecting'));
      this.close();
      return;
    }
    // Quiet for CLIENT_PING_PERIOD (sending does not show the server is there); with pongCheck also
    // after sending with no PONG for ACTIVE_PING_PERIOD (receiving does not show the server gets it).
    if (!this._pingSentAt && (now - this.lastRxTime > SIZE_LIMIT.CLIENT_PING_PERIOD ||
        (this.pongCheck && this._sentSinceAck && now - this._pongAt > SIZE_LIMIT.ACTIVE_PING_PERIOD))) {
      this.ping();
    }
  }

  /**
   * With pongCheck: true when data has waited to go out for SIZE_LIMIT.SEND_STALL_TIMEOUT without
   * moving. A transport that can tell (the browser WebSocket's bufferedAmount) overrides it.
   * @param {number} now - Date.now()
   * @returns {boolean}
   */
  sendStalled(now) {
    return false;
  }

  /** @private When keepAlive() may connect again after this close: see SIZE_LIMIT.RECONNECT_*. */
  scheduleReconnect() {
    const attempt = this._reconnectAttempts++;
    const delay = attempt === 0
      ? Math.random() * SIZE_LIMIT.RECONNECT_JITTER
      : Math.min(SIZE_LIMIT.RECONNECT_MAX, SIZE_LIMIT.RECONNECT_BASE * 2 ** (attempt - 1)) * (0.8 + Math.random() * 0.4);
    this._nextConnectAt = Date.now() + delay;
  }

  /** @private True from the socket opening until it closes (any state a server message can arrive in). */
  isLinkUp() {
    return !!this.socket && !this._closed && (this.state === STATE.OPEN || this.state >= STATE.SERVER_READY);
  }

  /**
   * Redirects the connection to a new URL.
   * @param {string} url2 - The new URL to redirect to.
   */
  redirect(url2) {
    this.stateChange('redirecting','redirecting')
    this.close()
    this.createConnection(url2)
    this.armHelloTimer()
  }

  /**
   * Closes a connection that has not got the server's hello in SIZE_LIMIT.SERVER_HELLO_TIMEOUT
   * (a server that cannot be reached, or a connection that opens but never answers). With
   * autoReconnect the client then reconnects to this.url, so a failed redirect falls back to the
   * original server, as the Arduino library does.
   */
  armHelloTimer() {
    this.clearHelloTimer();
    if (this._closed || !this.socket) return;
    const socket = this.socket;
    this.helloTimerID = setTimeout(() => {
      this.helloTimerID = null;
      if (this.socket !== socket) return;
      this.emit('error', new Error('no reply from the server in ' + SIZE_LIMIT.SERVER_HELLO_TIMEOUT / 1000 + ' s'));
      this.close();
    }, SIZE_LIMIT.SERVER_HELLO_TIMEOUT);
  }

  clearHelloTimer() {
    if (this.helloTimerID) clearTimeout(this.helloTimerID);
    this.helloTimerID = null;
  }

  /**
   * Opens the WebSocket connection.
   * @param {string} [url] - Optional URL to connect to. If not provided, uses the instance's URL.
   */
  open(url) {
    // If a connection is already active or in progress, calling open() implies a reconnect.
    // Close the existing socket first to ensure a clean state.
    if (this.socket) {
      this.close();
    }

    if (url) {
      this.url = url;
    }

    if (!this.url) {
      this.emit('error', new Error('URL is not set.'));
      return;
    }

    // The actual connection is created here.
    this.createConnection(this.url);
    if (this._closed) return; // A connecting listener may have stopped the client.
    this.armHelloTimer();

    // Ensure the keep-alive timer is running.
    if (!this.connectionCheckerIntervalID) {
      this.connectionCheckerIntervalID = setInterval(this.keepAlive.bind(this), this.connectionCheckerPeriod);
    }
  }

  /**
   * Handles the 'open' event of the WebSocket. Resets the closed flag and sets the state to open.
   */
  onOpen() {
    this._closed = false;
    this.lastRxTime = this._pongAt = Date.now();
    this._pingSentAt = 0;
    this._sentSinceAck = false;
    if (this.url.includes("wss://")) {
      this.TLS = true;
    } else {
      this.TLS = false;
    }
    this.stateChange('open')
  }

  /**
   * Handles the 'close' event of the WebSocket.
   */
  onClose() {
    this.close();
  }

  /**
   * Manually logs in with provided ID and key.
   * @param {string} id - The user ID. or 'id.key'
   * @param {string} key - The user key.
   * @returns {this} 
   */
  login(id, key) {
    // A connection that resumed (or is resuming) an anonymous CID has used its login challenge:
    // logging in takes a new connection, which logs in with these values when it opens.
    if (this._resuming || this._resumeOk) {
      this._resume = null
      this._resuming = this._resumeOk = false
      this.auth(id, key)
      if (this.useAuth && this.socket && !this._closed) this.redirect(this.url)
      return this
    }
    if( this.serverTimeNonce ){
      this.auth(id, key)
      this.useAuth = true
      let auth_pack = this.boho.auth_req(this.serverTimeNonce )
      // false: no key was set (bad arguments), or the server has not said hello on this connection yet.
      if (!auth_pack) return this
      this.send(auth_pack)
      this.stateChange('auth_req', 'auth_req')
    }
    return this
  }

  /**
   * Sets up authentication for auto-login.
   * @param {string} id - The user ID. or 'id.Key'
   * @param {string} key - The user key.
   * @returns {this} 
   */
  auth(id, key) {
    if (key === null || key === '') key = undefined // auth('id.key', '') from a form with one field
    if (typeof id !== 'string' || !id || (key === undefined ? !/^[^.]+\..+$/.test(id) : typeof key !== 'string')) {
      this.emit('error', new Error("auth failed. use auth('id', 'key') or auth('id.key')."))
      return this
    }
    // The ID travels as 8 bytes; a longer one is cut (as before), which the server may not know.
    const loginId = key === undefined ? id.slice(0, id.indexOf('.')) : id
    if (encoder.encode(loginId).byteLength > SIZE_LIMIT.DID) {
      this.emit('error', new Error(`auth: login ID '${loginId}' is longer than ${SIZE_LIMIT.DID} bytes and is cut to them.`))
    }
    if (key === undefined) {
      this.boho.set_id_key(id)
    } else {
      this.boho.set_id8(id)
      this.boho.set_key(key)
    }
    this.useAuth = true
    return this
  }

  /**
   * Handles incoming data from the WebSocket.
   * @param {Buffer} buffer - The incoming data buffer.
   */
  onData(buffer) {
    this.lastRxTime = Date.now();
    if (!this.pongCheck) this._pingSentAt = 0;
    let msgType = buffer[0];
    let decoded;

    if (msgType === Boho.BohoMsg.ENC) {
      decoded = this.boho.decrypt_session(buffer)
      if (decoded) {
        msgType = decoded[0]
        buffer = decoded
      } else {
        // Not from this session (or damaged): dropped, never passed on as a text message.
        return
      }
    } else if (msgType === Boho.BohoMsg.ENC_E2E) {

      try {
        decoded = this.boho.decrypt_session(buffer)
        if (decoded) {
          // console.log( 'ENC_E2E decoded ', decoded )
          msgType = decoded[0]
          // decoded has msg_header only. 
          buffer.set(decoded, Boho.MetaSize.ENC) // set decoded signal_e2e headaer. 
          buffer = buffer.subarray(Boho.MetaSize.ENC) // reset offset. 
          // console.log('DECODED MsgType:', IOMsg[ msgType ] )
        } else {
          // console.log('488 DEC_FAIL', buffer)
          return
        }

      } catch (err) {
        // console.log('E2E DEC_FAIL decryption error', err)
        return
      }

    }

    let type = IOMsg[msgType]
    if (!type) type = Boho.BohoMsg[msgType]

    // console.log( "MsgType: ", type , " LEN ", buffer.byteLength)

    switch (msgType) {
      case IOMsg.OVER_SIZE:
        console.log('## server sent: over_size event.')
        this.emit('over_size', 'over_size')
        break;
      case IOMsg.PING:
        this.pong();
        break;

      case IOMsg.PONG:
        this._pingSentAt = 0;
        this._pongAt = Date.now();
        this._sentSinceAck = false;
        this.emit('pong');
        break;

      case IOMsg.ECHO:
        try {
          let str = decoder.decode(buffer.subarray(1))

          this.emit('echo', str)
        } catch (error) {
          this.emit('error', new Error('ECHO data error'))
        }
        break;

      case IOMsg.IAM_RES:
        try {
          let str = decoder.decode(buffer.subarray(1))
          let jsonInfo = JSON.parse(str)
          if (jsonInfo.ip) { this.ip = jsonInfo.ip; }
          if (jsonInfo.nick) { this.nick = jsonInfo.nick; }
          if (jsonInfo.did) { this.did = jsonInfo.did; }
          if (jsonInfo.uid) { this.uid = jsonInfo.uid; }
          this.emit('iam_res', str)
        } catch (error) {
          this.emit('error', new Error('IAM_RES data error'))
        }
        break;

      case IOMsg.CID_RES:
        let cidStr = decoder.decode(buffer.subarray(1))
        this.cid = cidStr;

        // State first (subscribe_channels needs READY), then the stored subscriptions, and only then
        // 'ready': a signal sent from a ready handler reaches the server after our own subscriptions.
        // stateChange() without a message emits 'change' only; false means a handler moved the state on.
        this._reconnectAttempts = 0;
        this.resumed = this._resumeOk
        if (!this.stateChange('ready')) break;
        this.subscribe_channels()
        // From here listen() and link() subscribe a new tag at once; before (in a 'change' handler
        // for 'ready') the tag is in channels and goes out with the list just sent, only once.
        this._channelsSentRevision = this._stateRevision
        this._readyDispatch = true
        try {
          this.emit('ready', 'cid_ready')
        } finally {
          this._readyDispatch = false
        }
        break;

      case IOMsg.QUOTA: {
        if (buffer.byteLength < 5) break;
        // u32 LE values in QUOTA_FIELDS order, 0: unlimited. A server before 10.9.0 sends the first only.
        const quota = {};
        QUOTA_FIELDS.forEach((key, i) => {
          const at = 1 + i * 4;
          if (buffer.byteLength < at + 4) { quota[key] = null; return; }
          quota[key] = ((buffer[at] | buffer[at + 1] << 8 | buffer[at + 2] << 16) + buffer[at + 3] * 0x1000000) || null;
        });
        this.quota = quota;
        break;
      }

      case IOMsg.AUTH_CLEAR:
        this.useAuth = false;
        this.boho.clearAuth();
        this.stateChange('auth_clear', 'server request auth_clear.')
        this.stop();
        break;

      case IOMsg.SERVER_REDIRECT:
        let host_port;
        let url;
        let protocol;
        let addressType;
        if (buffer.byteLength == 7) { // ipv4 ,port
          addressType = 'IPV4:PORT'
          host_port = byteToUrl(buffer.subarray(1))
          protocol = 'cong://'
        } else { // domain url
          addressType = 'URL'
          host_port = decoder.decode(buffer.subarray(1))
          protocol = ''
        }

        url = protocol + host_port
        this.redirect(url)
        break;

      case Boho.BohoMsg.SERVER_TIME_NONCE: // SERVER_READY
        this.clearHelloTimer();
        buffer.copy(this.serverTimeNonce);
        if (!this.stateChange('server_ready', 'server_ready')) break;
        this._resuming = this._resumeOk = false
        if (this.useAuth) {
          this._resume = null // a login has its own CID
          this.send(this.boho.auth_req(buffer))
          this.stateChange('auth_req','auth_req')
          // CID_REQ will be called, after auth_res.
        } else if ((this._resume ?? this.loadResume()) && (this.wantCaps & CAPS.RESUME)) {
          // Take the anonymous CID back: a login with the resume ID ('?' ‖ id ‖ 0) and key. The app
          // sees no login state; AUTH_FAIL (e.g. the server restarted) just asks for a new CID.
          this.boho.copy_id8(Uint8Array.from([0x3F, ...this._resume.id, 0]))
          this.boho.set_key(this._resume.key)
          this._resuming = true
          this.send(this.boho.auth_req(buffer))
        } else {
          // CID_REQ here, if not using auth.
          this.caps = 0
          this.send(this.wantCaps ? cidReq(this.wantCaps) : Buffer.from([IOMsg.CID_REQ]))
        }
        break;

      case IOMsg.SERVER_SIGNAL:
        try {
          let str = decoder.decode(buffer.subarray(1))
          let ss = JSON.parse(str)

          if (typeof ss.event === 'string' && ss.event && ss.data && !INTERNAL_EVENTS.has(ss.event)) {
            this.serverSet = ss.data;
            this.emit(ss.event, ss.data)
          }

        } catch (error) {
          this.emit('error', new Error('SERVER_SIGNAL parsing error'))
        }
        break;

      case IOMsg.SERVER_CAPS:
        if (buffer.byteLength >= 5) {
          this.caps = ((buffer[1] | buffer[2] << 8 | buffer[3] << 16) + buffer[4] * 0x1000000) & this.wantCaps
        }
        break;

      case IOMsg.CID_KEY:
        if (buffer.byteLength === 29 && !this.useAuth) {
          this._resume = { id: Uint8Array.from(buffer.subarray(1, 7)), key: decoder.decode(buffer.subarray(7)) }
          this.watchResume()
        }
        break;

      case IOMsg.RX_SKIPPED:
        // A message of this size was not sent to us: larger than the receive limit we gave.
        if (buffer.byteLength >= 5) {
          this.emit('rx_skipped', (buffer[1] | buffer[2] << 8 | buffer[3] << 16) + buffer[4] * 0x1000000)
        }
        break;

      case IOMsg.SIGNAL_RES:
        if (buffer.byteLength >= 6) this.signalResult(buffer[1] | buffer[2] << 8, buffer[3], buffer[4] | buffer[5] << 8)
        break;

      case IOMsg.SIGNAL_FROM:
      case IOMsg.SIGNAL_E2E:
      case IOMsg.SIGNAL:
        try {
          let from = null
          if (msgType === IOMsg.SIGNAL_FROM) {
            // [type][fromLen][from] + the rest of a SIGNAL
            const fromLen = buffer.readUint8(1)
            from = decoder.decode(buffer.subarray(2, 2 + fromLen))
            buffer = buffer.subarray(1 + fromLen)
          }
          let tagLen = buffer.readUint8(1)
          let tagBuf = buffer.subarray(2, 2 + tagLen)
          let tag = decoder.decode(tagBuf)

          let payloadType = buffer.readUint8(2 + tagLen)
          let payloadBuffer = buffer.subarray(3 + tagLen)

          /* three types of signal message.
            > unicast message to me:  tag includes @, no cid: '@*'
            > cid_sub message:  tag includes cid and @ both : 'cid@*'
            > ch_sub message:  else.
          */
          const args = decodeSignalArgs(payloadType, payloadBuffer)
          if (args) {
            if (tag.indexOf('@') === 0) {
              // Handlers run synchronously here: io.from is the sender while they do.
              this.from = from
              try {
                this.emit('@', tag, ...args)
                if (tag !== '@') this.emit(tag, tag, ...args)
              } finally {
                this.from = null
              }
            } else {
              // A channel whose name is one of the client's own events reaches 'message' only.
              if (!INTERNAL_EVENTS.has(tag)) this.emit(tag, tag, ...args)
              this.emit('message', tag, ...args)
            }
          }

        } catch (err) {
          // this.emit('error', new Error('IOCore IOMsg.SIGNAL parser err', err))
          console.log('IOCore IOMsg.SIGNAL parser err', err)
        }
        break;

      case IOMsg.RESPONSE_MBP:
        this.testPromise(buffer)
        break;

      case Boho.BohoMsg.AUTH_FAIL:
        if (this._resuming) {
          // The CID could not be taken back: forget it and go on as a new anonymous connection.
          this._resuming = false
          this._resume = null
          this.boho.clearAuth()
          this.caps = 0
          this.send(this.wantCaps ? cidReq(this.wantCaps) : Buffer.from([IOMsg.CID_REQ]))
          break;
        }
        this.boho.isAuthorized = false;
        this.stateChange('auth_fail', 'auth_fail from server.')
        break;

      case Boho.BohoMsg.AUTH_RES:
        if (this._resuming) {
          this._resuming = false
          if (this.boho.verify_auth_res(buffer)) {
            this._resumeOk = true
            this.syncEncMode(true)
            this.caps = 0
            this.send(this.wantCaps ? cidReq(this.wantCaps) : Buffer.from([IOMsg.CID_REQ]))
          } else {
            // Not the server that gave the key: start over on a new connection.
            this._resume = null
            this.boho.clearAuth()
            this.close()
          }
          break;
        }
        if (this.boho.verify_auth_res(buffer)) {
          if (!this.stateChange('auth_res', 'server sent auth_res')) break;
          this.syncEncMode(true) // before CID_REQ, so CID_RES and retained messages come plain with encMode NO
          this.caps = 0
          this.send(this.wantCaps ? cidReq(this.wantCaps) : Buffer.from([IOMsg.CID_REQ]))
        } else {
          this.boho.isAuthorized = false;
          this.stateChange('auth_fail', 'verify_auth_res() invalid server_hmac')
        }
        break;

      // Sent after SERVER_TIME_NONCE, which is this client's hello: nothing more to do.
      case IOMsg.SERVER_READY:
        break;

      default:
        // 0xB0-0xBF belong to Boho: an unknown one (a Boho 2.x code, or one that did not decrypt) is dropped.
        if (msgType >= 0xB0 && msgType <= 0xBF) break;
        try {
          decoded = decoder.decode(buffer)
          // console.log('text message:', decoded)
          this.emit('text_message', decoded)
        } catch (error) {

        }

        break;

    }
  }

  /**
   * Sends an IAM (I Am) message to the server.
   * @param {string} [title] - Optional title for the IAM message.
   */
  iam(title) {
    // console.log('iam', title)
    if (title) {
      this.send_enc_mode(MBP.pack(
        MBP.MB('#MsgType', '8', IOMsg.IAM),
        MBP.MB('#', title)
      ))
    } else {
      this.send_enc_mode(MBP.pack(
        MBP.MB('#MsgType', '8', IOMsg.IAM)
      ))
    }
  }


  /**
   * Measures the round trip to the server: sends a PING and resolves with the milliseconds until a PONG
   * arrives. One measurement at a time. A PONG that answers the client's own keep-alive PING counts too,
   * so a measurement may come out a little short right after a quiet spell.
   * Rejects with an Error whose code is 'NOT_READY' (not connected), 'BUSY' (a measurement is waiting),
   * 'TIMEOUT' (no PONG within timeoutMs) or 'CONNECTION_CLOSED' (the connection closed first).
   * @param {{ timeoutMs?: number }} [options] timeoutMs: 1 to 60000 (default 3000)
   * @returns {Promise<number>}
   */
  pingServer({ timeoutMs = 3000 } = {}) {
    const fail = (code, message) => Promise.reject(Object.assign(new Error(message), { code }));
    if (!Number.isInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 60000) return fail('INVALID_ARGUMENT', 'timeoutMs must be an integer from 1 to 60000');
    if (this.stateName !== 'ready') return fail('NOT_READY', 'the server connection is not ready');
    if (this._pingServerWaiting) return fail('BUSY', 'already waiting for a pong');
    this._pingServerWaiting = true;
    return new Promise((resolve, reject) => {
      const startedAt = performance.now();
      const done = (error, ms) => {
        clearTimeout(timer);
        this.removeListener('pong', onPong);
        this.removeListener('closed', onClosed);
        this.removeListener('stop', onClosed);
        this._pingServerWaiting = false;
        if (error) reject(error); else resolve(ms);
      };
      const onPong = () => done(null, performance.now() - startedAt);
      const onClosed = () => done(Object.assign(new Error('the connection closed before the pong'), { code: 'CONNECTION_CLOSED' }));
      const timer = setTimeout(() => done(Object.assign(new Error(`no pong in ${timeoutMs} ms`), { code: 'TIMEOUT' })), timeoutMs);
      this.on('pong', onPong);
      this.on('closed', onClosed);
      this.on('stop', onClosed);
      try { this.ping(); } catch (error) { done(error); }
    });
  }

  /**
   * Sends a PING message to the server.
   */
  ping() {
    // Any message from the server answers it (see keepAlive()).
    if (!this._pingSentAt && this.isLinkUp()) this._pingSentAt = Date.now();
    this.send(Buffer.from([IOMsg.PING]))
  }

  /**
   * Sends a PONG message to the server.
   */
  pong() {
    this.send(Buffer.from([IOMsg.PONG]))
  }


  /**
   * Sends an ECHO message to the server.
   * @param {*} [args] - Optional arguments to echo.
   */
  echo(args) {
    if (args) {
      // console.log('send echo args:', args)
      this.send_enc_mode(MBP.pack(
        MBP.MB('#MsgType', '8', IOMsg.ECHO),
        MBP.MB('#msg', args)
      ))
    } else {
      // # do not encrypt blank echo #
      this.send(Buffer.from([IOMsg.ECHO]))
    }
  }


  /**
   * Sends binary data.
   * @param {...any} data - Data to send.
   */
  bin(...data) {
    this.send(MBP.U8pack(...data))
  }

  /**
   * Sends data over the WebSocket.
   * @param {Buffer} data - The data buffer to send.
   * @returns {boolean} true when the data was handed to the open socket; false when it was dropped
   *   (the socket is not open, or the data is over the quota's maxMessageBytes).
   */
  send(data) {
    const maxMessageBytes = this.quota.maxMessageBytes;
    if (maxMessageBytes !== null && data.byteLength > maxMessageBytes) {
      this.emit('over_size')
      console.log(`## quota: ${data.byteLength} bytes is over this connection's maxMessageBytes ${maxMessageBytes}`)
      return false
    }
    // console.log(`C->[${IOMsg[ data[0]]}]`)
    if (data[0] !== IOMsg.PING && data[0] !== IOMsg.PONG) this._sentSinceAck = true;
    return this.socket_send(data) === true;
  }

  /**
   * Encryption mode of what this client sends (ENC_MODE). While logged in without TLS, setting NO also
   * tells the server (IOMsg.ENC_MODE, sent encrypted) to send plain to this connection; AUTO or YES
   * turns that back. A server with security.requireEncryption keeps encrypting (and closes a client
   * that then sends plain signals); an older server ignores the message and keeps encrypting.
   * @type {number}
   */
  get encMode() { return this._encMode }
  set encMode(mode) {
    this._encMode = mode
    this.syncEncMode()
  }

  /** Tells the server how to send to this connection when that differs from what it was told last. */
  syncEncMode(afterLogin = false) {
    if (afterLogin) this._serverPlain = false // a new login: the server starts at AUTO
    const plain = this._encMode === ENC_MODE.NO
    if (!this.boho?.isAuthorized || this.TLS || plain === Boolean(this._serverPlain)) return
    this.send_enc_mode(Buffer.from([IOMsg.ENC_MODE, plain ? ENC_MODE.NO : ENC_MODE.AUTO]), true)
    this._serverPlain = plain
  }

  /**
   * Determines if encryption should be used based on current mode and TLS status.
   * @returns {boolean}
   */
  getEncryptionMode() {
    if (this.encMode === ENC_MODE.YES ||
      this.encMode === ENC_MODE.AUTO &&
      !this.TLS && this.boho?.isAuthorized
    ) {
      return true;
    } else {
      return false
    }
  }

  /**
   * Sends data with encryption based on the encryption mode.
   * Like an unconnected socket, a destroyed instance silently drops the data.
   * @param {Buffer} data - The data buffer to send.
   * @param {boolean} [useEncryption] - Optional. Force encryption or not. If undefined, uses default policy.
   * @returns {boolean} true when the data was handed to the open socket (see send()).
   */
  send_enc_mode(data, useEncryption) {
    if (!this.boho) return false; // destroyed
    // Queued (un)subscriptions go first, so messages keep the order they were made in.
    if (this._subscriptionQueue.groups.length && !this._subscriptionQueue.flushing) flushSubscriptions(this)

    // use default policy.
    if (useEncryption === undefined) {
      useEncryption = this.getEncryptionMode()
    }

    if (data[0] == IOMsg.SIGNAL_E2E && useEncryption) {
      // input data:  signal_header + e2ePayload
      // encrypt signal_header area only. payload is encrypted with e2e key already.
      let tagLen = data[1]
      let encHeader = this.boho.encrypt_session(data.subarray(0, 3 + tagLen), Boho.BohoMsg.ENC_E2E)
      return this.send(Buffer.concat([encHeader, data.subarray(3 + tagLen)]))
      // console.log('<< send_enc_mode [ ENC_E2E ]')

    } else if (useEncryption) {
      // console.log('<< send_enc_mode [ ENC ]')
      let encPack = this.boho.encrypt_session(data)
      return this.send(encPack)
    } else {
      // console.log('<< send_enc_mode  [ PLAIN ]' )
      return this.send(data)
    }

  }


  /**
   * The next message ID of call() and deliver() (u16, shared): one no pending request is using, so an
   * answer or a timeout never settles another request. -1 when all 65536 are waiting.
   * @returns {number}
   */
  nextMid() {
    if (this.promiseMap.size > 0xffff) return -1
    do this.mid = (this.mid + 1) & 0xffff
    while (this.promiseMap.has(this.mid))
    return this.mid
  }

  /**
   * Sets a message promise for a given message ID.
   * @param {number} mid - The message ID.
   * @returns {Promise<any>}
   */
  setMsgPromise(mid) {
    return new Promise((resolve, reject) => {
      const timeoutId = setTimeout(e => {
        if (this.promiseMap.has(mid)) {
          // An Error (message 'timeout', code 'TIMEOUT'); before 10.15.0 the string 'timeout'.
          const error = new Error('timeout');
          error.code = 'TIMEOUT';
          reject(error);
          this.promiseMap.delete(mid)
        }
      }, this.promiseTimeOut);
      this.promiseMap.set(mid, [resolve, reject, timeoutId]);
    })
  }

  /**
   * Tests and resolves/rejects a promise based on the incoming buffer.
   * @param {Buffer} buffer - The incoming data buffer.
   */
  testPromise(buffer) {

    let res = MBP.unpack(buffer)
    if (!res) return

    if (this.promiseMap.has(res.mid)) {
      let [resolve, reject, timeoutId] = this.promiseMap.get(res.mid)
      clearTimeout(timeoutId)
      this.promiseMap.delete(res.mid)

      if (res.status < 128) {
        res.ok = true;
        resolve(res)
      } else {
        res.ok = false;
        reject(res)
      }


    } else {
      console.log('no promise id')
    }
  }


  /**
   * alias of signal()
   * Sends a signal with a tag and arguments.
   * @param {string} tag - The signal tag.
   * @param {...any} args - Arguments for the signal.
   * @returns {boolean} See signal().
   */
  publish(tag, ...args) {
    return this.signal(tag, ...args)
  }

  /**
   * Sends a signal with a tag and arguments.
   * @param {string} tag - The signal tag.
   * @param {...any} args - Arguments for the signal.
   * @returns {boolean} true when the signal was handed to the open connection; false when it was
   *   dropped here (not connected, destroyed, or over the quota's maxMessageBytes). Nothing is
   *   queued for later. true does not mean that anyone received it.
   * @throws {TypeError} If tag is not a string.
   */
  signal(tag, ...args) {
    if (typeof tag !== 'string') throw TypeError('tag should be string.')
    if (tag.startsWith('@') && this.cid) encodeTag(this.cid + tag)
    let signalPack = getSignalPack(tag, ...args)
    return this.send_enc_mode(signalPack)
  }

  /**
   * True when the server agreed to a capability on this connection.
   * @param {'SIGNAL_RESULT'|'SENDER'|'RX_SKIP_NOTICE'|'RESUME'} name
   * @returns {boolean}
   */
  can(name) {
    return Boolean(CAPS[name] && (this.caps & CAPS[name]))
  }

  // --- resume 'session': the key of an anonymous CID over a page reload (browsers) ---

  /** sessionStorage key of this connection's resume key. */
  resumeStorageKey() {
    return 'iosignal.resume:' + (this.url ?? '') + (this.resumeName ? '|' + this.resumeName : '')
  }

  // Takes the stored key (and removes it: a tab duplicated later must not find it). Once per object.
  loadResume() {
    if (this._resumeLoaded || this.resume !== 'session') return null
    this._resumeLoaded = true
    try {
      const storage = globalThis.sessionStorage
      const name = this.resumeStorageKey()
      const text = storage?.getItem(name)
      if (!text) return null
      storage.removeItem(name)
      const { id, key } = JSON.parse(text)
      if (!Array.isArray(id) || id.length !== 6 || !id.every(b => Number.isInteger(b) && b >= 0 && b <= 255)) return null
      if (typeof key !== 'string' || key.length !== 22) return null
      this._resume = { id: Uint8Array.from(id), key }
      this.watchResume()
    } catch (error) {
      // No storage, or it is blocked: memory only.
    }
    return this._resume
  }

  /**
   * With resume 'session': writes the key of this anonymous CID to sessionStorage now. The client does
   * this by itself when the page goes away (pagehide); a page that destroys its connections earlier
   * (in a beforeunload handler) calls it first, since destroy() stops the client's own watching.
   * Do not call it while the page stays: a tab duplicated then would take the same CID.
   * @returns {boolean} whether a key was written
   */
  saveResume() {
    try {
      if (this.resume !== 'session' || !this._resume || this.useAuth) return false
      const storage = globalThis.sessionStorage
      if (!storage) return false
      storage.setItem(this.resumeStorageKey(), JSON.stringify({ id: [...this._resume.id], key: this._resume.key }))
      return true
    } catch (error) {
      return false // storage full or blocked
    }
  }

  // Writes the key when the page goes away (reload, navigation), removes it when the page comes back
  // from the back/forward cache: it is in storage only while no page is using it.
  watchResume() {
    if (this._resumeWatch || this.resume !== 'session') return
    const target = globalThis
    if (typeof target.addEventListener !== 'function' || !target.sessionStorage) return
    const hide = () => { this.saveResume() }
    const show = () => {
      try { target.sessionStorage.removeItem(this.resumeStorageKey()) } catch (error) { /* blocked */ }
    }
    target.addEventListener('pagehide', hide)
    target.addEventListener('pageshow', show)
    this._resumeWatch = { target, hide, show }
  }

  unwatchResume() {
    const watch = this._resumeWatch
    if (!watch) return
    this._resumeWatch = null
    watch.target.removeEventListener?.('pagehide', watch.hide)
    watch.target.removeEventListener?.('pageshow', watch.show)
  }

  /**
   * signal() with the server's answer: resolves with the number of connections the message was
   * handed to (1 for a direct 'cid@topic' message, the subscribers reached for a channel). That the
   * broker handed it over does not mean a device acted on it.
   * Rejects with an Error whose code is NO_TARGET (no such CID online), NO_SUBSCRIBER, TOO_BIG,
   * RATE_LIMITED, DENIED, BAD_TAG, TIMEOUT, CONNECTION_CLOSED (not connected, or closed before the
   * answer), BUSY (65536 requests are already waiting; not sent) or UNSUPPORTED (the server has no
   * SIGNAL_RESULT capability: see can()).
   * @param {string} tag - The signal tag.
   * @param {...any} args - Arguments for the signal.
   * @returns {Promise<number>}
   * @throws {TypeError} If tag is not a string.
   */
  deliver(tag, ...args) {
    if (typeof tag !== 'string') throw TypeError('tag should be string.')
    if (tag.startsWith('@') && this.cid) encodeTag(this.cid + tag)
    const signalPack = getSignalPack(tag, ...args)
    const fail = (code, message) => { const error = new Error(message); error.code = code; return Promise.reject(error) }
    if (this.state !== STATE.READY) return fail('CONNECTION_CLOSED', 'Not connected')
    if (!this.can('SIGNAL_RESULT')) return fail('UNSUPPORTED', 'The server does not answer SIGNAL_REQ')
    const mid = this.nextMid()
    if (mid < 0) return fail('BUSY', 'Too many requests are waiting for an answer')
    // [SIGNAL_REQ][mid u16 LE] + the SIGNAL without its type byte
    const request = Buffer.concat([Buffer.from([IOMsg.SIGNAL_REQ, mid & 0xff, mid >>> 8]), signalPack.subarray(1)])
    const promise = this.setMsgPromise(mid)
    if (!this.send_enc_mode(request)) {
      const pending = this.promiseMap.get(mid)
      if (pending) { clearTimeout(pending[2]); this.promiseMap.delete(mid) }
      promise.catch(() => {})
      return fail('TOO_BIG', "Not sent: over this connection's maxMessageBytes")
    }
    return promise
  }

  // SIGNAL_RES: settles the deliver() promise of that message ID.
  signalResult(mid, code, count) {
    const pending = this.promiseMap.get(mid)
    if (!pending) return
    const [resolve, reject, timeoutId] = pending
    clearTimeout(timeoutId)
    this.promiseMap.delete(mid)
    if (code === SIGNAL_CODE.OK) return resolve(count)
    const name = SIGNAL_CODE[code] ?? 'ERROR'
    const error = new Error(name)
    error.code = name
    reject(error)
  }

  /**
   * Decrypts E2E data.
   * @param {Buffer} data - The encrypted data.
   * @param {string} key - The decryption key.
   * @returns {Buffer}
   */
  decrypt_e2e(data, key) {
    return this.boho.decrypt_e2e(data, key)
  }

  /**
   * Sends an E2E (End-to-End) encrypted signal.
   * @param {string} tag - The signal tag.
   * @param {Buffer} data - The data to encrypt and send.
   * @param {string} key - The encryption key.
   * @returns {boolean} See signal(); false too when not logged in.
   * @throws {TypeError} If tag is not a string.
   */
  signal_e2e(tag, data, key) {

    const tagEncoded = encodeTag(tag)
    if (tag.startsWith('@') && this.cid) encodeTag(this.cid + tag)
    if( !this.boho?.isAuthorized ) return false;
    let dataPack = MBP.B8(data)

    //encrypt payload area with key
    let sercretPack = this.boho.encrypt_e2e(dataPack, key)

    //change signal MsgType header into SIGNAL_E2E
    let signalPack = MBP.pack(
      MBP.MB('#MsgType', '8', IOMsg.SIGNAL_E2E),
      MBP.MB('#tagLen', '8', tagEncoded.byteLength),
      MBP.MB('#tag', tagEncoded),
      MBP.MB('#payloadType', '8', PAYLOAD_TYPE.BINARY),
      MBP.MB('#payload', sercretPack)
    )

    return this.send_enc_mode(signalPack)
  }


  /**
   * Sends a request to a target and topic.(remote service call)
   * @param {string} target - The target(service name) of the request.
   * @param {string} topic - The topic(service function name) of the request.
   * @param {...any} args - Optional arguments for the request.
   * @returns {Promise<any>}
   */
  call(target, topic, ...args) {
    if (!target || !topic)
      return Promise.reject(new Error('request need target and topic)'))
    if (!this.boho) {
      // destroyed: reject like close() does for pending calls instead of waiting for a timeout.
      const error = new Error('Connection closed');
      error.code = 'CONNECTION_CLOSED';
      return Promise.reject(error);
    }
    const mid = this.nextMid()
    if (mid < 0) {
      const error = new Error('Too many requests are waiting for an answer');
      error.code = 'BUSY';
      return Promise.reject(error);
    }
    let sigPack;
    if (args.length > 0) {
      sigPack = MBP.pack(
        MBP.MB('#MsgType', '8', IOMsg.CALL),
        MBP.MB('mid', '16', mid),
        MBP.MB('target', target),
        MBP.MB('topic', topic),
        MBP.MBA(...args)
      )
    } else {
      sigPack = MBP.pack(
        MBP.MB('#MsgType', '8', IOMsg.CALL),
        MBP.MB('mid', '16', mid),
        MBP.MB('target', target),
        MBP.MB('topic', topic)
      )
    }
    this.send_enc_mode(sigPack)
    return this.setMsgPromise(mid)
  }


  /**
   * Subscribes to a channel or channels on the current, ready connection, at once.
   * Call it from a ready handler (it runs on every connect) or later while ready; it is not
   * repeated after a reconnect. To subscribe before connecting, or for every connection
   * without a ready handler, use listen() or link().
   * @param {string} tag - The tag(s) of the channel(s) to subscribe to (comma-separated).
   * @throws {TypeError} If tag is invalid, exceeds the length limit, or contains a direct-receive subscription.
   * @throws {Error} If the connection is not ready (after destroy() it is a no-op instead).
   */
  subscribe(tag) {
    encodeSubscriptionTags(tag)
    if (!this.boho) return // destroyed: a no-op, like every send after destroy()
    if (this.state !== STATE.READY) {
      // Before the CID the request would go out unauthenticated and unencrypted; while
      // disconnected it would be lost. Neither should pass silently.
      throw new Error(`subscribe('${tag}') needs a ready connection (state: ${this.stateName}); call it from a ready handler, or use listen() or link()`)
    }
    sendSubscription(this, tag)
    for (const part of tag.split(',')) this._manualSubscriptions.add(part)
  }


  /**
   * Sends subscriptions stored by listen()/link() on each CID-ready transition,
   * including reconnection. This automates subscription setup for simple clients.
   */
  subscribe_channels() {
    if (this.state !== STATE.READY || this.channels.size === 0) return
    // Validate the entire list first, then split only at tag boundaries.
    // Preserve comma-separated entries accepted by existing registration APIs.
    const tags = Array.from(this.channels).join(',').split(',')
    const sizes = tags.map(tag => encodeSubscriptionTags(tag).byteLength)
    const batches = []
    let batch = [], bytes = 0
    tags.forEach((tag, i) => {
      if (batch.length && bytes + 1 + sizes[i] > SIZE_LIMIT.TAG_LEN1) {
        batches.push(batch.join(','))
        batch = []
        bytes = 0
      }
      bytes += (batch.length ? 1 : 0) + sizes[i]
      batch.push(tag)
    })
    if (batch.length) batches.push(batch.join(','))
    batches.forEach(tag => sendSubscription(this, tag))
  }

  /**
   * True when a tag that listen() or link() adds now must be subscribed now: the connection is
   * READY and its stored subscriptions have been sent. Before that (not ready yet, or a 'change'
   * handler for 'ready') the tag only joins channels and goes out with them, so its retained
   * value comes once.
   * @private
   */
  _subscribeNow() {
    return this.state === STATE.READY && this._channelsSentRevision === this._stateRevision
  }

  /**
   * Unsubscribes from a channel or channels.
   * @param {string} [tag=""] - The tag(s) of the channel(s) to unsubscribe from (comma-separated). If empty, unsubscribes from all.
   * @throws {TypeError} If tag is invalid, exceeds the length limit, or contains a direct-receive subscription.
   */
  unsubscribe(tag = "") {
    const tagEncoded = encodeSubscriptionTags(tag)

    if (tag == "") { // blank tag means unsubscribe all
      this.channels.clear();
      this._listenTags.clear();
      this._manualSubscriptions.clear();
    } else {
      let tagList = tag.split(',')
      tagList.forEach(tag => {
        this.channels.delete(tag)
        this._listenTags.delete(tag)
        this._manualSubscriptions.delete(tag)
      })
    }


    if (tag == "") {
      this.send_enc_mode(Buffer.concat([
        MBP.NB('8', IOMsg.UNSUBSCRIBE),
        MBP.NB('8', tagEncoded.byteLength),
        tagEncoded]))
    } else {
      queueSubscription(this, IOMsg.UNSUBSCRIBE, tag)
    }
  }


  /**
   * Register a tag handler and remember its subscription in channels: the CID-ready flow
   * subscribes it on the initial connection and again after each reconnect, before 'ready' is
   * emitted, so a ready handler may signal at once. Called on a ready connection (from a timer,
   * an event or another tag's handler), it also subscribes at once.
   * Do not call listen() inside a ready handler; it throws there, for any tag: a handler
   * registered on every connect runs once more after each reconnect. In a ready handler use
   * on() and subscribe(). Likewise, code that runs again and again (a handler, a timer) adds one
   * more handler on each listen(); use link() and unlink() for subscriptions that come and go.
   * Direct signals need no subscription: use listen('@') during setup, or on('@'), for all
   * direct signals, or '@topic' for an exact topic.
   * Dispatch is synchronous: '@' first, then '@topic' when tag is not '@'.
   * Returning false does not cancel dispatch; a thrown error interrupts it.
   * @param {string} tag - The tag to listen on.
   * @param {Function} handler - The callback function to handle the signal.
   * @throws {TypeError} If tag is not a string, handler is not a function, or tag length is invalid.
   * @throws {Error} If called inside a ready handler.
   */
  listen(tag, handler) {
    if (typeof tag !== 'string') throw TypeError('tag should be string.')
    encodeTag(tag, false)
    if (typeof handler !== 'function') throw TypeError('handler is not a function.')
    if (this._readyDispatch) {
      throw new Error(`listen('${tag}') inside a ready handler: call listen() in the setup code that runs before the connection is ready, or use on() and subscribe() in the ready handler`)
    }

    if (tag.indexOf('@') !== 0) {
      encodeSubscriptionTags(tag)
      this.channels.add(tag)
      this._listenTags.add(tag)
    }
    this.on(tag, handler)
    // Stored in channels: the CID-ready flow subscribes it, initially and after reconnect.
    // On a ready connection whose stored subscriptions went out, subscribe it now as well.
    if (tag.indexOf('@') !== 0 && this._subscribeNow()) sendSubscription(this, tag)
  }



  /**
   * Who is on a channel: follows '<channel>$who' (a server with the option presence: { enabled: true }, 10.16.0 or later; else nothing comes) and
   * keeps the set of CIDs subscribed to the channel. It does not subscribe to the channel itself.
   * The handler is called on every change with { members, joined, left, count, complete }: joined and
   * left are arrays of CIDs of this change (both empty for a list; a long list comes in several calls).
   * complete is false until a list came and when the server only tells the number (count; more than its maxList).
   * A reconnect brings the list again. Call it in setup code or after ready, like link().
   * @param {string} channel - A channel ('room') or a home channel ('#room').
   * @param {Function} [handler]
   * @returns {{ members: Set<string>, count: number, complete: boolean, stop: Function }}
   */
  presence(channel, handler) {
    if (typeof channel !== 'string' || !channel || channel.includes('@')) throw TypeError('presence: a channel name')
    if (handler !== undefined && typeof handler !== 'function') throw TypeError('handler is not a function.')
    const tag = channel + '$who'
    const scope = 'presence:' + channel + ':' + (this._presenceSeq = (this._presenceSeq ?? 0) + 1)
    const state = { members: new Set(), count: 0, complete: false, stop: () => this.unlinkAll(scope) }
    const cids = text => text.length > 1 ? text.slice(1).split(',') : []
    this.link(scope, tag, (t, text) => {
      if (typeof text !== 'string' || !text) return
      let joined = [], left = []
      switch (text[0]) {
        case '=': state.members = new Set(cids(text)); state.complete = true; break
        case '&': for (const cid of cids(text)) state.members.add(cid); break
        case '+': joined = cids(text).filter(cid => !state.members.has(cid)); for (const cid of joined) state.members.add(cid); break
        case '-': left = cids(text).filter(cid => state.members.delete(cid)); break
        case '*': {
          const n = Number(text.slice(1))
          if (!Number.isSafeInteger(n) || n < 0) return
          state.members = new Set(); state.count = n; state.complete = false
          handler?.({ members: state.members, joined, left, count: n, complete: false })
          return
        }
        default: return
      }
      if (state.complete) state.count = state.members.size
      else if (text[0] === '+') state.count += joined.length ? 1 : 0
      else if (text[0] === '-') state.count = Math.max(0, state.count - 1)
      handler?.({ members: state.members, joined, left, count: state.count, complete: state.complete })
    })
    return state
  }

  /**
   * Associates handlers with a local component for scoped teardown.
   * Direct tags (@ or @topic) only register local handlers. Other tags are remembered for
   * reconnection and subscribed at once on a ready connection; before that, when it becomes ready.
   * @param {string} to - The local component identifier, not a server target.
   * @param {string} tag - The exact event tag.
   * @param {Function} handler - The callback receiving (tag, ...args).
   * @throws {TypeError} If the arguments or subscription tags are invalid.
   */
  link(to, tag, handler) {
    if (typeof to !== 'string') throw TypeError('to(local link target) is not a string.')
    encodeTag(tag, false)
    if (typeof handler !== 'function') throw TypeError('handler is not a function.')
    const direct = tag.startsWith('@')
    if (!direct) encodeSubscriptionTags(tag)

    let tags = this._linkHandlers.get(to)
    if (!tags) this._linkHandlers.set(to, tags = new Map())
    let handlers = tags.get(tag)
    if (!handlers) tags.set(tag, handlers = new Set())
    // Each registration owns its wrapper, even if components share a callback.
    const linkedHandler = (...args) => handler.apply(this, args)
    handlers.add(linkedHandler)
    let linkSet = this.linkMap.get(to)
    if (!linkSet) this.linkMap.set(to, linkSet = new Set())
    linkSet.add(tag)
    this.on(tag, linkedHandler)
    if (!direct) {
      this.channels.add(tag)
      // Not before the connection is ready: the request would go out before authentication
      // (unencrypted) and again from subscribe_channels(), repeating retained values.
      if (this._subscribeNow()) sendSubscription(this, tag)
    }
  }

  /**
   * Removes only one local component's handlers for a tag. Direct tags never
   * send an unsubscribe. Shared subscriptions and explicit subscriptions remain.
   * @param {string} to - The local component identifier.
   * @param {string} tag - The exact linked tag.
   * @throws {TypeError} If the arguments are invalid.
   */
  unlink(to, tag) {
    if (typeof to !== 'string') throw TypeError('to(local link target) is not a string.')
    encodeTag(tag, false)
    const tags = this._linkHandlers.get(to)
    const handlers = tags?.get(tag)
    if (!handlers) return
    for (const handler of handlers) this.removeListener(tag, handler)
    tags.delete(tag)
    const linkSet = this.linkMap.get(to)
    linkSet.delete(tag)
    if (tags.size === 0) {
      this._linkHandlers.delete(to)
      this.linkMap.delete(to)
    }
    if (tag.startsWith('@')) return

    const linkedElsewhere = [...this._linkHandlers.values()].some(other => other.has(tag))
    if (!linkedElsewhere && !this._listenTags.has(tag)) this.channels.delete(tag)
    const remembered = new Set([...this.channels].flatMap(entry => entry.split(',')))
    const unused = tag.split(',').filter(part =>
      !remembered.has(part) && !this._manualSubscriptions.has(part))
    if (unused.length) this.unsubscribe(unused.join(','))
  }

  /**
   * Removes this local component's links without removing other listeners.
   * @param {string} to - The local component identifier.
   * @throws {TypeError} If the component identifier is not a string.
   */
  unlinkAll(to) {
    if (typeof to !== 'string') throw TypeError('to(local link target) is not a string.')
    const tags = this._linkHandlers.get(to)
    if (!tags) return
    for (const tag of [...tags.keys()]) this.unlink(to, tag)
  }


  /**
   * Gets connection metrics.
   * @returns {{tx: number, rx: number, txb: number, rxb: number, last: number}}
   */
  getMetric() {
    return {
      tx: this.txCounter,
      rx: this.rxCounter,
      txb: this.txBytes,
      rxb: this.rxBytes,
      last: (Date.now() - this.lastTxRxTime) / 1000
    }

  }

  /**
   * Gets the current connection state.
   * @returns {number}
   */
  getState() {
    return this.state
  }

  /**
   * Gets the current connection state name.
   * @returns {string}
   */
  getStateName() {
    //state <number>
    //value of constant STATE.NAME < number >
    //type of constant STATE.NAME name < string uppercase >
    //stateName,eventName <string lowercase>
    return (STATE[this.state]).toLowerCase()
  }

  /**
   * Gets security-related information.
   * @returns {{useAuth: boolean, isTLS: boolean, isAuthorized: boolean, encMode: number, usingEncryption: boolean}}
   */
  getSecurity() {
    return {
      useAuth: this.useAuth,
      isTLS: this.TLS,
      isAuthorized: this.boho?.isAuthorized ?? false,
      encMode: this.encMode,
      usingEncryption: this.getEncryptionMode()
    }
  }

  /**
   * Changes the connection state and emits events.
   * @param {string} state - The new state name (e.g., 'ready', 'closed').
   * @param {string} [emitEventAndMessage] - Optional message to emit with the state change event.
   * 
   * 주의. 
   * 1. 상태가 변경 될 때만 'change' 이벤트 호출된다.
   * 2. emitEventAndMessage 옵션 값이 지정되야 해당 이벤트 이름이 호출된다.
   *   보통 이벤트 이름과 동일하게 적거나 이벤트 상황 안내문을 넣는다.
   * 3. 두 상태값 갱신 후 change, 개별 이벤트 순서로 호출한다.
   *    콜백에서 다른 상태로 전이하면 이전 상태의 개별 이벤트는 생략한다.
   * @returns {boolean} Whether this transition is still current after callbacks.
   */
  stateChange(state, emitEventAndMessage) {
    // STATE constant name <string> upperCase
    // eventName and .stateName <string> lowerCase
    // .state <number>
    // console.log('### stateChange reason:', emitEventAndMessage )
    let eventName = state.toLowerCase()
    const nextState = STATE[state.toUpperCase()];
    if (typeof nextState !== 'number') throw new TypeError('Unknown state: ' + state);
    const changed = this.state !== nextState;
    this.state = nextState;
    this.stateName = eventName;
    if (changed) this._stateRevision++;
    const revision = this._stateRevision;
    if (changed) {
      this.emit('change', eventName)
    }
    if (revision !== this._stateRevision) return false;
    if (emitEventAndMessage) this.emit(eventName, emitEventAndMessage);
    return revision === this._stateRevision;
  }

}
