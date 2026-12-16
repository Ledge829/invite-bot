const fs = require('fs');
const path = require('path');
const { MessageFlags, PermissionFlagsBits } = require('discord.js');
const store = require('./store');
const { validate, assignIds, findButton } = require('./template');
const { countFor } = require('./tracker');
const { build, cleanName } = require('./messages');

const STR = 3, BOOL = 5, USER = 6, CHANNEL = 7, INT = 4, FILE = 11, SUB = 1;
const opt = (type, name, description, required = false, extra = {}) => ({ type, name, description, required, ...extra });
const sub = (name, description, ...options) => ({ type: SUB, name, description, options });
const nameOpt = (d = 'Saved message name') => opt(STR, 'name', d, true, { autocomplete: true });
const textChannel = (required) => opt(CHANNEL, 'channel', 'Target channel', required, { channel_types: [0, 5] });
const admin = String(PermissionFlagsBits.ManageGuild);

const definitions = [
  { name: 'invites', description: 'Invite stats', options: [
    sub('check', 'Invite count for a member', opt(USER, 'user', 'Member')),
    sub('who', 'Who invited a member', opt(USER, 'user', 'Member', true)),
    sub('leaderboard', 'Top inviters'),
  ] },
  { name: 'inviteadmin', description: 'Invite log setup', default_member_permissions: admin, options: [
    sub('channel', 'Set the invite log channel', textChannel(true)),
    sub('edit', 'Edit the log message text in a popup'),
    sub('use', 'Use a saved JSON message as the log message', nameOpt()),
    sub('preview', 'Preview the log message'),
    sub('alts', 'Alt detection settings',
      opt(INT, 'min_days', 'Accounts younger than this are flagged', false, { min_value: 0, max_value: 365 }),
      opt(BOOL, 'exclude', 'Leave suspected alts out of counts')),
    sub('mark', 'Manually mark a member as alt or clean', opt(USER, 'user', 'Member', true), opt(BOOL, 'alt', 'Is an alt', true)),
  ] },
  { name: 'json', description: 'Saved messages', default_member_permissions: admin, options: [
    sub('save', 'Save JSON (file, text, or leave empty for a popup)', opt(STR, 'name', 'Name to save as', true), opt(FILE, 'file', '.json file'), opt(STR, 'text', 'JSON text')),
    sub('get', 'Download a saved message', nameOpt()),
    sub('delete', 'Delete a saved message', nameOpt()),
    sub('list', 'List saved messages'),
  ] },
  { name: 'post', description: 'Post or update a saved message', default_member_permissions: admin, options: [
    nameOpt(), textChannel(false), opt(STR, 'message_id', 'Edit this existing bot message instead'),
  ] },
  { name: 'button', description: 'Buttons on saved messages', default_member_permissions: admin, options: [
    sub('add', 'Add a button', nameOpt(), opt(STR, 'label', 'Button text', true, { max_length: 80 }),
      opt(STR, 'reply_text', 'Private reply text (video links play inline)'),
      opt(STR, 'reply_json', 'Saved message to show privately', false, { autocomplete: true }),
      opt(STR, 'media', 'Saved media to attach to the reply'),
      opt(STR, 'url', 'Make it a link button'),
      opt(STR, 'emoji', 'Emoji'),
      opt(STR, 'style', 'Colour', false, { choices: ['blue', 'grey', 'green', 'red'].map((v) => ({ name: v, value: v })) })),
    sub('remove', 'Remove a button', nameOpt(), opt(STR, 'label', 'Button text', true)),
  ] },
  { name: 'media', description: 'Saved videos and images', default_member_permissions: admin, options: [
    sub('add', 'Upload a file', opt(STR, 'name', 'Name', true), opt(FILE, 'file', 'Video or image', true)),
    sub('delete', 'Delete a file', opt(STR, 'name', 'Name', true)),
    sub('list', 'List files'),
  ] },
];

const ephemeral = MessageFlags.Ephemeral;
const say = (i, content) => (i.deferred || i.replied ? i.editReply : i.reply).call(i, { content, flags: ephemeral, allowedMentions: { parse: [] } });
const modal = (id, title, label, value) => ({ custom_id: id, title, components: [{ type: 1, components: [
  { type: 4, custom_id: 'v', label, style: 2, required: true, max_length: 4000, ...(value ? { value: value.slice(0, 4000) } : {}) },
] }] });

function getMessage(g, name) {
  const msg = g.messages[cleanName(name)];
  if (!msg) throw new Error(`No saved message called "${name}".`);
  return msg;
}

function put(g, name, msg) {
  const key = cleanName(name);
  if (!key) throw new Error('Invalid name.');
  g.messages[key] = assignIds(validate(msg));
  store.save();
  return key;
}

function parse(text) {
  try { return JSON.parse(text); } catch (e) { throw new Error(`Invalid JSON: ${e.message}`); }
}

