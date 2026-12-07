import MBP from 'meta-buffer-pack'
import { performance } from 'node:perf_hooks';
import { Remote } from './Remote.js'
import { serverOption } from './serverOption.js'
import { IOMsg, STATE, SIZE_LIMIT, CAPS, SIGNAL_CODE } from '../common/constants.js'
import { getSignalPack } from '../common/payload.js';
import { FileLogger, ConnectionLog } from './FileLogger.js'
import { Metrics } from './Metrics.js'
import { compileDeliveryPolicy, deliveryAllowed, normalizeDeliveryPolicy } from './deliveryPolicy.js'
import { HostTable } from './Host.js'
import { AddressLimiter, connectionLimits } from './AddressLimiter.js'
import { AnonymousCid } from './AnonymousCid.js'

// Characters of an anonymous CID after its '?': lowercase Crockford base32, easy to read aloud and type.
export const ANONYMOUS_CID_ALPHABET = '0123456789abcdefghjkmnpqrstvwxyz'

const encoder = new TextEncoder()
const decoder = new TextDecoder()

// count < limit and count <= limit, where a null limit is unlimited.
const below = (count, limit) => limit === null || count < limit
const atMost = (count, limit) => limit === null || count <= limit

// Retained values counted for no class or group: a host's, and a login's without an account budget.
const NO_SCOPE = Object.freeze({ anonymous: false, groupKey: null })

export class Manager {

  constructor(server, authManager) {
    this.server = server;
    // This server's settings; a Manager made without a Server (tests, checks) uses the defaults.
    this.pingPeriod = server?.heartbeatInterval ?? serverOption.heartbeatInterval;
    this.pingGrace = server?.heartbeatGrace ?? serverOption.heartbeatGrace;
    if (!Number.isFinite(this.pingPeriod) || this.pingPeriod <= 0 ||
        !Number.isFinite(this.pingGrace) || this.pingGrace < 0) {
      throw new RangeError('Invalid heartbeat period or grace');
    }
    // Cumulative since the server started; never reset (readers compute rates from deltas).
    this.counters = { rxMessages: 0, rxBytes: 0, txMessages: 0, txBytes: 0,
      publishes: 0, deliveryAttempts: 0, quotaExcluded: 0, oversizeRejected: 0, rateLimited: 0,
      peerRxLimitSkipped: 0, // messages not sent: larger than the peer's advertised RX buffer
      subscriptionsRejected: 0, // subscriptions over a connection's quota maxSubscriptions, left out
      quotaNotices: 0, // 'quota_exceeded' notices sent (RemoteCore.noticeQuota: once per kind per connection)
      addressRateLimited: 0, // messages over connectionLimits msg/bytesPerAddressPerSec (anonymous connections), dropped
      deliveriesLimited: 0, // subscribers left out by quota deliveriesPerSec
      policyDenied: 0,       // unicasts and CID publications a device's delivery policy kept back
      hostInbound: 0,        // client signals handed to a host (server.host)
      hostRejected: 0,       // signals to a host tag that were not handed over (E2E, malformed payload)
      hostDenied: 0,         // client signals to a tag a host owns, dropped
      connectionsRefused: 0, // connections closed when accepted: over a per-address limit
      retainRefused: 0,       // retained values not stored: over a budget (the signal itself was delivered)
      retainSharedRefused: 0, // of those, by a shared budget (address, account, anonymous share, server)
      anonymousRefused: 0,    // anonymous connections not let in: maxAnonymousPerAddress or a penalty
      // Measured only: both rise first when a broker is
      // over what it can run (a late event loop misses pongs; a backed-up network fills send queues).
      heartbeatClosed: 0,     // connections closed for no pong within the heartbeat period and grace
      slowPeerClosed: 0,      // connections closed for more unsent bytes than maxBufferedBytes
      coalesceHeld: 0,        // retained signals held back for a slow subscriber (slowPeer.coalesceBytes)
      coalesceReplaced: 0 };  // of those, never sent: a newer value of the same tag replaced them
    this.slowPeers = new Set(); // connections with held signals
    this.slowPeerTimer = null;

    // Per-address connection limits: the Server's (adjustable there), else the defaults.
    const defaultLimits = connectionLimits(undefined, serverOption.connectionLimits);
    this.addressLimiter = new AddressLimiter(() => server?.connectionLimits ?? defaultLimits, {
      onLimit: (ip, reason, count, ms) => this.onAddressLimit(ip, reason, count, ms)
    });

    this.authManager = authManager;

    this.connectionLogger = null;
    if (serverOption.fileLogger.connection.use) {
      this.connectionLogger = new ConnectionLog(serverOption.fileLogger.connection.path, serverOption.fileLogger.connection)
      // console.log('Manager: begin file logger [connection]')
    }

    this.attackLogger;
    if (serverOption.fileLogger.attack.use) {
      this.attackLogger = new FileLogger(serverOption.fileLogger.attack.path, serverOption.fileLogger.attack)
      // console.log('Manager: begin file logger.[attack]')
    }

    this.remotes = new Set();         // total remotes
    this.cid2remote = new Map();      // key: cid -> value: remote
    // Address CIDs and resume (server option anonymousCid); null with the default random CIDs.
    this.anonymousCids = server?.anonymousCid?.mode === 'address' ? new AnonymousCid(this, server.anonymousCid) : null
    this.accountConnectionCounts = new Map(); // uid -> authenticated connections
    this.retain_messages = new Map()  // key: tag, data: signalMessage
    this.retain_owner = new Map()     // key: channel retain tag -> its owner record (see retainOwner)
    this.retainOwners = new Map()     // key: 'cid:<cid>' | 'conn:<ssid>' | 'net:<HOME_CHANNEL>' -> owner
    this.retainExpiry = new Map()     // key: channel retain tag in a grace pool -> expiry time
    this.retainBytes = 0              // all retained messages, channel and CID
    this.retainAnonymousBytes = 0     // of those, written by anonymous connections
    this.retainAnonymousChannelTags = 0
    this.retainGroups = new Map()     // 'ip:<address>' | 'uid:<account>' -> { bytes, channelTags }
    this.addressRemotes = new Map()   // counted public address -> its connections (admitAnonymous)
    this.channel_map = new Map()      // key: channelName -> value: < remote : Set >
    this.hosts = new HostTable()      // tags claimed by server.host() hosts
    this.CHANNEL_PREFIX = 'CH:'
    this.CID_PREFIX = 'CID:'
    this.metrics = new Metrics(this)
    this.lastSSID = 0;

    const groups = Math.min(50, Math.max(1, Math.floor(this.pingPeriod / 1000)));
    this.pingGroups = Array.from({ length: groups }, () => new Set());
    this.nextPingGroup = 0;
    this.pingGroupCursor = 0;
    // Same timeout for all entries: insertion order is also deadline order.
    this.heartbeatPending = new Map();
    this.pingTickMs = this.pingPeriod / groups;
    this.heartbeatStopped = false;
    const tick = () => {
      if (this.heartbeatStopped) return;
      this.heartbeatTick();
      if (!this.heartbeatStopped) this.pingIntervalID = setTimeout(tick, this.pingTickMs);
    };
    this.pingIntervalID = setTimeout(tick, this.pingTickMs);

    // logStats: one summary line per interval; it never clears the terminal, so other logs stay.
    if (server.logStats) {
      this.statsIntervalID = setInterval(() => console.log(this.metrics.summaryLine()), server.logStats);
    }


  }


