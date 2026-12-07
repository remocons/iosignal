import {version} from "../../../package.json";
import { IOCore } from "../IOCore.js";
import Boho from 'boho'
import * as constants from '../../common/constants.js'

/**
 * @typedef {typeof import("meta-buffer-pack").default} MBP
 * @typedef {import("boho").Buffer} Buffer
 */

const Buffer = Boho.Buffer

/**
 * Browser WebSocket client extending IOCore.
 * @augments {IOCore}
 */
export default class IO extends IOCore {
  /**
   * The version of the client.
   * @type {string}
   */
  static version = version
  /**
   * The Boho library instance.
   * @type {typeof Boho}
   */
  static Boho = Boho;
  /**
   * The MBP (MessagePack-Boho) instance.
   * @type {MBP}
   */
  static MBP = Boho.MBP;
  /**
   * The Buffer class from Boho.
   * @type {typeof import('buffer').Buffer}
   */
  static Buffer = Boho.Buffer;
  /**
   * Constants used by the client.
   * @type {object}
   */
  static constants = constants

  /**
   * The WebSocket class to connect with; null uses the global WebSocket. Set it on IO or on a
   * subclass to connect through something with the browser WebSocket API (readyState,
   * binaryType, onopen/onmessage/onerror/onclose, send, close), e.g. a test double.
   * @type {(new (url: string) => WebSocket) | null}
   */
  static WebSocket = null;

  /**
   * Tracks the number of IO instances created.
   * @type {number}
   */
  static instanceCount = 0;

  /**
   * Tracks the number of WebSocket objects created.
   * @type {number}
   */
  static webSocketCount = 0;



  /**
   * After the page comes back (onPageReturn), a ready connection that received nothing for this
   * long is checked with a ping.
   * @type {number}
   */
  static resumeQuietMs = 5000;

  /**
   * How long the check after the page comes back waits for the server's pong before it replaces
   * the connection.
   * @type {number}
   */
  static resumePingTimeoutMs = 3000;

  /**
   * Creates an instance of IO.
   * @param {string} url - The WebSocket URL to connect to.
   */
  constructor(url) {
    super(url);
    IO.instanceCount++;
    // Phones and laptops: a link may die one way (sending stuck, messages still coming in).
    // Only a PONG answers a PING, with room for a PONG waiting behind a busy stream (IOCore.keepAlive()).
    this.pongCheck = true;
    /** @private sendStalled(): bytes that had left the socket, and since when that number has not moved. */
    this._drained = 0;
    this._stalledSince = 0;
    // Only where these exist: a web worker, Deno or Node.js has no document, and Node.js has no
    // global addEventListener. The client works without them; it only notices a return later.
    this.boundPageReturn = this.onPageReturn.bind(this);
    this.boundPageShow = event => { if (event?.persisted) this.onPageReturn(); };
    globalThis.document?.addEventListener?.('visibilitychange', this.boundPageReturn);
    globalThis.addEventListener?.('online', this.boundPageReturn);
    globalThis.addEventListener?.('pageshow', this.boundPageShow);
    if (url) this.open();
  }

  /**
   * Runs when the page comes back: the tab becomes visible (a phone unlocked, an app reopened), a
   * page returns from the back-forward cache, or the network comes back online. In the background
   * the socket often died and the reconnect delay grew (timers are throttled there), so:
   * - not connected and no attempt under way: connect now, with the reconnect delay reset;
   * - ready but nothing received for resumeQuietMs: ping, and with no pong in
   *   resumePingTimeoutMs replace the connection (it may have died while the phone slept).
   * A stopped client (stop()) is left alone.
   */
  onPageReturn() {
    if (globalThis.document?.visibilityState === 'hidden') return;
    // Not opened yet (no URL) or stopped: nothing to keep connected.
    if (!this.url || !this.autoReconnect || this.stateName === 'stop') return;
    const Class = /** @type {typeof IO} */ (this.constructor);
    if (this.stateName === 'ready') {
      if (Date.now() - this.lastRxTime < Class.resumeQuietMs) return;
      const socket = this.socket;
      const askedAt = Date.now();
      this.pingServer({ timeoutMs: Class.resumePingTimeoutMs }).catch(error => {
        if (error?.code !== 'TIMEOUT' || this.socket !== socket || !this.autoReconnect) return;
        // Messages came in while waiting: the PONG may be behind them (messages held while the page
        // was hidden). The PING stays pending and keepAlive() decides (PONG_BUSY_TIMEOUT).
        if (this.lastRxTime >= askedAt) return;
        this.emit('error', new Error('no reply from the server after the page came back; reconnecting'));
        this.close();
        this.reconnectNow();
      });
      return;
    }
    const readyState = this.socket?.readyState;
    if (readyState === 0 || readyState === 1) return; // CONNECTING or OPEN: an attempt is under way
    this.reconnectNow();
  }

