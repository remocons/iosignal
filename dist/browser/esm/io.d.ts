import * as Boho from 'boho';
import Boho__default from 'boho';
import * as meta_buffer_pack from 'meta-buffer-pack';
import * as buffer from 'buffer';
import { EventEmitter } from 'eventemitter3';

/**
 * Core class for handling WebSocket communication.
 * @augments {EventEmitter}
 */
declare class IOCore extends EventEmitter<string | symbol, any> {
    /**
     * @param {string} url - The WebSocket URL to connect to.
     */
    constructor(url: string);
    /**
     * Client ID received from the server.
     * @type {string}
     */
    cid: string;
    /**
     * IP address received from the server.
     * @type {string}
     */
    ip: string;
    /**
     * The WebSocket instance.
     * @type {WebSocket | null}
     */
    socket: WebSocket | null;
    /**
     * The default server URL.
     * @type {string}
     */
    url: string;
    /**
     * Current connection state (number).
     * @type {number}
     */
    state: number;
    /**
     * Current connection state (string).
     * @type {string}
     */
    stateName: string;
    _stateRevision: number;
    _subscriptionQueue: {
        groups: never[];
        revision: number;
        scheduled: boolean;
        flushing: boolean;
    };
    /**
     * Transmitted message counter.
     * @type {number}
     */
    txCounter: number;
    /**
     * Received message counter.
     * @type {number}
     */
    rxCounter: number;
    /**
     * Transmitted bytes counter.
     * @type {number}
     */
    txBytes: number;
    /**
     * Received bytes counter.
     * @type {number}
     */
    rxBytes: number;
    /**
     * Last transmit/receive time.
     * @type {number}
     */
    lastTxRxTime: number;
    /**
     * Last time anything was received from the server (see keepAlive()).
     * @type {number}
     */
    lastRxTime: number;
    /** @private Time of a PING that has had no answer yet; 0 when none is pending. */
    private _pingSentAt;
    /**
     * How a PING is answered (keepAlive()). false: anything received answers it, which shows only
     * that the server reaches this client. true (the browser client): only a PONG answers it, a
     * client that sent something pings while messages keep coming in, and a send that does not
     * move is closed (see SIZE_LIMIT.ACTIVE_PING_PERIOD, PONG_BUSY_TIMEOUT, SEND_STALL_TIMEOUT).
     * @type {boolean}
     */
    pongCheck: boolean;
    /** @private With pongCheck: time of the last PONG (or of opening), and whether something besides PING/PONG went out since. */
    private _pongAt;
    _sentSinceAck: boolean;
    /** @private Connections closed since the last ready, and the earliest time of the next automatic attempt. */
    private _reconnectAttempts;
    _nextConnectAt: number;
    /**
     * Period for connection checker.
     * @type {number}
     */
    connectionCheckerPeriod: number;
    /**
     * Interval ID for connection checker.
     * @type {ReturnType<typeof setInterval> | null}
     */
    connectionCheckerIntervalID: ReturnType<typeof setInterval> | null;
    /**
     * Boho instance for encryption/decryption.
     * @type {Boho}
     */
    boho: Boho__default;
    /** @type {import('buffer').Buffer} */
    serverTimeNonce: buffer.Buffer;
    /**
     * Indicates if the connection is TLS (wss).
     * @type {boolean}
     */
    TLS: boolean;
    /**
     * Encryption mode.
     * @type {number}
     */
    encMode: number;
    /**
     * Indicates if authentication is used.
     * @type {boolean}
     */
    useAuth: boolean;
    /**
     * Nickname.
     * @type {string}
     */
    nick: string;
    /**
     * Set of subscribed channels.
     * @type {Set<string>}
     */
    channels: Set<string>;
    /**
     * Map of promises for message responses.
     * @type {Map<number, Array<Function>>}
     */
    promiseMap: Map<number, Array<Function>>;
    /**
     * Timeout for message promises.
     * @type {number}
     */
    promiseTimeOut: number;
    /**
     * Message ID for promises.
     * @type {number}
     */
    mid: number;
    /**
     * This connection's quota as told by the server (QUOTA). maxMessageBytes: largest message
     * send() passes on; null: no limit (also until the server tells).
     * @type {{ maxMessageBytes: number | null }}
     */
    quota: {
        maxMessageBytes: number | null;
    };
    /**
     * Server settings.
     * @type {object}
     */
    serverSet: object;
    /**
     * Map of linked channels.
     * @type {Map<string, Set<string>>}
     */
    linkMap: Map<string, Set<string>>;
    /** @private @type {Map<string, Map<string, Set<Function>>>} */
    private _linkHandlers;
    /** @private @type {Set<string>} */
    private _listenTags;
    _readyDispatch: boolean;
    _channelsSentRevision: number;
    /** @private @type {Set<string>} */
    private _manualSubscriptions;
    /**
     * Indicates if auto-reconnect is enabled.
     * @type {boolean}
     * @default true
     * */
    autoReconnect: boolean;
    /**
   * A flag to prevent duplicate close operations.
   * @type {boolean}
   * @private
   */
    private _closed;
    /**
     * Performs common cleanup for the connection. It rejects pending RPCs,
     * resets the socket reference, and sets the state to closed.
     * This method is guarded to only run once.
     * If autoReconnect is false, it also clears the keep-alive timer.
     */
    close(): void;
    /**
     * Disables auto-reconnect and closes the current connection.
     * The instance can be re-opened manually later. For complete cleanup, use destroy().
    */
    stop(): void;
    /**
     * Permanently destroys the instance, cleaning up all resources.
     * The instance will not be usable after this. Later signal()/publish()/subscribe()
     * calls are silently dropped, the same as sends while disconnected, and call()
     * rejects with code 'CONNECTION_CLOSED'.
     */
    destroy(): void;
    /**
     * The core keep-alive logic.
     * The specific logic for checking the socket's state and reconnecting
     * is implemented keepConnection() in the child classes (IOWS, IOCongSocket, etc.).
     */
    keepAlive(): void;
    /**
     * With pongCheck: true when data has waited to go out for SIZE_LIMIT.SEND_STALL_TIMEOUT without
     * moving. A transport that can tell (the browser WebSocket's bufferedAmount) overrides it.
     * @param {number} now - Date.now()
     * @returns {boolean}
     */
    sendStalled(now: number): boolean;
    /** @private When keepAlive() may connect again after this close: see SIZE_LIMIT.RECONNECT_*. */
    private scheduleReconnect;
    /** @private True from the socket opening until it closes (any state a server message can arrive in). */
    private isLinkUp;
    /**
     * Redirects the connection to a new URL.
     * @param {string} url2 - The new URL to redirect to.
     */
    redirect(url2: string): void;
    /**
     * Closes a connection that has not got the server's hello in SIZE_LIMIT.SERVER_HELLO_TIMEOUT
     * (a server that cannot be reached, or a connection that opens but never answers). With
     * autoReconnect the client then reconnects to this.url, so a failed redirect falls back to the
     * original server, as the Arduino library does.
     */
    armHelloTimer(): void;
    helloTimerID: any;
    clearHelloTimer(): void;
    /**
     * Opens the WebSocket connection.
     * @param {string} [url] - Optional URL to connect to. If not provided, uses the instance's URL.
     */
    open(url?: string): void;
    /**
     * Handles the 'open' event of the WebSocket. Resets the closed flag and sets the state to open.
     */
    onOpen(): void;
    /**
     * Handles the 'close' event of the WebSocket.
     */
    onClose(): void;
    /**
     * Manually logs in with provided ID and key.
     * @param {string} id - The user ID. or 'id.key'
     * @param {string} key - The user key.
     * @returns {this}
     */
    login(id: string, key: string): this;
    /**
     * Sets up authentication for auto-login.
     * @param {string} id - The user ID. or 'id.Key'
     * @param {string} key - The user key.
     * @returns {this}
     */
    auth(id: string, key: string): this;
    /**
     * Handles incoming data from the WebSocket.
     * @param {Buffer} buffer - The incoming data buffer.
     */
    onData(buffer: Buffer$1): void;
    did: any;
    uid: any;
    /**
     * Sends an IAM (I Am) message to the server.
     * @param {string} [title] - Optional title for the IAM message.
     */
    iam(title?: string): void;
    /**
     * Measures the round trip to the server: sends a PING and resolves with the milliseconds until a PONG
     * arrives. One measurement at a time. A PONG that answers the client's own keep-alive PING counts too,
     * so a measurement may come out a little short right after a quiet spell.
     * Rejects with an Error whose code is 'NOT_READY' (not connected), 'BUSY' (a measurement is waiting),
     * 'TIMEOUT' (no PONG within timeoutMs) or 'CONNECTION_CLOSED' (the connection closed first).
     * @param {{ timeoutMs?: number }} [options] timeoutMs: 1 to 60000 (default 3000)
     * @returns {Promise<number>}
     */
    pingServer({ timeoutMs }?: {
        timeoutMs?: number;
    }): Promise<number>;
    _pingServerWaiting: boolean | undefined;
    /**
     * Sends a PING message to the server.
     */
    ping(): void;
    /**
     * Sends a PONG message to the server.
     */
    pong(): void;
    /**
     * Sends an ECHO message to the server.
     * @param {*} [args] - Optional arguments to echo.
     */
    echo(args?: any): void;
    /**
     * Sends binary data.
     * @param {...any} data - Data to send.
     */
    bin(...data: any[]): void;
    /**
     * Sends data over the WebSocket.
     * @param {Buffer} data - The data buffer to send.
     */
    send(data: Buffer$1): void;
    /**
     * Determines if encryption should be used based on current mode and TLS status.
     * @returns {boolean}
     */
    getEncryptionMode(): boolean;
    /**
     * Sends data with encryption based on the encryption mode.
     * Like an unconnected socket, a destroyed instance silently drops the data.
     * @param {Buffer} data - The data buffer to send.
     * @param {boolean} [useEncryption] - Optional. Force encryption or not. If undefined, uses default policy.
     */
    send_enc_mode(data: Buffer$1, useEncryption?: boolean): void;
    /**
     * Sets a message promise for a given message ID.
     * @param {number} mid - The message ID.
     * @returns {Promise<any>}
     */
    setMsgPromise(mid: number): Promise<any>;
    /**
     * Tests and resolves/rejects a promise based on the incoming buffer.
     * @param {Buffer} buffer - The incoming data buffer.
     */
    testPromise(buffer: Buffer$1): void;
    /**
     * alias of signal()
     * Sends a signal with a tag and arguments.
     * @param {string} tag - The signal tag.
     * @param {...any} args - Arguments for the signal.
     */
    publish(tag: string, ...args: any[]): void;
    /**
     * Sends a signal with a tag and arguments.
     * @param {string} tag - The signal tag.
     * @param {...any} args - Arguments for the signal.
     * @throws {TypeError} If tag is not a string.
     */
    signal(tag: string, ...args: any[]): void;
    /**
     * Decrypts E2E data.
     * @param {Buffer} data - The encrypted data.
     * @param {string} key - The decryption key.
     * @returns {Buffer}
     */
    decrypt_e2e(data: Buffer$1, key: string): Buffer$1;
    /**
     * Sends an E2E (End-to-End) encrypted signal.
     * @param {string} tag - The signal tag.
     * @param {Buffer} data - The data to encrypt and send.
     * @param {string} key - The encryption key.
     * @throws {TypeError} If tag is not a string.
     */
    signal_e2e(tag: string, data: Buffer$1, key: string): void;
    /**
     * Sends a request to a target and topic.(remote service call)
     * @param {string} target - The target(service name) of the request.
     * @param {string} topic - The topic(service function name) of the request.
     * @param {...any} args - Optional arguments for the request.
     * @returns {Promise<any>}
     */
    call(target: string, topic: string, ...args: any[]): Promise<any>;
    /**
     * Subscribes to a channel or channels on the current, ready connection, at once.
     * Call it from a ready handler (it runs on every connect) or later while ready; it is not
     * repeated after a reconnect. To subscribe before connecting, or for every connection
     * without a ready handler, use listen() or link().
     * @param {string} tag - The tag(s) of the channel(s) to subscribe to (comma-separated).
     * @throws {TypeError} If tag is invalid, exceeds the length limit, or contains a direct-receive subscription.
     * @throws {Error} If the connection is not ready (after destroy() it is a no-op instead).
     */
    subscribe(tag: string): void;
    /**
     * Sends subscriptions stored by listen()/link() on each CID-ready transition,
     * including reconnection. This automates subscription setup for simple clients.
     */
    subscribe_channels(): void;
    /**
     * True when a tag that listen() or link() adds now must be subscribed now: the connection is
     * READY and its stored subscriptions have been sent. Before that (not ready yet, or a 'change'
     * handler for 'ready') the tag only joins channels and goes out with them, so its retained
     * value comes once.
     * @private
     */
    private _subscribeNow;
    /**
     * Unsubscribes from a channel or channels.
     * @param {string} [tag=""] - The tag(s) of the channel(s) to unsubscribe from (comma-separated). If empty, unsubscribes from all.
     * @throws {TypeError} If tag is invalid, exceeds the length limit, or contains a direct-receive subscription.
     */
    unsubscribe(tag?: string): void;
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
    listen(tag: string, handler: Function): void;
    /**
     * Associates handlers with a local component for scoped teardown.
     * Direct tags (@ or @topic) only register local handlers. Other tags are remembered for
     * reconnection and subscribed at once on a ready connection; before that, when it becomes ready.
     * @param {string} to - The local component identifier, not a server target.
     * @param {string} tag - The exact event tag.
     * @param {Function} handler - The callback receiving (tag, ...args).
     * @throws {TypeError} If the arguments or subscription tags are invalid.
     */
    link(to: string, tag: string, handler: Function): void;
    /**
     * Removes only one local component's handlers for a tag. Direct tags never
     * send an unsubscribe. Shared subscriptions and explicit subscriptions remain.
     * @param {string} to - The local component identifier.
     * @param {string} tag - The exact linked tag.
     * @throws {TypeError} If the arguments are invalid.
     */
    unlink(to: string, tag: string): void;
    /**
     * Removes this local component's links without removing other listeners.
     * @param {string} to - The local component identifier.
     * @throws {TypeError} If the component identifier is not a string.
     */
    unlinkAll(to: string): void;
    /**
     * Gets connection metrics.
     * @returns {{tx: number, rx: number, txb: number, rxb: number, last: number}}
     */
    getMetric(): {
        tx: number;
        rx: number;
        txb: number;
        rxb: number;
        last: number;
    };
    /**
     * Gets the current connection state.
     * @returns {number}
     */
    getState(): number;
    /**
     * Gets the current connection state name.
     * @returns {string}
     */
    getStateName(): string;
    /**
     * Gets security-related information.
     * @returns {{useAuth: boolean, isTLS: boolean, isAuthorized: boolean, encMode: number, usingEncryption: boolean}}
     */
    getSecurity(): {
        useAuth: boolean;
        isTLS: boolean;
        isAuthorized: boolean;
        encMode: number;
        usingEncryption: boolean;
    };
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
    stateChange(state: string, emitEventAndMessage?: string): boolean;
}
type Buffer$1 = Boho.Buffer;

