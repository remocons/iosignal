// The virtual device runner without its host: the definition checks, the `device` object handed to the device's
// functions and the protocol, the same for every place a device file runs:
//   device-runner.js  a Node process per device (io-server, IOSignal Desktop)
//   a web page        the device studio, with the in-page broker (LocalIO)
// No Node.js modules here: the host loads the file, makes the client and passes what it needs.
//
// Protocol (the Arduino and remocon.kr devices speak the same, see shared/discovery.js):
//   #search -> #notify <id>; <cid>@ <command> -> its $state; on ready $panel, $view, $name, $ui, $state, #notify.
//   With channel: '#lab' it is a member of that group: it answers with the channel and follows #lab$state.
import { formatState, parseState } from '../shared/state.js'
import { applyCommand, applySpec } from '../shared/simulate.js'
import { validateSchema } from '../shared/schema.js'
import { formatEvent, formatName, formatUi, parseName } from '../shared/discovery.js'

export const FUNCTIONS = ['onReady', 'onCommand', 'onTick', 'onStop', 'onInput']
// id.key: the key may contain dots, the ID may not, and an ID has at most 8 characters.
export const AUTH_FORMAT = /^[^.\s]{1,8}\.\S+$/
export const NETWORKS = ['local', 'global']
const SIGNAL_E2E = 0xd2
const PAYLOAD_BINARY = 2

// auth is one id.key for both networks, or { local, global } with either left out.
export const authFor = (auth, network) => typeof auth === 'object' ? auth?.[network] : auth

function checkAuth(auth) {
  if (typeof auth === 'object' && auth !== null) {
    return Object.keys(auth).every(network => NETWORKS.includes(network)) && NETWORKS.every(network => auth[network] === undefined || AUTH_FORMAT.test(auth[network]))
  }
  return AUTH_FORMAT.test(auth)
}