  get retainOptions() {
    return this.server?.retain ?? serverOption.retain
  }

  get quotas() {
    return this.server?.quotas ?? serverOption.quotas
  }

  get anonymousQuota() {
    return this.server?.anonymousQuota ?? serverOption.anonymousQuota
  }

  // Authenticated connections per account (uid), for the quota's maxConnections.
  accountConnections(uid) {
    return this.accountConnectionCounts.get(uid) ?? 0
  }

  addAccountConnection(remote, uid) {
    remote.accountUid = uid
    this.accountConnectionCounts.set(uid, this.accountConnections(uid) + 1)
  }

  /**
   * Replace the delivery policy of the connected, owned device with this CID (see deliveryPolicy.js);
   * the next unicast to it already uses the new one. A new login reads the stored policy again.
   * Returns false when no such connection is here or it has no owner (never filtered).
   * Throws on an invalid policy, so a caller cannot install one by mistake.
   */
  setDeliveryPolicy(cid, policy) {
    const remote = this.cid2remote.get(cid)
    if (!remote?.isMember || !remote.ownerUid) return false
    normalizeDeliveryPolicy(policy)
    remote.rxPolicy = compileDeliveryPolicy(policy, remote.ownerUid, this.server?.deliveryPolicy ?? null)
    return true
  }

  /**
   * Count a message a delivery policy kept from `other` (unicast from it, or a publication to it) and,
   * when someone listens, emit 'delivery:denied' on the server with what the server knows of both:
   * { kind: 'unicast' | 'publish', cid, did, owner, other: { cid, uid, ip, authenticated }, at }.
   * An anonymous connection's CID is not reported (random per connection).
   */
  deliveryDenied(device, other, kind) {
    this.counters.policyDenied++
    if (!this.server?.listenerCount?.('delivery:denied')) return
    const authenticated = other.boho?.isAuthorized === true && !other.resumed
    this.server.emit('delivery:denied', {
      kind, cid: device.cid, did: device.did, owner: device.ownerUid,
      other: { cid: authenticated ? other.cid : null, uid: other.uid || null, ip: other.ip ?? null, authenticated },
      at: Date.now()
    })
  }

  removeAccountConnection(remote) {
    const uid = remote.accountUid
    if (!uid) return
    remote.accountUid = null
    const count = this.accountConnections(uid) - 1
    if (count > 0) this.accountConnectionCounts.set(uid, count)
    else this.accountConnectionCounts.delete(uid)
  }

  heartbeatTick() {
    const now = performance.now();
    if (this.retainExpiry.size) this.expireChannelRetains(now);
    // Process only expired requests, not every connected peer.
    for (const [remote, deadline] of this.heartbeatPending) {
      if (deadline > now) break;
      this.heartbeatPending.delete(remote);
      if (!remote._closing && remote.socket.isAlive === false) {
        this.counters.heartbeatClosed++;
        remote.endReason ??= 'heartbeat';
        remote.close(true);
      }
    }
    // The single timer schedules its next tick after this work; missed groups are not replayed.
    const group = this.pingGroups[this.pingGroupCursor];
    this.pingGroupCursor = (this.pingGroupCursor + 1) % this.pingGroups.length;
    for (const remote of group) {
      if (remote._closing || this.heartbeatPending.has(remote)) continue;
      remote.socket.isAlive = false;
      this.heartbeatPending.set(remote, performance.now() + this.pingPeriod + this.pingGrace);
      try {
        remote.ping();
      } catch {
        this.heartbeatPending.delete(remote);
        remote.endReason ??= 'ping_failed';
        remote.close(true);
      }
    }
  }

  /** A socket from ip is being accepted: false when a per-address limit refuses it (close it then). */
  admitConnection(ip) {
    if (this.addressLimiter.admit(ip)) return true;
    this.counters.connectionsRefused++;
    return false;
  }

  /**
   * An anonymous connection is about to signal or subscribe for the first time: true when its
   * address has a place for it (it then counts until it logs in or closes). Otherwise it is told once
   * (quota_exceeded), what it sends is dropped, and it is closed after auth.failCloseMs unless it has
   * logged in by then: closing at once would only make it reconnect at once.
   */
  admitAnonymous(remote) {
    const ip = remote.socket?._limitIp
    const limits = this.server?.connectionLimits ?? serverOption.connectionLimits
    const max = limits.maxAnonymousPerAddress || 0
    if (ip === undefined || this.addressLimiter.exempt(ip)) return remote._anonymousAdmitted = true
    let kind = this.addressLimiter.penalized(ip) ? 'anonymousPenalty' : null
    if (!kind && max) {
      let count = 0
      for (const other of this.addressRemotes.get(ip) ?? []) {
        if (other._anonymousAdmitted && !other._closing && other.isAnonymous) count++
      }
      if (count >= max) {
        kind = 'maxAnonymousPerAddress'
        this.addressLimiter.noteAnonymousFull(ip, count)
      }
    }
    if (!kind) return remote._anonymousAdmitted = true
    if (!remote._anonymousRefused) {
      remote._anonymousRefused = true
      this.counters.anonymousRefused++
      remote.noticeQuota?.(kind, kind === 'maxAnonymousPerAddress' ? max : null)
      const ms = serverOption.auth.failCloseMs
      if (ms > 0) {
        remote._anonymousRefusedTimer = setTimeout(() => {
          if (remote._closing || !remote.isAnonymous) return
          remote.endReason ??= kind
          remote.close()
        }, ms)
        remote._anonymousRefusedTimer.unref?.()
      }
    }
    return false
  }

