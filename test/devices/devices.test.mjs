// The device rules folder (devices/): files that load in Node, the official types,
// and the places where an application adds widgets, pictures and types of its own.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import * as rules from '../../devices/shared/index.js';
import { validateSchema, registerWidget, WIDGET_NAMES } from '../../devices/shared/schema.js';
import { registerView, renderView, pickView, VIEW_KINDS, escapeHtml } from '../../devices/shared/view.js';

const devices = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'devices');
const files = dir => fs.readdirSync(path.join(devices, dir)).sort();

test('the rules load in Node from one entry', () => {
  for (const name of ['DeviceScanner', 'parseName', 'parseUi', 'formatName', 'formatUi', 'isExtendedUi', 'validateSchema',
    'pickSchema', 'renderView', 'pickView', 'parseState', 'formatState', 'applyCommand', 'imageWidgets', 'decodeImage', 'e2eSession']) {
    assert.ok(name in rules, name);
  }
});

// The virtual device runner and the virtual devices are kept with the device studio since 2026-11-30.
test('components parse; they import only files of this folder and the host client', () => {
  for (const dir of ['components']) {
    for (const file of files(dir)) {
      execFileSync(process.execPath, ['--check', path.join(devices, dir, file)]);
      const text = fs.readFileSync(path.join(devices, dir, file), 'utf8');
      for (const [, spec] of text.matchAll(/(?:\bfrom\s*|\bimport\s*\(?\s*)['"]([^'"]+)['"]/g)) {
        if (!spec.startsWith('.')) { assert.ok(spec.startsWith('node:'), `${file}: ${spec}`); continue; }
        if (spec === '../lib/io.js') continue; // the IOSignal browser client, served by the host
        assert.ok(fs.existsSync(path.join(devices, dir, spec)), `${file}: ${spec}`);
      }
    }
  }
});

test('every official type file is a valid screen and is listed in index.json', () => {
  const index = JSON.parse(fs.readFileSync(path.join(devices, 'types', 'index.json'), 'utf8'));
  const listed = new Set(JSON.stringify(index).match(/[a-z][a-z0-9-]*\.\d+/g));
  for (const file of files('types').filter(name => name !== 'index.json')) {
    const checked = validateSchema(JSON.parse(fs.readFileSync(path.join(devices, 'types', file), 'utf8')), { requireType: true });
    assert.equal(checked.ok, true, `${file}: ${checked.errors?.join('; ')}`);
    assert.ok(listed.has(file.replace(/\.json$/, '')), `${file} is not in index.json`);
  }
});

test('an application can add a widget and a picture kind; unknown ones are still refused', () => {
  const screen = { schema: 1, title: 'Mixer', controls: [{ widget: 'knob-x', label: 'Gain', key: 'gain', max: 11 }] };
  assert.equal(validateSchema(screen).ok, false);
  registerWidget('knob-x', (input, { errors, path, out }) => {
    if (typeof input.key !== 'string') errors.push(`${path}.key: needed`);
    else out.key = input.key;
    if (Number.isInteger(input.max)) out.max = input.max;
  });
  const checked = validateSchema(screen);
  assert.equal(checked.ok, true, checked.errors?.join('; '));
  assert.deepEqual(checked.schema.controls[0], { widget: 'knob-x', label: 'Gain', key: 'gain', max: 11 });
  assert.equal(validateSchema({ ...screen, controls: [{ widget: 'knob-x', label: 'x' }] }).ok, false);
  assert.throws(() => registerWidget('switch', () => {}), /widget name/);
  assert.throws(() => registerWidget('Bad', () => {}), /widget name/);
  assert.ok(!WIDGET_NAMES.includes('knob-x'), 'the rules list stays the official one');

  const view = { kind: 'meter-x', key: 'level' };
  assert.equal(pickView({ view }), null);
  assert.equal(renderView(view, { level: '5' }), '');
  registerView('meter-x', (v, state) => `<b>${escapeHtml(state[v.key])}</b>`);
  assert.equal(pickView({ view }), view);
  assert.equal(renderView(view, { level: '<5>' }), '<b>&lt;5&gt;</b>');
  registerView('broken-x', () => { throw new Error('bad') });
  assert.equal(renderView({ kind: 'broken-x' }, {}), '', 'a failing picture draws nothing');
  assert.throws(() => registerView('bulb', () => ''), /view kind/);
  assert.ok(!VIEW_KINDS.includes('meter-x'));
});

test('public device files never import the private folder', () => {
  for (const dir of ['shared', 'components']) {
    for (const file of files(dir)) {
      const text = fs.readFileSync(path.join(devices, dir, file), 'utf8');
      assert.doesNotMatch(text, /(?:from|import)\s*\(?\s*['"][^'"]*\/private\//, `${dir}/${file}`);
    }
  }
});

test('the private folder is never in the public allowlist', { skip: !fs.existsSync(path.join(devices, '..', '..', 'iosignal', 'scripts', 'public-files.json')) && 'the public repository is not checked out beside this one' }, () => {
  const policy = JSON.parse(fs.readFileSync(path.join(devices, '..', '..', 'iosignal', 'scripts', 'public-files.json'), 'utf8'));
  for (const name of [...policy.sync, ...policy.dist]) assert.ok(!/(^|\/)devices\/private\//.test(name), name);
});


test('public device files and tests name no private repository or path', () => {
  const pattern = new RegExp(['_iosig' + 'nal', 'agent-' + 'work', 'remocon' + '_kr', 'mon_' + 'remocon', '/Us' + 'ers/'].join('|'));
  const tests = path.join(devices, '..', 'test', 'devices');
  const checked = [
    ...['shared', 'components', 'types', 'conformance'].flatMap(dir => files(dir).map(file => path.join(devices, dir, file))),
    ...fs.readdirSync(tests).map(file => path.join(tests, file)),
  ];
  for (const file of checked) assert.doesNotMatch(fs.readFileSync(file, 'utf8'), pattern, file);
});

test('applyCommand: all=N changes the channel keys r1.., s1.. only', async () => {
  const { applyCommand, isChannelKey } = await import('../../devices/shared/simulate.js')
  assert.deepEqual(applyCommand({ r1: '0', r2: '1', r3: '0' }, 'all=1').state, { r1: '1', r2: '1', r3: '1' })
  assert.deepEqual(applyCommand({ s1: '1', s2: '1' }, 'all=0').state, { s1: '0', s2: '0' })
  // iris.1: the LED switches s1.. are channels; brightness b1 and colour c1 are not, even when b1 is 1.
  assert.deepEqual(applyCommand({ on: '1', s1: '1', b1: '1', c1: '#ff0000' }, 'all=0').state, { on: '1', s1: '0', b1: '1', c1: '#ff0000' })
  // iris.2: hue and brightness are never channels, whatever their value.
  const iris2 = { on: '1', h: '0', b: '1', h1: '0', b1: '1' }
  assert.deepEqual(applyCommand(iris2, 'all=1'), { state: iris2, changed: false })
  // Other names are not channels: led1 (before 2026-11-29 it was one).
  assert.deepEqual(applyCommand({ led1: '0', led2: '1' }, 'all=1'), { state: { led1: '0', led2: '1' }, changed: false })
  // A device without channels keeps its state (a controller sends on/off to it instead).
  assert.deepEqual(applyCommand({ on: '0' }, 'all=1'), { state: { on: '0' }, changed: false })
  assert.deepEqual(applyCommand({ r1: '0' }, 'all=2'), { state: { r1: '0' }, changed: false })
  assert.deepEqual(['r1', 's8', 's12', 'b1', 'h1', 'led1', 'r', 'R1', 'r123'].map(isChannelKey), [true, true, true, false, false, false, false, false, false])
})

test('applySpec: the standard result held to a state key spec', async () => {
  const { applyCommand, applySpec } = await import('../../devices/shared/simulate.js')
  const spec = { on: { kind: 'bool' }, level: { kind: 'int', min: 0, max: 100 }, color: { kind: 'color' }, mode: { kind: 'enum', values: ['a', 'b'] }, mem: { kind: 'int', readOnly: true }, t: { kind: 'number', min: -20, max: 50 } }
  const start = { on: '1', level: '60', color: '#ffb000', mode: 'a', mem: '100', t: '23.5' }
  const run = cmd => applySpec(applyCommand(start, cmd).state, start, spec)
  assert.equal(run('level=150').level, '100')
  assert.equal(run('level=-5').level, '0')
  assert.equal(run('level=abc').level, '60')
  assert.equal(run('level=42.6').level, '43')
  assert.equal(run('on=off').on, '0')
  assert.equal(run('on=maybe').on, '1')
  assert.equal(run('color=#AABBCC').color, '#aabbcc')
  assert.equal(run('color=red').color, '#ffb000')
  assert.equal(run('mode=c').mode, 'a')
  assert.equal(run('mem=1').mem, '100')
  assert.equal(run('t=23.75').t, '23.75')
  assert.equal(run('t=99').t, '50')
  assert.deepEqual(applySpec({ x: '1' }, {}, spec), { x: '1' }, 'keys outside the spec stay')
  assert.equal(applySpec(run('level=150'), start, undefined).level, '100')
})

test('applyCommand: ? changes nothing (state check)', async () => {
  const { applyCommand } = await import('../../devices/shared/simulate.js')
  assert.deepEqual(applyCommand({ on: '1' }, '?'), { state: { on: '1' }, changed: false })
})

test('validateSchema: fallback only on a widget with a key, naming another key', () => {
  const screen = control => validateSchema({ schema: 1, controls: [control] })
  assert.equal(screen({ widget: 'slider', key: 'h1', fallback: 'h' }).schema.controls[0].fallback, 'h')
  assert.equal(screen({ widget: 'slider', key: 'h1', fallback: 'h1' }).ok, false)
  assert.equal(screen({ widget: 'slider', key: 'h1', fallback: '1x' }).ok, false)
  assert.equal(screen({ widget: 'button', cmd: 'on', fallback: 'h' }).ok, false)
  // The type file itself
  const iris = JSON.parse(fs.readFileSync(new URL('../../devices/types/iris.2.json', import.meta.url), 'utf8'))
  assert.equal(validateSchema(iris, { requireType: true }).ok, true)
})
