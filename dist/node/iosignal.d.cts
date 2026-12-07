import * as Boho from 'boho';
import Boho__default from 'boho';
export { default as Boho } from 'boho';
import * as buffer from 'buffer';
import { EventEmitter } from 'eventemitter3';
import * as stream from 'stream';
import { Transform } from 'stream';
import * as node_http from 'node:http';
import EventEmitter$1 from 'events';
import * as perf_hooks from 'perf_hooks';
import http from 'http';
export { default as MBP } from 'meta-buffer-pack';

type STATE = {
    CONNECTING: number;
    OPEN: number;
    SERVER_READY: number;
    AUTH_REQ: number;
    AUTH_RES: number;
    AUTH_FAIL: number;
    AUTH_CLEAR: number;
    CID_REQ: number;
    CID_RES: number;
    READY: number;
    CLOSING: number;
    CLOSED: number;
    STOP: number;
    REDIRECTING: number;
};
declare namespace STATE {
    let CONNECTING: number;
    let OPEN: number;
    let SERVER_READY: number;
    let AUTH_REQ: number;
    let AUTH_RES: number;
    let AUTH_FAIL: number;
    let AUTH_CLEAR: number;
    let CID_REQ: number;
    let CID_RES: number;
    let READY: number;
    let CLOSING: number;
    let CLOSED: number;
    let STOP: number;
    let REDIRECTING: number;
}
type ENC_MODE = {
    NO: number;
    YES: number;
    AUTO: number;
};
declare namespace ENC_MODE {
    let NO: number;
    let YES: number;
    let AUTO: number;
}
type SIZE_LIMIT = {
    TAG_LEN1: number;
    TAG_LEN2: number;
    CONNECTION_CHECKER_PERIOD: number;
    CLIENT_PING_PERIOD: number;
    PONG_TIMEOUT: number;
    ACTIVE_PING_PERIOD: number;
    PONG_BUSY_TIMEOUT: number;
    SEND_STALL_TIMEOUT: number;
    RECONNECT_JITTER: number;
    RECONNECT_BASE: number;
    RECONNECT_MAX: number;
    SERVER_HELLO_TIMEOUT: number;
    PROMISE_TIMEOUT: number;
    DID: number;
    CID: number;
};
declare namespace SIZE_LIMIT {
    let TAG_LEN1: number;
    let TAG_LEN2: number;
    let CONNECTION_CHECKER_PERIOD: number;
    let CLIENT_PING_PERIOD: number;
    let PONG_TIMEOUT: number;
    let ACTIVE_PING_PERIOD: number;
    let PONG_BUSY_TIMEOUT: number;
    let SEND_STALL_TIMEOUT: number;
    let RECONNECT_JITTER: number;
    let RECONNECT_BASE: number;
    let RECONNECT_MAX: number;
    let SERVER_HELLO_TIMEOUT: number;
    let PROMISE_TIMEOUT: number;
    let DID: number;
    let CID: number;
}
type PAYLOAD_TYPE = {
    EMPTY: number;
    TEXT: number;
    BINARY: number;
    OBJECT: number;
    MJSON: number;
    MBA: number;
};
declare namespace PAYLOAD_TYPE {
    let EMPTY: number;
    let TEXT: number;
    let BINARY: number;
    let OBJECT: number;
    let MJSON: number;
    let MBA: number;
}
/**
 * Order of the u32 values in a QUOTA message (after the type byte). Only ever append: a client reads
 * the fields it knows and an older client the first one.
 */
declare const QUOTA_FIELDS: readonly string[];
type IOMsg = {
    SERVER_READY: number;
    CID_REQ: number;
    CID_RES: number;
    QUOTA: number;
    AUTH_CLEAR: number;
    SERVER_REDIRECT: number;
    LOOP: number;
    ECHO: number;
    PING: number;
    PONG: number;
    CLOSE: number;
    SIGNAL: number;
    SIGNAL_REQ: number;
    SIGNAL_E2E: number;
    SUBSCRIBE: number;
    SUBSCRIBE_REQ: number;
    UNSUBSCRIBE: number;
    SERVER_SIGNAL: number;
    SERVER_CAPS: number;
    RX_SKIPPED: number;
    SIGNAL_FROM: number;
    SIGNAL_RES: number;
    IAM: number;
    IAM_RES: number;
    SET: number;
    RESPONSE_CODE: number;
    RESPONSE_MBP: number;
    CALL: number;
    RESPONSE: number;
    FLOW_MODE: number;
    WAIT: number;
    RESUME: number;
    TIME_OUT: number;
    OVER_SIZE: number;
    OVER_FLOW: number;
};
declare namespace IOMsg {
    let SERVER_READY_1: number;
    export { SERVER_READY_1 as SERVER_READY };
    let CID_REQ_1: number;
    export { CID_REQ_1 as CID_REQ };
    let CID_RES_1: number;
    export { CID_RES_1 as CID_RES };
    let AUTH_CLEAR_1: number;
    export { AUTH_CLEAR_1 as AUTH_CLEAR };
    export let SERVER_REDIRECT: number;
    export let QUOTA: number;
    export let ENC_MODE: number;
    export let SERVER_CAPS: number;
    export let RX_SKIPPED: number;
    export let CID_KEY: number;
    export let LOOP: number;
    export let ECHO: number;
    export let PING: number;
    export let PONG: number;
    export let CLOSE: number;
    export let SIGNAL: number;
    export let SIGNAL_REQ: number;
    export let SIGNAL_E2E: number;
    export let SUBSCRIBE: number;
    export let SUBSCRIBE_REQ: number;
    export let UNSUBSCRIBE: number;
    export let SERVER_SIGNAL: number;
    export let SIGNAL_FROM: number;
    export let SIGNAL_RES: number;
    export let IAM: number;
    export let IAM_RES: number;
    export let SET: number;
    export let RESPONSE_MBP: number;
    export let CALL: number;
    export let FLOW_MODE: number;
    export let WAIT: number;
    export let RESUME: number;
    export let TIME_OUT: number;
    export let OVER_SIZE: number;
    export let OVER_FLOW: number;
}
/**
 * Capability bits of CID_REQ and SERVER_CAPS. Only ever append.
 * SIGNAL_RESULT: the client sends SIGNAL_REQ and reads SIGNAL_RES (io.deliver()).
 * SENDER: the client reads SIGNAL_FROM (io.from).
 * RX_SKIP_NOTICE: the client reads RX_SKIPPED ('rx_skipped').
 * RESUME: the client reads CID_KEY and resumes its anonymous CID when it connects again (io.resumed).
 */