async function download(att, max) {
  if (att.size > max) throw new Error(`File is too big (max ${Math.round(max / 1e6)} MB).`);
  const res = await fetch(att.url);
  if (!res.ok) throw new Error('Download failed.');
  return Buffer.from(await res.arrayBuffer());
}

const sampleVars = (i) => ({
  'user': `<@${i.user.id}>`, 'user.name': i.user.username, 'user.id': i.user.id, 'server': i.guild.name,
  'membercount': i.guild.memberCount, 'inviter': `<@${i.client.user.id}>`, 'inviter.name': i.client.user.username,
  'count': 4, 'code': 'abc123', 'account.age': '400d', 'alt.status': 'Clear', 'alt.reasons': 'none',
});

async function command(i) {
  const g = store.guild(i.guildId);
  const o = i.options;
  const action = `${i.commandName} ${o.getSubcommand(false) ?? ''}`.trim();

  // Popups must be the first response, so they come before any defer.
  if (action === 'inviteadmin edit') {
    return i.showModal(modal('tpl', 'Invite log message', 'Text with {placeholders}', g.messages[g.template].content));
  }
  if (action === 'json save' && !o.getAttachment('file') && !o.getString('text')) {
    const key = cleanName(o.getString('name'));
    const current = g.messages[key] ? JSON.stringify(g.messages[key], null, 2) : '';
    return i.showModal(modal(`json:${key}`, `Save ${key}`.slice(0, 45), 'JSON', current.length <= 4000 ? current : ''));
  }
  await i.deferReply({ flags: ephemeral });

  switch (action) {
    case 'invites check': {
      const u = o.getUser('user') ?? i.user;
      return say(i, `<@${u.id}> has **${countFor(g.joins, u.id, g.alt.excludeFromCount)}** invites.`);
    }
    case 'invites who': {
      const u = o.getUser('user');
      const j = g.joins[u.id];
      if (!j?.inviterId) return say(i, 'Inviter unknown.');
      const staff = i.memberPermissions.has(PermissionFlagsBits.ManageGuild);
      return say(i, `<@${u.id}> was invited by <@${j.inviterId}> (\`${j.code}\`)${staff && j.suspected ? `\n⚠️ Possible alt: ${j.reasons.join(', ') || 'marked by staff'}` : ''}`);
    }
    case 'invites leaderboard': {
      const ids = [...new Set(Object.values(g.joins).map((j) => j.inviterId).filter(Boolean))];
      const top = ids.map((id) => [id, countFor(g.joins, id, g.alt.excludeFromCount)]).filter(([, n]) => n).sort((a, b) => b[1] - a[1]).slice(0, 15);
      return say(i, top.map(([id, n], k) => `**${k + 1}.** <@${id}> — ${n}`).join('\n') || 'No invites yet.');
    }
    case 'inviteadmin channel':
      g.logChannel = o.getChannel('channel').id; store.save();
      return say(i, `Invite logs go to <#${g.logChannel}>.`);
    case 'inviteadmin use':
      getMessage(g, o.getString('name'));
      g.template = cleanName(o.getString('name')); store.save();
      return say(i, `Log message is now \`${g.template}\`.`);
    case 'inviteadmin preview':
      return i.editReply(build(g, g.messages[g.template], g.template, sampleVars(i)));
    case 'inviteadmin alts':
      g.alt.minDays = o.getInteger('min_days') ?? g.alt.minDays;
      g.alt.excludeFromCount = o.getBoolean('exclude') ?? g.alt.excludeFromCount;
      store.save();
      return say(i, `Flag accounts under ${g.alt.minDays} days. Suspected alts excluded: ${g.alt.excludeFromCount}.`);
    case 'inviteadmin mark': {
      const j = g.joins[o.getUser('user').id];
      if (!j) return say(i, 'No join record for that member.');
      j.override = j.suspected = o.getBoolean('alt'); store.save();
      return say(i, 'Updated.');
    }
    case 'json save': {
      const file = o.getAttachment('file');
      const text = file ? (await download(file, 200_000)).toString('utf8') : o.getString('text');
      return say(i, `Saved \`${put(g, o.getString('name'), parse(text))}\`.`);
    }
    case 'json get': {
      const key = cleanName(o.getString('name'));
      return i.editReply({ files: [{ attachment: Buffer.from(JSON.stringify(getMessage(g, key), null, 2)), name: `${key}.json` }] });
    }
    case 'json delete': {
      const key = cleanName(o.getString('name'));
      getMessage(g, key);
      if (key === g.template) return say(i, "That one is the invite log message. Switch with /inviteadmin use first.");
      delete g.messages[key]; store.save();
      return say(i, 'Deleted.');
    }
    case 'json list':
      return say(i, Object.keys(g.messages).map((k) => `\`${k}\``).join(', ') || 'Nothing saved.');
    case 'post': {
      const key = cleanName(o.getString('name'));
      const payload = build(g, getMessage(g, key), key, { server: i.guild.name, membercount: i.guild.memberCount });
      const channel = o.getChannel('channel') ? await i.guild.channels.fetch(o.getChannel('channel').id) : i.channel;
      const id = o.getString('message_id');
      if (!id) await channel.send(payload);
      else await (await channel.messages.fetch(id)).edit({ ...payload, attachments: [] });
      return say(i, id ? 'Updated.' : 'Posted.');
    }
    case 'button add': {
      const key = cleanName(o.getString('name'));
      const msg = structuredClone(getMessage(g, key));
      const url = o.getString('url'), json = o.getString('reply_json'), text = o.getString('reply_text'), media = o.getString('media');
      const button = { label: o.getString('label'), style: o.getString('style') ?? 'grey', emoji: o.getString('emoji') ?? undefined };
      if (url) button.url = url;
      else if (json) { getMessage(g, json); button.reply = cleanName(json); }
      else if (text || media) button.reply = { content: text ?? undefined, files: media ? [`media:${media}`] : undefined };
      else return say(i, 'Give reply_text, reply_json, media or url.');
      (msg.buttons ??= []).push(button);
      put(g, key, msg);
      return say(i, `Button added. Run /post name:${key} to publish it.`);
    }
    case 'button remove': {
      const key = cleanName(o.getString('name'));
      const msg = structuredClone(getMessage(g, key));
      const before = msg.buttons?.length ?? 0;
      msg.buttons = (msg.buttons ?? []).filter((b) => b.label !== o.getString('label'));
      if (msg.buttons.length === before) return say(i, 'No button with that label.');
      put(g, key, msg);
      return say(i, 'Removed. Use /post with message_id to update a posted copy.');
    }
    case 'media add': {
      const att = o.getAttachment('file');
      const key = cleanName(o.getString('name'));
      const data = await download(att, 25e6);
      const file = `${i.guildId}-${key}${path.extname(att.name).toLowerCase().replace(/[^.a-z0-9]/g, '')}`;
      fs.writeFileSync(path.join(store.MEDIA, file), data);
      g.media[key] = { file, name: att.name }; store.save();
      return say(i, `Saved. Use it as \`media:${key}\`.`);
    }
    case 'media delete': {
      const key = cleanName(o.getString('name'));
      if (!g.media[key]) return say(i, 'No such file.');
      fs.rmSync(path.join(store.MEDIA, g.media[key].file), { force: true });
      delete g.media[key]; store.save();
      return say(i, 'Deleted.');
    }
    case 'media list':
      return say(i, Object.keys(g.media).map((k) => `\`media:${k}\``).join(', ') || 'No files.');
    default:
      return say(i, 'Unknown command.');
  }
}