  // Logged once when an address starts being limited, never per refused connection.
  onAddressLimit(ip, reason, count, ms) {
    const limits = this.server?.connectionLimits ?? serverOption.connectionLimits;
    const what = { new: 'new connections', failed: 'connections that ended without a CID', open: 'open connections',
      anonymous: 'anonymous connections' }[reason];
    const text = reason === 'penalty'
      ? `[conn] ${ip} anonymous penalty for ${Math.round(ms / 1000)}s: over its anonymous rate in ${count} seconds of ${Math.round(limits.windowMs / 1000)}s`
      : reason === 'open' || reason === 'anonymous'
      ? `[conn] ${ip} has ${count} ${what}: new ones refused`
      : `[conn] ${ip} limited for ${Math.round(ms / 1000)}s: ${count} ${what} in ${Math.round(limits.windowMs / 1000)}s`;
    console.log(text);
    this.authManager?.authLogger?.write?.({ event: 'conn_limit', ip, reason, count, seconds: Math.round(ms / 1000) });
  }

  addRemote(socket, req) {
    socket.isAlive = true;
    let remote = new Remote(socket, req, this)
    this.remotes.add(remote)
    const limitIp = socket._limitIp
    if (limitIp !== undefined && !this.addressLimiter.exempt(limitIp)) {
      let set = this.addressRemotes.get(limitIp)
      if (!set) this.addressRemotes.set(limitIp, set = new Set())
      set.add(remote)
    }
    remote.pingGroup = this.nextPingGroup;
    this.pingGroups[remote.pingGroup].add(remote);
    this.nextPingGroup = (this.nextPingGroup + 1) % this.pingGroups.length;
    remote.send(remote.issueAuthChallenge())
    remote.send( Buffer.from([ IOMsg.SERVER_READY]) )
    remote.setState(STATE.SERVER_READY)
    this.lastSSID = remote.ssid;
  };


  /**
   * Another connection takes over this one's CID (a duplicate login, a resume): it is closed and leaves
   * its channels now. Its socket may end much later (a network that went silent sends no close), and
   * presence watchers would then hear '-cid' after the new connection's '+cid'.
   */
  replaceRemote(old) {
    old.endReason ??= 'replaced'
    if (!old._closing) old.close()
    this.unsubscribe([''], old)
  }

  removeRemote(remote) {

    // For the connection log and the monitor: why this side closed it, or 'peer' (it closed, or its network was lost).
    const reason = remote.endReason ?? (remote.securityFailure ? 'security ' + remote.securityFailure
      : remote.closeReason ? 'client ' + remote.closeReason
      : !remote._closing ? 'peer' : remote.state === STATE.AUTH_FAIL ? 'auth_failed' : 'server')
    remote.endReason = reason
    remote._closing = true;
    // A connection accepted through admitConnection: counted out; one that never got a CID (a
    // refused login, a Boho 2.x or broken client) counts as failed for its address.
    clearTimeout(remote._anonymousRefusedTimer);
    const limitIp = remote.socket?._limitIp;
    if (limitIp !== undefined) {
      const set = this.addressRemotes.get(limitIp);
      if (set?.delete(remote) && set.size === 0) this.addressRemotes.delete(limitIp);
    }
    this.removeAccountConnection(remote);
    this.pingGroups[remote.pingGroup]?.delete(remote);
    this.heartbeatPending.delete(remote);
    remote._pending?.clear();
    this.slowPeers.delete(remote);
    remote.setState(STATE.CLOSED);

    this.connectionLogger?.closed(remote, reason)
    // A replaced duplicate login no longer owns its CID; the new connection is still online.
    const cidOwner = this.cid2remote.get(remote.cid)
    const ownsCid = !remote.cid || !cidOwner || cidOwner === remote
    if (ownsCid) {
      this.deligateSignal(remote, '@state', 'close')
      this.deligateSignal(remote, '@$state', 'close')
    }
    if (this.hosts.size) this.hosts.remoteClosed(remote, ownsCid)

    // remove subscriber 
    for (let ch of remote.channels.keys()) {
      if (this.channel_map.has(ch)) {
        const remotes = this.channel_map.get(ch)
        // console.log(`-- channel [ ${ch} ] removes subscriber id: ${remote.cid} `)
        remotes.delete(remote)
        if (remotes.size == 0) this.channel_map.delete(ch)
        this.presenceChange(ch, remote, '-')
      } else {
        // console.log('no such a ch: ', ch )
      }
    }

    // retain message policy
    // type 1. ( isAuthorizedUser) ? keep : delete.
    // Channel retains: an authenticated writer's belong to its account and stay; an anonymous
    // connection's move to its network's grace pool and expire there.
    this.orphanChannelRetains(remote)

    // A reserved anonymous CID (resume) keeps the subscribers of its tags while it may come back;
    // the reservation removes those channels when it ends.
    const reserved = this.anonymousCids?.release(remote, remote.retain_signal.keys()) ?? false
    if (remote.isMember || reserved) {
      //keep retain signal.
    } else {
      // anonymouse: remove the cid publish channel
      for (let ch of remote.retain_signal.keys()) {
        // console.log('cid retain_signal.keys:', ch )
        ch = this.CID_PREFIX + remote.cid + '@' + ch
        if (this.channel_map.has(ch)) {
          this.channel_map.delete(ch)
          // console.log(`-- deleted cid pub ch [ ${ch} ]. cid publisher id: ${remote.cid} `)
        } else {
          // console.log('no such a retain_signal tag: ', ch )
        }
      }
    }
    // CID retains live in the remote and go with it (after the '@$state' close above).
    this.clearCidRetains(remote)
    this.releaseAddress(remote)


    // Service lifecycle hook. Called directly: RPC permission/command checks do not apply to cleanup.
    for (const service of new Set(this.server.services?.values() ?? [])) {
      if (typeof service.onRemoteClose !== 'function') continue
      try {
        service.onRemoteClose(remote)
      } catch (error) {
        console.error('service onRemoteClose error:', error)
      }
    }

    this.remotes.delete(remote)
    if (this.cid2remote.get(remote.cid) === remote) this.cid2remote.delete(remote.cid)
    remote = null

  }


  // it's like unix wall command.
  serverSignal(obj) {
    let sigPack = MBP.pack(
      MBP.MB('#MsgType', '8', IOMsg.SERVER_SIGNAL),
      MBP.MB('#signalObject', obj)
    )

    this.remotes.forEach(remote => {
      remote.send_enc_mode(sigPack)
    })
  }

  getSignalTag(buffer) {
    let tagLen = buffer.readUint8(1)
    let tagBuf = buffer.subarray(2, 2 + tagLen)
    let tag = decoder.decode(tagBuf)
    return tag
  }

  getNewSignalTagMessage(buffer, newTag) {
    let msgType = buffer[0]
    let tagLen = buffer.readUint8(1)
    let newTagBuf = encoder.encode(newTag)
    let newTagLen = newTagBuf.byteLength;
    if (newTagLen > SIZE_LIMIT.TAG_LEN1) return null;
    let payloadCunk = buffer.subarray(2 + tagLen)
    let newBuffer = Buffer.concat([Buffer.from([msgType, newTagLen]), newTagBuf, payloadCunk])
    return newBuffer
  }


