/**
 * Browser WebSocket client extending IOCore.
 * @augments {IOCore}
 */
export default class IO extends IOCore {
    /**
     * The version of the client.
     * @type {string}
     */
    static version: string;
    /**
     * The Boho library instance.
     * @type {typeof Boho}
     */
    static Boho: typeof Boho;
    /**
     * The MBP (MessagePack-Boho) instance.
     * @type {MBP}
     */
    static MBP: MBP;
    /**
     * The Buffer class from Boho.
     * @type {typeof import('buffer').Buffer}
     */
    static Buffer: typeof import("buffer").Buffer;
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
     * @returns {boolean} true when the data was handed to the open socket.
     */
    socket_send(data: BufferSource): boolean;
}
export type MBP = typeof import("meta-buffer-pack").default;
export type Buffer = import("boho").Buffer;
import { IOCore } from "../IOCore.js";
import Boho from 'boho';
