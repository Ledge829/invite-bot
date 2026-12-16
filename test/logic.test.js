const assert = require('assert');
const { attribute, countFor } = require('../src/tracker');
const { score, DAY } = require('../src/alt');
const t = require('../src/template');

const inv = (uses, inviterId = 'a', extra = {}) => ({ uses, maxUses: 0, inviterId, ...extra });
const M = (o) => new Map(Object.entries(o));
const codes = (r) => r.map((x) => x?.code ?? null);

assert.deepStrictEqual(codes(attribute(M({ x: inv(1), y: inv(0) }), M({ x: inv(2), y: inv(0) }), 1)), ['x']);
assert.deepStrictEqual(codes(attribute(M({ x: inv(1) }), M({ x: inv(3) }), 2)), ['x', 'x']);
assert.deepStrictEqual(codes(attribute(M({ x: inv(0), y: inv(0) }), M({ x: inv(1), y: inv(1) }), 2)), [null, null]);
assert.deepStrictEqual(codes(attribute(M({ x: inv(0, 'a', { maxUses: 1 }) }), M({}), 1)), ['x']);
assert.deepStrictEqual(codes(attribute(M({ x: inv(0, 'a', { maxUses: 1, deletedAt: 1 }) }), M({}), 1, 999999)), [null]);
assert.deepStrictEqual(codes(attribute(M({ x: inv(1) }), M({ x: inv(1) }), 1)), [null]);
assert.deepStrictEqual(codes(attribute(M({ x: inv(1) }), M({ x: inv(2) }), 2)), [null, null]);
assert.deepStrictEqual(codes(attribute(M({}), M({ n: inv(1) }), 1)), ['n']);

assert.strictEqual(countFor({ b: { inviterId: 'a' }, a: { inviterId: 'a' }, c: { inviterId: 'a', left: true }, d: { inviterId: 'a', suspected: true } }, 'a', true), 1);

const cfg = { minDays: 7, threshold: 60 };
const base = { hasAvatar: true, username: 'someone', inviterName: 'other', recentYoung: 0, rejoin: false };
assert(score({ ...base, createdAt: Date.now() - DAY }, cfg).suspected);
assert(!score({ ...base, createdAt: Date.now() - 400 * DAY }, cfg).suspected);

const msg = t.assignIds(t.validate(require('../example.json')));
assert.strictEqual(t.findButton(msg, msg.buttons[1].id).label, 'Video guide');
assert.strictEqual(t.components(msg.buttons, 'ex')[0].components.length, 2);
assert.strictEqual(t.fill({ c: '{user} {nope}' }, { user: 'u' }).c, 'u {nope}');
assert.throws(() => t.validate({ content: 'x', buttons: [{ label: 'a' }] }));
assert.throws(() => t.validate({ content: 'x', buttons: Array(26).fill({ label: 'a', url: 'https://x.y' }) }));
console.log('all logic tests passed');