  // signaling to the cid subscribers.
  // example.  sending cid close signal.
  deligateSignal(remote, tag, ...args) {
    let sigPack = getSignalPack(tag, ...args)
    this.sender(tag, remote, sigPack)
  }

  adminSignal(cid, message) {
    if (this.cid2remote.has(cid)) {
      this.cid2remote.get(cid).send_enc_mode(message)
      return
    } else {
      return "no cid"
    }
  }

  serverSignalTo(tag, ...args) {
    let cid = tag.split('@')[0]
    let topic = tag.split('@')[1]
    if (cid && this.cid2remote.has(cid)) {
      let sigPack = getSignalPack('@' + topic, ...args)
      this.cid2remote.get(cid).send_enc_mode(sigPack)
      return
    } else {
      return "no cid"
    }
  }

  // Returns ['ok', count] or ['err', reason, SIGNAL_CODE] (the code answers a SIGNAL_REQ).
  // tagBytes: the tag's length in the received frame (one byte, so never over the limit); without it
  // (a tag made here) the tag is measured.
  sender(tag, remote, message, tagBytes) {
    if (tagBytes === undefined && encoder.encode(tag).byteLength > SIZE_LIMIT.TAG_LEN1) return ['err', 'Tag exceeds 255 UTF-8 bytes', SIGNAL_CODE.BAD_TAG]
    if ((this.server?.membersOnly ?? serverOption.membersOnly) && !remote.isMember) {
      // console.log("### server reject client signal reason: [membersOnly]" ,tag, remote.cid  )
      remote.send(Buffer.from([IOMsg.AUTH_CLEAR]))
      remote.endReason ??= 'members_only'
      remote.close()
      return ['err', 'unAuthorized', SIGNAL_CODE.DENIED]
    }

    if (tag.indexOf('$') == 0) return ['err', 'prefix $ is reserved for userSet tag.', SIGNAL_CODE.DENIED]
    // '<channel>$who' is written by the server only (presence).
    if (this.isWhoTag(tag) && this.presenceOptions.enabled) return ['err', '$who is written by the server', SIGNAL_CODE.DENIED]

    let cidIndex = tag.indexOf('@');

    // Hosts (server.host): a signal to an inbound tag goes to the host only, with its sender; a
    // client may not send to a tag a host owns. CID publications ('@topic') name their sender and
    // are never hosted.
    if (this.hosts.size && cidIndex !== 0) {
      const entry = this.hosts.match(cidIndex > 0 ? tag.slice(cidIndex) : tag)
      if (entry?.kind === 'inbound') {
        if (entry.host._receive(remote, tag, message)) {
          this.counters.hostInbound++
          return ['ok', 1]
        }
        this.counters.hostRejected++
        entry.host.counters.rejected++
        return ['err', 'Not accepted by the host', SIGNAL_CODE.DENIED]
      }
      if (entry) {
        this.counters.hostDenied++
        entry.host._denied(remote, tag)
        if (this.server?.listenerCount?.('host:denied')) this.server.emit('host:denied', remote, tag, entry.host.name)
        return ['err', 'Tag is reserved by a host', SIGNAL_CODE.DENIED]
      }
    }
    // A device whose policy also covers its publications: each subscriber is checked (see deliveryPolicy.js).
    const publisher = cidIndex === 0 && remote.rxPolicy?.filterPublish ? remote : null
    if (cidIndex === 0) {
      // ** CID_PUB multi-cast
      // [cid_pub]  @topic ,  @$retainTopic
      // modify signalpack with cid_appneded tag.
      tag = remote.cid + tag;
      message = this.getNewSignalTagMessage(message, tag)
      if (!message) return ['err', 'CID-prefixed tag exceeds 255 UTF-8 bytes', SIGNAL_CODE.BAD_TAG]

    } else if (cidIndex > 0) {
      // uni-cast.  
      let targetCId = tag.slice(0, cidIndex);
      const target = this.cid2remote.get(targetCId)
      if (target && !deliveryAllowed(target, remote)) {
        // Same answer as an offline CID: a sender cannot tell it is blocked, or probe the policy.
        this.deliveryDenied(target, remote, 'unicast')
        return ['err', 'Invalid cid', SIGNAL_CODE.NO_TARGET]
      }
      if (target) {
        //rm cid from tag.
        // '@topic': up to a second '@', as before ('a@b@c' is sent as '@b').
        const second = tag.indexOf('@', cidIndex + 1)
        let ommitCIdTag = second < 0 ? tag.slice(cidIndex) : tag.slice(cidIndex, second)
        // console.log('uni-cast tag change from', tag, 'to' , ommitCIdTag )
        // A receiver that asked for it (CAPS.SENDER) gets the sender's CID: SIGNAL_FROM. Not for E2E.
        const from = (target.caps & CAPS.SENDER) && message[0] === IOMsg.SIGNAL && remote.cid
          ? encoder.encode(remote.cid) : null
        message = this.getNewSignalTagMessage(message, ommitCIdTag)
        if (!message) return ['err', 'Tag exceeds 255 UTF-8 bytes', SIGNAL_CODE.BAD_TAG]
        if (from && from.byteLength <= 255) {
          message = Buffer.concat([Buffer.from([IOMsg.SIGNAL_FROM, from.byteLength]), from, message.subarray(1)])
        }
        // console.log(`origin tag: ${tag} omitTag: ${this.getSignalTag(message)}`)
        const skipped = target.peerRxLimitSkipped
        target.send_enc_mode(message)
        // Larger than the receiver's limit: not sent (see Remote.send).
        if (target.peerRxLimitSkipped !== skipped) return ['err', 'Over the receive limit', SIGNAL_CODE.TOO_BIG]
        return ['ok', 1]
      }
      return ['err', 'Invalid cid', SIGNAL_CODE.NO_TARGET]
    } else {
      // console.log('ch_pub tag:', tag)
      //else channel publish message
    }


    /**
     * multi-cast: 
     * channel_publish 
     * or cid_publish
     */

    // HOME_CHANNEL substitution.
    // (blank)#topic  ->  home_channel#topic. 
    if (tag.indexOf('#') === 0) {
      tag = remote.HOME_CHANNEL + tag;
    } else if (tag.includes('@')) {
      tag = this.CID_PREFIX + tag;
    } else {
      tag = this.CHANNEL_PREFIX + tag;
    }

    // retain signal message
    if (tag.includes('$')
      // && remote.boho.isAuthorized
      && this.retainOptions.enabled
    ) {
      if (tag.includes('@')) {
        // cid retain signal stored inside remote, counted per remote.
        this.storeCidRetain(tag.split('@')[1], message, remote)
      } else {
        // channel retain signal stored inside manager.
        this.storeChannelRetain(tag, message, remote)
      }
    }

    this.counters.publishes++;
    const fanout = remote.quota.fanout
    const subscribers = this.channel_map.get(tag)?.size ?? 0
    // deliveriesPerSec: the subscribers this publish may still reach this second (at most fanout).
    const wanted = fanout === null ? subscribers : Math.min(fanout, subscribers)
    const allowed = remote.takeDeliveries ? remote.takeDeliveries(wanted) : wanted
    if (allowed < wanted) {
      this.counters.deliveriesLimited += wanted - allowed
      remote.noticeQuota?.('deliveriesPerSec', remote.quota.deliveriesPerSec)
    }
    const sent = subscribers === 0 ? null : allowed === 0 ? 0 : this.deliver(tag, message, allowed, publisher)
    if (sent === null) return ['err', 'No subscriber.', SIGNAL_CODE.NO_SUBSCRIBER]
    // Subscribers exist but the publisher's deliveriesPerSec left none for this publish.
    if (sent === 0 && allowed === 0 && wanted > 0) return ['err', 'Rate limited', SIGNAL_CODE.RATE_LIMITED]
    // The publisher's fanout left subscribers out: tell it once.
    if (fanout !== null && subscribers > fanout) remote.noticeQuota?.('fanout', fanout)
    return ['ok', sent]
  }

