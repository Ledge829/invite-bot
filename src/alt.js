// Heuristics only: Discord gives bots no IP or device data.
const DAY = 86_400_000;
const normalize = (s) => (s || '').toLowerCase().replace(/[^a-z]/g, '');

function score({ createdAt, hasAvatar, username, rejoin, inviterName, recentYoung }, cfg, now = Date.now()) {
  let points = 0;
  const reasons = [];
  const add = (n, why) => { points += n; reasons.push(why); };
  const age = (now - createdAt) / DAY;
  if (age < cfg.minDays) add(60, `account is ${Math.floor(age)}d old`);
  else if (age < 30) add(30, 'account under 30 days old');
  if (!hasAvatar) add(20, 'no avatar');
  if (rejoin) add(20, 'has joined before');
  const a = normalize(username), b = normalize(inviterName);
  if (a.length >= 4 && b.length >= 4 && (a.includes(b) || b.includes(a))) add(30, 'name resembles the inviter');
  if (recentYoung >= 2) add(20, 'several new accounts from this inviter in 1h');
  return { points, reasons, suspected: points >= cfg.threshold };
}

module.exports = { score, DAY };
