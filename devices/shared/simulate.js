// 표준 명령을 상태에 적용한다. 가상 장치와 스키마 미리보기에서 실제 장치 동작을 흉내낸다.
//   on | off | toggle       → on=1/0. on 키가 없고 채널 키가 하나뿐이면(relay1.1 의 r1) 그 채널. 둘 이상이면 바꾸지 않음
//   all=1 | all=0           → 모든 채널 키(r1, s2: r 또는 s 와 숫자, 값 0/1). 채널이 없으면 바꾸지 않음
//   key=value               → key 설정
//   ?                       → 바꾸지 않음(상태 묻기, 답은 $state)
const KEY = /^[A-Za-z_][\w-]{0,31}$/;

// 채널 키: 릴레이 r1, r2, … 와 스위치 s1, s2, … (2026-11-29부터 이름으로 정함). 전에는 소문자+숫자 이름에 값이
// 0/1 인 키 전부였는데, 그러면 iris 의 밝기 b1=1 이나 색상 h1=0 처럼 값이 우연히 0/1 인 키도 바뀌었다.
export const isChannelKey = (key) => /^[rs]\d{1,2}$/.test(key);

const channelsOf = (state) => Object.keys(state).filter((k) => isChannelKey(k) && (state[k] === '0' || state[k] === '1'));

// on, off, toggle 이 바꾸는 키. 채널이 둘 이상이라 정할 수 없으면 null.
function powerKey(state) {
	if (state.on !== undefined) return 'on';
	const channels = channelsOf(state);
	return channels.length > 1 ? null : channels[0] ?? 'on';
}

export function applyCommand(state, command) {
	const next = { ...state };
	delete next._;
	const cmd = String(command ?? '').trim();
	// '?' asks for the state only (the scanner's check): nothing changes, the device answers with its $state.
	if (cmd === '?') return { state, changed: false };
	if (cmd === 'on' || cmd === 'off' || cmd === 'toggle') {
		const key = powerKey(next);
		if (!key) return { state, changed: false };
		next[key] = cmd === 'on' || (cmd === 'toggle' && next[key] !== '1') ? '1' : '0';
	} else if (cmd.includes('=')) {
		const index = cmd.indexOf('=');
		const key = cmd.slice(0, index).trim();
		const value = cmd.slice(index + 1).trim();
		if (!KEY.test(key) || value.includes(';')) return { state, changed: false };
		if (key === 'all') {
			const channels = channelsOf(next);
			if (!channels.length || (value !== '0' && value !== '1')) return { state, changed: false };
			for (const channel of channels) next[channel] = value;
		} else next[key] = value;
	} else {
		// 알 수 없는 버튼 명령은 마지막 명령으로만 기록한다.
		next.last = cmd.slice(0, 32);
	}
	const before = { ...state };
	delete before._;
	const keys = new Set([...Object.keys(before), ...Object.keys(next)]);
	const changed = [...keys].some((key) => before[key] !== next[key]);
	return { state: next, changed };
}

// 상태 키 명세(IODev contract.state)로 표준 처리 결과를 맞춘다: 바뀐 키만 본다.
//   { key: { kind: 'bool' | 'int' | 'number' | 'color' | 'enum' | 'text', min, max, values, readOnly } }
//   bool 은 1/0 (on/off/true/false 도 받음), int·number 는 범위로 자르고, color 는 #rrggbb, enum 은 values 안,
//   readOnly 는 명령으로 바꾸지 않는다. 맞지 않는 값은 앞의 값으로 되돌린다. 명세에 없는 키는 그대로.
export function applySpec(state, before, spec) {
	if (!spec || typeof spec !== 'object') return state;
	const next = { ...state };
	for (const [key, rule] of Object.entries(spec)) {
		if (!rule || next[key] === before[key] || next[key] === undefined) continue;
		const value = String(next[key]).trim();
		const revert = () => { if (before[key] === undefined) delete next[key]; else next[key] = before[key]; };
		if (rule.readOnly) { revert(); continue; }
		switch (rule.kind) {
			case 'bool': {
				const v = value.toLowerCase();
				if (['1', 'on', 'true'].includes(v)) next[key] = '1';
				else if (['0', 'off', 'false'].includes(v)) next[key] = '0';
				else revert();
				break;
			}
			case 'int':
			case 'number': {
				let n = Number(value);
				if (value === '' || !Number.isFinite(n)) { revert(); break; }
				if (rule.kind === 'int') n = Math.round(n);
				if (Number.isFinite(rule.min) && n < rule.min) n = rule.min;
				if (Number.isFinite(rule.max) && n > rule.max) n = rule.max;
				next[key] = rule.kind === 'int' || n !== Number(value) ? String(n) : value;
				break;
			}
			case 'color':
				if (/^#[0-9a-f]{6}$/i.test(value)) next[key] = value.toLowerCase(); else revert();
				break;
			case 'enum':
				if (Array.isArray(rule.values) && rule.values.map(String).includes(value)) next[key] = value; else revert();
				break;
		}
	}
	return next;
}
