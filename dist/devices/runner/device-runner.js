// Runs one device file as an IOSignal client in a Node process (io-server, IOSignal Desktop), speaking the same
// protocol as the Arduino and remocon.kr devices (core.js: #search -> #notify <id>; @ <command>; $name, $ui, $state).
// With --inspect it only loads the file and prints its definition, so user code never runs in the host.
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import fs from 'node:fs'
import { checkDefinition, describeDefinition, runDevice, authFor, AUTH_FORMAT } from './core.js'

// The checks, the device object and the protocol are in core.js (also used by pages that run devices);
// this file loads a device file, makes the client and talks to the host process.
export { AUTH_FORMAT }

export async function loadDevice(file) {
  const definition = file.endsWith('.json')
    ? JSON.parse(fs.readFileSync(file, 'utf8'))
    : (await import(pathToFileURL(file).href + `?t=${fs.statSync(file).mtimeMs}`)).default
  const errors = checkDefinition(definition)
  if (errors.length) throw new Error(errors.join('; '))
  return definition
}

// A device package (a module that also exports format, meta, contract, scene, …; IOSignal studio's IODev): what a
// device list may show of it. Plain device files have none.
async function packageOf(file) {
  if (file.endsWith('.json')) return null
  const mod = await import(pathToFileURL(file).href + `?t=${fs.statSync(file).mtimeMs}`)
  if (typeof mod.format !== 'string') return null
  const scene = mod.scene && typeof mod.scene === 'object' ? mod.scene : null
  return {
    format: mod.format, id: mod.meta?.id ?? null, title: mod.meta?.title ?? null, rev: mod.meta?.rev ?? null,
    scene: scene ? { modes: Array.isArray(scene.modes) ? scene.modes : [], default: scene.default ?? null, '3d': scene['3d']?.kind ?? null, iso: scene.iso?.shape ?? null } : null,
    tests: Array.isArray(mod.tests) ? mod.tests.length : 0,
  }
}

async function inspect(file) {
  try {
    const definition = describeDefinition(await loadDevice(file))
    const pkg = await packageOf(file)
    console.log(JSON.stringify({ ok: true, definition, ...(pkg && { package: pkg }) }))
  } catch (error) {
    console.log(JSON.stringify({ ok: false, error: error.message }))
  }
}

async function run(file) {
  const { config, ready, meta, fatal, onShutdown } = await import('./lib.js')
  // The client library comes from the host: IOSignal Desktop passes its own build, io-server the npm package.
  const { IO, IOCongSocket } = await import(config.module ?? 'iosignal')

  let definition
  try {
    definition = await loadDevice(file)
  } catch (error) {
    return fatal(error)
  }

  const url = definition.url ?? config.url
  const io = url.startsWith('cong://') ? new IOCongSocket(url) : new IO(url)
  // A key set on the card wins over the one in the file. With neither, the device stays anonymous.
  const login = config.auth ?? authFor(definition.auth, config.network)
  if (login) io.auth(login)
  // An IODev package: its contract's state key spec holds the standard handling to the declared ranges.
  const pkg = file.endsWith('.json') ? null : await import(pathToFileURL(file).href + `?t=${fs.statSync(file).mtimeMs}`).catch(() => null)
  const running = runDevice(definition, io, {
    spec: pkg?.format && pkg.contract?.state && typeof pkg.contract.state === 'object' ? pkg.contract.state : undefined,
    log: (level, ...args) => (level === 'error' ? console.error : console.log)(...args),
    meta,
    // After a switcher redirect the socket holds the broker itself, not the switcher's address.
    brokerUrl: () => (io.socket?.url ?? url).replace(/\/$/, ''),
    e2eKey: config.e2eKey ?? '', // set on the card (vdevice_e2e); the host may change it while running
    loginId: login?.split('.')[0],
  })

  // From the host: a new E2E key, or data for the device (vdevice_input), such as a webcam picture for a camera.
  process.on('message', message => {
    if (message?.t === 'e2e') {
      running.setE2eKey(message.key)
      console.log(message.key ? 'E2E key set' : 'E2E key cleared')
      return
    }
    if (message?.t !== 'input') return
    const { kind, type, data } = message.input ?? {}
    running.input({ kind, type, data: Buffer.from(String(data ?? ''), 'base64') })
  })

  ready()
  onShutdown(() => running.stop())
}

const args = process.argv.slice(2)
if (args[0] === '--inspect') await inspect(path.resolve(args[1]))
else if (args[0]) await run(path.resolve(args[0]))