async function modalSubmit(i) {
  if (!i.memberPermissions.has(PermissionFlagsBits.ManageGuild)) return say(i, 'No permission.');
  const g = store.guild(i.guildId);
  const value = i.fields.getTextInputValue('v');
  if (i.customId === 'tpl') {
    put(g, g.template, { ...structuredClone(g.messages[g.template]), content: value });
    return say(i, 'Saved. Check it with /inviteadmin preview.');
  }
  return say(i, `Saved \`${put(g, i.customId.slice(5), parse(value))}\`.`);
}

async function button(i) {
  const [, owner, id] = i.customId.split(':');
  const g = store.guild(i.guildId);
  const found = g.messages[owner] && findButton(g.messages[owner], id);
  if (!found?.reply) return say(i, 'This button is no longer configured.');
  await i.deferReply({ flags: ephemeral }); // uploads can take longer than Discord's 3s limit
  const named = typeof found.reply === 'string';
  const reply = named ? getMessage(g, found.reply) : found.reply;
  const vars = { 'user': `<@${i.user.id}>`, 'user.name': i.user.username, 'server': i.guild.name, 'membercount': i.guild.memberCount };
  await i.editReply(build(g, reply, named ? found.reply : owner, vars));
}

async function autocomplete(i) {
  const typed = i.options.getFocused().toLowerCase();
  const names = Object.keys(store.guild(i.guildId).messages).filter((n) => n.includes(typed)).slice(0, 25);
  await i.respond(names.map((n) => ({ name: n, value: n })));
}

async function handle(i) {
  if (!i.inGuild()) return;
  try {
    if (i.isChatInputCommand()) await command(i);
    else if (i.isAutocomplete()) await autocomplete(i);
    else if (i.isModalSubmit()) await modalSubmit(i);
    else if (i.isButton() && i.customId.startsWith('btn:')) await button(i);
  } catch (e) {
    console.error(e);
    if (i.isRepliable()) await say(i, `❌ ${e.message}`.slice(0, 1900)).catch(() => {});
  }
}

module.exports = { definitions, handle };
