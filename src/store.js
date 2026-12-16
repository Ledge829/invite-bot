const fs = require('fs');
const path = require('path');

const DIR = path.resolve(process.env.DATA_DIR || './data');
const FILE = path.join(DIR, 'db.json');
const MEDIA = path.join(DIR, 'media');
fs.mkdirSync(MEDIA, { recursive: true });

// A corrupt database must stop the bot, not be silently replaced with an empty one.
const db = fs.existsSync(FILE) ? JSON.parse(fs.readFileSync(FILE, 'utf8')) : { guilds: {} };

function save() {
  const tmp = `${FILE}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(db));
  if (fs.existsSync(FILE)) fs.copyFileSync(FILE, `${FILE}.bak`);
  fs.renameSync(tmp, FILE);
}

const DEFAULT_TEMPLATE = {
  content: [
    '🔴 **Welcome {user} to',
    '{server}**',
    '▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬',
    "📌 `Inviter's Information:` {inviter}",
    "➕ `Inviter's Invite Count:` {count}",
    '▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬',
  ].join('\n'),
};

function guild(id) {
  db.guilds[id] ??= {
    logChannel: null,
    template: 'invite-log',
    messages: { 'invite-log': structuredClone(DEFAULT_TEMPLATE) },
    media: {},
    joins: {},
    alt: { minDays: 7, threshold: 60, excludeFromCount: true },
  };
  return db.guilds[id];
}

module.exports = { guild, save, MEDIA, DEFAULT_TEMPLATE };
