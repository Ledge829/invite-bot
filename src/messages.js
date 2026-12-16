const path = require('path');
const { MEDIA } = require('./store');
const { components, fill } = require('./template');

const cleanName = (s) => s.trim().toLowerCase().replace(/[^a-z0-9_-]+/g, '-').slice(0, 40);

// Turns saved JSON into a discord.js send payload.
function build(g, msg, owner, vars = {}) {
  const m = fill(msg, vars);
  const files = (m.files || []).map((f) => {
    if (f.startsWith('media:')) {
      const item = g.media[cleanName(f.slice(6))];
      if (!item) throw new Error(`No saved media called "${f.slice(6)}".`);
      return { attachment: path.join(MEDIA, item.file), name: item.name };
    }
    if (!/^https?:\/\//.test(f)) throw new Error('files entries must be media:<name> or an http(s) link.');
    return f;
  });
  return {
    content: m.content || '',
    embeds: m.embeds || [],
    components: components(msg.buttons, owner),
    files,
    allowedMentions: { parse: [] },
  };
}

module.exports = { build, cleanName };
