// The public API for making an IOSignal device in JavaScript (Node.js or a browser): a definition object and a
// client. It runs the device rules for you: answers #search with #notify, sends $panel/$view, $name, $ui and
// $state on every connect, takes commands on <cid>@ and answers each one with $state.
//
//   import { IO } from 'iosignal'                       // or IO from 'iosignal/io' in a browser
//   import { runDevice } from 'iosignal/devices/device.js'
//   const lamp = runDevice({ name: '내 조명:거실', type: 'light.1', state: { on: '0' } }, new IO(url))
//
// Only what this file exports is the public API. It is a thin layer over the virtual device runner
// (runner/core.js), which io-server --devices, io-device and IOSignal Desktop use and which may change.
import { checkDefinition as check, runDevice as run } from './runner/core.js'

/**
 * The errors of a device definition, [] when it is valid.
 * @param {object} definition
 * @returns {string[]}
 */
export function checkDefinition(definition) {
  return check(definition)
}

/**
 * Runs a device on an IOSignal client. Call it right after making the client: the device announces itself on each
 * 'ready' (the first connect and every reconnect).
 *
 * The definition:
 *   name        'name:category' ($name; the category is optional)
 *   type        an official type such as 'light.1' (its screen and picture come with it), or
 *   ui          a button list such as 'on,off,toggle', or
 *   schema      a screen of its own ($panel, the same format as the type files)
 *   view        a picture of its own ($view), e.g. { kind: 'bulb', on: 'on' }
 *   state       the first state, { key: 'value' }
 *   events      true: the device sends momentary events with device.event() ($ui gets e=1; needs type, schema or view)
 *   channel     '#name': a member of a group channel instead of a device of its own
 *   onReady(device), onCommand(command, device), onTick(device) every `every` ms (default 2000), onStop(device)
 *     onCommand returns true when it handled the command; otherwise on, off, toggle, key=value, all=1/0 and ? are
 *     handled for it. Every command is answered with $state either way.
 *
 * The device object handed to the functions: device.state, device.cid, device.set(patch) (changes and sends $state),
 * device.publish(), device.event(name, value) (a momentary event on <cid>@event, numbered for you),
 * device.signal(tag, ...values), device.listen(tag, handler), device.log(...args).
 *
 * @param {object} definition
 * @param {object} io an iosignal client (IO from 'iosignal' or 'iosignal/io', IOCongSocket)
 * @param {object} [options]
 * @param {(level: 'info'|'warn'|'error'|'log', ...args: any[]) => void} [options.log] where the device's lines go
 * @param {object} [options.spec] experimental: a state key spec { key: { kind: 'bool'|'int'|'number'|'color'|'enum'|'text',
 *   min, max, values, readOnly } } the standard command handling is held to (from the IODev device package format)
 * @returns {{ device: object, command(text: string): Promise<void>, stop(): Promise<void> }}
 *   command(text): handle a command as if it came from the broker; stop(): onStop, then close the client
 * @throws {TypeError} when the definition has errors (see checkDefinition)
 */
export function runDevice(definition, io, { log, spec } = {}) {
  const errors = check(definition)
  if (errors.length) throw new TypeError(`invalid device definition: ${errors.join('; ')}`)
  if (!io || typeof io.listen !== 'function' || typeof io.signal !== 'function') throw new TypeError('runDevice needs an iosignal client')
  const running = run(definition, io, { log, spec })
  return { device: running.device, command: running.command, stop: running.stop }
}