/**
 * Browser WebSocket client extending IOCore.
 * @augments {IOCore}
 */
declare class IO extends IOCore {
    /**
     * The version of the client.
     * @type {string}
     */
    static version: string;
    /**
     * The Boho library instance.
     * @type {typeof Boho}
     */
    static Boho: typeof Boho__default;
    /**
     * The MBP (MessagePack-Boho) instance.
     * @type {MBP}
     */
    static MBP: MBP;
    /**
     * The Buffer class from Boho.
     * @type {typeof import('buffer').Buffer}
     */
    static Buffer: typeof buffer.Buffer;
    /**
     * Constants used by the client.
     * @type {object}
     */
    static constants: object;
    /**
     * The WebSocket class to connect with; null uses the global WebSocket. Set it on IO or on a
     * subclass to connect through something with the browser WebSocket API (readyState,
     * binaryType, onopen/onmessage/onerror/onclose, send, close), e.g. a test double.
     * @type {(new (url: string) => WebSocket) | null}
     */
    static WebSocket: (new (url: string) => WebSocket) | null;
    /**
     * Tracks the number of IO instances created.
     * @type {number}
     */
    static instanceCount: number;
    /**
     * Tracks the number of WebSocket objects created.
     * @type {number}
     */
    static webSocketCount: number;
    /**
     * After the page comes back (onPageReturn), a ready connection that received nothing for this
     * long is checked with a ping.
     * @type {number}
     */
    static resumeQuietMs: number;
    /**
     * How long the check after the page comes back waits for the server's pong before it replaces
     * the connection.
     * @type {number}
     */
    static resumePingTimeoutMs: number;
    /** @private sendStalled(): bytes that had left the socket, and since when that number has not moved. */
    private _drained;
    _stalledSince: number;
    boundPageReturn: () => void;
    boundPageShow: (event: any) => void;
    /**
     * Runs when the page comes back: the tab becomes visible (a phone unlocked, an app reopened), a
     * page returns from the back-forward cache, or the network comes back online. In the background
     * the socket often died and the reconnect delay grew (timers are throttled there), so:
     * - not connected and no attempt under way: connect now, with the reconnect delay reset;
     * - ready but nothing received for resumeQuietMs: ping, and with no pong in
     *   resumePingTimeoutMs replace the connection (it may have died while the phone slept).
     * A stopped client (stop()) is left alone.
     */
    onPageReturn(): void;
    /** @private Connects now and starts the reconnect delay over (see IOCore.scheduleReconnect). */
    private reconnectNow;
    /**
     * Keeps the connection alive by re-connecting if closed.
     */
    keepConnection(): void;
    /**
     * Makes the socket for a connection: new IO.WebSocket(url) (the class set on this client's
     * class), else the global WebSocket. Override it to choose the socket by URL.
     * @param {string} url - The URL to connect to.
     * @returns {WebSocket}
     */
    createWebSocket(url: string): WebSocket;
    /**
     * Creates a new WebSocket connection.
     * @param {string} url - The WebSocket URL to connect to.
     */
    createConnection(url: string): void;
    /**
     * Handles incoming WebSocket messages.
     * @param {MessageEvent} event - The WebSocket message event.
     */
    onWebSocketMessage(event: MessageEvent): void;
    /**
     * Sends data over the WebSocket. Data is dropped while the socket is not open.
     * @param {BufferSource} data - The data to send.
     */
    socket_send(data: BufferSource): void;
}
type MBP = typeof meta_buffer_pack.default;
type Buffer = Boho.Buffer;

export { IO as default };
export type { Buffer, MBP };
