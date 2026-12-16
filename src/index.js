const { Client, GatewayIntentBits, Events } = require('discord.js');
const joins = require('./joins');
const { definitions, handle } = require('./commands');

if (!process.env.DISCORD_TOKEN) throw new Error('Set DISCORD_TOKEN');

const client = new Client({
  intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMembers, GatewayIntentBits.GuildInvites],
});

async function setup(guild) {
  await guild.commands.set(definitions).catch((e) => console.error('command register:', e.message));
  await joins.prime(guild);
}

client.once(Events.ClientReady, async () => {
  for (const guild of client.guilds.cache.values()) await setup(guild);
  console.log(`Ready as ${client.user.tag}`);
});
client.on(Events.GuildCreate, setup);
// After a full reconnect some events may have been missed, so re-read the baseline.
client.on(Events.ShardReady, () => { if (client.isReady()) client.guilds.cache.forEach(joins.prime); });
client.on(Events.InviteCreate, joins.onInviteCreate);
client.on(Events.InviteDelete, joins.onInviteDelete);
client.on(Events.GuildMemberAdd, joins.onJoin);
client.on(Events.GuildMemberRemove, joins.onLeave);
client.on(Events.InteractionCreate, handle);
process.on('unhandledRejection', (e) => console.error(e));

client.login(process.env.DISCORD_TOKEN);