  // Sends a SIGNAL to the subscribers of a full channel key ('CH:…', 'CID:…', home channel), at
  // most fanout (null: all). publisher: a device whose delivery policy filters its publications.
  // Returns the number sent, or null when the channel has no subscribers.
  deliver(tag, message, fanout, publisher = null) {
    const remotes = this.channel_map.get(tag)
    if (!remotes || remotes.size === 0) return null
    const limit = fanout === null ? remotes.size : Math.min(fanout, remotes.size);
    this.counters.quotaExcluded += remotes.size - limit;
    // Retained signals to a subscriber with a long send queue are held, the newest per tag (slowPeer).
    const coalesceBytes = tag.includes('$') ? this.slowPeerOptions.coalesceBytes : null;
    let sentCounter = 0;
    let notSent = 0;
    for (const c of remotes) {
      if (sentCounter >= limit) break;
      if (publisher && !deliveryAllowed(publisher, c)) {
        this.deliveryDenied(publisher, c, 'publish')
        continue
      }
      // change: from v4.x allow receiveSelfMessages.
      if (coalesceBytes !== null && this.holdForSlowPeer(c, tag, message, coalesceBytes)) {
        sentCounter++;
        continue
      }
      const skipped = c.peerRxLimitSkipped;
      c.send_enc_mode(message);
      sentCounter++;
      // Larger than that subscriber's receive limit: tried, not sent.
      if (c.peerRxLimitSkipped !== skipped) notSent++;
    }
    this.counters.deliveryAttempts += sentCounter;
    return sentCounter - notSent
  }

  // ---- slow subscribers: the newest retained value only (serverOption.slowPeer)

  get slowPeerOptions() {
    return this.server?.slowPeer ?? serverOption.slowPeer
  }

  // Holds a retained signal for a subscriber whose unsent bytes are over the limit, or that still has
  // held signals (so the values of one tag stay in order). True: held, nothing was written.
  holdForSlowPeer(remote, key, message, limit) {
    if (typeof remote.queuedBytes !== 'function' || remote._closing) return false
    let pending = remote._pending
    if (pending?.size) this.flushSlowPeer(remote, limit)
    if (!pending?.size && remote.queuedBytes() <= limit) return false
    // One its receive buffer cannot take is left to send(), which counts and tells it.
    if (remote.peerRxLimit !== null && message.byteLength > remote.peerRxLimit) return false
    if (!pending) pending = remote._pending = new Map()
    this.counters.coalesceHeld++
    if (pending.has(key)) this.counters.coalesceReplaced++
    pending.set(key, message) // a tag held before keeps its place in the order
    this.watchSlowPeer(remote)
    return true
  }

  // Sends what is held once the unsent bytes are under half the limit, in the order first held, and
  // stops when they are over the limit again.
  flushSlowPeer(remote, limit = this.slowPeerOptions.coalesceBytes) {
    const pending = remote._pending
    if (!pending?.size) return this.slowPeers.delete(remote)
    if (remote._closing || limit === null) {
      pending.clear()
      return this.slowPeers.delete(remote)
    }
    if (remote.queuedBytes() > limit / 2) return
    for (const [key, message] of pending) {
      pending.delete(key)
      remote.send_enc_mode(message)
      if (remote._closing || remote.queuedBytes() > limit) break
    }
    if (!pending.size || remote._closing) {
      pending.clear()
      this.slowPeers.delete(remote)
    }
  }

  // The socket's 'drain' says when it took everything; the timer covers what drain does not tell
  // (a queue that is shorter but not empty). The timer runs only while something is held.
  watchSlowPeer(remote) {
    this.slowPeers.add(remote)
    if (!remote._drainWatched) {
      remote._drainWatched = true
      const raw = remote.socketType === 'websocket' ? remote.socket._socket : remote.socket
      raw?.on?.('drain', () => this.flushSlowPeer(remote))
    }
    if (this.slowPeerTimer) return
    this.slowPeerTimer = setInterval(() => {
      for (const peer of this.slowPeers) this.flushSlowPeer(peer)
      if (this.slowPeers.size === 0) {
        clearInterval(this.slowPeerTimer)
        this.slowPeerTimer = null
      }
    }, 100)
    this.slowPeerTimer.unref?.()
  }

  // A host's publication (Host.publish): full channel key, already packed.
  hostPublish(host, tag, message) {
    if (tag.includes('$') && this.retainOptions.enabled) this.storeChannelRetain(tag, message, null, host)
    this.counters.publishes++;
    return this.deliver(tag, message, host.fanout) ?? 0
  }



  // Retained messages are stored as exact-size copies (a subarray would keep a whole socket chunk
  // or 8 KiB Buffer pool slab alive). Every budget is null (unlimited) by default, see
  // serverOption.retain and the retain* limits of a quota profile. Three layers:
  //   own:    the writer's value size, tags and bytes (its profile's retainSize/retainTags/retainBytes,
  //           else retain.limitSize and the per-connection / per-owner budgets)
  //   group:  all anonymous connections of one public address (retain.bytesPerAddress,
  //           channelTagsPerAddress), or all connections of one account (profile retainAccountBytes)
  //   server: retain.bytesTotal and limitCounter for everyone; within them anonymous writers hold at
  //           most retain.bytesAnonymous and channelTagsAnonymous, so the rest is left to logins
  // A value refused by the writer's own budget also removes the writer's value it would replace (a
  // later subscriber never gets a stale one). A value refused by a shared budget (group, server)
  // leaves the stored one: whoever filled a shared budget cannot erase what others retained.

