# Invite bot

## Setup
1. Discord Developer Portal: new application > Bot. Turn on **Server Members Intent**.
2. Invite it with scopes `bot` + `applications.commands` and permissions: Manage Server
   (required to read invites), View Channel, Send Messages, Embed Links, Attach Files,
   Read Message History, Use External Emojis.
3. `npm install`, set `DISCORD_TOKEN`, `npm start`.
4. Railway: add a Volume at `/data`, set `DATA_DIR=/data`. Without it everything is lost on redeploy.
   Termux local run: `DISCORD_TOKEN=xxx npm start`.

## Commands
- `/inviteadmin channel` : where logs go (set this first)
- `/inviteadmin edit` : change the log text in a popup
- `/json save name:my-log` then `/inviteadmin use name:my-log` : log message from JSON
- `/inviteadmin preview`, `/inviteadmin alts`, `/inviteadmin mark`
- `/invites check | who | leaderboard`
- `/json save | get | list | delete`
- `/post name [channel] [message_id]`
- `/button add | remove`
- `/media add | list | delete`

## Placeholders (invite log)
{user} {user.name} {user.id} {server} {membercount} {inviter} {inviter.name} {count}
{code} {account.age} {alt.status} {alt.reasons}

Custom emojis in text: `<:name:id>` (type `\:name:` in Discord to get it).

## JSON
`content`, `embeds` (standard Discord embed objects; Discohook's embed fields work),
`files` (`media:<name>` or a direct link), `buttons` (`label`, `style`, `emoji`, `row`,
and either `url` or `reply`). `reply` is another message object or a saved message's name.
See `example.json` (upload a video first with `/media add name:guide`).

## Videos
Discord embeds can't hold a video. Either put a video link in `content`, or upload with
`/media add` and reference it in `files`. Upload size is also capped by the server's limit
(10 MB without boosts); use a link for anything bigger.

## Counting rules
- Count = people you invited who are still in the server. Each person counts once.
- The first inviter keeps the credit on rejoins. Bots and self-invites don't count.
- Suspected alts are excluded (change with `/inviteadmin alts`).

## Limits of tracking
Shows `unknown` rather than guessing when: several people join at once through different
invites, the join came via Server Discovery or similar, the bot was offline, or it lacked
permission. Joins while offline are not logged.
Alt detection is a guess from account age, avatar, name and join patterns. Bots cannot see IPs.
