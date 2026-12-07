import { memoryUsage } from 'process';
import { performance } from 'node:perf_hooks';
import { ENC_MODE } from '../common/constants.js'

const KIB = 1024, MIB = 1024 * 1024

function bytes(n) {
  if (n >= MIB) return (n / MIB).toFixed(1) + 'MB'
  if (n >= KIB) return (n / KIB).toFixed(1) + 'KB'
  return Math.round(n) + 'B'
}

// Read-only views of the manager for logStats, Server.stats() and the sudo service.
// Nothing here runs on a timer or resets the manager's counters.
export class Metrics {
  constructor(manager) {
    this.manager = manager;
    this.previous = null; // last summaryLine() sample, for rates
  }

  close() {
    this.previous = null;
  }

  // Current state; counters are cumulative since the server started. Enumerates connections once.
  snapshot() {
    const manager = this.manager
    let authenticated = 0, websocket = 0
    for (const remote of manager.remotes) {
      if (remote.boho.isAuthorized && !remote.resumed) authenticated++
      if (remote.socketType === 'websocket') websocket++
    }
    const total = manager.remotes.size
    const memory = memoryUsage()
    return {
      at: Date.now(),
      connections: { total, authenticated, anonymous: total - authenticated, websocket, tcp: total - websocket },
      channels: manager.channel_map.size,
      retained: { channel: manager.retain_messages.size, bytes: manager.retainBytes },
      counters: { ...manager.counters },
      memory: { rss: memory.rss, heapUsed: memory.heapUsed }
    }
  }

  // One logStats line; rates are per second since the previous line. Quota counters since the previous
  // line are added at the end only when something was limited (quota_exceeded notices included).
  summaryLine(now = performance.now()) {
    const s = this.snapshot(), previous = this.previous
    const rate = key => previous ? (s.counters[key] - previous.counters[key]) * 1000 / Math.max(1, now - previous.time) : 0
    this.previous = { time: now, counters: s.counters }
    const c = s.connections
    return `[iosignal] conn ${c.total} (auth ${c.authenticated}, anon ${c.anonymous}, ws ${c.websocket}, tcp ${c.tcp})` +
      ` ch ${s.channels} retained ${s.retained.channel}/${bytes(s.retained.bytes)}` +
      ` | rx ${rate('rxMessages').toFixed(1)}/s ${bytes(rate('rxBytes'))}/s` +
      ` tx ${rate('txMessages').toFixed(1)}/s ${bytes(rate('txBytes'))}/s pub ${rate('publishes').toFixed(1)}/s` +
      ` | rss ${bytes(s.memory.rss)} heap ${bytes(s.memory.heapUsed)}` + limitedText(s.counters, previous?.counters)
  }

  // Compact summary for metrics reports ('@$metrics'); byte counters are cumulative.
  // authFail (a BohoAuth server only): failed logins as counts, never addresses or IDs, since
  // '@$metrics' is readable by anyone: { open: in the window now, last: the last window's total,
  // lastAt: when it ended, blocked: addresses blocked now }. connLimit: connections refused by the
  // per-address limits since start, and addresses limited now (counts only).
  oneline() {
    const line = {
      lastSSID: this.manager.lastSSID,
      remotes: this.manager.remotes.size,
      channels: this.manager.channel_map.size,
      txBytes: this.manager.counters.txBytes,
      rxBytes: this.manager.counters.rxBytes,
    }
    if (this.manager.addressLimiter) {
      line.connLimit = { refused: this.manager.counters.connectionsRefused ?? 0, limited: this.manager.addressLimiter.limited().length }
    }
    const auth = this.manager.authManager
    const summary = auth?.failureSummary
    if (summary) {
      line.authFail = {
        open: summary.current()?.total ?? 0,
        last: summary.last?.total ?? 0,
        lastAt: summary.last?.until ?? null,
        blocked: typeof auth.blockedAddresses === 'function' ? auth.blockedAddresses().length : 0
      }
    }
    return line
  }

  getRemotes() {
    return Array.from(this.manager.remotes, v => "#" + v.ssid + ":" + v.cid + "(" + v.getStateName() + ")")
  }

  getCIdList() {
    return Array.from(this.manager.cid2remote.keys())
  }

  getChannelList() {
    return Array.from(this.manager.channel_map.keys())
  }

  getSubscribers(ch) {
    let list = [];
    if (this.manager.channel_map.has(ch)) {
      let subscribers = this.manager.channel_map.get(ch) //set
      subscribers.forEach(c => {
        list.push(c.cid)
      })
    }
    return list
  }

  getRemoteByCId(cid, mode = 1) {

    if (this.manager.cid2remote.has(cid)) {
      let remote = this.manager.cid2remote.get(cid)
      if (mode == 1) {
        return {
          ip: remote.ip,
          id: remote.cid,
          ssid: remote.ssid,
          cid: remote.cid,
          uid: remote.uid,
          uptime: Math.trunc((Date.now() - remote.socket.openTime) / 1000),
          tx: remote.socket.txCounter,
          rx: remote.socket.rxCounter,
          txBytes: remote.socket.bytesWritten || remote.socket._socket?.bytesWritten,
          rxBytes: remote.socket.bytesRead || remote.socket._socket?.bytesRead
        }
      } else if (mode == 2) {
        return {
          ip: remote.ip,
          uptime: Math.trunc((Date.now() - remote.socket.openTime) / 1000),
          nick: remote.nick,
          ssid: remote.ssid
        }
      } else if (mode == 3) {
        return {
          ip: remote.ip,
          uptime: Math.trunc((Date.now() - remote.socket.openTime) / 1000),
          nick: remote.nick,
          ssid: remote.ssid,
          isSecure: remote.TLS,
          isAuth: remote.boho.isAuthorized && !remote.resumed,
          encMode: ENC_MODE[remote.encMode]
        }
      } else if (mode == 4) {
        return {
          ip: remote.ip,
          uptime: Math.trunc((Date.now() - remote.socket.openTime) / 1000),
          channels: Array.from(remote.channels.keys()),
          retain: Array.from(remote.retain_signal.keys())
        }
      }

    } else {
      return { result: "nop" }
    }

  }


}

// ' | limited rate 3 addr 0 deliv 12 subs 0 fanout 0 oversize 0 notices 2' when any of them grew since the
// previous logStats line, else ''. The first line counts from the start.
const LIMITED = [['rate', 'rateLimited'], ['addr', 'addressRateLimited'], ['deliv', 'deliveriesLimited'],
  ['subs', 'subscriptionsRejected'], ['fanout', 'quotaExcluded'], ['oversize', 'oversizeRejected'], ['notices', 'quotaNotices'],
  ['retain', 'retainRefused'], ['anon', 'anonymousRefused']]
export function limitedText(counters, previous) {
  const grown = LIMITED.map(([label, key]) => [label, (counters[key] ?? 0) - (previous?.[key] ?? 0)])
  return grown.some(([, n]) => n > 0) ? ' | limited ' + grown.map(([label, n]) => `${label} ${n}`).join(' ') : ''
}