declare const CAPS: Readonly<{
    SIGNAL_RESULT: 1;
    SENDER: 2;
    RX_SKIP_NOTICE: 4;
    RESUME: 8;
}>;
declare namespace SIGNAL_CODE {
    let OK: number;
    let NO_TARGET: number;
    let NO_SUBSCRIBER: number;
    let TOO_BIG: number;
    let RATE_LIMITED: number;
    let DENIED: number;
    let BAD_TAG: number;
}
type STATUS = {
    OK: number;
    NOT_FOUND: number;
    DENIED: number;
    BAD_REQUEST: number;
    RATE_LIMITED: number;
    UNAVAILABLE: number;
    ERROR: number;
};
declare namespace STATUS {
    let OK_1: number;
    export { OK_1 as OK };
    export let NOT_FOUND: number;
    let DENIED_1: number;
    export { DENIED_1 as DENIED };
    export let BAD_REQUEST: number;
    let RATE_LIMITED_1: number;
    export { RATE_LIMITED_1 as RATE_LIMITED };
    export let UNAVAILABLE: number;
    export let ERROR: number;
}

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
    set encMode(mode: number);
    /**
     * Encryption mode of what this client sends (ENC_MODE). While logged in without TLS, setting NO also
     * tells the server (IOMsg.ENC_MODE, sent encrypted) to send plain to this connection; AUTO or YES
     * turns that back. A server with security.requireEncryption keeps encrypting (and closes a client
     * that then sends plain signals); an older server ignores the message and keeps encrypting.
     * @type {number}
     */
    get encMode(): number;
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
     * Capabilities this client asks the server for when it connects (CAPS bits). Set before the
     * connection opens to ask for fewer; 0 sends the plain one-byte CID_REQ of older clients.
     * @type {number}
     */
    wantCaps: number;
    /**
     * True when this connection took back the anonymous CID of the one before it (CAPS.RESUME): io.cid
     * is unchanged and those who subscribed to its tags still receive them. Set before 'ready'.
     * @type {boolean}
     */
    resumed: boolean;
    /**
     * Where the resume key of an anonymous CID is kept. 'memory' (default): this object, so the CID
     * survives a reconnect. 'session' (browsers): also over a reload of the page, through
     * sessionStorage. The key is written there only while the page is hidden away (pagehide) and taken
     * out when a page loads, so a duplicated tab never gets a copy and two tabs never fight for one
     * CID. Set before the connection opens. Without sessionStorage it is the same as 'memory'.
     * @type {'memory'|'session'}
     */
    resume: "memory" | "session";
    /**
     * With resume 'session': tells the connections of one page to the same URL apart (each keeps its own
     * key). Give each a fixed name, e.g. 'light1'; the default '' is for a page's only connection.
     * @type {string}
     */
    resumeName: string;
    _resume: {
        id: Uint8Array<ArrayBuffer>;
        key: string;
    } | {
        id: Uint8Array<ArrayBuffer>;
        key: string;
    } | null;
    _resumeLoaded: boolean;
    _resumeWatch: {
        target: typeof globalThis;
        hide: () => void;
        show: () => void;
    } | null;
    _resuming: boolean;
    _resumeOk: boolean;
    /**
     * Capabilities agreed with the server on this connection (CAPS bits); 0 with an older server and
     * while not connected. See can().
     * @type {number}
     */
    caps: number;
    /**
     * The CID that sent the direct message ('@topic') now being handled, when the server tells it
     * (CAPS.SENDER); null otherwise and outside a handler. Read it inside the handler, before any await.
     * @type {string|null}
     */
    from: string | null;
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
    quota: {
        maxMessageBytes: number | null;
        msgPerSec: number | null;
        msgBurst: number | null;
        bytesPerSec: number | null;
        retainSize: number | null;
        retainTags: number | null;
        retainBytes: number | null;
        bytesBurst: number | null;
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
     * @returns {boolean} true when the data was handed to the open socket; false when it was dropped
     *   (the socket is not open, or the data is over the quota's maxMessageBytes).
     */
    send(data: Buffer$1): boolean;
    _encMode: number | undefined;
    /** Tells the server how to send to this connection when that differs from what it was told last. */
    syncEncMode(afterLogin?: boolean): void;
    _serverPlain: boolean | undefined;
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
     * @returns {boolean} true when the data was handed to the open socket (see send()).
     */
    send_enc_mode(data: Buffer$1, useEncryption?: boolean): boolean;
    /**
     * The next message ID of call() and deliver() (u16, shared): one no pending request is using, so an
     * answer or a timeout never settles another request. -1 when all 65536 are waiting.
     * @returns {number}
     */
    nextMid(): number;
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
     * @returns {boolean} See signal().
     */
    publish(tag: string, ...args: any[]): boolean;
    /**
     * Sends a signal with a tag and arguments.
     * @param {string} tag - The signal tag.
     * @param {...any} args - Arguments for the signal.
     * @returns {boolean} true when the signal was handed to the open connection; false when it was
     *   dropped here (not connected, destroyed, or over the quota's maxMessageBytes). Nothing is
     *   queued for later. true does not mean that anyone received it.
     * @throws {TypeError} If tag is not a string.
     */
    signal(tag: string, ...args: any[]): boolean;
    /**
     * True when the server agreed to a capability on this connection.
     * @param {'SIGNAL_RESULT'|'SENDER'|'RX_SKIP_NOTICE'|'RESUME'} name
     * @returns {boolean}
     */
    can(name: "SIGNAL_RESULT" | "SENDER" | "RX_SKIP_NOTICE" | "RESUME"): boolean;
    /** sessionStorage key of this connection's resume key. */
    resumeStorageKey(): string;
    loadResume(): {
        id: Uint8Array<ArrayBuffer>;
        key: string;
    } | null;
    /**
     * With resume 'session': writes the key of this anonymous CID to sessionStorage now. The client does
     * this by itself when the page goes away (pagehide); a page that destroys its connections earlier
     * (in a beforeunload handler) calls it first, since destroy() stops the client's own watching.
     * Do not call it while the page stays: a tab duplicated then would take the same CID.
     * @returns {boolean} whether a key was written
     */
    saveResume(): boolean;
    watchResume(): void;
    unwatchResume(): void;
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
    deliver(tag: string, ...args: any[]): Promise<number>;
    signalResult(mid: any, code: any, count: any): any;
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
     * @returns {boolean} See signal(); false too when not logged in.
     * @throws {TypeError} If tag is not a string.
     */
    signal_e2e(tag: string, data: Buffer$1, key: string): boolean;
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
    presence(channel: string, handler?: Function): {
        members: Set<string>;
        count: number;
        complete: boolean;
        stop: Function;
    };
    _presenceSeq: any;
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

declare function pack(payload: any): Buffer<ArrayBufferLike>;

declare class CongRx extends Transform {
    /**
     * @param {import('stream').TransformOptions & { maxFrameSize?: number }} [options] Stream options.
     *   maxFrameSize: largest payload to buffer (default unlimited). A larger frame is
     *   skipped without buffering and reported by an 'oversize' event (payloadSize).
     */
    constructor(options?: stream.TransformOptions & {
        maxFrameSize?: number;
    });
    buffer: Buffer<ArrayBuffer>;
    frames: any[];
    rxi: number;
    rxi_zero: number;
    maxFrameSize: number;
    skipBytes: number;
    _transform(chunk: any, encoding: any, callback: any): void;
    addData(chunk: any): void;
}

declare class IOCongSocket extends IOCore {
    constructor(url: any);
    congRx: CongRx | null | undefined;
    keepConnection(): void;
    createConnection(url: any): void;
    onTCPSocketMessage(data: any): void;
    socket_send(data: any): boolean;
}

declare class IOWS extends IOCore {
    constructor(url: any);
    keepConnection(): void;
    createConnection(url: any): void;
    onWebSocketMessage(data: any): void;
    socket_send(data: any): boolean;
}

/**
 * Connections per public address, checked when a socket is accepted, before anything is sent:
 *  - new:    more than newPerAddressPerMin new connections in a window → refused until it ends
 *  - failed: failedPerAddressPerMin connections in a window that ended without a CID (a refused
 *            login, a Boho 2.x client, a broken or scanning client) → refused until it ends
 *  - open:   maxPerAddress connections open at once → further ones refused while they stay
 * Connections already open are never touched. Loopback, private and exempt addresses are not
 * counted (a proxy, a LAN, other servers). A refused connection is closed at once and costs no
 * key lookup; well-behaved clients reconnect later on their own.
 *
 * The limits object is read on every call, so a running server can adjust it.
 */
declare class AddressLimiter {
    /**
     * @param {() => object} getLimits returns the limits in force (see connectionLimits)
     * @param {{ onLimit?: (ip: string, reason: 'new' | 'failed' | 'open' | 'anonymous' | 'penalty', count: number, ms: number) => any }} [options]
     *   onLimit: called once when an address starts being limited (ms: for how long; 0 for 'open').
     */
    constructor(getLimits: () => object, { onLimit }?: {
        onLimit?: (ip: string, reason: "new" | "failed" | "open" | "anonymous" | "penalty", count: number, ms: number) => any;
    });
    getLimits: () => object;
    onLimit: ((ip: string, reason: "new" | "failed" | "open" | "anonymous" | "penalty", count: number, ms: number) => any) | null;
    addresses: Map<any, any>;
    refused: {
        new: number;
        failed: number;
        open: number;
    };
    rateLimited: number;
    penalties: number;
    /** An address that is never counted: loopback, private, or in connectionLimits.exempt. */
    exempt(ip: any): any;
    /** Is ip under an anonymous penalty now? Kept while the address has open connections. */
    penalized(ip: any, now?: number): boolean;
    /**
     * A new connection from ip: true to accept it (it is then counted as open; call closed() when it
     * ends), false to close it at once. Its reason is in lastRefusal.
     */
    admit(ip: any, now?: number): boolean;
    lastRefusal: any;
    /**
     * An accepted connection from ip ended. failed: it never got a CID (a refused login, a Boho 2.x
     * client, a broken client); too many of those in a window limit the address.
     */
    closed(ip: any, failed?: boolean, now?: number): void;
    /** Addresses limited now: [{ ip, reason, count, until }] (most first, at most limit), and those at maxPerAddress. */
    limited(limit?: number, now?: number): {
        ip: any;
        reason: any;
        count: any;
        until: any;
    }[];
    /**
     * A message of bytes from an address (anonymous-quota connections only; the caller decides): null when
     * it may pass, else the limit it went over ('msgPerAddressPerSec' | 'bytesPerAddressPerSec'). Token
     * buckets holding one second, kept on the address's entry while it has open connections.
     */
    takeRate(ip: any, bytes: any, now?: number, wallNow?: number): "msgPerAddressPerSec" | "bytesPerAddressPerSec" | null;
    /** Calls onLimit('anonymous') once per window for an address at maxAnonymousPerAddress. */
    noteAnonymousFull(ip: any, count: any): void;
    /** Open connections counted for an address (0 for an exempt one). */
    openCount(ip: any): any;
    #private;
}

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
declare class FileLogger {
    /**
     * @param {string} path
     * @param {{ maxBytes?: number, keep?: number, maxDays?: number, mode?: number }} [options] defaults: 10 MiB,
     *   5 old files, no age limit; mode: permissions of a new file (default by umask)
     */
    constructor(path: string, { maxBytes, keep, maxDays, mode }?: {
        maxBytes?: number;
        keep?: number;
        maxDays?: number;
        mode?: number;
    });
    path: string;
    maxBytes: number;
    keep: number;
    maxAgeMs: number;
    mode: number;
    startedAt: number;
    expireAt: number;
    file: number;
    ino: number;
    size: number;
    retryAt: number;
    dropped: number;
    /** maxDays: rotates a current file that is old enough and deletes old files that are too old. */
    expire(now?: number): void;
    /** Appends one line (a newline is added). Returns false when the line was dropped. */
    writeLine(line: any): boolean;
    /** Appends a text line, prefixed with the time (ISO 8601, UTC). */
    log(msg: any): boolean;
    /** Opens the path again, e.g. after logrotate moved the file without copytruncate. */
    reopen(): void;
    close(): void;
    #private;
}
/**
 * One JSON object per line ({"at": ISO time, ...record}), for jq and fail2ban. log(text) writes
 * {"at", "event": "note", "text"} so text callers keep working.
 */
declare class JsonLinesLogger extends FileLogger {
    write(record: any): boolean;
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
declare class ConnectionLog extends JsonLinesLogger {
    constructor(path: any, options?: {});
    run: string;
    silentMs: any;
    waiting: Map<any, any>;
    timer: NodeJS.Timeout;
    ready(remote: any, cidReq: any): void;
    sweep(now?: number): void;
    closed(remote: any, reason: any): void;
    /** Ends the silent checks. Lines of connections that close later are still written. */
    stop(): void;
    #private;
}

declare class AnonymousCid {
    /**
     * @param {object} manager
     * @param {{ mode: string, secret: string|Uint8Array|null, resume: boolean, graceMs: number,
     *   maxReservedPerAddress: number|null }} options  checked by the Server
     */
    constructor(manager: object, options: {
        mode: string;
        secret: string | Uint8Array | null;
        resume: boolean;
        graceMs: number;
        maxReservedPerAddress: number | null;
    });
    manager: object;
    mode: string;
    secret: Buffer<ArrayBuffer> | null;
    resume: boolean;
    graceMs: number;
    maxReservedPerAddress: number | null;
    nextIndex: Map<any, any>;
    reservations: Map<any, any>;
    waiting: Map<any, any>;
    counters: {
        issued: number;
        resumed: number;
        resumeFailed: number;
        expired: number;
    };
    timer: NodeJS.Timeout | null;
    /** CAPS bits this adds to what the server offers. */
    get caps(): 0 | 8;
    /** A CID for this connection from its address, or null (not IPv4, or every index is taken): the caller issues a random one. */
    issue(remote: any): string | null;
    /**
     * After CID_RES: a resume key for an anonymous connection that asked for it and holds an address CID.
     * The key itself is not kept, only what Boho derives from it.
     */
    sendKey(remote: any): void;
    reserved(cid: any): boolean;
    /**
     * A login whose ID starts with '?'. True: the connection now holds its old CID (remote.resumed) and
     * AUTH_RES was sent. False: nothing changed; the caller answers AUTH_FAIL at once.
     */
    tryResume(remote: any, authReq: any): boolean;
    failed(): boolean;
    /**
     * The connection that owned a reserved CID closed: the reservation waits graceMs for it to come
     * back. retainedTags: the CID tags it had retained; their channels keep their subscribers
     * meanwhile and go when the reservation ends.
     * @returns {boolean} true when the CID stays reserved
     */
    release(remote: any, retainedTags: any): boolean;
    /** Ends a reservation and removes the CID channels kept for it. */
    drop(cid: any): void;
    sweep(now?: number): void;
    close(): void;
}

/**
 * The tags all hosts of one server have claimed. Patterns never overlap, so a tag matches at most one.
 */
declare class HostTable {
    exact: Map<any, any>;
    prefixes: any[];
    hosts: Map<any, any>;
    get size(): number;
    add(host: any, entries: any): void;
    remove(host: any): void;
    match(tag: any): any;
    remoteClosed(remote: any, ownsCid: any): void;
}
/**
 * Game logic (or any server-side logic) inside the server process. Created by server.host().
 *
 * Events:
 *   'message' (from, tag, ...args)  a client signal to one of the inbound tags. from is the
 *                                   server's view of the sender (never anything in the payload).
 *   'leave' (from, reason)          a participant's connection closed (it no longer has its CID)
 *   'error' (error)                 a 'message' or 'leave' handler threw
 *   'close' ()                      the host was closed
 */
declare class Host extends EventEmitter$1<[never]> {
    static from(remote: any): any;
    constructor(manager: any, name: any, options?: {});
    name: string;
    manager: any;
    fanout: any;
    retainTags: any;
    retainBytes: any;
    retainOwnerKey: string;
    ownChannels: {
        kind: string;
        host: Host;
        pattern: string;
        text: string;
        prefix: boolean;
        unicast: boolean;
    }[];
    closed: boolean;
    /** @type {Map<string, Readonly<object>>} cid -> from, connections that sent to this host */
    _participants: Map<string, Readonly<object>>;
    /** cid -> { inputs, firstAt, lastAt }: activity of each participant, for the dashboard */
    _activity: Map<any, any>;
    counters: {
        inbound: number;
        rejected: number;
        denied: number;
        published: number;
        delivered: number;
        sent: number;
        joins: number;
        leaves: number;
        errors: number;
        handlerMs: number;
    };
    handlerMaxMs: number;
    reported: {};
    _journal: any[];
    _journalSeq: number;
    _loops: Set<any>;
    /** Connections that have sent to this host and are still online: cid -> from. */
    get participants(): Map<string, object>;
    /** Stop tracking a participant; no 'leave' is emitted for it (until it sends again). */
    forget(cid: any): boolean;
    /**
     * Publish to one of the host's own channel tags. A tag with '$' is also retained, owned by the
     * host. Returns the number of connections it was delivered to.
     */
    publish(tag: any, ...args: any[]): any;
    /**
     * Send to one connection. It receives '@' + topic. Returns false when the CID is not online
     * or its receive buffer is too small for the message.
     */
    to(cid: any, topic: any, ...args: any[]): boolean;
    /**
     * Values to show on the server dashboard ("game" panel), e.g. { round: 3, players: 8 }.
     * Merged into the last report; a key set to null is removed. Numbers, short strings and booleans,
     * at most 20 keys.
     */
    report(values: any): this;
    /**
     * Run fn(now) every intervalMs, like setInterval, and measure it for the dashboard: the gap between
     * ticks and how long each tick took. A throwing tick is reported as an 'error' and the loop goes on.
     * Returns a stop function; close() stops every loop.
     */
    loop(intervalMs: any, fn: any): () => void;
    /** Timing of the loops started with loop(): target, ticks, gap p50/p99 and step average/max (ms). */
    loopStats(): {
        intervalMs: any;
        ticks: any;
        gapP50: any;
        gapP99: any;
        gapMax: number;
        stepAvg: number;
        stepMax: number;
    }[];
    /** Participants with their activity: [{ from, inputs, firstAt, lastAt }]. */
    activity(): any[];
    /** Notable events after sequence `after`: [{ seq, at, kind: 'join'|'leave'|'denied'|'error', ... }]. */
    journal(after?: number): any[];
    _note(kind: any, data: any): void;
    _denied(remote: any, tag: any): void;
    _failed(error: any): void;
    /** Release the tags (they become ordinary channels again) and the host's retained values. */
    close(): void;
    _open(): void;
    _receive(remote: any, tag: any, message: any): boolean;
    _remoteClosed(remote: any): void;
    _emitSafely(name: any, ...args: any[]): void;
}

declare class Metrics {
    constructor(manager: any);
    manager: any;
    previous: {
        time: number;
        counters: any;
    } | null;
    close(): void;
    snapshot(): {
        at: number;
        connections: {
            total: any;
            authenticated: number;
            anonymous: number;
            websocket: number;
            tcp: number;
        };
        channels: any;
        retained: {
            channel: any;
            bytes: any;
        };
        counters: any;
        memory: {
            rss: number;
            heapUsed: number;
        };
    };
    summaryLine(now?: number): string;
    oneline(): {
        lastSSID: any;
        remotes: any;
        channels: any;
        txBytes: any;
        rxBytes: any;
    };
    getRemotes(): string[];
    getCIdList(): any[];
    getChannelList(): any[];
    getSubscribers(ch: any): any[];
    getRemoteByCId(cid: any, mode?: number): {
        ip: any;
        id: any;
        ssid: any;
        cid: any;
        uid: any;
        uptime: number;
        tx: any;
        rx: any;
        txBytes: any;
        rxBytes: any;
        nick?: undefined;
        isSecure?: undefined;
        isAuth?: undefined;
        encMode?: undefined;
        channels?: undefined;
        retain?: undefined;
        result?: undefined;
    } | {
        ip: any;
        uptime: number;
        nick: any;
        ssid: any;
        id?: undefined;
        cid?: undefined;
        uid?: undefined;
        tx?: undefined;
        rx?: undefined;
        txBytes?: undefined;
        rxBytes?: undefined;
        isSecure?: undefined;
        isAuth?: undefined;
        encMode?: undefined;
        channels?: undefined;
        retain?: undefined;
        result?: undefined;
    } | {
        ip: any;
        uptime: number;
        nick: any;
        ssid: any;
        isSecure: any;
        isAuth: any;
        encMode: any;
        id?: undefined;
        cid?: undefined;
        uid?: undefined;
        tx?: undefined;
        rx?: undefined;
        txBytes?: undefined;
        rxBytes?: undefined;
        channels?: undefined;
        retain?: undefined;
        result?: undefined;
    } | {
        ip: any;
        uptime: number;
        channels: any[];
        retain: any[];
        id?: undefined;
        ssid?: undefined;
        cid?: undefined;
        uid?: undefined;
        tx?: undefined;
        rx?: undefined;
        txBytes?: undefined;
        rxBytes?: undefined;
        nick?: undefined;
        isSecure?: undefined;
        isAuth?: undefined;
        encMode?: undefined;
        result?: undefined;
    } | {
        result: string;
        ip?: undefined;
        id?: undefined;
        ssid?: undefined;
        cid?: undefined;
        uid?: undefined;
        uptime?: undefined;
        tx?: undefined;
        rx?: undefined;
        txBytes?: undefined;
        rxBytes?: undefined;
        nick?: undefined;
        isSecure?: undefined;
        isAuth?: undefined;
        encMode?: undefined;
        channels?: undefined;
        retain?: undefined;
    } | undefined;
}

declare class Manager {
    constructor(server: any, authManager: any);
    server: any;
    pingPeriod: any;
    pingGrace: any;
    counters: {
        rxMessages: number;
        rxBytes: number;
        txMessages: number;
        txBytes: number;
        publishes: number;
        deliveryAttempts: number;
        quotaExcluded: number;
        oversizeRejected: number;
        rateLimited: number;
        peerRxLimitSkipped: number;
        subscriptionsRejected: number;
        quotaNotices: number;
        addressRateLimited: number;
        deliveriesLimited: number;
        policyDenied: number;
        hostInbound: number;
        hostRejected: number;
        hostDenied: number;
        connectionsRefused: number;
        retainRefused: number;
        retainSharedRefused: number;
        anonymousRefused: number;
        heartbeatClosed: number;
        slowPeerClosed: number;
        coalesceHeld: number;
        coalesceReplaced: number;
    };
    slowPeers: Set<any>;
    slowPeerTimer: any;
    addressLimiter: AddressLimiter;
    authManager: any;
    connectionLogger: ConnectionLog | null;
    attackLogger: FileLogger | undefined;
    remotes: Set<any>;
    cid2remote: Map<any, any>;
    anonymousCids: AnonymousCid | null;
    accountConnectionCounts: Map<any, any>;
    retain_messages: Map<any, any>;
    retain_owner: Map<any, any>;
    retainOwners: Map<any, any>;
    retainExpiry: Map<any, any>;
    retainBytes: number;
    retainAnonymousBytes: number;
    retainAnonymousChannelTags: number;
    retainGroups: Map<any, any>;
    addressRemotes: Map<any, any>;
    channel_map: Map<any, any>;
    hosts: HostTable;
    CHANNEL_PREFIX: string;
    CID_PREFIX: string;
    metrics: Metrics;
    lastSSID: number;
    pingGroups: Set<any>[];
    nextPingGroup: number;
    pingGroupCursor: number;
    heartbeatPending: Map<any, any>;
    pingTickMs: number;
    heartbeatStopped: boolean;
    pingIntervalID: NodeJS.Timeout;
    statsIntervalID: NodeJS.Timeout | undefined;
    get retainOptions(): any;
    get quotas(): any;
    get anonymousQuota(): any;
    accountConnections(uid: any): any;
    addAccountConnection(remote: any, uid: any): void;
    /**
     * Replace the delivery policy of the connected, owned device with this CID (see deliveryPolicy.js);
     * the next unicast to it already uses the new one. A new login reads the stored policy again.
     * Returns false when no such connection is here or it has no owner (never filtered).
     * Throws on an invalid policy, so a caller cannot install one by mistake.
     */
    setDeliveryPolicy(cid: any, policy: any): boolean;
    /**
     * Count a message a delivery policy kept from `other` (unicast from it, or a publication to it) and,
     * when someone listens, emit 'delivery:denied' on the server with what the server knows of both:
     * { kind: 'unicast' | 'publish', cid, did, owner, other: { cid, uid, ip, authenticated }, at }.
     * An anonymous connection's CID is not reported (random per connection).
     */
    deliveryDenied(device: any, other: any, kind: any): void;
    removeAccountConnection(remote: any): void;
    heartbeatTick(): void;
    /** A socket from ip is being accepted: false when a per-address limit refuses it (close it then). */
    admitConnection(ip: any): boolean;
    /**
     * An anonymous connection is about to signal or subscribe for the first time: true when its
     * address has a place for it (it then counts until it logs in or closes). Otherwise it is told once
     * (quota_exceeded), what it sends is dropped, and it is closed after auth.failCloseMs unless it has
     * logged in by then: closing at once would only make it reconnect at once.
     */
    admitAnonymous(remote: any): boolean;
    onAddressLimit(ip: any, reason: any, count: any, ms: any): void;
    addRemote(socket: any, req: any): void;
    /**
     * Another connection takes over this one's CID (a duplicate login, a resume): it is closed and leaves
     * its channels now. Its socket may end much later (a network that went silent sends no close), and
     * presence watchers would then hear '-cid' after the new connection's '+cid'.
     */
    replaceRemote(old: any): void;
    removeRemote(remote: any): void;
    serverSignal(obj: any): void;
    getSignalTag(buffer: any): string;
    getNewSignalTagMessage(buffer: any, newTag: any): Buffer<ArrayBuffer> | null;
    deligateSignal(remote: any, tag: any, ...args: any[]): void;
    adminSignal(cid: any, message: any): "no cid" | undefined;
    serverSignalTo(tag: any, ...args: any[]): "no cid" | undefined;
    sender(tag: any, remote: any, message: any, tagBytes: any): (string | number)[];
    deliver(tag: any, message: any, fanout: any, publisher?: null): number | null;
    get slowPeerOptions(): any;
    holdForSlowPeer(remote: any, key: any, message: any, limit: any): boolean;
    flushSlowPeer(remote: any, limit?: any): boolean | undefined;
    watchSlowPeer(remote: any): void;
    hostPublish(host: any, tag: any, message: any): number;
    retainScope(remote: any): Readonly<{
        anonymous: false;
        groupKey: null;
    }> | {
        anonymous: boolean;
        groupKey: string | null;
    };
    chargeRetain(scope: any, bytes: any, channelTags: any): void;
    retainSharedFits(scope: any, size: any, freed: any, oldScope: any, newChannelTag: any, remote: any): boolean;
    retainRefused(remote: any, shared: any): void;
    retainCopy(message: any): Buffer<ArrayBuffer>;
    storeCidRetain(key: any, message: any, remote: any): void;
    clearCidRetains(remote: any): void;
    releaseAddress(remote: any): void;
    retainOwner(key: any, scope?: Readonly<{
        anonymous: false;
        groupKey: null;
    }>): any;
    storeChannelRetain(tag: any, message: any, remote: any, host?: null): void;
    orphanChannelRetains(remote: any): void;
    expireChannelRetains(now?: number): void;
    dropChannelRetain(tag: any): void;
    releaseChannelRetain(tag: any, size: any): void;
    subscribe(chArr: any, remote: any): any;
    get presenceOptions(): any;
    /** A channel's member-list tag or key: ends with '$who' and is not a CID tag ('cid@topic'). */
    isWhoTag(tag: any): any;
    /** The tag clients use for a channel key: 'CH:room' → 'room', '<home>#x' → '#x'. */
    userTag(key: any): any;
    /** To the watchers of a channel (subscribers of its '$who'): '+cid' or '-cid', or '*<n>' over maxList. */
    presenceChange(key: any, remote: any, sign: any, cid?: any): void;
    /** A connection got another CID (login() on an anonymous one) and keeps its channels: '-old', '+new'. */
    presenceRename(remote: any, oldCid: any): void;
    /** To one new watcher: '=cid,cid' (continued with '&cid,…' past 200 bytes or its receive limit), or '*<n>'. */
    sendPresenceList(whoKey: any, remote: any): void;
    unsubscribe(chArr: any, remote: any): void;
    anonymousCidRandom(size: any): Buffer<ArrayBuffer>;
    issueAnonymousCid(remote?: null): string | null;
    closeRemoteByCId(cid: any): 0 | 1;
    close(): void;
}

declare class ServerStats {
    constructor(server: any, { onSample }?: {
        onSample?: null | undefined;
    });
    server: any;
    onSample: any;
    base: any;
    counters: {
        opened: number;
        closed: number;
        authFailed: number;
    };
    onState: (_peer: any, _previous: any) => void;
    delay: perf_hooks.IntervalHistogram;
    cpu: NodeJS.CpuUsage;
    elu: perf_hooks.EventLoopUtilization;
    previousAt: number;
    previous: {
        opened: number;
        closed: number;
        authFailed: number;
    };
    timer: NodeJS.Timeout;
    sample(): void;
    value: {
        at: number;
        total: any;
        authenticated: number;
        anonymous: number;
        websocket: number;
        transports: {
            websocket: {
                total: number;
                authenticated: number;
            };
            tcp: {
                total: number;
                authenticated: number;
            };
        };
        hostAvailableBytes: number | null;
        hostTotalBytes: number;
        channels: any;
        states: {};
        queuedBytes: number;
        maxQueuedBytes: number;
        txQueuePeakBytes: number;
        txWriteFalseCount: number;
        txDrainMaxMs: number;
        txBlockedConnections: number;
        txBlockedMaxMs: number;
        counters: {
            opened: number;
            closed: number;
            authFailed: number;
        };
        rates: {
            [k: string]: number;
        };
        rss: number;
        heapUsed: number;
        cpuPercent: number;
        eventLoopUtilization: number;
        eventLoopP99Ms: number;
        quota: {
            anonymous: any;
            profiles: any;
        };
    } | undefined;
    dispose(): void;
}

/**
 * The server dashboard: a web page (options.path) that shows the server and its hosts live.
 * It talks to the page through IOSignal itself: viewers send 'hello' to DASHBOARD.IN, a host checks
 * access, and every second it sends the latest sample to each viewer with host.to().
 *
 * options (all optional):
 *   path:           '/dashboard'
 *   access:         'open' | { token: '...' } | { login: { roles: ['admin'], cids: [] } }
 *   panels:         panels shown first (DASHBOARD_PANELS); viewers can switch them
 *   history:        seconds kept for the charts (default 300, 10-3600)
 *   maxViewers:     default 20
 *   showIdentities: show participant CIDs and names (default: true unless access is 'open')
 *   links:          [{ label, href }] links in the page header to other pages of the server, e.g.
 *                   [{ label: 'Devices', href: '/' }]; href is a path on this server
 *   cidHref:        a path with {cid} that a shown CID links to, e.g. '/#{cid}' (needs showIdentities)
 *
 * dashboard.panel(id, { title, columns, rows }) adds a table of the application's own data, such as
 * the processes it runs; rows() is called once a second while someone watches.
 */
declare class Dashboard {
    constructor(server: any, options?: {});
    path: string;
    access: {
        mode: string;
        hash?: undefined;
        roles?: undefined;
        cids?: undefined;
    } | {
        mode: string;
        hash: NonSharedBuffer;
        roles?: undefined;
        cids?: undefined;
    } | {
        mode: string;
        roles: any[];
        cids: Set<any>;
        hash?: undefined;
    };
    panels: any[];
    history: any;
    maxViewers: any;
    showIdentities: any;
    links: {
        label: any;
        href: any;
    }[];
    cidHref: any;
    custom: Map<any, any>;
    server: any;
    startedAt: number;
    viewers: Map<any, any>;
    publicSeen: boolean;
    series: any[];
    lastHostCounters: Map<any, any>;
    lastJournal: Map<any, any>;
    events: any[];
    host: any;
    stats: ServerStats;
    /** Whether this viewer (the server's view of it) may watch. */
    allowed(from: any, msg: any): boolean;
    /**
     * Adds a table panel of the application's own data; viewers who are watching get it at once.
     * Cells are shown as text.
     * @param {string} id panel id: a-z, 0-9, '-' (not one of DASHBOARD_PANELS)
     * @param {{ title: string, columns: string[], rows: () => any[][] }} panel
     */
    panel(id: string, { title, columns, rows }: {
        title: string;
        columns: string[];
        rows: () => any[][];
    }): this;
    /** Removes a panel added with panel(). */
    removePanel(id: any): boolean;
    /**
     * Serves the page (GET path) and the browser client (path + '/io.js'). Returns true when it
     * answered. A Server with `port` calls it itself; with your own httpServer call it first in
     * your request handler: if (server.dashboard.handle(req, res)) return
     */
    handle(req: any, res: any): boolean;
    close(): void;
    #private;
}

declare class Server extends EventEmitter$1<[never]> {
    /**
     * @param {object} options Server configuration.
     *   options.localAuth: login without a key list, for local testing. 'idKey' (key = ID) or
     *   { mode: 'idKey' | 'sharedKey', key, role, quota } (see LocalKeyProvider); the CID is the ID.
     *   Cannot be combined with authManager.
     *   Every other setting is this Server's own: given here, else the serverOption default, which is
     *   never modified. Nested groups (security, retain, quotas) are merged over their defaults;
     *   unknown or removed names are errors.
     *   options.heartbeatInterval: ms between liveness checks (default 50000).
     *   options.heartbeatGrace: extra ms a peer has to answer before it is closed (default 5000).
     *   options.trustProxy: when X-Forwarded-For/-Proto are used. 'private' (default) only from a
     *   loopback/private peer, true always, false never, or N trusted proxy hops.
     *   options.maxPayload: largest WebSocket message and CongSocket frame in bytes (default 32 MiB).
     *   options.maxBufferedBytes: close a peer whose unsent data exceeds this (default 64 MiB).
     *   options.membersOnly: only authenticated connections may send signals or subscribe.
     *   options.capabilities: { signalResult, sender, rxSkipNotice } protocol features offered to
     *   clients that ask for them (all true by default).
     *   options.connectionLimits: { newPerAddressPerMin, failedPerAddressPerMin, maxPerAddress,
     *   msgPerAddressPerSec, bytesPerAddressPerSec, windowMs, exempt } per public address, merged over
     *   serverOption.connectionLimits (all 0 = off by default); false turns them off.
     *   A connection over a limit is closed when accepted (WebSocket code 1013); see AddressLimiter.
     *   options.logMessages: log each received message after decryption: type and tag, never the payload.
     *   options.logStats: print a one-line summary every N ms (>= 1000; 0 = off); see stats().
     *   options.security: { maxClockSkewMs, authChallengeMaxAgeMs, maxReplayEntries, requireEncryption }.
     *   options.retain: retained message limits, see serverOption.retain (budgets null = unlimited by
     *   default); adjustable later on server.retain.
     *   options.quotas: quota profiles named by the operator { name: { maxMessageBytes, fanout, msgPerSec,
     *   bytesPerSec, maxConnections, maxSubscriptions, deliveriesPerSec } }; none by default. A missing
     *   limit or null is unlimited. Adjustable later on server.quotas. The client is told its maxMessageBytes.
     *   options.anonymousQuota: the profile of a connection that has not authenticated (default null:
     *   unlimited). Logins use BohoAuth resolveQuota or their key entry's quota (none: unlimited).
     *   options.deliveryPolicy: the policy of an owned device that has none stored: a mode ('home',
     *   'allowlist', 'denylist', 'open') or a whole policy (see deliveryPolicy.js); default null (open).
     *   options.duplicateLogin: 'keepOld' | 'keepNew' for this Server's connections; overrides the auth
     *   manager's own policy without changing it, so an auth manager can be shared between servers.
     *   options.dashboard: true or { path, access, panels, history, maxViewers, showIdentities } shows a live
     *   status page of the server and its hosts (see Dashboard.js); off by default. With `port` the Server
     *   serves it itself; with your own httpServer call server.handle(req, res) in its handler.
     *   options.healthPath: path of the health check, answered with 200 {"status":"ok"} while the server
     *   runs and 503 while it closes (default '/healthz'; false turns it off). With `port` the Server
     *   answers it itself; with your own httpServer call server.handle(req, res).
     *   A failed listen (e.g. EADDRINUSE) is emitted as 'error'.
     * @param {any} [authManager] Optional authentication manager.
     */
    constructor(options: object, authManager?: any);
    security: any;
    retain: any;
    quotas: {};
    anonymousQuota: any;
    deliveryPolicy: Readonly<{
        v: number;
        mode: any;
        anonymous: any;
        publish: any;
        allow: {
            cids: any[];
            uids: any[];
        };
        deny: {
            cids: any[];
            uids: any[];
        };
    } | null>;
    heartbeatInterval: any;
    heartbeatGrace: any;
    maxPayload: any;
    maxBufferedBytes: any;
    logMessages: boolean;
    logStats: any;
    trustProxy: any;
    membersOnly: boolean;
    presence: any;
    slowPeer: any;
    capabilities: any;
    anonymousCid: any;
    connectionLimits: any;
    serviceNames: Set<any>;
    services: Map<any, any>;
    hosts: Set<any>;
    wss: any;
    port: number | null;
    congPort: number | null;
    duplicateLogin: any;
    httpServer: any;
    wsPath: any;
    healthPath: any;
    closing: boolean;
    manager: Manager;
    dashboard: Dashboard | null;
    serverCountToListen: number;
    listeningServerCount: number;
    startWSServer(): void;
    ownHttp: http.Server<typeof http.IncomingMessage, typeof http.ServerResponse> | undefined;
    startCongServer(): void;
    congServer: any;
    onListenerError(name: any, err: any): void;
    /**
     * Current server state, for monitoring. counters are cumulative since the server started
     * (rates are the reader's to compute from two snapshots). Enumerates connections once.
     * @returns {{ at: number, connections: { total: number, authenticated: number, anonymous: number,
     *   websocket: number, tcp: number }, channels: number, retained: { channel: number, bytes: number },
     *   counters: { rxMessages: number, rxBytes: number, txMessages: number, txBytes: number,
     *   publishes: number, deliveryAttempts: number, quotaExcluded: number, peerRxLimitSkipped: number },
     *   memory: { rss: number, heapUsed: number } }}
     */
    stats(): {
        at: number;
        connections: {
            total: number;
            authenticated: number;
            anonymous: number;
            websocket: number;
            tcp: number;
        };
        channels: number;
        retained: {
            channel: number;
            bytes: number;
        };
        counters: {
            rxMessages: number;
            rxBytes: number;
            txMessages: number;
            txBytes: number;
            publishes: number;
            deliveryAttempts: number;
            quotaExcluded: number;
            peerRxLimitSkipped: number;
        };
        memory: {
            rss: number;
            heapUsed: number;
        };
    };
    /**
     * Server-side logic (a game, a room) in this process. Signals clients send to the inbound tags go
     * to the host only, with the server's view of the sender; clients cannot send to the tags it owns.
     * @param {string} name 1-64 characters of A-Z a-z 0-9 _ . -
     * @param {{ inbound: string[], own?: string[], fanout?: number|null,
     *   retain?: { tags?: number, bytes?: number } }} options
     *   inbound: channel tags clients send to the host (a trailing '*' is a prefix). Not relayed.
     *   own: channel tags only the host publishes, and '@topic' unicast topics only the host sends.
     *   fanout: most subscribers one publish reaches (default null: all).
     *   retain: budget of the host's retained ('$') values (default: retain.tagsPerOwner/bytesPerOwner).
     * @returns {Host}
     */
    host(name: string, options: {
        inbound: string[];
        own?: string[];
        fanout?: number | null;
        retain?: {
            tags?: number;
            bytes?: number;
        };
    }): Host;
    /**
     * RPC service register.
     * service: service_name <string>
     * service_module <function module|class instance>
     * return this
     */
    attach(service: any, service_module: any): this;
    /**
     * Answers the Server's own HTTP requests: the health check (healthPath) and the dashboard pages.
     * Returns true when it answered. A Server with `port` calls it itself; with your own httpServer call
     * it first in your request handler: if (server.handle(req, res)) return
     * @param {import('node:http').IncomingMessage} req
     * @param {import('node:http').ServerResponse} res
     * @returns {boolean}
     */
    handle(req: node_http.IncomingMessage, res: node_http.ServerResponse): boolean;
    /**
     * @param {() => void} [callback] Called when the server has closed.
     */
    close(callback?: () => void): void;
}

declare namespace serverOption {
    export let heartbeatInterval: number;
    export let heartbeatGrace: number;
    export let maxPayload: number;
    export let trustProxy: string;
    export let maxBufferedBytes: number;
    export let membersOnly: boolean;
    export namespace presence {
        let enabled: boolean;
        let maxList: number;
    }
    export namespace slowPeer {
        let coalesceBytes: number;
    }
    export namespace capabilities {
        let signalResult: boolean;
        let sender: boolean;
        let rxSkipNotice: boolean;
    }
    export namespace anonymousCid {
        let mode: string;
        let secret: null;
        let resume: boolean;
        let graceMs: number;
        let maxReservedPerAddress: null;
    }
    export namespace connectionLimits {
        let newPerAddressPerMin: number;
        let failedPerAddressPerMin: number;
        let maxPerAddress: number;
        let msgPerAddressPerSec: number;
        let bytesPerAddressPerSec: number;
        let msgBurstPerAddress: number;
        let maxAnonymousPerAddress: number;
        let anonymousPenaltyCount: number;
        let anonymousPenaltyMs: number;
        let windowMs: number;
        let exempt: never[];
    }
    export let logMessages: boolean;
    export let logStats: number;
    export namespace security {
        let maxClockSkewMs: number;
        let authChallengeMaxAgeMs: number;
        let maxReplayEntries: number;
        let requireEncryption: boolean;
    }
    export let quotas: {};
    export let anonymousQuota: null;
    export let deliveryPolicy: null;
    export namespace retain {
        let enabled_1: boolean;
        export { enabled_1 as enabled };
        export let limitSize: null;
        export let limitCounter: null;
        export let tagsPerOwner: null;
        export let bytesPerOwner: null;
        export let anonymousGraceMs: number;
        export let bytesPerConnection: null;
        export let bytesTotal: null;
        export let bytesPerAddress: null;
        export let channelTagsPerAddress: null;
        export let bytesAnonymous: null;
        export let channelTagsAnonymous: null;
    }
    export namespace fileLogger {
        namespace connection {
            let use: boolean;
            let path: string;
            let maxBytes: number;
            let keep: number;
            let maxDays: number;
        }
        namespace auth {
            let use_1: boolean;
            export { use_1 as use };
            let path_1: string;
            export { path_1 as path };
            export let level: string;
            let maxBytes_1: number;
            export { maxBytes_1 as maxBytes };
            let keep_1: number;
            export { keep_1 as keep };
            let maxDays_1: number;
            export { maxDays_1 as maxDays };
        }
        namespace attack {
            let use_2: boolean;
            export { use_2 as use };
            let path_2: string;
            export { path_2 as path };
            let maxBytes_2: number;
            export { maxBytes_2 as maxBytes };
            let keep_2: number;
            export { keep_2 as keep };
            let maxDays_2: number;
            export { maxDays_2 as maxDays };
        }
    }
    export namespace auth_1 {
        let failDelay: number;
        let failCloseMs: number;
        let maxFailuresPerConnection: number;
        let maxFailuresPerAddress: number;
        let failureWindowMs: number;
        let summaryMs: number;
        let duplicateLogin: string;
    }
    export { auth_1 as auth };
    export namespace debug {
        let slow: boolean;
        let delay: number;
        let showAuthInfo: boolean;
    }
}

declare function isPrivateIP(ip: any): boolean;
declare function numberWithCommas(x: any): any;
declare function getIPv4HexString(ipStr: any): string;
declare function getLocalAddress(): string;
declare function checkLoginId(id: any): string;
declare function delay(ms: any): Promise<any>;

declare class FileKeyProvider {
    constructor(_path: any);
    AUTH: Map<any, any>;
    path: string;
    loadAuthInfoFile_JS(path: any): void;
    loadAuthInfoFile_JSON(path: any): void;
    getAuth(id: any): Promise<any>;
    getAuthIdList(): Promise<any[]>;
    addAuth(id: any, keyStr: any, cid: any, role: any, quota: any): void;
}

declare class RedisKeyProvider {
    constructor(redisClient: any);
    redis: any;
    getAuth(id: any): Promise<any>;
    getAuthIdList(): Promise<any>;
    scanKeys(pattern: any): Promise<any>;
    addAuth(id: any, keyStr: any, cid: string | undefined, role: any, quota: any): Promise<any>;
    delAuth(id: any): Promise<any>;
    save(id: any): Promise<any>;
}

declare class StringKeyProvider {
    constructor(authInfo: any);
    AUTH: Map<any, any>;
    getAuth(id: any): Promise<any>;
    getAuthIdList(): Promise<any[]>;
    addAuth(id: any, keyStr: any, cid: any, role: any, quota: any): void;
}

declare class LocalKeyProvider {
    /**
     * @param {'idKey' | { mode: 'idKey' | 'sharedKey', key?: string,
     *   role?: 'device' | 'service' | 'admin', quota?: string }} options
     *   A string is the mode alone.
     */
    constructor(options: "idKey" | {
        mode: "idKey" | "sharedKey";
        key?: string;
        role?: "device" | "service" | "admin";
        quota?: string;
    });
    mode: "idKey" | "sharedKey";
    role: "device" | "service" | "admin";
    quota: string | undefined;
    sharedKey: string | null;
    getAuth(id: any): Promise<{
        quota?: string | undefined;
        key: string;
        cid: any;
        role: "device" | "service" | "admin";
    } | undefined>;
}

declare function checkPermission$1(remote: any): boolean;
/**
 * client api call example:  await io.call('reply','echo','hello')
 */
declare function echo(remote: any, req: any): Promise<void>;
/**
 * client api call example:  await io.call('reply','date')
 */
declare function date(remote: any, req: any): Promise<void>;
/**
 * client api call example:  await io.call('reply','unixtime')
 */
declare function unixtime(remote: any, req: any): Promise<void>;
declare const commands$1: string[];

declare const replyService_date: typeof date;
declare const replyService_echo: typeof echo;
declare const replyService_unixtime: typeof unixtime;
declare namespace replyService {
  export {
    checkPermission$1 as checkPermission,
    commands$1 as commands,
    replyService_date as date,
    replyService_echo as echo,
    replyService_unixtime as unixtime,
  };
}

declare function checkPermission(remote: any): boolean;
declare function call(remote: any, req: any): Promise<void>;
declare const commands: string[];

declare const sudoService_call: typeof call;
declare const sudoService_checkPermission: typeof checkPermission;
declare const sudoService_commands: typeof commands;
declare namespace sudoService {
  export {
    sudoService_call as call,
    sudoService_checkPermission as checkPermission,
    sudoService_commands as commands,
  };
}

declare class RedisService {
    /**
     * @param {object} redisClient
     * @param {'anonymous' | 'device' | 'service' | 'admin'} [minRole='service'] lowest role allowed;
     *   'anonymous' allows every connection.
     */
    constructor(redisClient: object, minRole?: "anonymous" | "device" | "service" | "admin");
    redisClient: object;
    minRole: "anonymous" | "device" | "service" | "admin";
    commands: string[];
    checkPermission(remote: any, req: any): boolean;
    call(remote: any, req: any): Promise<void>;
}

declare function getSignalPack(tag: any, ...args: any[]): Buffer<ArrayBufferLike>;
declare function parsePayload(args: any): {
    type: number;
    buffer: Uint8Array<ArrayBuffer> | Buffer<ArrayBufferLike> | null | undefined;
};
declare function getPayloadFromSignalPack(signalPack: any): any;

/** True if the remote is authenticated with this role or a higher one ('anonymous': always). */
declare function hasRole(remote: any, role: any): boolean;
/**
 * Default quota profile of a login: the key entry's quota, else null (unlimited). The Server defines
 * no profiles by default; an operator who wants limits names them and gives resolveQuota (2026-11-29;
 * before that a device got 'basic').
 */
declare function defaultQuota(authInfo: any, role: any): any;
/**
 * Failed logins in a time window: counts by kind, address and login ID, reported once when the
 * window ends. Nothing runs while no login fails (the window starts with its first failure).
 */
declare class AuthFailureSummary {
    /** @param {{ windowMs: () => number, onSummary: (summary: object) => any }} options */
    constructor({ windowMs, onSummary }: {
        windowMs: () => number;
        onSummary: (summary: object) => any;
    });
    windowMs: () => number;
    onSummary: (summary: object) => any;
    last: {
        total: number | undefined;
        kinds: {
            [k: string]: any;
        };
        ips: number;
        topIps: any[];
        ids: number;
        topIds: any[];
        seq: number;
        since: number;
        until: number;
    } | null;
    recent: any[];
    seq: number;
    /** The window in progress, as a summary without until; null while no login has failed in it. */
    current(): {
        since: number;
        total: number | undefined;
        kinds: {
            [k: string]: any;
        };
        ips: number;
        topIps: any[];
        ids: number;
        topIds: any[];
    } | null;
    since: number | undefined;
    total: number | undefined;
    kinds: Map<any, any> | undefined;
    ips: Map<any, any> | undefined;
    ids: Map<any, any> | undefined;
    otherIps: number | undefined;
    otherIds: number | undefined;
    timer: NodeJS.Timeout | null | undefined;
    add(kind: any, ip: any, id: any): void;
    /** Ends the window now: returns its summary (null when nothing failed) and reports it. */
    flush(): {
        total: number | undefined;
        kinds: {
            [k: string]: any;
        };
        ips: number;
        topIps: any[];
        ids: number;
        topIds: any[];
        seq: number;
        since: number;
        until: number;
    } | null;
    close(): void;
    #private;
}
declare const ROLES: string[];
declare class BohoAuth {
    /**
     * @param {object} keyProvider
     * @param {{ duplicateLogin?: 'keepOld' | 'keepNew', onAuthEvent?: (event: object) => any,
     *   onAuthSummary?: (summary: object) => any, summaryMs?: number,
     *   fileLog?: false | { path?: string, level?: 'normal' | 'all', maxBytes?: number, keep?: number },
     *   resolveQuota?: (authInfo: object, role: string) => string | Promise<string> }} [options]
     *   duplicateLogin: unset follows serverOption.auth.duplicateLogin (default 'keepNew').
     *   A Server's duplicateLogin option takes precedence for that Server's connections.
     *   onAuthEvent: called with { type, did, cid, uid, ip, oldIp, socketType, oldSocketType, reason, at }
     *   for 'replaced' (keepNew evicted the old connection) and 'duplicate_rejected' (keepOld), and
     *   { type: 'auth_fail', did, cid, uid, ip, socketType, reason: kind, at } for a failed login of an
     *   ID that has an owner (authInfo.uid; kind from authFailKind, e.g. 'wrong_key', or 'disabled' for
     *   the right key of an ID the key provider marks authInfo.disabled, 'old_key' for authInfo.oldKey). An unknown ID
     *   has no event: it is only counted in the summary.
     *   socketType/oldSocketType are 'websocket' or 'congsocket'.
     *   Errors and rejected promises are logged and never affect authentication.
     *   resolveQuota: name of the Server quota profile for a login (default: defaultQuota), e.g. from
     *   the account owner's plan. An unknown name fails the login.
     *   onAuthSummary: called with each failed-login summary { seq, since, until, total, kinds, ips, topIps,
     *   ids, topIds } (default: one console line, formatAuthSummary). summaryMs: its window, default
     *   serverOption.auth.summaryMs; 0 turns it off.
     *   fileLog: the auth file log of this instance, JSON Lines with { at, event, ... }: 'ok' (login,
     *   with id, cid, role, uid), 'fail' (kind, id, cid when known), 'block' (an address blocked),
     *   'summary', 'unavailable'; at level 'all' also 'fail' for unknown IDs and bad packets and
     *   'blocked' (an attempt from a blocked address). Never a key. Without it,
     *   serverOption.fileLogger.auth applies when its use is true; false turns it off here.
     */
    constructor(keyProvider: object, options?: {
        duplicateLogin?: "keepOld" | "keepNew";
        onAuthEvent?: (event: object) => any;
        onAuthSummary?: (summary: object) => any;
        summaryMs?: number;
        fileLog?: false | {
            path?: string;
            level?: "normal" | "all";
            maxBytes?: number;
            keep?: number;
        };
        resolveQuota?: (authInfo: object, role: string) => string | Promise<string>;
    });
    keyProvider: object;
    _duplicateLogin: any;
    /** @param {'keepOld' | 'keepNew' | null} policy  null returns to the serverOption default. */
    set duplicateLogin(policy: "keepOld" | "keepNew" | null);
    /** Effective duplicate login policy: this instance's setting, else serverOption.auth.duplicateLogin. */
    get duplicateLogin(): "keepOld" | "keepNew" | null;
    onAuthEvent: ((event: object) => any) | null;
    resolveQuota: typeof defaultQuota | ((authInfo: object, role: string) => string | Promise<string>);
    addressFailures: Map<any, any>;
    onAuthSummary: (summary: object) => any;
    failureSummary: AuthFailureSummary;
    authLogLevel: string;
    authLogger: JsonLinesLogger | undefined;
    /** Policy for a connection: its Server's duplicateLogin option, else this instance's policy. */
    duplicateLoginFor(peer: any): any;
    set keepOldConnection(keepOld: boolean);
    get keepOldConnection(): boolean;
    emitAuthEvent(event: any): void;
    /** Addresses blocked now: [{ ip, count, until }], most wrong logins first (at most limit). */
    blockedAddresses(limit?: number, now?: number): {
        ip: any;
        count: any;
        until: any;
    }[];
    /** True while this address has too many wrong logins: its logins are closed without a check. */
    addressBlocked(ip: any): boolean;
    send_auth_fail(peer: any, reason: any, countFailure?: boolean, login?: null): void;
    /**
     * A Boho 2.x login request (an IOSignal 9.x client): answered with AUTH_FAIL, counted in the
     * summary as 'boho2_client' and closed after failCloseMs like any refused login.
     */
    refuseClassic(peer: any): void;
    close_unavailable(peer: any, reason: any): void;
    /**
     * Hook for a subclass: decide where a verified login belongs before it is accepted.
     * Called after the key and role checks, before quotas and the duplicate login check.
     * Return null to accept the login here, or a message (e.g. SERVER_REDIRECT) that is sent to the
     * client instead of AUTH_RES before the connection is closed. The default accepts every login.
     * @param {object} peer the connection
     * @param {object} authInfo the key provider's entry for the login ID (cid, uid, role, quota, ...)
     * @param {string} role resolved role
     * @param {string} id login ID
     * @returns {Promise<Uint8Array | null> | Uint8Array | null}
     */
    beforeAccept(peer: object, authInfo: object, role: string, id: string): Promise<Uint8Array | null> | Uint8Array | null;
    verify_auth_req(auth_req: any, peer: any): Promise<any>;
    getAuth(id: any): Promise<any>;
    getAuthIdList(): Promise<any>;
    addAuth(id: any, keyStr: any, cid: any, role: any, quota: any): Promise<any>;
    delAuth(id: any): Promise<any>;
    save(): Promise<any>;
    #private;
}

declare const version: string;

export { BohoAuth, CAPS, CongRx, ENC_MODE, FileKeyProvider, FileLogger, IOWS as IO, IOCongSocket, IOMsg, LocalKeyProvider, PAYLOAD_TYPE, QUOTA_FIELDS, ROLES, RedisKeyProvider, RedisService, SIGNAL_CODE, SIZE_LIMIT, STATE, STATUS, Server, StringKeyProvider, checkLoginId, defaultQuota, delay, getIPv4HexString, getLocalAddress, getPayloadFromSignalPack, getSignalPack, hasRole, isPrivateIP, numberWithCommas, pack, parsePayload, replyService, serverOption, sudoService, version };