  /** @private Connects now and starts the reconnect delay over (see IOCore.scheduleReconnect). */
  reconnectNow() {
    this._reconnectAttempts = 0;
    this._nextConnectAt = 0;
    this.open();
  }

  /**
   * Permanently stops the connection and cleans up its specific resources.
   * For complete cleanup and to make the instance unusable, use destroy().
   */
  stop() {
    super.stop();
  }

  /**
   * Permanently destroys the instance, cleaning up all resources including global event listeners.
   * The instance will not be usable after this.
   */
  destroy() {
    globalThis.document?.removeEventListener?.('visibilitychange', this.boundPageReturn);
    globalThis.removeEventListener?.('online', this.boundPageReturn);
    globalThis.removeEventListener?.('pageshow', this.boundPageShow);
    super.destroy();
  }


  /**
   * Keeps the connection alive by re-connecting if closed.
   */
  keepConnection() {
    if (!this.autoReconnect) return;
    // Reconnect only if the socket is closed and the state reflects that.
    if ((!this.socket || this.socket.readyState === 3) ) { // 3: WebSocket CLOSED
      this.open();
    }
  }



  /**
   * Makes the socket for a connection: new IO.WebSocket(url) (the class set on this client's
   * class), else the global WebSocket. Override it to choose the socket by URL.
   * @param {string} url - The URL to connect to.
   * @returns {WebSocket}
   */
  createWebSocket(url) {
    const SocketClass = /** @type {typeof IO} */ (this.constructor).WebSocket ?? WebSocket;
    return new SocketClass(url);
  }

  /**
   * Creates a new WebSocket connection.
   * @param {string} url - The WebSocket URL to connect to.
   */
  createConnection(url) {
    // Web Browser WebSocket
    IO.webSocketCount++;
    const socket = this.socket = this.createWebSocket(url);
    this._closed = false;
    // Binary messages arrive as ArrayBuffer (no Blob, which would need an async read per message).
    this.socket.binaryType = 'arraybuffer'

    this.socket.onopen = () => {

      if (this.socket !== socket) {
        return;
      }

      this.socket.onmessage = e => {
        if (this.socket === socket) this.onWebSocketMessage(e);
      };
      this.emit('open');
    };

    this.socket.onerror = (e) => {
      if (this.socket !== socket) return;
      this.emit('error', e)
    }

    this.socket.onclose = () => {
      if (this.socket !== socket) return;
      this.emit('close');
    }
    this.stateChange('connecting','connecting')
  }

  /**
   * Handles incoming WebSocket messages.
   * @param {MessageEvent} event - The WebSocket message event.
   */
  onWebSocketMessage(event) {
    // event.data is arrayBuffer  or text_message
    this.rxCounter++;
    this.lastTxRxTime = Date.now();
    let buffer = Buffer.from(event.data)
    this.rxBytes += buffer.byteLength
    this.emit('socket_data', buffer);
  }

  /**
   * True when data has waited in the WebSocket's bufferedAmount for SIZE_LIMIT.SEND_STALL_TIMEOUT
   * without one byte leaving (IOCore.keepAlive() closes the connection then). A large send that
   * drains slowly is not stalled. Small messages fit the system's socket buffer and do not show
   * here; the PING after sending (ACTIVE_PING_PERIOD) covers those.
   * @param {number} now - Date.now()
   * @returns {boolean}
   */
  sendStalled(now) {
    const buffered = this.socket?.bufferedAmount ?? 0;
    const drained = this.txBytes - buffered;
    if (!buffered || drained !== this._drained) {
      this._drained = drained;
      this._stalledSince = now;
      return false;
    }
    return now - this._stalledSince > constants.SIZE_LIMIT.SEND_STALL_TIMEOUT;
  }

  /**
   * Sends data over the WebSocket. Data is dropped while the socket is not open.
   * @param {BufferSource} data - The data to send.
   * @returns {boolean} true when the data was handed to the open socket.
   */
  socket_send(data) {
    if (this.socket?.readyState === 1) {
      this.socket.send(data)
      this.txCounter++;
      this.txBytes += data.byteLength
      this.lastTxRxTime = Date.now();
      return true
    }
    return false
  }

}
