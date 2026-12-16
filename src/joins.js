const { MessageFlags } = require('discord.js');
const store = require('./store');
const { attribute, countFor } = require('./tracker');
const { score, DAY } = require('./alt');
const { build } = require('./messages');

const cache = new Map();  // guildId -> Map(code -> invite)
const queues = new Map(); // guildId -> members waiting for attribution
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const pack = (i) => ({
  uses: i.uses ?? 0,
  maxUses: i.maxUses ?? 0,
  inviterId: i.inviterId ?? i.inviter?.id ?? null,
  expiresAt: i.expiresTimestamp ?? null,
});

async function snapshot(guild) {
  const map = new Map((await guild.invites.fetch({ cache: false })).map((i) => [i.code, pack(i)]));
  if (guild.vanityURLCode) {
    const v = await guild.fetchVanityData().catch(() => null);
    if (v) map.set(v.code, { uses: v.uses, maxUses: 0, inviterId: null, expiresAt: null });
  }
  return map;
}

async function prime(guild) {
  try { cache.set(guild.id, await snapshot(guild)); }
  catch (e) { console.error(`[${guild.name}] can't read invites (needs Manage Server):`, e.message); }
}

function onInviteCreate(invite) {
  cache.get(invite.guild?.id)?.set(invite.code, pack(invite));
}

function onInviteDelete(invite) {
  const inv = cache.get(invite.guild?.id)?.get(invite.code);
  if (inv) inv.deletedAt = Date.now();
}

// Joins are processed one batch at a time per server, so two joins never share a stale snapshot.
function onJoin(member) {
  const id = member.guild.id;
  if (queues.has(id)) return void queues.get(id).push(member);
  queues.set(id, [member]);
  drain(member.guild).catch((e) => console.error('join processing failed:', e));
}

async function drain(guild) {
  const queue = queues.get(guild.id);
  try {
    while (queue.length) {
      const batch = [];
      let after = null;
      // Keep re-reading until nobody new joined while we were reading.
      for (let tries = 0; queue.length && tries < 5; tries++) {
        batch.push(...queue.splice(0));
        await sleep(1000);
        after = await snapshot(guild).catch((e) => { console.error('invite fetch:', e.message); return null; });
      }
      const before = cache.get(guild.id);
      const humans = batch.filter((m) => !m.user.bot);
      const results = before && after ? attribute(before, after, humans.length) : [];
      if (after) cache.set(guild.id, after);
      else cache.delete(guild.id); // a stale baseline could credit the wrong person
      for (let i = 0; i < humans.length; i++) {
        await record(humans[i], results[i] ?? null).catch((e) => console.error('log failed:', e.message));
      }
      if (!after) await prime(guild);
    }
  } finally {
    queues.delete(guild.id);
  }
}

async function record(member, hit) {
  const { guild, user } = member;
  const g = store.guild(guild.id);
  const old = g.joins[user.id];
  // The first known inviter keeps the credit, so rejoining can't move or farm it.
  const inviterId = old?.inviterId ?? hit?.inviterId ?? null;
  const inviter = inviterId ? await guild.client.users.fetch(inviterId).catch(() => null) : null;
  const now = Date.now();
  const young = (ts) => now - ts < 30 * DAY;
  const alt = score({
    createdAt: user.createdTimestamp,
    hasAvatar: !!user.avatar,
    username: user.username,
    rejoin: !!old,
    inviterName: inviter?.username,
    recentYoung: Object.values(g.joins).filter((j) => inviterId && j.inviterId === inviterId && now - j.at < 3_600_000 && young(j.createdAt)).length,
  }, g.alt);
  const suspected = old?.override ?? alt.suspected;
  g.joins[user.id] = { inviterId, code: hit?.code ?? old?.code ?? null, at: now, createdAt: user.createdTimestamp, left: false, suspected, override: old?.override, reasons: alt.reasons };
  store.save();

  const channel = g.logChannel && await guild.channels.fetch(g.logChannel).catch(() => null);
  if (!channel) return;
  const vars = {
    'user': `<@${user.id}>`,
    'user.name': user.username,
    'user.id': user.id,
    'server': guild.name,
    'membercount': guild.memberCount,
    'inviter': inviterId ? `<@${inviterId}>` : '`unknown`',
    'inviter.name': inviter?.username ?? 'unknown',
    'count': inviterId ? countFor(g.joins, inviterId, g.alt.excludeFromCount) : '—',
    'code': hit?.code ?? 'unknown',
    'account.age': `${Math.floor((now - user.createdTimestamp) / DAY)}d`,
    'alt.status': suspected ? '⚠️ Possible alt' : 'Clear',
    'alt.reasons': alt.reasons.join(', ') || 'none',
  };
  const payload = build(g, g.messages[g.template], g.template, vars);
  // Listing the mentions makes names render instead of @unknown-user; the flag keeps it silent.
  payload.allowedMentions = { users: [...new Set([user.id, inviterId].filter(Boolean))] };
  payload.flags = MessageFlags.SuppressNotifications;
  await channel.send(payload);
}

function onLeave(member) {
  const j = store.guild(member.guild.id).joins[member.id];
  if (j) { j.left = true; store.save(); }
}

module.exports = { prime, onInviteCreate, onInviteDelete, onJoin, onLeave };
