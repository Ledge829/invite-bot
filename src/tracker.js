// Pure invite-attribution logic (no discord.js), so it can be tested on its own.
const DELETE_GRACE_MS = 10_000;

// before/after: Map code -> { uses, maxUses, inviterId, expiresAt, deletedAt }
function attribute(before, after, joinCount, now = Date.now()) {
  const gains = [];
  for (const [code, inv] of after) {
    const delta = inv.uses - (before.get(code)?.uses ?? 0);
    if (delta > 0) gains.push({ code, inviterId: inv.inviterId, delta });
  }
  // A limited invite disappears on its final use, so it is missing from `after`.
  const spent = [];
  for (const [code, inv] of before) {
    if (after.has(code)) continue;
    if (!inv.maxUses || inv.uses !== inv.maxUses - 1) continue;
    if (inv.deletedAt && now - inv.deletedAt > DELETE_GRACE_MS) continue;
    if (inv.expiresAt && inv.expiresAt < now) continue;
    spent.push({ code, inviterId: inv.inviterId, delta: 1 });
  }
  const found = [...gains, ...spent];
  const total = found.reduce((n, g) => n + g.delta, 0);
  // Certain only if one invite explains every join, or each gain is matched to a single join.
  if (found.length === 1 && total >= joinCount) return Array(joinCount).fill(found[0]);
  if (joinCount === 1 && gains.length === 1) return [gains[0]];
  return Array(joinCount).fill(null); // ambiguous or unexplained: never guess
}

// Each invited user is stored once, so leaving and rejoining can't inflate a count.
function countFor(joins, inviterId, excludeAlts) {
  return Object.entries(joins).filter(([userId, j]) =>
    j.inviterId === inviterId && userId !== inviterId && !j.left && !j.bot &&
    !(excludeAlts && j.suspected)).length;
}

module.exports = { attribute, countFor };