  // Who a connection's retained values are counted for; fixed while it holds values.
  retainScope(remote) {
    if (!remote) return NO_SCOPE // a host
    if (remote.isAnonymous) {
      const ip = remote.socket?._limitIp
      const counted = ip !== undefined && !this.addressLimiter.exempt(ip)
      return { anonymous: true, groupKey: counted ? 'ip:' + ip : null }
    }
    return remote.uid ? { anonymous: false, groupKey: 'uid:' + remote.uid } : NO_SCOPE
  }

  // bytes and channel tags added to (or, negative, taken from) the server, class and group counts.
  chargeRetain(scope, bytes, channelTags) {
    this.retainBytes += bytes
    if (scope.anonymous) {
      this.retainAnonymousBytes += bytes
      this.retainAnonymousChannelTags += channelTags
    }
    if (!scope.groupKey) return
    let group = this.retainGroups.get(scope.groupKey)
    if (!group) this.retainGroups.set(scope.groupKey, group = { bytes: 0, channelTags: 0 })
    group.bytes += bytes
    group.channelTags += channelTags
    if (group.bytes <= 0 && group.channelTags <= 0) this.retainGroups.delete(scope.groupKey)
  }

  // Do the shared budgets take a value of `size` from `scope` that frees `freed` bytes of `oldScope`
  // (null: nothing replaced)? newChannelTag: it adds a channel tag to the server. The limits are read
  // now (a running server's can be adjusted): an address's from the options, an account's from the
  // writer's profile.
  retainSharedFits(scope, size, freed, oldScope, newChannelTag, remote) {
    const o = this.retainOptions
    if (!atMost(this.retainBytes + size - freed, o.bytesTotal)) return false
    if (newChannelTag && !below(this.retain_messages.size, o.limitCounter)) return false
    const channel = oldScope !== null || newChannelTag
    if (scope.anonymous) {
      if (!atMost(this.retainAnonymousBytes + size - (oldScope?.anonymous ? freed : 0), o.bytesAnonymous ?? null)) return false
      if (channel && !oldScope?.anonymous && !below(this.retainAnonymousChannelTags, o.channelTagsAnonymous ?? null)) return false
    }
    if (scope.groupKey) {
      const group = this.retainGroups.get(scope.groupKey)
      const same = oldScope?.groupKey === scope.groupKey
      const groupBytes = scope.anonymous ? o.bytesPerAddress ?? null : remote?.quota?.retainAccountBytes ?? null
      const groupTags = scope.anonymous ? o.channelTagsPerAddress ?? null : null
      if (!atMost((group?.bytes ?? 0) + size - (same ? freed : 0), groupBytes)) return false
      if (channel && !same && !below(group?.channelTags ?? 0, groupTags)) return false
    }
    return true
  }

  // A retained value was not stored: counted, and its writer is told once (quota_exceeded, kind 'retain').
  retainRefused(remote, shared) {
    this.counters.retainRefused++
    if (shared) this.counters.retainSharedRefused++
    remote?.noticeQuota?.('retain', null)
  }

  retainCopy(message) {
    const copy = Buffer.allocUnsafeSlow(message.byteLength)
    copy.set(message)
    return copy
  }

  // A connection's CID retains go with it.
  storeCidRetain(key, message, remote) {
    const o = this.retainOptions, q = remote.quota ?? {}
    const map = remote.writableRetainSignal()
    const old = map.get(key)
    const freed = old?.byteLength ?? 0
    const size = message.byteLength
    const scope = remote._retainScope ??= this.retainScope(remote)
    const own = below(size, q.retainSize ?? o.limitSize) &&
      (old || below(map.size, q.retainTags ?? o.limitCounter)) &&
      atMost(remote.retainBytes - freed + size, q.retainBytes ?? o.bytesPerConnection)
    if (own && this.retainSharedFits(scope, size, freed, old ? scope : null, false, remote)) {
      map.set(key, this.retainCopy(message))
      this.chargeRetain(scope, size - freed, 0)
      remote.retainBytes += size - freed
    } else {
      this.retainRefused(remote, own)
      if (old && !own) {
        map.delete(key)
        this.chargeRetain(scope, -freed, 0)
        remote.retainBytes -= freed
      }
    }
    if (map.size === 0) remote._retainScope = null
  }

  // Drops a connection's CID retains (it closed, or logged in under another CID).
  clearCidRetains(remote) {
    if (remote.retainBytes) this.chargeRetain(remote._retainScope ?? NO_SCOPE, -remote.retainBytes, 0)
    remote.retain_signal.clear()
    remote.retainBytes = 0
    remote._retainScope = null
  }

  // The address count of a closed connection, after its retained values were released (their
  // scope reads the address).
  releaseAddress(remote) {
    const limitIp = remote.socket?._limitIp;
    if (limitIp === undefined) return;
    remote.socket._limitIp = undefined;
    // One that never got a CID (a refused login, a Boho 2.x or broken client) counts as failed.
    this.addressLimiter.closed(limitIp, !remote.cid);
  }

  // Channel retain owner: the last writer's account (an authenticated CID, shared by its
  // connections, so reconnecting does not reset its budget) or an anonymous writer's connection.
  // Each owner holds at most tagsPerOwner tags and bytesPerOwner bytes (or its profile's retainTags
  // and retainBytes). scope: who a new owner record is counted for (retainScope).
  retainOwner(key, scope = NO_SCOPE) {
    let owner = this.retainOwners.get(key)
    if (!owner) this.retainOwners.set(key, owner = { key, bytes: 0, tags: new Set(), scope })
    return owner
  }