/** The errors of a device definition (the default export of a device file), [] when it is valid. */
export function checkDefinition(definition) {
  const errors = []
  if (!definition || typeof definition !== 'object') return ['default export must be an object']
  if (typeof definition.name !== 'string' || !definition.name) errors.push('name is required')
  if (definition.channel !== undefined && !/^#[\w-]{1,32}$/.test(definition.channel)) errors.push('channel must look like #lab')
  // A group's $ui must be the extended form (t=, p=1 or v=1): a plain button list on a channel is legacy2.
  if (definition.channel !== undefined && !definition.type && !definition.schema && !definition.view) errors.push('a group (channel) needs a type, a schema or a view')
  if (definition.events !== undefined && typeof definition.events !== 'boolean') errors.push('events must be true or false')
  if (definition.events && definition.channel !== undefined) errors.push('a group (channel) sends no events')
  if (definition.events && !definition.type && !definition.schema && !definition.view) errors.push('events need a type, a schema or a view (e=1 is a key of the extended $ui)')
  if (definition.state !== undefined && typeof definition.state !== 'object') errors.push('state must be an object of key: value')
  if (definition.schema) {
    const checked = validateSchema(definition.schema)
    if (!checked.ok) errors.push(...checked.errors.map(error => `schema ${error}`))
  }
  if (definition.auth !== undefined && !checkAuth(definition.auth)) errors.push('auth must be id.key or { local, global }, with an ID of 8 characters or fewer')
  for (const key of FUNCTIONS) {
    if (definition[key] !== undefined && typeof definition[key] !== 'function') errors.push(`${key} must be a function`)
  }
  return errors
}

/** What a device list may show of a definition: login IDs only, never keys. */
export function describeDefinition({ name, type, ui, state, view, autostart, every, schema, auth, channel, events }) {
  const authId = Object.fromEntries(NETWORKS.map(network => [network, authFor(auth, network)?.split('.')[0] ?? null]))
  return { name, type, ui, state, view, autostart, every, schema: schema ?? null, authId, channel: channel ?? null, events: events === true }
}

/**
 * The SIGNAL_E2E message of a device: [0xD2][tag length][tag][payload type 2 = binary][sealed payload]. Built here
 * because the client's signal_e2e needs a login, while boards send it anonymously too.
 */
export function signalE2EPacket(tag, sealed) {
  const tagBytes = new TextEncoder().encode(tag)
  const packet = new Uint8Array(3 + tagBytes.length + sealed.length)
  packet.set([SIGNAL_E2E, tagBytes.length])
  packet.set(tagBytes, 2)
  packet[2 + tagBytes.length] = PAYLOAD_BINARY
  packet.set(sealed, 3 + tagBytes.length)
  return packet
}

// Node clients take Buffers, the browser client Uint8Arrays (or a Buffer polyfill when the page has one).
const bytes = data => globalThis.Buffer ? globalThis.Buffer.from(data.buffer ?? data, data.byteOffset ?? 0, data.byteLength ?? data.length) : data

/**
 * Runs a definition on a client that is connecting (or will). The host makes the client, logs it in and closes the
 * process or page; this does everything between.
 * @param {object} definition  a checked definition (checkDefinition)
 * @param {object} io          an iosignal client (IO, IOCongSocket, LocalIO)
 * @param {object} [hooks]
 *   log(level, ...args)       level 'info', 'warn', 'error' or 'log' (the device's own device.log)
 *   meta(data)                { id, cid, link, broker, state, recent, authFailed? } on every change
 *   signal(dir, tag, value)   'out': each signal the device sends (tag with its CID); 'in': '#search' and commands
 *   handled({ command, by, before, state })  after a command: by 'onCommand' or 'applyCommand'
 *   brokerUrl()               the broker for meta.broker and $ui broker=, or null to leave it out
 *                             ($ui leaves out a loopback address: other clients cannot reach it, see uiBroker)
 *   e2eKey                    the E2E key set on the card (device.e2eKey); setE2eKey() changes it
 *   loginId                   the login ID, for the message when the login fails
 *   spec                      state key spec { key: { kind, min, max, values, readOnly } } (IODev contract.state):
 *                             the standard handling's result is held to it; onCommand stays the device's own
 * @returns {{ device, command(text): Promise<void>, setE2eKey(key), input(data), stop(): Promise<void> }}
 *   command(text): a command handed over by the host itself, handled as one from the broker (also while the
 *   client is not connected: the state changes and meta reports it; $state goes out once connected)
 */
// The broker for $ui broker=, or undefined to leave the key out. $ui is kept on the broker and read by every app
// that finds the device, so a loopback address (a device next to io-server, in its container or IOSignal Desktop)
// would point those apps at themselves. The host still gets it in meta.broker.
export function uiBroker(url) {
  if (!url) return undefined
  let host
  try { host = new URL(url).hostname } catch { return undefined }
  host = host.replace(/^\[|\]$/g, '').toLowerCase()
  const loopback = host === 'localhost' || host.endsWith('.localhost') || /^127\./.test(host) || host === '::1' || host === '0.0.0.0'
  return loopback ? undefined : url
}

export function runDevice(definition, io, hooks = {}) {
  const log = (level, ...args) => hooks.log?.(level, ...args)
  const brokerUrl = () => hooks.brokerUrl?.() ?? null
  const recent = []
  let e2eKey = hooks.e2eKey ?? ''
  let stopped = false
  let eventNumber = 0
  const { channel } = definition
  let state = { ...(definition.state ?? {}) }
  const deviceId = () => channel ?? io.cid
  const tag = field => channel ? `${channel}$${field}` : `@$${field}`
  const fullTag = signalTag => signalTag.startsWith('@') ? `${io.cid}${signalTag}` : signalTag
  const report = extra => hooks.meta?.({
    id: deviceId(), cid: io.cid, link: io.getStateName(), broker: io.getStateName() === 'ready' ? brokerUrl() : null,
    state, recent: recent.slice(-8), ...extra,
  })
  const guard = async (name, fn) => {
    try { return await fn() } catch (error) { log('error', `${name}:`, error?.message ?? error) }
  }
  // Every signal the device sends goes through here, so the host can show it.
  const send = (signalTag, ...args) => {
    hooks.signal?.('out', fullTag(signalTag), args[0])
    return io.signal(signalTag, ...args)
  }

  const device = {
    get state() { return state },
    get cid() { return io.cid },
    get e2eKey() { return e2eKey },
    io,
    // A key set to undefined or null is removed (a compact state leaves out what the app fills in).
    set(patch) {
      state = { ...state, ...patch }
      for (const key of Object.keys(patch ?? {})) if (patch[key] == null) delete state[key]
      device.publish()
    },
    publish() {
      if (io.getStateName() === 'ready') send(tag('state'), formatState(state))
      report()
    },
    signal: (signalTag, ...args) => send(signalTag, ...args),
    // A momentary event on <cid>@event ("press=b1;n=17"), for a definition with events: true. The number goes up
    // by one with every event sent and wraps after 255. False when it was not sent (not ready, or a bad name/value).
    event(name, value = '') {
      if (!definition.events || channel || io.getStateName() !== 'ready') return false
      const text = formatEvent({ name, value, n: eventNumber })
      if (!text) {
        log('warn', 'event: bad name or value', name)
        return false
      }
      eventNumber = (eventNumber + 1) & 255
      send('@event', text)
      return true
    },
    // Binary data encrypted end to end with key (Boho encrypt_e2e); only a receiver with the key opens it.
    signalE2E(signalTag, data, key) {
      if (io.getStateName() !== 'ready' || !key) return false
      const sealed = io.boho.encrypt_e2e(bytes(data), key)
      hooks.signal?.('out', fullTag(signalTag), new Uint8Array(sealed))
      io.send_enc_mode(bytes(signalE2EPacket(signalTag, sealed)))
      return true
    },
    listen: (signalTag, handler) => io.listen(signalTag, handler),
    log: (...args) => log('log', ...args),
  }

  io.on('auth_fail', () => {
    log('error', 'login failed', hooks.loginId ? `for ${hooks.loginId}` : '')
    report({ authFailed: true })
  })
  io.on('error', error => log('warn', 'io:', error?.message ?? error?.type ?? 'connection error'))
  io.on('change', () => report())
  io.listen('#search', () => {
    hooks.signal?.('in', '#search', '')
    send('#notify', deviceId())
  })
  // A group member reads the shared state; the app writes it.
  if (channel) {
    io.listen(tag('state'), (signalTag, text) => {
      if (typeof text !== 'string') return
      const { _, ...shared } = parseState(text)
      state = { ...state, ...shared }
      report()
    })
  }
  // One command, from the broker ('<cid>@') or from the host itself (command(), e.g. a click in a 3D space).
  async function handle(text) {
    recent.push({ at: Date.now(), command: text })
    log('info', 'command:', text)
    const before = state
    const handled = await guard('onCommand', () => definition.onCommand?.(text, device))
    // The device's onCommand, or the standard handling when it is missing or does not return true.
    // With a state key spec (an IODev package's contract.state), the standard result is held to it (applySpec).
    if (handled !== true) state = applySpec(applyCommand(state, text).state, before, hooks.spec)
    hooks.handled?.({ command: text, by: handled === true ? 'onCommand' : 'applyCommand', before, state })
    // Answer even when nothing changed, so a control UI drops its pending value.
    device.publish()
  }
  io.listen('@', (signalTag, command) => {
    // '@' also fires for every '@topic' direct message; only '<cid>@' is a command (rule 4).
    if (signalTag !== '@') return
    const text = typeof command === 'string' ? command : JSON.stringify(command)
    hooks.signal?.('in', `${io.cid}@`, text)
    return handle(text)
  })
  io.on('ready', () => {
    io.iam('virtual-device') // the name monitors show for this connection
    const { type, ui, schema, view, events } = definition
    // $name is "name:category", $ui the buttons or t=…;p=1;v=1;b=…. The screen and the picture nest, so they go
    // on tags of their own, sent first so that p=1 and v=1 point at values already kept on the broker.
    if (schema) send(tag('panel'), JSON.stringify(schema))
    if (view) send(tag('view'), JSON.stringify(view))
    send(tag('name'), formatName(parseName(definition.name)))
    send(tag('ui'), formatUi({ type, ui, panel: Boolean(schema), view: Boolean(view), event: Boolean(events), broker: uiBroker(brokerUrl()) }))
    // The shared state of a group is left alone on boot: a new member must not reset it.
    if (!channel) send(tag('state'), formatState(state))
    send('#notify', deviceId())
    guard('onReady', () => definition.onReady?.(device))
    log('info', 'ready cid:', io.cid)
    report()
  })

  const ticker = definition.onTick && setInterval(() => guard('onTick', () => definition.onTick(device)), definition.every ?? 2000)

  return {
    device,
    command: text => handle(String(text ?? '')),
    setE2eKey(key) { e2eKey = String(key ?? '') },
    // Data from the host, such as a webcam picture for a camera: { kind, type, data }.
    input(data) { if (definition.onInput) guard('onInput', () => definition.onInput(data, device)) },
    async stop() {
      if (stopped) return
      stopped = true
      clearInterval(ticker)
      await guard('onStop', () => definition.onStop?.(device))
      io.destroy()
    },
  }
}
