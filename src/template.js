// Message JSON: { content, embeds, files, buttons: [{ label, style, emoji, row, url, reply }] }
// reply = another message object, or the name of a saved message.
const crypto = require('crypto');

const STYLES = { primary: 1, secondary: 2, success: 3, danger: 4, blue: 1, grey: 2, green: 3, red: 4 };

function validate(msg, depth = 0) {
  const fail = (m) => { throw new Error(m); };
  if (!msg || typeof msg !== 'object' || Array.isArray(msg)) fail('A message must be a JSON object.');
  if (depth > 5) fail('Buttons are nested too deeply (max 5).');
  if (msg.content && (typeof msg.content !== 'string' || msg.content.length > 2000)) fail('content must be text, max 2000 characters.');
  if (msg.embeds && (!Array.isArray(msg.embeds) || msg.embeds.length > 10)) fail('embeds must be a list of up to 10.');
  if (msg.files && (!Array.isArray(msg.files) || msg.files.length > 10)) fail('files must be a list of up to 10.');
  if (!msg.content && !msg.embeds?.length && !msg.files?.length) fail('Message needs content, embeds or files.');
  if (msg.buttons !== undefined) {
    if (!Array.isArray(msg.buttons)) fail('buttons must be a list.');
    for (const b of msg.buttons) {
      if (!b.label && !b.emoji) fail('Every button needs a label or emoji.');
      if (b.label && b.label.length > 80) fail('Button labels are max 80 characters.');
      if (b.url ? !/^https?:\/\//.test(b.url) : !b.reply) fail(`Button "${b.label}" needs an http(s) url or a reply.`);
      if (b.row !== undefined && !(Number.isInteger(b.row) && b.row >= 1 && b.row <= 5)) fail('row must be 1-5.');
      if (b.reply && typeof b.reply === 'object') validate(b.reply, depth + 1);
    }
    rows(msg.buttons);
  }
  return msg;
}

// Stable ids keep already-posted buttons working after you edit the JSON.
function assignIds(msg) {
  for (const b of msg.buttons || []) {
    b.id ||= crypto.randomBytes(4).toString('hex');
    if (typeof b.reply === 'object') assignIds(b.reply);
  }
  return msg;
}

function findButton(msg, id) {
  for (const b of msg.buttons || []) {
    if (b.id === id) return b;
    const nested = typeof b.reply === 'object' && findButton(b.reply, id);
    if (nested) return nested;
  }
  return null;
}

function rows(buttons) {
  const out = [[], [], [], [], []];
  const place = (b, i) => {
    if (i < 0 || out[i].length >= 5) throw new Error('Max 5 buttons per row and 5 rows.');
    out[i].push(b);
  };
  for (const b of buttons.filter((x) => x.row)) place(b, b.row - 1);
  for (const b of buttons.filter((x) => !x.row)) place(b, out.findIndex((r) => r.length < 5));
  return out.filter((r) => r.length);
}

function components(buttons, owner) {
  return rows(buttons || []).map((row) => ({
    type: 1,
    components: row.map((b) => {
      const custom = /^<(a?):(\w+):(\d+)>$/.exec(b.emoji || '');
      return {
        type: 2,
        label: b.label,
        emoji: !b.emoji ? undefined : custom ? { animated: !!custom[1], name: custom[2], id: custom[3] } : { name: b.emoji },
        ...(b.url ? { style: 5, url: b.url } : { style: STYLES[b.style] || 2, custom_id: `btn:${owner}:${b.id}` }),
      };
    }),
  }));
}

// Replaces {placeholders} in every string; unknown ones are left as written.
function fill(value, vars) {
  if (typeof value === 'string') return value.replace(/\{([a-z.]+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m));
  if (Array.isArray(value)) return value.map((v) => fill(v, vars));
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, fill(v, vars)]));
  return value;
}

module.exports = { validate, assignIds, findButton, components, fill };
