# Bots

[简体中文](README.md) | English · [Website](https://kadaliao.github.io/dsh-bots/en/) · [Guide](https://github.com/kadaliao/dsh-bots/blob/main/docs/guide.en.md) · [Video tutorials](https://www.youtube.com/playlist?list=PLDNKAYcztqGA) · [Changelog](https://github.com/kadaliao/dsh-bots/blob/main/CHANGELOG.en.md)

Grok-style bots inside DeepSeek Harness: a team of AI bots that work together, on your own computer. Each bot has its
own avatar, persona, model, skills, scheduled tasks and memory. You tell the **dispatcher** what you want; it splits
the work, hands it to the right bots, follows up and reports back. Use the panel at your desk, the phone app when you
are out, or hand out work from Feishu, WeChat, Telegram, Slack or Discord.

**New here?** Watch the [video tutorials on YouTube](https://www.youtube.com/playlist?list=PLDNKAYcztqGA) (in Chinese, also on [Bilibili](https://space.bilibili.com/19229338/lists/9869907?type=season)): from installing Bots and
handing out work to the phone app and Feishu, one topic per episode, two to three minutes each.

![Chat](https://raw.githubusercontent.com/kadaliao/dsh-bots/main/docs/en-chat.png)

## What it does

- **Local interactive artifacts.** Files are the default. Request an interactive calculator or dashboard and try it beside chat, inspect versions and request a revision. No server setup or token required. See [local artifacts](docs/guide.en.md#local-interactive-artifacts).
- **Hire a whole team in one click.** Four templates (one-person company, software squad, content studio, research
  desk) come with personas, skills, apps and scheduled tasks set up; you can also build your own team. Each team has a
  lead, and one dispatcher serves them all. Write an SOP for work a team gets again and again, choose it for a card, and
  the lead hands out its steps.
- **Several things at once.** Each piece of work handed out is a task in a conversation of its own, four at a time by
  default, so a bot's own chat stays free for you. A watchdog checks every 5 minutes: it retries passing errors,
  restarts a task whose model stops answering, asks a quiet one for a report and flags the ones that stall. A task
  that is blocked, fails or stalls goes to the bot that handed it out first, and to you only when that does not help;
  a sub-task's trouble stays with the task that opened it. What needs your approval waits for you; choose "Allow for this task" and that task stops asking until it ends, or
  "Always allow this call" and the bot stops asking about that exact step.
  What a bot asks you in a task stays right above the message box of the task's page, however much it reports afterwards;
  with several questions you answer one at a time, and see which one before you send. Each question keeps the answer it got right under it.
- **A board.** Every request is a card, numbered within its project (`OPC-12`), and a card can wait for others; drag
  one from To do to In progress and work starts.
- **The office.** Every bot in one picture: at its desk with what it is doing over its head, in **Waiting for you** when
  it needs you, or in the break area; by day in the light appearance, at night in the dark one. Click one to open its
  chat, its question or its task.
- **A chat that reads like a chat app.** Reply to any message to open a thread, where the bot sees that message and
  what came before it. Message actions (**Reply** and **Mark read** on final deliveries) sit at the bottom right of each
  message, a report opens its task or the request it is for, a **Latest messages** button jumps back when you scroll up, and structured question reports offer clickable choices
  or an answer of your own, which stays put as new messages arrive.
  Send pictures and reference any file on your computer; the files a bot hands you show as
  cards and preview beside the chat (Markdown fills the preview pane width as you resize it). The panel shows an unread count for each bot’s main chat and a divider at the first unread reply;
  while a bot is working, its live status row says what it is doing and what it last said about it; click the row to expand the current turn’s steps and timings in place without opening its Harness session, or **Stop** when it is on the wrong track. The search box in the sidebar finds bots, and what you and they said. The panel follows Harness's light and dark appearance.
- **Memory that builds up.** Four layers of notes (a bot's own, global, squad, project), written after each piece of
  work and tidied every night, all yours to read and edit in the panel; a tidy that got it wrong can be undone.
- **Each bot on its own model.** The models Harness already has, any OpenAI-, Anthropic- or Gemini-compatible
  endpoint, the Codex CLI's sign-in, or Claude Code and the Antigravity CLI running a bot themselves. Set a fallback
  model and a task carries on with it when the first one runs out of quota. List a few models for a bot's tasks, and
  each task is handed out on the one that suits it; a retry can use another.
- **Connected to the tools you use.** The library has about thirty apps (GitHub, Stripe, Feishu, Notion,
  Sentry…) and takes any MCP server, with each key entered once for the whole team; a bot that lacks a key
  gives you a card to fill it in. Local apps start when they are used and stop when idle; the Memory app keeps
  a file per bot. Skills come from the ones installed in Harness or from GitHub. Label a GitHub issue and the team
  picks it up; scripts and tools on your computer hand out work and follow it through a hook, added on a bot's
  Connections tab. With the Images plugin, bots draw pictures, and avatars from their persona (a PNG is kept at 256×256, so it takes little room).
- **Usage you can read.** Tokens and estimated cost by bot, model, task and day, with prices by time of day for models
  that have peak and off-peak hours.
- **Easy to back up and move.** Export one bot, a few or all of them to a file and import it on another computer, with
  their memory if you like and never with a key.
- **Your data on your own computer.** Every place Bots goes online is listed under
  [What it stores and sends](https://github.com/kadaliao/dsh-bots/blob/main/docs/guide.en.md#what-it-stores-and-sends).

## On your phone

Get the **DSH Bots** app: for iPhone on the [App Store](https://apps.apple.com/app/id6843223617), for Android the APK
on the [releases page](https://github.com/kadaliao/dsh-bots/releases). The phone does what you do most in the panel:
chat with each bot, send pictures, carry on in threads, stop a bot, search the chats, see what is unread, answer
questions one by one or with a tap in the chat, read a command before you approve it, fill in the key an app lacks, and see the board (with each
request's history, and SOPs to choose for a new card), tasks, memory, usage and apps. The app follows your phone's light and dark appearance.

![The phone app: the bot list, a chat, what waits for you, and the board](https://raw.githubusercontent.com/kadaliao/dsh-bots/main/docs/en-mobile.png)

- **No account to sign up for.** Tap **Try the demo** on the first screen to watch a made-up team at work before
  connecting a computer.
- **It connects straight to your own computer.** Over SSH (the app can make a key that only reaches Bots and opens no
  shell), or with **Direct via QR** over your local network, a router's Tailscale subnet route, or Tailscale directly
  (local network traffic is encrypted with HTTPS and a pinned certificate, with optional custom host/IP/domain and
  port). One app holds several computers.
- **Encrypted notifications.** Your phone hears when a bot asks you something, wants a tool approved, a task fails or
  stalls, or a bot answers you. Each notification is encrypted on your computer and only your phone can read it.
- **Files open with a tap.** A file a bot handed you, or a file of your computer referenced in a message, opens in the
  app.
- **In-app updates on Android.** Checks GitHub Releases for newer APKs (at most once a day on launch, or manually under
  **More**), verifies the size and SHA-256 after you confirm, and opens the Android installer (1.0.2 and earlier still
  need one manual APK install).

For the ways to connect, reaching it from outside (frp) and the details of notifications, see
[Bots on your phone](https://github.com/kadaliao/dsh-bots/blob/main/docs/guide.en.md#bots-on-your-phone).

## Hire a whole team in one click

Open the Bots panel (sidebar, or `/bots`), pick a team template and click **Hire this team**:

| Team | Members (lead first) | Scheduled tasks |
| --- | --- | --- |
| **One-person company** | Compass (operations lead), Forge (engineer), Echo (growth), Harbor (customers), Ledger (finance) | Weekday inbox sweep and morning brief, Monday numbers and market pulse, Friday weekly review |
| **Software squad** | Builder, Tester, Review | — |
| **Content studio** | Quill (editor), Scout (research), Pixel (design) | Monday topic planning |
| **Research desk** | Memo (writer), Analyst, Market, Skeptic | — |

![Team templates](https://raw.githubusercontent.com/kadaliao/dsh-bots/main/docs/en-teams.png)

Once a team is hired, one sentence sets it to work:

> **You → Atlas**: We release the new version next week. Organise it.
>
> **Atlas → Compass**: The founder releases the new version next week; plan it with the team.
>
> **Compass → Forge**: Fix the three P1 bugs before release, review your own diff, merge by Wednesday.
>
> **Compass → Echo**: Draft the launch post and three social posts in the founder's voice, by Thursday.
>
> **Compass → Ledger**: For a week after release, check new subscriptions and refunds daily; flag anything odd.
>
> **Forge → Compass**: The three bugs are fixed, tests pass, PR merged.
>
> **Compass → You**: This week: bugs cleared; launch draft for your review tomorrow. Decision needed: do we raise the price?

Type `@` in the message box to pick a bot or a team for the work, or `/` for a quick command you saved in Settings.

The **←** at the top left of the Bots navigation goes back to Harness; **Settings → General** can fold the Harness sidebar
while Bots is open. The gear at the top of the navigation opens the settings of Bots, on six tabs: General, Quick
commands, Tasks & topics, Memory, Hooks and Phone.

Atlas, the dispatcher, hands the work to the one-person company's lead, Compass. Each of Compass's three messages to a
teammate opens a task, the three tasks run at the same time, and Compass answers you once. Bots answer in the
language you write in.

## The board

Every request is a card. **Waiting for you** holds questions, approvals and work that needs your intervention.
When the team finishes a request, the card goes to **To review**. The sidebar counts the results you haven’t opened.
A card is finished once its tasks and the sub-tasks they handed on have all ended; add to a finished card and it goes back to **In progress**.
Beside **Requests** and **Tasks** there, the red number is what waits for you and the grey one what is in progress.
Open a card to see the result (newest first with delivered files and the latest unfolded, collapsible original words, a panel beside it with all its tasks and their sub-tasks, as a list or as a tree of who handed work to whom, active ones first or by when they started, as wide as you drag it, and Outputs beside History) — or click **Mark read** on the card itself, or on the final delivery in chat — and it moves to **Done**. Switch off **Show progress** to leave the latest report out of the cards; those waiting for you keep it. Cards you mark done yourself go straight to **Done**. Click **Archive** on a finished card to put it away.
The mobile app's board also has a **To review** tab and bottom-bar count, and opening a card on your phone syncs its reviewed status both ways with the web panel.

![Board](https://raw.githubusercontent.com/kadaliao/dsh-bots/main/docs/en-board.png)

## Hand out work from a chat app

Add **Feishu / Lark**, **WeChat**, **Telegram**, **Slack** or **Discord** under **Apps** and connect it to the dispatcher: what
you send the chat bot goes to the team as if you typed it in the panel, and the result comes back to the chat you
asked in; when a bot needs you to choose, it asks there too, and you reply with a number, away from the computer. Pictures and files go both ways.
Harness connects out to each of them, so the computer needs no public address, and only the people you
paired can talk to it. The setup steps for each app (Feishu scopes, the Slack manifest) are in the
[guide](https://github.com/kadaliao/dsh-bots/blob/main/docs/guide.en.md#message-your-team-from-feishu-wechat-telegram-slack-or-discord).

## Install

Add the [DSH Plugins](https://github.com/kadaliao/dsh-plugins) index in DeepSeek Harness (**Plugins → Discover → Sources**):

```
https://raw.githubusercontent.com/kadaliao/dsh-plugins/main/marketplace.json
```

then install **Bots**. The Discover tab is part of the experimental **Custom plugin markets** feature; turn it on
under **Plugins → Experimental plugins** if you don't see it. Without Discover, paste the package name
`@kadaliao/dsh-bots` into the plugin manager.

Refresh the page once after installing. When a new version is out, the panel tells you; click **Update**, or let Bots
[update itself while idle](https://github.com/kadaliao/dsh-bots/blob/main/docs/guide.en.md#updates) (off by default). Harness under a
path of a reverse proxy works too, see [Install](https://github.com/kadaliao/dsh-bots/blob/main/docs/guide.en.md#install).

## Documentation

The [guide](https://github.com/kadaliao/dsh-bots/blob/main/docs/guide.en.md) covers every feature in full:

- [Teams, leads and the dispatcher](https://github.com/kadaliao/dsh-bots/blob/main/docs/guide.en.md#hire-a-whole-team-in-one-click)
- [The chat and threads](https://github.com/kadaliao/dsh-bots/blob/main/docs/guide.en.md#the-chat-reply-to-a-message-to-open-a-thread) · [The board](https://github.com/kadaliao/dsh-bots/blob/main/docs/guide.en.md#the-board-every-request-as-a-card-filed-under-projects) · [Tasks](https://github.com/kadaliao/dsh-bots/blob/main/docs/guide.en.md#tasks-delegated-work-in-conversations-of-their-own)
- [Abilities, skills, apps and scheduled tasks](https://github.com/kadaliao/dsh-bots/blob/main/docs/guide.en.md#built-on-what-harness-already-does) · [Models](https://github.com/kadaliao/dsh-bots/blob/main/docs/guide.en.md#each-bot-on-its-own-model) · [Memory](https://github.com/kadaliao/dsh-bots/blob/main/docs/guide.en.md#memory) · [Usage](https://github.com/kadaliao/dsh-bots/blob/main/docs/guide.en.md#usage)
- [The phone app](https://github.com/kadaliao/dsh-bots/blob/main/docs/guide.en.md#bots-on-your-phone) · [Feishu, WeChat, Telegram, Slack, Discord](https://github.com/kadaliao/dsh-bots/blob/main/docs/guide.en.md#message-your-team-from-feishu-wechat-telegram-slack-or-discord) · [GitHub issues](https://github.com/kadaliao/dsh-bots/blob/main/docs/guide.en.md#hand-work-out-from-github-issues) · [Scripts and other tools](https://github.com/kadaliao/dsh-bots/blob/main/docs/guide.en.md#hand-work-out-from-scripts-and-other-tools)
- [How it works](https://github.com/kadaliao/dsh-bots/blob/main/docs/guide.en.md#how-it-works) · [What it stores and sends](https://github.com/kadaliao/dsh-bots/blob/main/docs/guide.en.md#what-it-stores-and-sends) · [Limits](https://github.com/kadaliao/dsh-bots/blob/main/docs/guide.en.md#limits)
- [The bots' tools (API.md)](https://github.com/kadaliao/dsh-bots/blob/main/API.md) · [Changelog](https://github.com/kadaliao/dsh-bots/blob/main/CHANGELOG.en.md)

> **Upgrading an existing Windows bot**: **Run commands & code** now also covers `pwsh`. Saved deny lists of existing bots are not rewritten; if you turned that ability off before the upgrade, turn it off again on the bot's Profile → Abilities tab (or deny `pwsh` under Advanced). See [Abilities](https://github.com/kadaliao/dsh-bots/blob/main/docs/guide.en.md#built-on-what-harness-already-does).