  // host: a Host (server.host) writing its own tag, with its own budget; remote is then null.
  storeChannelRetain(tag, message, remote, host = null) {
    const o = this.retainOptions, q = remote?.quota ?? {}
    const key = host ? host.retainOwnerKey : remote.isMember ? 'cid:' + remote.cid : 'conn:' + remote.ssid
    const owner = this.retainOwners.get(key) ?? this.retainOwner(key, this.retainScope(remote))
    const tagsPerOwner = host ? host.retainTags ?? o.tagsPerOwner : q.retainTags ?? o.tagsPerOwner
    const bytesPerOwner = host ? host.retainBytes ?? o.bytesPerOwner : q.retainBytes ?? o.bytesPerOwner
    const old = this.retain_messages.get(tag)
    const freed = old?.byteLength ?? 0
    const size = message.byteLength
    const oldOwner = old ? this.retain_owner.get(tag) : null
    const mine = oldOwner === owner
    const own = below(size, host ? o.limitSize : q.retainSize ?? o.limitSize) &&
      (mine || below(owner.tags.size, tagsPerOwner)) &&
      atMost(owner.bytes - (mine ? freed : 0) + size, bytesPerOwner)
    if (own && this.retainSharedFits(owner.scope, size, freed, old ? oldOwner?.scope ?? NO_SCOPE : null, !old, remote)) {
      if (old) this.releaseChannelRetain(tag, freed)
      this.retain_messages.set(tag, this.retainCopy(message))
      this.chargeRetain(owner.scope, size, 1)
      owner.bytes += size
      owner.tags.add(tag)
      this.retain_owner.set(tag, owner)
      this.retainOwners.set(owner.key, owner) // releasing may have removed it when it emptied
    } else {
      this.retainRefused(remote, own)
      // Only the writer's own value goes: another owner's stays (it cannot be erased by a failed write).
      if (old && mine && !own) this.dropChannelRetain(tag)
    }
    if (owner.tags.size === 0) this.retainOwners.delete(owner.key)
  }

  // A closed anonymous connection's channel retains stay anonymousGraceMs in its network's pool
  // (by HOME_CHANNEL), which has the same owner budget: reconnecting cannot pile values up, and
  // when the pool is over budget the values closest to expiry go first, least recently written
  // first among equals (an update moves its tag to the end of the owner's set).
  orphanChannelRetains(remote) {
    const conn = this.retainOwners.get('conn:' + remote.ssid)
    if (!conn) return
    const grace = this.retainOptions.anonymousGraceMs
    if (!(grace > 0)) {
      for (const tag of [...conn.tags]) this.dropChannelRetain(tag)
      return
    }
    this.retainOwners.delete(conn.key)
    // Same class and address as the connection, so the counts do not change.
    const pool = this.retainOwner('net:' + remote.HOME_CHANNEL, conn.scope)
    const expires = performance.now() + grace
    for (const tag of conn.tags) {
      pool.tags.add(tag)
      pool.bytes += this.retain_messages.get(tag).byteLength
      this.retain_owner.set(tag, pool)
      this.retainExpiry.set(tag, expires)
    }
    while (!below(pool.bytes - 1, this.retainOptions.bytesPerOwner) || !below(pool.tags.size - 1, this.retainOptions.tagsPerOwner)) {
      let first
      for (const tag of pool.tags) {
        if (first === undefined || this.retainExpiry.get(tag) < this.retainExpiry.get(first)) first = tag
      }
      this.dropChannelRetain(first)
    }
  }

  expireChannelRetains(now = performance.now()) {
    for (const [tag, expires] of this.retainExpiry) {
      if (expires <= now) this.dropChannelRetain(tag)
    }
  }

  dropChannelRetain(tag) {
    const old = this.retain_messages.get(tag)
    if (!old) return
    this.releaseChannelRetain(tag, old.byteLength)
    this.retain_messages.delete(tag)
  }

  releaseChannelRetain(tag, size) {
    const owner = this.retain_owner.get(tag)
    this.retain_owner.delete(tag)
    this.retainExpiry.delete(tag)
    this.chargeRetain(owner?.scope ?? NO_SCOPE, -size, -1)
    if (!owner) return
    owner.tags.delete(tag)
    owner.bytes -= size
    if (owner.tags.size === 0) this.retainOwners.delete(owner.key)
  }

  // Returns false when nothing was subscribed (membersOnly), else the connection's subscription count.
  // Tags over the quota's maxSubscriptions are left out and counted in subscriptionsRejected.
  subscribe(chArr, remote) {
    // Reading is closed to anonymous connections like sending (sender): same answer.
    if ((this.server?.membersOnly ?? serverOption.membersOnly) && !remote.isMember) {
      remote.send(Buffer.from([IOMsg.AUTH_CLEAR]))
      remote.endReason ??= 'members_only'
      remote.close()
      return false
    }
    const maxSubscriptions = remote.quota?.maxSubscriptions ?? null
    chArr.forEach(tag => {
      // No signal can have a longer tag (sender), so such a subscription would only hold memory.
      if (tag.length > SIZE_LIMIT.TAG_LEN1 || encoder.encode(tag).byteLength > SIZE_LIMIT.TAG_LEN1) {
        this.counters.subscriptionsRejected++
        remote.subscriptionsRejected = (remote.subscriptionsRejected ?? 0) + 1
        return
      }
      if (tag.indexOf('#') === 0) {
        tag = remote.HOME_CHANNEL + tag
      } else if (tag.includes('@')) {
        tag = this.CID_PREFIX + tag;
      } else {
        tag = this.CHANNEL_PREFIX + tag
      }

      if (maxSubscriptions !== null && remote.channels.size >= maxSubscriptions && !remote.channels.has(tag)) {
        this.counters.subscriptionsRejected++
        remote.subscriptionsRejected = (remote.subscriptionsRejected ?? 0) + 1
        remote.noticeQuota?.('maxSubscriptions', maxSubscriptions)
        return
      }

      // 1. set channel map
      const joined = !remote.channels.has(tag)
      if (this.channel_map.has(tag)) {
        this.channel_map.get(tag).add(remote)
      } else {
        this.channel_map.set(tag, new Set([remote]))
      }

      // 2.add to remote channels.
      remote.channels.add(tag)

      // Presence: a '$who' subscriber gets the channel's list; the watchers of a channel hear who joined.
      if (this.presenceOptions.enabled && this.isWhoTag(tag)) {
        this.sendPresenceList(tag, remote)
        return
      }
      if (joined) this.presenceChange(tag, remote, '+')

      // 3. send retain message if available.
      if (tag.includes('$')
        && this.retainOptions.enabled
      ) {
        let retainMessage;
        if (tag.includes('@')) {
          let cid = tag.split('@')[0]
          cid = cid.split(this.CID_PREFIX)[1]
          let retainTag = tag.split('@')[1]
          const owner = this.cid2remote.get(cid)
          if (owner) {
            if (owner.rxPolicy?.filterPublish && !deliveryAllowed(owner, remote)) {
              this.deliveryDenied(owner, remote, 'publish')
              return;
            }
            retainMessage = owner.retain_signal.get(retainTag)
          } else {
            // console.log('cid subscribe is rejected. not online:', cid)
            return;
          }

        } else if (this.retain_messages.has(tag)) {
          retainMessage = this.retain_messages.get(tag)
        }
        if (retainMessage) remote.send_enc_mode(retainMessage)

      }

    })
    return remote.channels.size;
  }

  // ---- presence: '<channel>$who' (serverOption.presence)

  get presenceOptions() {
    return this.server?.presence ?? serverOption.presence
  }

