// The JavaScript rules answer every case of devices/conformance/device-rules.json (Kotlin, C++ and Python read the same file).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { parseName, formatName, isExtendedUi, parseUi, formatUi, parseEvent, formatEvent } from '../../devices/shared/discovery.js';
import { parseState } from '../../devices/shared/state.js';
import { parseList, validateSchema, fillState } from '../../devices/shared/schema.js';
import { isChannelKey, applyCommand } from '../../devices/shared/simulate.js';

const cases = JSON.parse(fs.readFileSync(new URL('../../devices/conformance/device-rules.json', import.meta.url), 'utf8'));

test('$name: parse and format', () => {
  for (const { input, name, group } of cases.name.cases) assert.deepEqual(parseName(input), { name, group }, JSON.stringify(input));
  for (const { input, output } of cases.formatName.cases) assert.equal(formatName(input), output, JSON.stringify(input));
});

test('$ui: extended or button list, parse and format', () => {
  for (const { input, extended, parsed } of cases.ui.cases) {
    assert.equal(isExtendedUi(input), extended, JSON.stringify(input));
    assert.deepEqual(parseUi(input), parsed, JSON.stringify(input));
  }
  for (const { input, buttons } of cases.ui.cases) assert.deepEqual(parseList(parseUi(input).ui ?? ''), buttons, JSON.stringify(input));
  for (const { input, output } of cases.formatUi.cases) assert.equal(formatUi(input), output, JSON.stringify(input));
});

test('$state: key=value pairs', () => {
  for (const { input, fields } of cases.state.cases) {
    const { _, ...parsed } = parseState(input);
    assert.deepEqual(parsed, fields, JSON.stringify(input));
  }
});

test('channel keys, all=N and on/off/toggle', () => {
  for (const { key, channel } of cases.channelKey.cases) assert.equal(isChannelKey(key), channel, JSON.stringify(key));
  for (const { state, command, fields, changed } of [...cases.allCommand.cases, ...cases.powerCommand.cases]) {
    const { _, ...before } = parseState(state);
    const result = applyCommand(before, command);
    assert.deepEqual(result.state, fields, `${state} ${command}`);
    assert.equal(result.changed, changed, `${state} ${command}`);
  }
});

test('fillState: compact state filled from fallback keys', () => {
  const { ok, schema } = validateSchema(cases.fillState.schema);
  assert.ok(ok);
  for (const { state, fields } of cases.fillState.cases) {
    const { _, ...filled } = fillState(schema.controls, parseState(state));
    assert.deepEqual(filled, fields, state);
  }
});

test('<cid>@event: parse and format, e=1 in $ui', () => {
  for (const { input, event } of cases.event.cases) assert.deepEqual(parseEvent(input), event, JSON.stringify(input));
  for (const { input, output } of cases.formatEvent.cases) assert.equal(formatEvent(input), output, JSON.stringify(input));
  for (const { input, event } of cases.uiEvent.cases) assert.equal(parseUi(input).hasEvent === true, event, JSON.stringify(input));
  for (const { input, output } of cases.uiEvent.format) assert.equal(formatUi(input), output, JSON.stringify(input));
});
