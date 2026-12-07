export type STATE = {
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
export namespace STATE {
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
export type ENC_MODE = {
    NO: number;
    YES: number;
    AUTO: number;
};
export namespace ENC_MODE {
    let NO: number;
    let YES: number;
    let AUTO: number;
}
export type SIZE_LIMIT = {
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
export namespace SIZE_LIMIT {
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
export type PAYLOAD_TYPE = {
    EMPTY: number;
    TEXT: number;
    BINARY: number;
    OBJECT: number;
    MJSON: number;
    MBA: number;
};
export namespace PAYLOAD_TYPE {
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
export const QUOTA_FIELDS: readonly string[];
export type IOMsg = {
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
export namespace IOMsg {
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
export const CAPS: Readonly<{
    SIGNAL_RESULT: 1;
    SENDER: 2;
    RX_SKIP_NOTICE: 4;
    RESUME: 8;
}>;
export namespace SIGNAL_CODE {
    let OK: number;
    let NO_TARGET: number;
    let NO_SUBSCRIBER: number;
    let TOO_BIG: number;
    let RATE_LIMITED: number;
    let DENIED: number;
    let BAD_TAG: number;
}
export type STATUS = {
    OK: number;
    NOT_FOUND: number;
    DENIED: number;
    BAD_REQUEST: number;
    RATE_LIMITED: number;
    UNAVAILABLE: number;
    ERROR: number;
};
export namespace STATUS {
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