  /** A channel's member-list tag or key: ends with '$who' and is not a CID tag ('cid@topic'). */
  isWhoTag(tag) {
    return tag.endsWith('$who') && tag.length > 4 && !tag.includes('@')
  }

  /** The tag clients use for a channel key: 'CH:room' → 'room', '<home>#x' → '#x'. */
  userTag(key) {
    return key.startsWith(this.CHANNEL_PREFIX) ? key.slice(this.CHANNEL_PREFIX.length) : key.slice(key.indexOf('#'))
  }

  /** To the watchers of a channel (subscribers of its '$who'): '+cid' or '-cid', or '*<n>' over maxList. */
  presenceChange(key, remote, sign, cid = remote.cid) {
    const options = this.presenceOptions
    if (!options.enabled || !cid || key.includes('@') || this.isWhoTag(key)) return
    const watchers = this.channel_map.get(key + '$who')
    if (!watchers || watchers.size === 0) return
    const size = this.channel_map.get(key)?.size ?? 0
    const text = size > options.maxList ? '*' + size : sign + cid
    const message = getSignalPack(this.userTag(key) + '$who', text)
    for (const watcher of watchers) {
      if (!watcher._closing) watcher.send_enc_mode(message)
    }
    this.counters.presenceSent = (this.counters.presenceSent ?? 0) + watchers.size
  }

  /** A connection got another CID (login() on an anonymous one) and keeps its channels: '-old', '+new'. */
  presenceRename(remote, oldCid) {
    if (!this.presenceOptions.enabled) return
    for (const key of remote.channels) {
      this.presenceChange(key, remote, '-', oldCid)
      this.presenceChange(key, remote, '+')
    }
  }

  /** To one new watcher: '=cid,cid' (continued with '&cid,…' past 200 bytes or its receive limit), or '*<n>'. */
  sendPresenceList(whoKey, remote) {
    const options = this.presenceOptions
    if (!options.enabled) return
    const tag = this.userTag(whoKey)
    const members = this.channel_map.get(whoKey.slice(0, -4))
    const size = members?.size ?? 0
    if (size > options.maxList) {
      remote.send_enc_mode(getSignalPack(tag, '*' + size))
      return
    }
    // Room for the list text in one message: 200 bytes, less for a small receive buffer. 32 bytes are
    // left for the message header and, on an encrypted connection, what encryption adds (21 bytes): the
    // receive limit is checked on the message as sent, and a piece over it would be skipped.
    const room = remote.peerRxLimit ? Math.max(16, Math.min(200, remote.peerRxLimit - encoder.encode(tag).byteLength - 32)) : 200
    let text = '='
    for (const member of members ?? []) {
      if (!member.cid) continue
      if (text.length > 1 && encoder.encode(text).byteLength + 1 + encoder.encode(member.cid).byteLength > room) {
        remote.send_enc_mode(getSignalPack(tag, text))
        text = '&'
      }
      text += (text.length > 1 ? ',' : '') + member.cid
    }
    remote.send_enc_mode(getSignalPack(tag, text))
  }

  unsubscribe(chArr, remote) {
    //unsubscribe all channels of the remote.
    if (chArr.length == 1 && chArr[0] == "") {

      remote.channels.forEach(ch => {
        if (this.channel_map.has(ch)) {
          let remotes = this.channel_map.get(ch)
          remotes.delete(remote)
          if (remotes.size == 0) this.channel_map.delete(ch)
          this.presenceChange(ch, remote, '-')
        }
      })
      remote.channels.clear();

    } else {
      // unsubscribe each channels.
      chArr.forEach(ch => {
        // substitution home_channel
        if (ch.indexOf('#') === 0) {
          ch = remote.HOME_CHANNEL + ch;
        } else if (ch.includes('@')) {
          ch = this.CID_PREFIX + ch;
        } else {
          ch = this.CHANNEL_PREFIX + ch;
        }
        // console.log('-- Manager::unsubscribe:', ch )

        // delete manager map.
        if (this.channel_map.has(ch)) {
          let remotes = this.channel_map.get(ch)
          if (remotes.delete(remote)) this.presenceChange(ch, remote, '-')
          if (remotes.size == 0) this.channel_map.delete(ch)
        } else {
          // console.log('##no such a ch', ch )
        }
        remote.channels.delete(ch)
      })
    }

    // console.log( '-- result unsub:', remote.channels )

  }


  // One random byte per CID character.
  anonymousCidRandom(size) {
    return globalThis.crypto.getRandomValues(Buffer.alloc(size))
  }

  // '?' + lowercase Crockford base32 (ANONYMOUS_CID_ALPHABET: no i, l, o, u), never one that is
  // online. Check and set run in the same synchronous turn (CID_REQ handler), so concurrent
  // requests cannot take the same CID. 4 characters normally; 8 if the short space keeps colliding.
  // remote: may get an address CID (anonymousCid.mode 'address'); null: always a random one.
  issueAnonymousCid(remote = null) {
    const fromAddress = remote && this.anonymousCids?.issue(remote)
    if (fromAddress) return fromAddress
    for (const [size, tries] of [[4, 8], [8, 8]]) {
      for (let i = 0; i < tries; i++) {
        let cid = '?'
        // 32 divides 256, so the low 5 bits of a random byte are uniform.
        for (const byte of this.anonymousCidRandom(size)) cid += ANONYMOUS_CID_ALPHABET[byte & 31]
        if (!this.cid2remote.has(cid)) return cid
      }
    }
    return null
  }

  closeRemoteByCId(cid) {
    if (this.cid2remote.has(cid)) {
      this.cid2remote.get(cid).close()
      return 1
    } else {
      return 0
    }
  }

  close() {
    this.metrics.close();
    this.anonymousCids?.close();
    this.heartbeatStopped = true;
    clearInterval(this.slowPeerTimer);
    this.slowPeerTimer = null;
    this.slowPeers.clear();
    clearTimeout(this.pingIntervalID);
    this.heartbeatPending.clear();
    for (const group of this.pingGroups) group.clear();
    if (this.statsIntervalID) {
      clearInterval(this.statsIntervalID);
    }

    this.connectionLogger?.stop();
    this.remotes.forEach(remote => {
      remote.endReason ??= 'server_stop';
      remote.close();
    });

    this.remotes.clear();
    this.cid2remote.clear();
    this.retain_messages.clear();
    this.retain_owner.clear();
    this.retainOwners.clear();
    this.retainExpiry.clear();
    this.retainBytes = 0;
    this.retainAnonymousBytes = 0;
    this.retainAnonymousChannelTags = 0;
    this.retainGroups.clear();
    this.addressRemotes.clear();
    this.channel_map.clear();

  }
}
