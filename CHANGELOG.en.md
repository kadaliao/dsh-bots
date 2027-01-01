# Changelog

[简体中文](CHANGELOG.md) | English

What changed in each version of Bots, newest first, and what to do after upgrading. Bots tells you when a new
version is out ([Updates](docs/guide.en.md#updates)).

## 0.55.0 — 2027-01-01

- **Hand out work from WeChat.** Add WeChat under Apps and scan the code with your phone: WeChat gets one more chat, where you write to your team and where replies, questions and scheduled reports arrive. Pictures and files go both ways, and voice messages arrive as WeChat's transcript. There is no app to register, no key to paste and no pairing code: only the WeChat account that scanned can talk to it, in a private chat. WeChat takes about 10 replies for each message you write: the tenth says so, the rest waits, the panel shows how many, and they arrive when you write again. If it cannot connect with a proxy on, let `weixin.qq.com` go direct. The phone app names WeChat from its next version on; until then it shows `weixin`. See [WeChat](docs/guide.en.md#wechat).

## 0.54.0 — 2027-01-01

- **Tasks of a project can each have a Git branch, so working at the same time they do not write over each other.** Several tasks of one project used to change files in one folder, and the later one overwrote the earlier. Turn on **A branch for each task** in the project (**Projects** on the board), and each task opened from then on gets a branch and a folder of its own, from the last commit, while the project's folder is left alone. Nothing is merged for you: the report names the branch, and the task's page shows it. It is off by default, and needs Harness's own plugin **Change requests & worktrees**, turned on under **Plugins**, and a project folder that is a Git repository. Uncommitted changes and installed dependencies do not come along. When the branch cannot be made, the task does not start and says why. Bots run by Claude Code or Antigravity work the same way. See [the board](docs/guide.en.md#the-board-every-request-as-a-card-filed-under-projects).

## 0.53.0 — 2027-01-01

- **A task can wait and then go on.** When a task had to wait for CI to finish, a deploy to go live or someone to answer a mail, its bot had no way to come back later: after 20 quiet minutes it was asked for a report, and 20 minutes later it was marked stuck. Now it can say what it waits for and when it looks again (5 minutes to 7 days later), stop there, and go on by itself at that time, or wait once more. Meanwhile it takes no place, so other tasks can go first, and a restart of Harness does not make it forget. The task and its card on the board show "Waiting, looks again around 15:30"; to have it look now, just write to the task. Harness has to be open for it to wake up, at most 5 minutes late; a time missed while it was closed is made up for once it opens. After waiting 20 times in a row with nobody writing to it, it asks you whether to go on waiting. See [Tasks: delegated work in conversations of their own](docs/guide.en.md#tasks-delegated-work-in-conversations-of-their-own).

## 0.52.0 — 2026-12-31

- **Phone app 1.4.0: answer a question in a chat by tapping one of its options.** Update the app to get it. When a bot asked you something with options in a chat or a thread, the phone showed only the question, and you had to type the answer. The options now stand under the message: tap one to answer, tick several and submit where more than one may be picked, or write your own. With several questions of one task open, only the one you tap is answered and the others go on waiting (this needs Bots 0.43.0 or later on the computer). Once a question is answered on the computer, its options go from the phone too. See [The chat](docs/guide.en.md#the-chat-reply-to-a-message-to-open-a-thread).
- **Answering one question in a chat no longer marks the task's other questions as answered.** With several questions of one task open, clicking an option or replying to one of them in a chat or a thread put your words under every question, and the bot could go on with a wrong answer. Now only the question you reply to is answered, the others go on waiting, and the bot is told which one you meant. What you add in its thread afterwards is only added to the task. Words that point at no question (said in Feishu or Telegram, for example) still answer every question that waits. This holds for questions asked after the update; of those asked before it, the ones without options still work the old way.

## 0.51.1 — 2026-12-31

- **Fixed: a task whose model never answered stayed Working for good and kept its place, so later tasks only queued.** Stopping it by hand was the only way out. Now, when a step has waited 20 minutes with nothing from the model, that turn is cancelled and the task starts again; messages sent to it meanwhile are kept. The second time in a row the fallback model takes over, and without one the task is marked failed, gives up its place, and goes to the bot that handed it out first. A long answer still being written and a tool at work are left alone, and bots run by Claude Code or Antigravity are not checked for this. See [The watchdog](docs/guide.en.md#the-watchdog).

## 0.51.0 — 2026-12-31

- **Approvals have "Allow for this task".** Until now you either pressed Allow once every time, or "Always allow" for one exact command, and a task's commands hardly ever repeat, so it kept asking. Now its tool calls go ahead until the task ends, those already waiting too; other tasks and sub-tasks ask as before, and it stops when the task ends. It is in the panel and in private chats of Feishu and the other chat apps; the phone app has it from version 1.3.0. To take it back early, press **Ask again** on the task's page, or reply "ask again" in the private chat. **Commands that cost money are tool calls too and are no longer asked about**, so approve one at a time if that matters. See [When a tool waits for your approval](docs/guide.en.md#when-a-tool-waits-for-your-approval).
- **"Always allow" in a private chat is no longer passed on as an ordinary message.** It used to go to the dispatcher, who could take it for a consent to something else, such as spending money. Now it means "allow for this task" when a task waits for your approval; when nothing waits, the bot says that it allowed nothing and what you can do.
- The old "Always allow" button is now called "Always allow this call"; it does the same.

## 0.50.1 — 2026-12-31

- **Fixed: when a Feishu app lacked a permission, bots got no pictures or files, and nobody told you why.** Only the Harness log had a line about it; the bot saw `[image]` and could only ask you to send it again. Now the chat says which permission is missing and links to where you add it, and the bot and the tasks it hands out know the picture was not read, so they do not go looking for it elsewhere. **Once the permission is added and published, send it again and it arrives, with no restart**; it used to take half an hour. The chat context of a message that replies to another one works again just as soon. See [Feishu / Lark](docs/guide.en.md#feishu--lark).
- **The Feishu setup steps now name two permissions to check.** The guide and the app's settings said an agent app comes with all it needs, which is not always so. To send and get pictures and files, check that your app has `im:message:readonly` and `im:resource`; if not, add them and publish a version. Text alone is not affected.

## 0.50.0 — 2026-12-31

- **Phone app 1.2.0: see the command before you approve it, and answer questions one at a time.** What is new here is all in the phone app, so update the app to get it; Bots on the computer works as before. The app still works with an older Bots on the computer, without what that version does not have yet. See [Bots on your phone](docs/guide.en.md#bots-on-your-phone).
  - **An approval shows the command and the folder it runs in.** There used to be only the bot's own description; to see the command you had to go to the computer.
  - **Questions in a task are answered one by one.** With several open, one message from the phone counted as the answer to all of them. Each is now listed by itself, with its options to tap; tap **Answer** on one to write to it, and what you send without that only adds to the task. Under a question you answered stands what was said. The card that asks for a key no longer disappears behind a later update, and words that could not be sent come back into the box.
  - **A request says what it still waits for.** Its sub-tasks are listed too, with how many are still going. **History** is at the top right, you can add to the request at the bottom of its page, and delivered files open with a tap.
  - **See which bots have replied.** The chat list and **Chat** in the bottom bar count unread replies; read them on the phone or the computer and they are read on both.
  - **A task's page says which model it runs on,** and when it went on with the fallback; a retry can use another.
  - **New cards, and cards in To do, can choose an SOP.** This needs Bots 0.49.0 or later on the computer, where SOPs are still written and deleted.

## 0.49.0 — 2026-12-31

- **Teams can have SOPs, fixed steps for a kind of work, and a new card can choose one.** To have a team work in fixed steps, you used to write them into every card, or into the lead's persona. Now the window where you edit a team takes up to 20 SOPs, such as "Bug fix", "Feature" and "Release", each saying when to use it, and who does each step and what it delivers. Choose one in **New card** and the card goes to that team's lead, who hands the steps to its teammates; choose none and the lead follows one that plainly fits. A card in To do can be given another until it starts; after that it goes by the steps as they were, whatever you change. The team needs a lead. SOPs are followed by the lead, not enforced step by step, and the phone app cannot write or choose them yet. **Without SOPs nothing changes.** See [A team's fixed steps (SOPs)](docs/guide.en.md#a-teams-fixed-steps-sops).

## 0.48.0 — 2026-12-30

- **Tasks of the same bot can run on different models.** Every task of a bot used to run on the bot's own model; to save money, or to use a stronger one, you had to change the bot or make another. Now you can list a few under **Models for tasks** in **Profile → Model** and say what each is for. The dispatcher picks one as it hands out a task, or leaves it at the bot's own model when unsure, and you can name one in your message. The task's page says which model it really runs on, and a retry can use another. A task keeps its model to the end, through restarts and changes to the bot's model, and the fallback model steps in as before. To design, code and test on different models, split the work into several tasks. Programs on this computer such as Claude Code and Antigravity cannot be listed. **Leave the list empty and nothing changes.** See [Each bot on its own model](docs/guide.en.md#each-bot-on-its-own-model).
- **Fixed: the Memory app of the gallery could not keep anything, and the panel did not say so.** Its files go to `~/.dsh/bots/memory/`, a folder nothing ever made. It is now made before the app starts. When it cannot be made or written to, the app is not started, and the Apps page and the bot's Connections tab say which file and why; once that is mended, the bot's next use of the app tries again. The memory file needs a full path (`~` works); a relative one is reported. Bots' own memory is not affected. See [Built on what Harness already does](docs/guide.en.md#built-on-what-harness-already-does).
- **Fixed: bots shared one file when the Memory app was added in the panel.** The `{bot}` in its path was not replaced by the bot's handle, so all of them wrote to a file called `{bot}.jsonl`. Now each bot has its own, with nothing to fill in again; a path you set yourself is still shared. **If you had made the folder by hand, what was kept so far may be in `{bot}.jsonl`: it is neither split up nor deleted.** To let a bot go on with it, copy it to `<handle>.jsonl`; to go on sharing it, rename it and set **Memory file** to its new path.

## 0.47.0 — 2026-12-30

- **Local apps start when they are used, and stop when idle.** Every app a bot is connected to used to start as soon as a conversation was loaded, one set for its home, each task and each thread, and never stopped when idle; updating Bots started them all again at once, which took a lot of memory with many bots and apps. Now opening a conversation, a restart and an update start no local app: the first call of one of its tools does (that call takes a few seconds more), at most 2 at a time. It stops after 10 minutes without a call, or when its task ends; Playwright and custom local servers stop only after an hour without a call, because the open pages are gone then. An update waits for the old processes to end before it loads the new version. **The first run after updating starts each local app once**, to note which tools it has, then stops it; so do connecting an app for the first time and changing its settings. Remote apps such as Stripe and GitHub have no process here and work as before. See [Built on what Harness already does](docs/guide.en.md#built-on-what-harness-already-does).

## 0.46.0 — 2026-12-30

- **Bots estimates how many people use it: on by default, and you can switch it off.** The first time it runs in a day, a week and a month, it downloads a tiny file from the public CDN jsDelivr, and the number of users is estimated from the download counts jsDelivr publishes. No device ID and nothing about you is sent; the author sees only totals, which anyone can look up. **To stay out of it, switch off Count this computer among Bots' users under Settings → General → Privacy**; the first download waits until Harness has run for 10 minutes, so there is time to do that after an update. The privacy policy says so too. See [Number of users](docs/guide.en.md#number-of-users).

## 0.45.0 — 2026-12-30

- **Works with DeepSeek Harness 0.4.1 (any version below 0.5.0).** Bots accepted versions below 0.4.0 only, so on Harness 0.4.1-alpha.1 it could not be installed. It now installs and updates there, and 0.3.x and earlier work as before.
- **Fixed: on Harness 0.4.1 a program got around an ability that was turned off.** Since Harness 0.4.1 new conversations start in Agent Mode (PTC): the model writes a program that calls the tools, and the program itself can run commands and write files. So a bot with **Run commands & code** off, and a dispatcher that only dispatches, could still do both. These bots now write no programs and call their tools directly, and what is off stays off; Computer Use's programs (`cua_run_code`) are refused too, also on 0.3. Turn the ability back on, and programs return with the bot's next new topic. Other bots are unaffected. See [Built on what Harness already does](docs/guide.en.md#built-on-what-harness-already-does).
- **Fixed: on Harness 0.4 a file a bot handed over only showed "Could not read this file for preview."** The preview beside the chat, **Workspace files** and opening the file in its own conversation work again. See [The chat](docs/guide.en.md#the-chat-reply-to-a-message-to-open-a-thread).
- **Fixed: on Harness 0.4.1 a bot run by Claude Code or Antigravity could not use files, commands, the web or sub-agents.** It is up to the bot's **Abilities** again. See [Each bot on its own model](docs/guide.en.md#each-bot-on-its-own-model).
- **Fixed: Files and Office documents could not be turned off completely.** With Files off a bot could still change files with `apply_patch`; and since Harness renamed its Office tools, Office documents was no longer listed and could not be turned off. Both now cover all their tools. **If you turned either off before upgrading, turn it off again on the bot's Profile → Abilities tab**: what is saved is not rewritten. See [Built on what Harness already does](docs/guide.en.md#built-on-what-harness-already-does).
- **Prices by time of day, for models with peak and off-peak hours.** Each model had one price, so the cost of a model that is dearer at peak hours was estimated wrong. When you set a price in **Usage → Prices** you can now **Add a period**: a time zone, hours, days of the week and the prices then; any other time counts at the usual price. Past usage is estimated again the same way. Models without periods count as before. See [Usage](docs/guide.en.md#usage).
- **Fixed: "Use the price list" on the usage page did nothing, or reset the wrong model.** With no price form open it ended in an error; with another model's form open it removed that model's price instead.

## 0.44.1 — 2026-12-29

- **Fixed: a task failed at once, with no retry, when a local model's inference engine crashed.** Some local model servers start a crashed engine again on the next request, so trying again a little later often works. Such a task is now treated as it is after a dropped connection: it continues 15 seconds later, then after 30, then after 60. If that does not help, it goes on with the bot's fallback model if there is one, and fails if there is none. Other errors, such as a used-up quota, are handled as before. See [The watchdog](docs/guide.en.md#the-watchdog).

## 0.44.0 — 2026-12-29

- **The tasks on a card's page can be sorted and resized, and the tree opens their conversations too.** Tasks come **Active first**: what waits for you, then what is in progress, then what is over. Choose **Newest first** or **Oldest first** to go by when they started instead. It works in the list and in the tree, and is remembered. The tree is ordered level by level: a sub-task stays under the task that handed it on, and a branch with an active sub-task comes up too. While the list stands beside the page, drag its left edge to resize it; a task's list of sub-tasks does the same. Each task in the tree now has a button beside it that opens its conversation. See [The board](docs/guide.en.md#the-board-every-request-as-a-card-filed-under-projects).
- **Starts after no longer offers finished cards.** On the page of a card in To do it listed cards already done, and choosing one started the card at once. It now offers only cards still to be finished, as **New card** does. What you set before stays. The phone app follows in its next version. See [The board](docs/guide.en.md#the-board-every-request-as-a-card-filed-under-projects).

## 0.43.0 — 2026-12-29

- **A bot's live status says what it is doing.** It used to read either "Thinking" or "Using run_code". What a bot says as it goes now shows, such as "The fields match, now the tests"; and when it calls its tools through `run_code`, you see the call that runs now ("Running npm test", "Reading app.ts") or the program's description. It is the same in chats, threads, tasks, the list of bots and the office. Click the status row, and what the bot said heads what it did next, a program's calls stand indented under it, and a second or two of thinking no longer takes a row. Keys and tokens are still taken out, and a program's code, tool results and the model's internal reasoning still never show. The mobile app shows the call that runs inside `run_code`, but not yet what the bot says. See [Tasks](docs/guide.en.md#tasks-delegated-work-in-conversations-of-their-own).
- **The office is drawn anew.** It was flat and empty, and a bot was little more than a colored block with its avatar on. It is now a room in three dimensions, seen from above, with furniture and bots like small clay models in one and the same light: by day in the light appearance, with the sun coming through the windows, and at night in the dark one, with a lit city outside and the lamp and screen on at every desk where someone works. The front desk, the desks in each team's color, the waiting area, and the break area with its sofas and coffee machine each look their own. Bots have bodies in their own color, with a picture avatar behind the round window of the helmet, and their pose tells how they are: typing is at work, a raised hand in a ring of light waits for you, a coffee is idle, dozing is offline. They walk along the aisles to a new place, not through desks. Bubbles, name tags and signs are redesigned too, and what waits for you is orange and stands out most. With a narrow panel or many bots the picture gets longer rather than crowded. Clicks, the keyboard and the rules of each area are unchanged; if your system asks for reduced motion, nothing in the picture moves. **Restart Harness once after upgrading**: until then the office shows the bots' avatars only, without furniture. See [The office](docs/guide.en.md#the-office-who-is-doing-what-at-a-glance).
- **A question that waits for you in a task is no longer hidden by an update.** When a bot asked something and then reported progress, the task stopped showing that it needed your answer; and with two questions open, one message counted as the answer to both. Each question now keeps its own answer. Those still open stay right above the message box of the task's page, the question first and its background after it, with its options to click; with several, click **Answer** on one, and the line above the box reads **Answering:** and that question. To only add something, click **×** on that line, and the question goes on waiting. In the list of reports a question is marked **Needs your answer** or **Answered**, and none waits once the task has ended. **After upgrading, a question an update had hidden and nobody ever replied to shows as needing your answer again.** A reply from a chat app or the phone app still counts as the answer to every open question of the task, as before. See [Tasks](docs/guide.en.md#tasks-delegated-work-in-conversations-of-their-own).
- **The task's page shows how each question was answered.** A question was only marked **Answered**, and to see what you had said you had to look through the chat. The answer now stands right under its question, with who gave it and when, images and files included; so do answers from a chat app, and those the bot that handed out the task gave for you. In a request's **History**, your words quote the question they answered. **Questions answered before you upgrade are still only marked Answered, as what was said was not kept with them.** Not in the phone app yet. See [Tasks](docs/guide.en.md#tasks-delegated-work-in-conversations-of-their-own).
- **Fixed: on macOS the window's buttons no longer cover the notice of a new version.** With Harness's sidebar collapsed, they sat on the title and version numbers of the bar at the top; its text now starts to the right of them, so both lines can be read. With the sidebar open nothing moves.
- **Fixed: a request showed as done while its sub-tasks were still running.** It counted as done as soon as the bot in charge reported so, whatever became of the sub-tasks it had handed on. Now a request is done once its sub-tasks, however deep, have ended: until then the card stays **In progress** and reads "Sub-tasks still in progress: N", and cards that wait for it do not start early. A sub-task that is blocked, failed or stuck does not hold the card up. What a sub-task delivers after the bot in charge reported done is listed among the results on the card's page. **After upgrading, a request whose sub-tasks have not ended goes from done back to in progress.** Marking a request done, or **Drop it**, now ends its running sub-tasks too; they used to go on. See [Tasks](docs/guide.en.md#tasks-delegated-work-in-conversations-of-their-own).
- **Fixed: adding to a finished request started its task again, but the request stayed done.** A request that was marked done, dropped or archived now goes back **In progress** when you add to one of its tasks or sub-tasks, or retry one, and returns to **To review** when it finishes again. If the message does not get through, the task and the request stay as they were. See [The board](docs/guide.en.md#the-board-every-request-as-a-card-filed-under-projects).
- **Scheduled runs no longer clutter the chat.** Each run used to add its raw prompt and the bots' messages about the work to your conversation, also for a bot linked to Feishu, Telegram or another chat app. These now show only on the **Activity** page, and the chat keeps what the bot tells you. Earlier runs are left out too, and the phone app needs no update.

## 0.42.0 — 2026-12-29

- **A new project gets its folder by itself.** You had to make the folder first, then come back and choose it. Now the folder is filled in from the name and made when you save: next to the project you made last, or in `projects/` of the Bots workspace while no project has a folder. A folder of that name already there is used as it is. You can still choose or type another; the last part of a typed path is made when it is not there yet. Projects you have are unchanged. See [The board](docs/guide.en.md#the-board-every-request-as-a-card-filed-under-projects).
- **Filing a card takes less.** Title, description, images and files are one box: the first line is the title, and ⌘ or Ctrl + Enter starts the card (Enter in the title used to start it; it is a new line now). A project that is not there yet no longer sends you away: choose **+ New project…**, name it, and the project, its folder and the card are made together. The phone app's form is unchanged. See [The board](docs/guide.en.md#the-board-every-request-as-a-card-filed-under-projects).

## 0.41.0 — 2026-12-29

- **Archive a finished card right on the board.** You had to open the card first. A card under **Done** now has **Archive** at its bottom right, which puts it under **Archived** without opening it; dropped cards have it too once unfolded. A card under **To review** still has **Mark read**, and can be archived from the board once it is read. An archived card can be restored at any time. See [The board](docs/guide.en.md#the-board-every-request-as-a-card-filed-under-projects).
- **Avatars drawn by AI no longer take over 1 MB each.** Image models draw at 1024×1024, and that picture was kept as it came. A PNG is now made 256×256 first, which stays sharp on high-density screens and phones; other formats such as JPEG, and pictures you upload, are unchanged. **Avatars drawn before do not shrink by themselves**: draw them again to save the space. See [Built on what Harness already does](docs/guide.en.md#built-on-what-harness-already-does).

## 0.40.0 — 2026-12-28

- **The office: every bot in one picture.** Click **Office** in the sidebar. A bot at work sits at its own desk, with what it is doing and for how long over its head; one that needs you (a question, an approval, a task that failed or is stuck) stands in **Waiting for you**; the rest are in the **Break area**, grey while offline. Desks stand by team, and the dispatcher is at the front desk. Click a bot to open its chat, or the question or task it waits with; click the bubble over it to open the task it is on. With several tasks at once, the number beside its face says how many are running. The picture follows the bots by itself, and Harness's light or dark appearance. Not in the phone app yet. See [The office](docs/guide.en.md#the-office-who-is-doing-what-at-a-glance).
- **Bots can update itself while idle.** Switch on **Update Bots by itself while idle** under **Settings → General → Updates** (off by default), and a stable version that has been out for 24 hours installs itself while no conversation, task or background work runs and you are not on the Bots panel, with the same compatibility check and the same way back as **Update**. While it waits, the panel says what for; afterwards it says which version is in, or why it failed. If Harness has to be restarted, it tells you and does not do it itself. Only for Bots installed from npm, and a Harness window has to be open. See [Updates](docs/guide.en.md#updates).

## 0.39.1 — 2026-12-27

- **Android phones without Google services can get notifications in the app.** Most Android phones sold in mainland China had to rely on Feishu. The app's notification settings now have **Use Getui**, which starts after you tap **Agree and use** and can be switched back at any time. Notifications are still encrypted on your computer and Getui cannot read them; it collects the phone's model, system version, carrier, network state and device identifiers, and does not run unless you pick it. Nothing arrives once the system has stopped the app, until you open it again: let DSH Bots start by itself and run in the background, or keep using Feishu. Needs version 1.0.5 of the Android app, but no new version of Bots; if you run your own push relay, update it and give it a Getui app's keys. See [Bots on your phone](docs/guide.en.md#bots-on-your-phone).
- **The phone app can stop a bot, search the chats and take a key.** While a bot works in a chat or thread, its row has **Stop** at the right, and what was stopped is marked **Stopped**. A search box at the top of **Chat** finds bots and what you and they said; tapping a message opens its chat there, however old it is. A bot that lacks a key shows the same card in the chat and on the task page: fill the key in on the phone, then tap **Tell it to go on**. Needs version 1.0.4 of the app; stop and search also need Bots 0.39.0 or later on the computer. See [Bots on your phone](docs/guide.en.md#bots-on-your-phone).
- **Fixed: a bot could keep answering on its old model when you changed it after a Harness restart.** If the bot's chat or thread had not been opened yet when you changed the model, as just after a restart, it came back on the old one and stayed there until a new topic. It now comes back on the model you chose. Tasks were not affected.
- **The summary on board cards and in the task list no longer shows formatting marks such as `**`.**

## 0.39.0 — 2026-12-26

- **A bot can be stopped while it answers.** Only tasks could be stopped before; a bot that went the wrong way in a chat had to be stopped in its Harness conversation. The working row of a chat or thread now has **Stop** at its right, which ends the current round. What the bot had said so far stays in the panel, marked **Stopped**, and is not sent to chat apps such as Feishu and Telegram. Messages and task reports waiting behind it are kept, and the bot goes on with them; tasks already handed out go on, and are still stopped on their own page. A card started from the board and stopped before anyone was given the work goes back to **To do**. The phone app does not have the button yet. See [Chat](docs/guide.en.md#the-chat-reply-to-a-message-to-open-a-thread).
- **Search what was said in the chats.** The search box at the top of the sidebar used to find bots only. It now also finds what you and your bots said to each other, replies in threads and the names of attached files included. Type a few letters and the messages that have them are listed below, newest first; click one to open that chat at the message, marked for a moment, however far back it is. Separate several words with spaces: a message has to have all of them. What bots say among themselves and what is on the Tasks pages is not searched, and the mobile app does not have this yet. See [The chat](docs/guide.en.md#the-chat-reply-to-a-message-to-open-a-thread).
- **Telegram, Discord and Slack take pictures and files both ways.** Only Feishu did before; elsewhere a picture you sent was ignored, and files a bot made showed in the panel only. Now the bot sees your pictures, files are saved for it to work with, and what it hands over follows its reply into the chat, pictures shown as such. Reply to a picture or a file in Telegram or Discord and it goes to the bot along with your words. When something is too big or may not be read, the bot sees why and can tell you. **A Slack app made earlier needs the scopes `files:read` and `files:write` and a reinstall**; without them pictures and files stay out and the chat works as before. In Discord the bot needs **Attach Files** in the channel to send files. See [Pictures and files](docs/guide.en.md#pictures-and-files).
- **A bot that lacks a key gives you a card to fill it in.** An app without its key used to leave the bot short of those tools without knowing why. It now knows which app needs what, and when its work needs one it posts a card: **Fill in** opens that app's settings right there, then **Tell it to go on**. It asks you to check a key the service refused the same way. The key is stored in the app's settings only: it is not in the chat and the bot never sees it. Asked from a chat app, that chat gets the words only and you fill it in on your computer; the phone app shows the words only too. See [Built on what Harness already does](docs/guide.en.md#built-on-what-harness-already-does).
- **Fixed: a few words sent right after a picture or file in a chat app could reach the bot first.** The picture or file has to be fetched, and the words overtook it, in Feishu too. Messages of one chat now reach the bot in the order you sent them.
- **Fixed: when the first message after a Harness restart failed, the chat said nothing.** It now says that the bot could not reply and why, as at any other time; files handed over on their own in that turn show too.

## 0.38.0 — 2026-12-26

- **A memory consolidation that got it wrong can be undone.** The nightly consolidation (and **Consolidate now**) merges, rewrites and removes notes, and there was no way back from a mistake. **Consolidation history** under each list of notes now shows what the latest ones added, changed and removed, and **Undo** takes one back; notes added since and notes you changed again are left alone, and the undoing can be undone too. The latest 30 are kept, starting with the first consolidation after the upgrade. Not in the phone app yet. See [Memory](docs/guide.en.md#memory).
- **A bot can have a fallback model, so a used-up quota no longer fails its tasks.** Pick a **Fallback model** under **Profile → Model** (none by default). A task whose model is out of quota or balance, whose key is refused, or that still fails after three retries goes on with it in the same conversation, and the task's page says which model took over. Once per round: new tasks and retries start on the bot's own model. Only tasks switch, not chats or scheduled messages sent to the bot's own conversation, and programs like Claude Code and Antigravity cannot be the fallback. See [Each bot on its own model](docs/guide.en.md#each-bot-on-its-own-model).
- **An approval can be "Always allow" for one exact command.** It used to be asked every time, or everything approved for the whole bot. The card now shows the command and its folder, and after **Always allow** this bot runs that exact command in that folder without asking; any change to the command, another folder or wider access is still asked about. **Profile → Approvals** lists what is allowed and takes it back. Writing and editing files, and commands that look like they hold a key, do not have the button; chat apps and the phone app still allow once only. See [When a bot asks you a question](docs/guide.en.md#when-a-bot-asks-you-a-question).
- **A message not sent yet is kept, and your computer can notify you while Harness is in the background.** Text in a message box used to be gone after a look at another bot or a reload. Each chat, thread, request and task now keeps its own in this browser until it is sent; pictures and file references are not kept. **Settings → General** has a new **Desktop notifications** switch (off by default): while Harness is in the background or behind another window, you are told of a question or approval waiting for you, a task that failed or got stuck, and a bot's answer, and a click opens the task or chat. See [Chat](docs/guide.en.md#the-chat-reply-to-a-message-to-open-a-thread).
- **Bots can be exported to a file and imported on another computer.** **New bot → Export bots** saves one, some or all of them: persona, picture, model, skills, scheduled tasks and team, with their memory if you want. Keys, app settings, conversations and chat pairings are not in the file. **Import bots** first shows what a file holds, then adds the bots you tick: always as new ones that change nothing you have, with scheduled tasks switched off and apps to be connected again. See [Back up, move and share bots](docs/guide.en.md#back-up-move-and-share-bots).

## 0.37.1 — 2026-12-26

- **Fixed: Bots could not be reached when a reverse proxy serves Harness under a path.** With Harness at `https://app.example/ui/`, for example, what Bots asked for left out `/ui/` and went to the root of the host, and the panel only said that Bots can't be reached. Its requests, avatars, images in messages, app logos and file downloads now follow the address Harness is at. Nothing changes when you open Harness directly or in the desktop app. Previews of local interactive artifacts still open only on the computer Harness runs on, directly and not through a reverse proxy. See [Install](docs/guide.en.md#install).

## 0.37.0 — 2026-12-25

- **Cards on the board can show less, and a result can be marked read without opening it.** At the right of the filters, **Show progress** can be switched off to leave out the line under a card's title with its latest report; cards under **Waiting for you** keep it, since it says what a bot asks or what went wrong. It is on by default, and this browser remembers your choice. Cards under **To review** have **Mark read** at the bottom right: when knowing that it is done is enough, one click moves the card to **Done**. The phone app's board has neither for now. See [The board](docs/guide.en.md#the-board-every-request-as-a-card-filed-under-projects).
- **Fixed: opening or closing a file preview moved the chat somewhere else, and the preview jumped to its width.** Click a file card while reading further up and the card stays where it is; close the preview and the chat is back where it was, no longer at the very bottom. A chat that was at the bottom stays there. The preview shows at the width you last dragged it to from the start, also when you switch files. Opening or closing a thread and dragging a divider keep your place too, and so do threads and a request's history.
- **The settings of Bots are on tabs.** They used to be one long column, with Hooks and Phone a long scroll away. Now there are six tabs, **General**, **Quick commands**, **Tasks & topics**, **Memory**, **Hooks** and **Phone**, and from a bot's **Memory** tab or **Team memory** they open on **Memory**. Going to another tab keeps what you have not saved yet, and one **Save** keeps it all; changes under **Hooks** and **Phone** still take effect at once. What was under **Settings → Panel** and **Settings → Chat** is now under **Settings → General**.

## 0.36.0 — 2026-12-25

- **Hooks can be added and looked after on a bot's Connections tab.** The new **Add a webhook** card has two ways: **Set up in chat** opens that bot's chat with a message already written, naming who takes the work and the defaults, for you to say what will call it and send; **Fill in a form** makes one on the spot. The hooks whose work the bot takes are listed under the card, with their status: copy the address or a `curl` example, enable, edit, make a new token, revoke or delete. They always agree with **Settings → Hooks** and do not count toward the bot's apps. A bot that makes a hook for you asks for everything missing in one go, and a name over 60 characters is refused instead of cut without a word. See [Hand work out from scripts and other tools](docs/guide.en.md#hand-work-out-from-scripts-and-other-tools).
- **A chat opens the request a task is for.** A message about a task has **Open request** beside **Open task**, so you no longer go through the task's page and **Back to request**; the request's number and title show on hover. What bots say to each other is one line each by default: a click on the line still opens the task, and the icon at its right opens the request. A task that is for no request, such as one a schedule opened, has no such button. The phone app has it on messages and in their long-press menu too, from its next release.
- **Fixed: a blocked sub-task stayed under "Needs you" while its request went on, or was even done.** A sub-task that is blocked, fails or gets stuck is now for the task that opened it to deal with: it reads **Bot on it**, does not count as waiting for you and does not notify your phone. You hear of the task that opened it when that one cannot go on either. When that task ends, or the request is marked done or dropped, its sub-tasks that are still blocked or stuck stop too; and once a request is done or dropped, a task of it that failed no longer counts as waiting for you and is listed under **Recently done**. Sub-tasks left behind this way before are cleared by themselves after you upgrade and restart Harness. Questions and approvals in a sub-task still come to you. The phone app's waiting list and notifications follow at once; how it groups the failed tasks of finished requests comes with its next release.
- **Requests and Tasks in the sidebar show what waits for you and what is in progress side by side.** Anything waiting for you used to hide how much was in progress, and so did results to review on Requests. Now the red number is what waits for you and the grey one what is in progress; hover to read both. They are counted apart: a task that needs you is no longer counted as in progress too. Where the sidebar is too narrow for both, only the red number stays; drag it wider to see the other.

## 0.35.0 — 2026-12-25

- **A request's page lists every task behind it, as a list or as a tree.** It used to list only the request's own tasks, and a sub-task a teammate handed on showed only on its parent's page; now sub-tasks of every level are there, and the counts on the button and the title include them. In **List** a sub-task names the task it is part of; **Tree** starts from the request and shows who handed work to whom, and a click on a task opens it. Its lines stand for handing out only, not for the order the work runs in. This browser remembers the view you picked. Progress on the board still counts only the request's own tasks, so it may show fewer than this list. The phone app still lists only the request's own tasks for now.

## 0.34.0 — 2026-12-25

- **Scripts and tools on this computer can hand the team work through a hook.** A script sends JSON to a local address with its token, and a card appears on the board; it can also read that card's status and latest report, and add to it. Sending the same `key` again makes no second card. Ask the dispatcher in chat to set one up with you, or make one under **Settings → Hooks**; the token is shown once, when the hook is enabled, and can be replaced or revoked at any time. Cards wait in To do unless you let a source you trust start them automatically. What a script sends is marked with its source everywhere and never counts as your word: it cannot approve anything or answer a question for you. Hooks answer only on `127.0.0.1`, while Harness is running. The source marks in the phone app come with its next release. See [Hand work out from scripts and other tools](docs/guide.en.md#hand-work-out-from-scripts-and-other-tools)
- **Harness's sidebar can fold by itself while Bots is open, and Bots has a button back to Harness.** The **←** at the top left of the Bots navigation goes back to the Harness conversation. Switch on **Settings → Panel → Fold the Harness sidebar while Bots is open** (off by default, and only for this browser), and the sidebar folds each time you open Bots and is back as it was when you leave. One that was already folded is not opened, and one you open by hand over Bots is left open.
- **Fixed: new messages pushed the field away while you typed your own answer under a question.** Typing in a message of a chat or a thread no longer scrolls it to the bottom: the field stays where it is, **Latest messages** takes you to what came in, and sending goes to the bottom as before. The field, also the one on the question card above the message box, is no longer a single line: a long answer wraps and the field grows with it. Enter sends, Shift+Enter starts a new line.

## 0.33.2 — 2026-12-25

- **Fixed: the bar at the top of the panel that says a new version is out did not move the window.** 0.33.1 made the top of every page move it and missed this bar; now it does too, and its buttons work as before.

## 0.33.1 — 2026-12-25

- **Fixed: in the macOS desktop app, dragging the top of the Bots panel did not move the window.** The top of every Bots page now moves it: the Bots title on the left, each page's header, the notices above it, and the header of the outputs and file pane on the right. Buttons, tabs, fields and menus there work as before. The team templates page has no fixed header; drag the narrow strip at its very top.

## 0.33.0 — 2026-12-24

- **A task that is blocked, fails or gets stuck goes to the bot that handed it out first, and to you only when that does not help.** That bot is woken and can supply what is missing, retry, or give the work to another bot; meanwhile the request stays **In progress**, the task reads **Bot on it**, and it neither counts as waiting for you nor notifies your phone. The report or error goes where the request came from, once per problem, when that bot passes it on, leaves it alone in that turn, or takes longer than the "stuck after" minutes; after a Harness restart; or when trouble comes back after it dealt with it twice in a row. What only you can settle (an account, a permission, a payment, an approval, a decision), the bot doing the task asks you directly. Tasks you hand out from the board yourself still come straight to you. The mark in the phone app comes with its next release.
- **Type `/` in a message box to pick a quick command, `@` to pick a bot or a team.** Quick commands are yours to add, change and remove in **Settings → Quick commands**; one you pick fills the message box, for you to change before sending. The main chat also offers the built-in `/new`. In a chat or a thread, `@` lists the other bots and the teams: a bot is named for the work, a team goes to its lead, and for a team without one the dispatcher picks who. This is in the panel; the phone app's message box does not have the menu yet.
- **A task's sub-tasks open and look like a request's tasks, and both lists are open from the start where there is room.** A task with sub-tasks has a **Sub-tasks** button in its header, and the list shows each one's stage, bot and last report as **Tasks** does on a request's page; they are no longer repeated in the page itself. On a wide enough page the list stands beside the content without covering what was delivered, and once you close it, it stays closed while you are on that page. On a narrower page, or once History or Outputs leave too little room, the button opens a floating card.
- **Unified "Direct via QR" mobile pairing for local network HTTPS, custom endpoints, and Tailscale.** Under **Settings → Phone**, a single **Direct via QR** switch and QR area now covers pairing on the same local network, behind a router running Tailscale as a subnet router (no local Tailscale client needed), or directly over Tailscale—with no Remote Login required. Bots detects local Tailscale and private LAN addresses automatically (letting you pick among them when several exist) and accepts a custom IP, hostname, or `host:port` under **Pairing address (optional)**. Local network connections are encrypted with a self-signed TLS certificate whose SHA-256 fingerprint is embedded in the QR code and strictly pinned by the app; each phone pairs individually and can be revoked at any time. Already-paired Tailscale phones and existing App Store builds stay compatible; local network HTTPS and custom endpoint pairing come with the next mobile app release. See [Bots on your phone](docs/guide.en.md#bots-on-your-phone).
- **The phone app's card and task pages now show the newest first.** What was delivered and what a task reported run from newest to oldest, the latest open in full and older ones folded; once something was delivered, **What you said** is folded until you tap its heading. It comes with the next version of the app.
- **Mobile board adds "To review" tab and syncs reviewed status with the web panel.** The mobile board now includes a fixed **To review** tab between **Waiting for you** and **Done**, sorting unreviewed completed cards newest-finished first, and shows the pending review count on the bottom **Board** icon (keeping **Waiting** and the app icon badge strictly for items needing action). Opening a card in the foreground marks that completion round as reviewed on your computer and refreshes the card, board, and state so the web panel clears the reminder, and cards reviewed on the web leave **To review** on mobile too. Reopened cards remind again on a new completion round, older Bots hosts without review tracking still list finished cards under **Done**, and demo mode now includes a card awaiting review. Available in the next mobile app release.
- **In-app update check, download, and installation for the Android app.** On launch the Android app checks GitHub Releases at most once a day quietly, and **More** adds a manual **Check for updates** button that works even when no computer is connected and reports up-to-date or failure details. When a newer release is available, a sheet shows the version and release notes with **Update**, **Later** (24-hour snooze), and **Skip this version** (manual checks ignore both). After confirmation, the APK downloads with live progress and cancellation, verifies byte size and SHA-256 (deleting and offering Retry or Open releases page on mismatch), guides first-time **Install unknown apps** permission (resuming automatically on return or after an OS-triggered restart), and cleans up old APKs after upgrading. Only update packages downloaded by the app itself are passed to the system installer; APK files delivered in chat continue to open via the share sheet. Versions 1.0.2 and earlier still require one manual APK install from GitHub Releases; iOS continues to update through the App Store. Available in the next mobile app release.

## 0.32.5 — 2026-12-23

- **Fixed: several badges, warnings, and icons were too dark to read in dark mode.** The Bots panel already follows Harness's light and dark appearance (and the phone app follows the system appearance), but fixed accent colours on channel badges such as Slack and GitHub, imported skill badges, team skill chips, risky ability icons, auto-approve warnings, app setup errors, and external import icons had low contrast on dark backgrounds, and loading spinners inside primary buttons were invisible in dark mode. They now adapt to the current theme so they stay legible in both light and dark modes, while Harness's own semantic tokens and fixed surfaces (avatars, lightbox, QR codes, HTML preview) remain unchanged.

## 0.32.4 — 2026-12-23

- **Fixed: when Google refused the Antigravity CLI's request, the bot said nothing and its task showed as done.** The task now fails with the reason, and the bot that handed it out is told. Google's service currently answers 429 to requests that carry some of Harness's system prompt, whatever quota is left; Bots does not solve that. Give such a bot a model from another source; see [Limits](docs/guide.en.md#limits).

## 0.32.3 — 2026-12-23

- **Fixed: the npm page only showed a "moved to README.md" note.** It now shows the full introduction and the link to the video tutorials. Nothing about how Bots works has changed.

## 0.32.2 — 2026-12-23

- **Video tutorials, linked from the docs.** From installing Bots, handing out work and the board to the phone app, Feishu and where your data goes: one topic per episode, two to three minutes each, in Chinese, on [YouTube](https://www.youtube.com/playlist?list=PLDNKAYcztqGA) and [Bilibili](https://space.bilibili.com/19229338/lists/9869907?type=season). This version only updates the documentation; nothing about how Bots works has changed.

## 0.32.1 — 2026-12-23

- **Fixed: Claude Code models now use the context window reported by the CLI instead of a fixed 200k.** Every Claude Code model previously reported a fixed 200k window, so the model picker showed the wrong size and Harness compacted conversations far too early on 1M models. Each model now starts at 1M and follows the context window Claude Code actually reports after a run (remembered per model across restarts), reflecting the actual model and settings such as `CLAUDE_CODE_DISABLE_1M_CONTEXT`; if a model alias actually has a smaller window, 1M is shown until its first successful run. In addition, an over-long prompt error is now reported as a context-window-exceeded error so Harness can compact and retry instead of failing as an unknown error. Update Bots and restart Harness to pick up the fix; no settings need to be changed.

## 0.32.0 — 2026-12-22

- **Expand a bot’s live thinking and execution steps in place.** While a bot is thinking or running tools, click its live status row in chat, a thread, or a task’s page to see this turn’s completed stages, active or parallel tool calls, and each step’s duration updating live—without opening the Harness conversation. Only the latest 100 observable steps of the current turn are kept in memory and cleared when the turn ends, the task stops, or you switch sessions; tool summaries strip keys and tokens, and tool outputs and raw internal reasoning are never shown.
- **Cleaner request pages for reviewing deliveries and tasks.** Delivered results now show newest first, with the latest expanded by default along with its delivered file cards ready to preview or download. **Outputs** sits beside **History** in the header, **What you said** folds automatically once results arrive (and toggles open any time), and **Tasks** opens as a floating popover from the header (dismissible with Esc or an outside click) with direct links to each task’s conversation.
- **See which request a task belongs to and jump straight to its conversation.** Task rows and cards across **Tasks**, each bot’s **Tasks** tab, threads, request popovers, and chats now display the request’s number and title alongside a button to open that task’s conversation, and a task’s page adds a **Back to request** button in the header.
- **Easier chat actions, quick-reply options on questions, and steadier scrolling.** **Reply** and **Mark read** (shown only on the final delivery for a request’s current review round) now sit at the bottom right of each message bubble, so you can act right after reading a long message and mark a request as read straight from chat. A floating **Latest messages** button appears when you scroll up in a chat or thread, alongside fixes for two edge cases that could make chat scroll jump unexpectedly. When a bot attaches structured options to a question report, chat and task pages show clickable single-select, multi-select, and custom-reply choices directly—falling back to a numbered list in external chat apps.
- **Markdown previews fill the preview pane width.** Previewing a Markdown document beside chat no longer caps the body to a centered fixed width; text reflows to use the pane width as you resize it while keeping side padding, with code blocks and wide tables still scrolling horizontally within their own boxes.

## 0.31.1 — 2026-12-22

- **Fixed: models that fill in every tool parameter could not hand work out because of a filled-in `status`.** Some models fill in every parameter and `status` has no empty value, so every delegation went out with `status: "progress"`, was refused, and was retried in a loop without ever opening a task. Now a filled-in `status` on work handed out, added to a task, or sent to another bot is ignored and the message goes out as usual, showing its task card in chat rather than a progress report. From a task conversation, only `progress` is ignored when messaging another bot or task — `done`, `blocked` and `question` are still refused before anything is sent, since they may be a report sent the wrong way; real reports are unchanged.

## 0.31.0 — 2026-12-22

- **Hand work out from GitHub issues with a token of your own.** With your own account's token, the issues you opened
  and the comments you wrote used to be skipped, so working alone you could hand nothing out. Now an issue you open
  goes to the team once it has the label, and your comments are read in a repository you own, or on an issue you opened
  or labelled. Comments Bots posts are still never read back. One a bot posts as you with another tool (`gh`, say)
  cannot be told apart, and is taken for yours. See
  [Hand work out from GitHub issues](docs/guide.en.md#hand-work-out-from-github-issues).
- **Fixed: bots naming each other in a GitHub comment mentioned the real account of that name.** One of your bots'
  `@forge` is now written as code, which GitHub mentions nobody for; people are mentioned as before.

## 0.30.1 — 2026-12-22

- **Fixed: no Update prompt on Harness 0.3.0-rc.4.** rc.4 changed the call that lists plugins, so Bots' check was
  refused every time and a new version went unmentioned. If you are already on rc.4, update once by hand from Harness's
  Plugins page; later versions are offered as before.
- The guide's section on storage and what leaves your machine now lists two more things: the npm check for a new
  version, and the previews of links in a chat.

## 0.30.0 — 2026-12-22

- **Approve a tool from a private chat.** When work you sent from a private chat on Feishu, Telegram, Slack or Discord
  needs your approval for a tool (a file write outside the workspace, say), reply "allow" and the bot does it this
  once, or "reject" and it does not. Only those words count (允许 and 拒绝 too); a number, "yes" or anything else does
  not, so an unrelated message never lets a tool run. Work from a group is still approved in Harness, since anyone in
  the group could reply. See [When a tool waits for your approval](docs/guide.en.md#when-a-tool-waits-for-your-approval).
- A question posted in a chat no longer repeats its header when the header is a question of its own.

## 0.29.0 — 2026-12-22

- **Answer a bot's question right in the chat.** When work you sent from Feishu, Telegram, Slack, Discord or a GitHub
  issue makes a bot ask you to choose, the question is posted in that chat with its options numbered. Reply with a
  number, an option's words or your own answer, and the bot goes on; no need to go back to the computer and open
  Harness. Several questions at once come one at a time; when questions from several tasks wait, reply to (quote) the
  one you mean. Tool approvals are still decided in Harness or the mobile app (from 0.30 also in a private chat). See
  [When a bot asks you a question](docs/guide.en.md#when-a-bot-asks-you-a-question).
- **Feishu knows your name.** Without the contact permissions, a task's source and your messages showed a code such as
  "user bcb1ef". Bots now asks for the name alone first, which the app's contact range does not limit, and a lookup
  that fails for a moment no longer replaces a name it already knows.
- **A task's From line is in your language**: the Chinese panel says 飞书 rather than Feishu.
- The Feishu steps in the guide and in the app's settings follow the developer console as it is now.

## 0.28.0 — 2026-12-22

- **The board’s new To review column shows completed requests whose results you haven’t opened yet.** The sidebar counts **To review** and **Waiting for you** separately. Click **Only show results to review** to filter across all pages.
  Open a card and it moves to **Done** once its details load. If you reopen a request, you’ll get another reminder when the team finishes it. Cards you mark done yourself and cards completed before the upgrade count as reviewed.
- **The sidebar shows a separate unread count for each main chat.** When you return to a chat, a divider marks the first unread reply. New replies stay unread while the panel is in the background or you’ve scrolled up far enough to hide them.
  Reading a report in chat leaves the reminder on the board until you open the card.

## 0.27.4 — 2026-12-20

- **Fix Windows bots that could still use PowerShell after Run commands & code was turned off.** The ability now covers both `bash` and `pwsh`, so turning it off also prevents PowerShell; CLI bots on Windows hosts that only provide `pwsh` can still use the command ability.
  Existing bots' deny lists are not rewritten. If you had already turned this ability off before upgrading, turn it off again under that bot's **Profile → Abilities**, or deny `pwsh` under **Advanced**; new bots and bots whose ability you toggle after upgrading are unaffected.

## 0.27.3 — 2026-12-18

- **A new bot starts with Manage Harness plugins off.** Bots hired from a team template always had it off, but a
  bot made with **New bot**, or by another bot, had it on. Now they match: the ability is marked **Use with care**
  and a bot rarely needs it; turn it on under **Abilities** on its profile. Bots you already have keep what they
  have; turn it off on a bot's profile if you like.

## 0.27.2 — 2026-12-18

- **On Harness 0.3.0-rc.4, a bot's abilities and the dispatcher's limits apply again.** That Harness lists its
  tools in a new way that Bots could not read: **Abilities** on a bot's profile said no tools were listed, an
  ability turned off stayed on, and the dispatcher could write files and run commands itself. Bots now reads
  both ways, so the list, the abilities you turn off and the dispatcher's limits are back. **If you run Harness
  0.3.0-rc.4, update to this version.**
- **A card goes to Waiting for you when a bot asks you with a question card or waits for you to allow a tool.**
  Only a question written in a report moved it there; a question card or an approval left it in progress, and
  the sidebar's **Requests** count missed it. The card shows what is asked; for an approval, its page says it waits for your approval.
- **Add to To do keeps who you chose.** A card filed for a teammate with **Add to To do** lost that choice and
  went to the dispatcher when it started. **Start** on its page, or a drag to **In progress**, now hands it to
  the bot you chose; its page lets you change that before it starts.

## 0.27.1 — 2026-12-18

- **Works on Harness 0.3.0.** Bots declared that it works with Harness below 0.3.0 (release candidates
  included), so once 0.3.0 itself is out Harness would refuse to load it and would not offer a newer version.
  It now declares Harness below 0.4.0. **Update to this version before Harness updates to 0.3.0.** If Harness
  gets there first, update Bots from **Plugins**.
- **An open window hears of a new version.** When the window comes back to the front and the last check is
  an hour old, Bots checks again, so a window left open for days still shows **Update** in the sidebar. Still
  no timers. See [Updates](docs/guide.en.md#updates).

## 0.27.0 — 2026-12-18

- **Review outputs beside chat.** Search recent deliveries, right-click to copy a path or reference a file, zoom images, and select text to request changes. Review the draft before sending.
- **Local interactive artifacts.** Choose Outputs → Create interactive artifact to ask for a calculator, chart or interactive page. Open the card to use it and click the clock to browse versions. No server address or token is needed on supported local hosts. You can also connect a separate Open Agent Artifacts server.
- **Downloadable files remain the default.** Ask explicitly for an interactive artifact. Turn the local plugin off under Apps → Added → Open Artifacts without deleting saved work.
- Outputs and New topic now sit at the top right of chat. Outputs toggles the pane and stays highlighted only while it is open.

## 0.26.1 — 2026-12-16

- **The Chinese panel calls the dispatcher 调度员 everywhere.** Some places said 调度者 and others 调度员; now it is
  调度员 throughout, as in the guide.
- **The dispatcher Atlas that Bots creates speaks the panel's language.** Its bio mixed Chinese and English in one line
  and began in English even on a Chinese panel. Now, as long as you haven't edited its bio or persona, opening the panel
  switches them to the panel's current language; one you have edited stays as it is.

## 0.26.0 — 2026-12-16

- **Computer Use of DeepSeek Harness is featured first in the app library, beside Axline.** Harness now comes with its
  own Computer Use, switched off. Its card checks the steps one by one and says which is missing: turned on in Harness
  (one click on the card), the two permissions macOS has to give `DSH Computer Use.app` (Accessibility and Screen
  Recording: **Request permission** opens System Settings with Harness's guide on the Mac that runs Harness), and PTC
  mode, the only mode that has it (the card points at **Set to PTC** in Harness). It is a Harness plugin, so no bot
  connects it; a bot has it from its next new topic or task. See [Computer Use and Axline](docs/guide.en.md#computer-use-and-axline).
- **Open Computer Use is now Axline.** Its card is right after Computer Use: use either, or both. **Install now**
  downloads the build for this Mac from [kadaliao/axline](https://github.com/kadaliao/axline), checks it against the
  release's checksums and installs it to `~/.local/share/axline`; a Homebrew install is found too. Intel Macs get their
  own build. An app added as Open Computer Use keeps running with its saved keys and now reads as Axline. The
  `ocu/install` route is now `axline/install`, and the catalog's `ocu` is `axline`.
- **The chat's column is as wide as you drag its edges.** Either side of the centred column has an edge to drag, from
  640 px to the whole chat; a double click goes back to 880. The width is kept in this browser.
- **A card's page has its history and a box to add to it.** The person's words, the tasks handed out and their reports,
  in time order; a message from there goes to the card's live task, else to the dispatcher, and is kept in the
  dispatcher's chat too. Task rows open their own conversation; a task's page lists its newest report first.
- **The dispatcher can tell a stopped teammate from a busy one.** `bot_list` counts each bot's open tasks by what they
  do now ("2 open tasks: 1 running, 1 idle for 12 min") and `bot_recall` gives each its run state. Before it says how
  work is going it looks, and asks a task that stopped without a report for one, once.
- **Done is ordered by when each card finished.** Renaming or moving a finished card no longer moves it to the top.
- **On the phone, a result's row on a card's page no longer runs past its edge** when its time grows ("10 d ago").
- The README is one page now; its full text is the [guide](docs/guide.en.md).

## 0.25.5 — 2026-12-11

- **On Feishu, the bot sees the screenshot you answer.** When you answered a colleague's message with a screenshot in it
  to ask "what is this?", the bot read only its words, the screenshot was just `[image]`, and it had to ask you to send the
  picture again. Now the channel reads the pictures of the messages yours points at as well: the one you answer, the start
  of the reply chain, the topic's earlier messages and forwarded chat history, after your own, ten in all. Each comes
  named for the message it was in and who sent it. As before, they are read only once the message is known to be a paired
  person's for the bot. It takes the same `im:message:readonly` permission, nothing new to switch on.
- **The bot opens the files you send on Feishu.** A file you sent the bot (a spreadsheet, a PDF, a Word document) did
  not reach it at all, and a file in the message you answered was only `[file: name]`. Now such files are read from
  Feishu, saved in the shared workspace under `chat-files/<date>/` (readable by your account only, never over another
  file) and handed to the bot as file references, as a file of this computer you reference in the panel is: the bot opens
  it with its own tools, work it hands out carries the reference, and the message shows it in the panel and on the phone.
  Those of the message you answer, the topic and forwarded chat history come too. At most ten per message, each up to
  50 MB, with the same permission. Links still reach the bot as they are; a Feishu doc or sheet needs a sign-in, which the
  bot cannot do yet. Restart Harness after updating.

## 0.25.4 — 2026-12-11

- **Feishu gets the pictures and files a bot hands over.** A reply to a chat app used to carry only its words, so a
  bot could only paste links to the pictures it made; asked to "send me the image files", it tried to drive the Feishu
  app on the computer, and stopped when the screen was locked. Now the files a bot hands over with `present` go to
  Feishu with its reply: a PNG, JPEG, WebP or GIF of up to 10 MB as a picture, any other file as an attachment, up to
  30 MB. A task's report shown in the chat you asked in brings its files too. The Feishu app needs the permission
  `im:resource` (an "Agent" app has it); without it, or for a file too big or gone, a note follows in the chat. Other
  chat apps still get only the words.
- **Tasks of the same chat read each other.** A bot working on a task could read only that task, its parent and its
  sub-tasks: ask it to look up a list, then to draw that list, and the second task could not read the first one's full
  result ("reading the sibling task was refused") and had to ask the dispatcher to pass it on. Now tasks of the same chat
  (the same Feishu DM, topic or panel conversation) read each other with `bot_recall`. In a Feishu group each new message
  is a topic of its own: a task of another message of the same group can be read when the person who asked is still
  paired, and only their own words, not the colleagues' chat around them. Other chats and other people's tasks stay out of
  reach. Reading is still on demand: a bot reads a task it names, nothing of the chat's tasks is put in front of it.
  Restart Harness after updating.

## 0.25.3 — 2026-12-11

- **Files you referenced in a message open on the phone.** A file of your computer that a message of yours references
  shows on the phone as a chip under the message, which could not be opened. Bots now serves it (`referenced`), and
  DSH Bots app 1.0.2 previews it with a tap, as it does a file a bot handed you. Only a file a message or a task
  references can be downloaded; any other path is refused. Since a message may reference any file of this computer,
  a phone that reaches Bots can read whatever your account can read (as it could by asking a bot). With an older Bots
  the app asks for an update. Restart Harness after updating.

## 0.25.2 — 2026-12-10

- **Claude Code appears once in Model sources.** A card under "Logins on this computer" said its
  login is not lent to Harness, while another under "Agents on this computer" offered **Use it**, which read as a
  contradiction. The first card is gone.

## 0.25.1 — 2026-12-10

- **Fix: Claude Code installed with npm under a Node version manager (fnm, nvm and the like) showed as "Not
  installed" in Model sources.** The PATH Harness was started with names a folder fnm made for that one shell, which
  is cleaned away later, so Bots could not find `claude`. It now also looks in the folders of fnm, nvm, pnpm, mise
  and asdf themselves, and starts the CLI with its own folder on PATH, so a CLI installed as a script finds the
  `node` beside it. Restart Harness after updating.

## 0.25.0 — 2026-12-10

- **Claude Code and the Antigravity CLI can run a bot themselves.** **Model sources** in a bot's profile has a new
  section, **Agents on this computer**: with Claude Code (`claude`) or the Antigravity CLI (`agy`) installed, click
  **Use it** and it appears in the bot's model list. This does not bring a model into Harness; the program itself
  runs the bot. Bots starts the program you installed and signed in to (Claude Code's headless mode, Antigravity's
  ACP interface) and never reads or copies its login. The program works as its own agent with its own tools for
  files, commands and the web, under its own permission rules (auto mode), **not Harness's sandbox and approvals**.
  Bots only appends the bot's instructions to the program's system prompt and offers the Harness tools the program
  lacks (messaging other bots, tasks, memory, handing over files, asking you, connected apps) as a local MCP server;
  those tools are still run, logged and approved by Harness. Images you send go to the program with the message.
  The conversation continues in the program's own saved session. Usage counts against your plan or API key in that
  program. Both programs' terms allow this use today, but terms change: check them before you rely on it. See
  [Each bot on its own model](docs/guide.en.md#each-bot-on-its-own-model). This version was verified with the real
  `claude` and `agy` in a simulated Harness loop only; please [open an issue](https://github.com/kadaliao/dsh-bots/issues)
  if something is off.
- **Squad memory** ([#31](https://github.com/kadaliao/dsh-bots/pull/31)). Shared notes applied to every bot, so each
  squad's conventions had to live in one place. Now pick a squad in **Team memory → Squad memory** to view, add, edit,
  pin and delete notes that only its members read. A member who changes squads reads the new squad's notes; members
  without a squad and the dispatcher read none. Existing team-wide notes are unchanged and are not migrated.
- **`bot_create` takes a model and ability groups** ([#35](https://github.com/kadaliao/dsh-bots/pull/35)). When creating
  bots in bulk, pass `model` as `provider::model` and list the built-in ability groups to turn on in `capabilities`.
  Both can be left out; `"capabilities": []` turns all of them off. An invalid value creates no bot.
- **The navigation, threads and file preview can be resized** ([#34](https://github.com/kadaliao/dsh-bots/pull/34)). On a
  wide window, drag each divider, or focus it with Tab and use the left and right arrow keys, or Home / End for the
  narrowest and widest. This browser remembers the three widths separately.
- **Fix: typing with an input method got slower as the history grew** ([#30](https://github.com/kadaliao/dsh-bots/pull/30)).
  In chats, threads and task details, every composition update made the whole history be processed again. The draft
  now updates inside the input area only; with 200 messages, handling one keystroke went from 13–16 ms to about 0.5 ms.

## 0.24.2 — 2026-12-09

- **Security fix: link previews no longer fetch a local or private address written another way.** A link whose host
  was an IPv4 address written as IPv6 (`http://[::ffff:7f00:1]/` is 127.0.0.1), a NAT64 address, or a documentation
  or reserved IPv6 address was taken for a public one, so its preview could read a page from this computer, the LAN
  or a cloud metadata service (169.254.169.254 and the like). Now only global unicast IPv6 is public, an address with
  an IPv4 address inside is judged by that address, and Oracle Cloud's metadata address 192.0.0.192 and a few reserved
  IPv4 blocks are refused too.
- **Security fix: link previews connect only to the address they checked.** The host was looked up once to check it
  and again to connect, so a name that answered a public address first and 127.0.0.1 next (DNS rebinding) got past
  the check. Now the connection checks every address it is given, so the address checked is the address used.
- **Security hardening: behind a fake-IP proxy, link previews use HTTPS only.** With the fake-IP mode of Clash/mihomo,
  Surge or OpenClash on a router, every name resolves into 198.18.x.x and the proxy decides where the connection really
  goes, which Bots cannot see; a name whose real address is private is connected to as well. Previews there are now
  fetched over HTTPS only: `http://` links and redirects are upgraded to `https://`, and a plain-HTTP link on another
  port gets no preview. Whatever answers must show a valid certificate for the link's host, which a service on the LAN
  or this computer cannot, so the request is never sent. The cost: sites behind such a proxy that serve plain HTTP only
  get no preview. All of the above apply to 0.24.1 and earlier; upgrading is recommended.

## 0.24.1 — 2026-12-07

- **A file handed over twice is one card.** When a file is handed over more than once (presented again in the same
  turn, or by a sub-task and again by the bot passing it on), it shows as one card, where it first came, with the
  latest description. Messages already saved show it once too.
- **The phone keeps files it downloaded.** The DSH Bots app keeps a handed-over file once downloaded; tapped again, it
  asks the computer whether the file changed and downloads it only if it did, and uses its copy when the computer is
  out of reach. Needs this Bots and the new app.

## 0.24.0 — 2026-12-07

- **Bots on your phone: the DSH Bots app.** For iPhone, [DSH Bots](https://apps.apple.com/app/id6843223617) on the App
  Store; for Android, the APK on the [releases page](https://github.com/kadaliao/dsh-bots/releases). What the panel does,
  the phone does: chat with each bot, send pictures, carry on in threads; answer questions and approve tools; the board,
  cards and tasks; teams, bot profiles, scheduled tasks, memory, usage and apps. The phone reaches this computer over
  SSH, or straight over Tailscale when both are in the same tailnet. **Settings** in the panel has a new **Phone**
  section that explains how to connect, with the pairing QR code and the paired phones. See
  [Bots on your phone](docs/guide.en.md#bots-on-your-phone).
- **Bots opens a port for phones.** `127.0.0.1:7878` by default, which only this computer can reach: a phone gets to it
  forwarded over SSH. With Tailscale direct on, the same port is also open on this computer's Tailscale address, for
  paired phones only. The port can be changed under **Settings → Phone**.
- **Notifications on the phone.** Once you turn them on in the app, your phone hears when a bot asks you something,
  wants a tool approved, a task fails or stalls, or a bot answers you in the panel's chat. Nothing is sent while you
  are at the computer using the panel. Each notification is encrypted on this computer and reaches the phone through
  the push relay `dshbots.cclsp.top` and Apple or Google; only your phone can read it. **Settings → Phone** lists the
  phones that get notifications, where you can send a test or remove one.
- **Delivered files preview beside the conversation** ([#27](https://github.com/kadaliao/dsh-bots/pull/27)). Click a
  file card to preview it to the right of the conversation (below it on a narrow screen) while you keep writing.
  **Workspace** in the sidebar browses the folder of the session that made the file; for a project task, that is the
  project's folder. Static HTML, Markdown, text, common code and images show directly; pages run no scripts and load
  nothing from outside. Other formats can be viewed in the source session, opened in the default app or downloaded.
- **The memory tools are now `bots_memory_save`, `bots_memory_forget` and `bots_memory_search`**
  ([#26](https://github.com/kadaliao/dsh-bots/pull/26)). The old `memory_*` names clashed with other memory plugins.
  Existing notes need nothing; if your own prompts or automations call `memory_save`, `memory_forget` or
  `memory_search` by name, add the `bots_` prefix after upgrading.

## 0.23.0 — 2026-12-03

- **Apps belong to the whole team: add one and fill in its key once, then connect it to the bots that use it.** The
  sidebar has an **Apps** view listing the team's apps, the bots each is connected to and what each still needs, above
  the app gallery. A bot's **Apps** tab is now **Connections**: the apps it can use (up to 20), where you connect,
  disconnect or add a new one. When several bots share an app, changing its key once changes it for all of them; you can
  also add more than one of a kind, each with its own key (two GitHub accounts, say), and name them apart under Advanced.
  See [Built on what Harness already does](docs/guide.en.md#built-on-what-harness-already-does).
- **Upgrading moves your apps for you.** At the first start each bot's apps move to **Apps**: ones with the same settings
  become one app connected to every bot that had it on; different settings stay apps of their own, named after their bot
  when two would read the same ("GitHub · Forge"); one that was off is added and connected to no one. A chat app (Feishu /
  Lark, Telegram, Slack, Discord, GitHub Issues) is connected to one bot: a token that was on for several bots stays with
  the first, and its pairings carry on. The roster from before is kept as `bots.json.bak-0.22`. Going back to 0.22, each
  bot has the apps it had before the upgrade; apps added or changed in 0.23 do not come along.
- **Hiring a team connects the apps the team already has.** A team template marks the apps you have added with a tick;
  after hiring, each app that still needs a key is listed once, and **Fill in** opens its settings.
- **A chat app's state reads Online / Going online / Offline.** "Connect" now only means a bot using an app; the button
  after an error is **Go online again**.
- **No app key is shown in the panel any more.** Only chat tokens were hidden before; now MCP app keys and a custom
  server's environment variables and headers show as dots too, and saving keeps the stored values.

## 0.22.1 — 2026-12-03

- **The sidebar says when a new version is out.** Bots' row in the left sidebar shows **Update** at its right end
  (a dot on its icon while the sidebar is folded), so you see it without opening the panel; it also says when an
  update is running or has failed. For this Bots checks once when Harness starts or the window reloads; nothing
  checks in the background. See [Updates](docs/guide.en.md#updates).

## 0.22.0 — 2026-12-03

- **Files a bot hands you show as cards.** When a bot hands over finished files (the **Hand over files** ability),
  each shows as a card under its answer, where you asked: the main chat, a topic, a thread or a task's report
  ([#22](https://github.com/kadaliao/dsh-bots/issues/22)). Click a card to preview it in Harness's right sidebar; its
  buttons open it in its own app or download it. Nothing is copied, and a file that was moved or deleted says so.
  When one turn answers several topics, the bot says where each file goes; the rest show in the main chat, marked
  **Not sent to a topic**. A reply to Feishu, Telegram or another chat app carries only its words. See
  [The chat](docs/guide.en.md#the-chat-reply-to-a-message-to-open-a-thread).

## 0.21.0 — 2026-11-29

- **Scheduled tasks and batches of tasks can now run with automatic tool approval.** The switch is off by default. Open the profile of the team member doing the work, turn on **Approvals → Approve tools automatically**, and save. This covers that member’s main conversation, threads and assigned tasks, including those already open. Turn it off to be asked again the next time a tool needs approval.
  Messages from chat apps and GitHub issues can also trigger tool calls. Before turning this on, make sure you trust those sources, since a call could change files outside the workspace or read credentials on this computer. See [When a tool waits for your approval](docs/guide.en.md#when-a-tool-waits-for-your-approval).

## 0.20.2 — 2026-11-27

- **Feishu is set up with an Agent-type app.** Create the app in the developer console with the Agent type (智能体):
  the bot, its scopes and the long connection for messages come set up, so you copy the App ID and App Secret in and
  save, with no scopes to add, events to subscribe or versions to publish. An existing custom app still works; its
  steps are folded away in the README. See [Feishu / Lark](docs/guide.en.md#feishu--lark).

## 0.20.1 — 2026-11-27

- **Files can be dropped on the message box.** Images are attached as before; another file is referenced by its
  full path when Harness tells the panel where it is, and otherwise the file picker opens searching its name, so one
  click references it ([#18](https://github.com/kadaliao/dsh-bots/issues/18)). See
  [The chat](docs/guide.en.md#the-chat-reply-to-a-message-to-open-a-thread).
- **The version and the source are at the foot of the rail.** Under the views, Bots shows which version this is and
  a GitHub mark that opens [kadaliao/dsh-bots](https://github.com/kadaliao/dsh-bots).
- **Discover and the Plugins page show the Chinese README by default.**

## 0.20.0 — 2026-11-27

- **A new card takes screenshots and files.** In **New card**, paste, drop or pick screenshots, and pick files of this
  computer: the project's folder first (the dispatcher's without a project), or any other folder. Files are named by
  path, not copied. However the card starts, now, from To do or once the cards it waits for are done, they go out with
  it, to the dispatcher, who passes them on, or straight to the teammate. A card in To do lists them on its page, where
  one can be taken off. If a file is moved or deleted before the card starts, the card stays in To do and says which;
  a card that waits for others says so on the board too, and tries again as soon as you save it. See
  [The board](docs/guide.en.md#the-board-every-request-as-a-card-filed-under-projects).
- **Moving bots between teams asks first.** When a new team takes bots that are in other teams, the panel lists them,
  the team each comes from and whether it leads it, before the team is made; go back and nothing moves. See
  [Hire a whole team in one click](docs/guide.en.md#hire-a-whole-team-in-one-click).

## 0.19.0 — 2026-11-26

- **Find a card on the board.** Below the project chips, filter the cards by when they were filed (**Today**, **This
  week**, **This month**, **Last month**, or **Custom** days, the last one included) and search their numbers, titles
  and descriptions. The filters work together and with the project, and reach every card, however old; with more cards
  than one page holds, **Load more** fetches the next ones.
- **Archive what is finished.** A card that is done or dropped has **Archive** on its page: it leaves the board and
  waits under **Archived**, with its number, tasks and results, where it is searched the same way and **Restore**d.
  Archived cards are never pruned; a follow-up on one, or starting it again, puts it back on the board. See
  [The board](docs/guide.en.md#the-board-every-request-as-a-card-filed-under-projects).

## 0.18.1 — 2026-11-26

- **Images is featured in the app gallery, beside Open Computer Use.** Its card at the top of a bot's **Apps** page
  says whether this Harness has the Images plugin (`@kadaliao/dsh-images`), and **Install now** installs it through
  Harness's plugin manager; a card that says **Turned off** switches it back on. One install serves every bot, and
  **Add** turns drawing back on for a bot that has it off. Then choose the image model in the **Images** panel, under
  **Settings**. See [Images](docs/guide.en.md#images).

## 0.18.0 — 2026-11-26

- **Point a bot at files.** A file button beside the image button, in a bot's chat, a thread and a task, references
  up to ten files of your computer: search the folder the conversation works in, paste a full path (`/…`, `~/…`) to
  look elsewhere, or click **Another folder…**. The bot gets each file's full path and reads it with its own file
  tools, so nothing is uploaded or copied, and work it hands on takes the references along. Messages and tasks keep
  the full paths of the files they reference. See [The chat](docs/guide.en.md#the-chat-reply-to-a-message-to-open-a-thread).

## 0.17.6 — 2026-11-25

- **Bots checks for a new version when you open its panel, not on a timer.** It asks about Bots only, at most once a
  minute, and a new version shows as a bar across the top of the panel: **Update**, **Later** or **Skip this
  version**. Harness closes the panel while it replaces Bots; the panel opens again by itself and says how the update
  went. See [Updates](docs/guide.en.md#updates).
- The bottom-right card from 0.17.3, one for all `@kadaliao/dsh-*` plugins, goes away once every plugin that shows it
  is updated (Archify 0.4.2, Atlas 0.1.6, Images 0.5.8, Prompt EN 0.2.3 or later).

## 0.17.5 — 2026-11-25

- **A short message keeps what you said.** A brief exchange ("I merged it myself, drop it" → "Noted, that one is
  closed") gets no summary from the model, only a line in the bot's journal, and that line held the list of open
  needs sent before your message instead of your words. Once the conversation moved to a new topic, the bot no
  longer knew you had settled it, and the next morning's brief asked again. The line now holds what you said and
  what the bot answered.
- A task started from a chat app or after the open needs is titled by your words, in the usage view and the topic
  history too, not by the chat's header or the open needs.

## 0.17.4 — 2026-11-24

- **A chat no longer hears about other tasks.** When one task finished in its own chat and another failed in a Feishu
  topic, the dispatcher's answer in that topic spoke of both. The note it gets about a finished task now asks it to
  leave that task out of later answers, and a failed, stalled or reported task names the chat it came from, where
  only that task belongs.
- **News of a task from no chat stays in the panel.** A task with no chat of its own (a scheduled run with nowhere to
  report, say) whose report came in the same turn as a chat message sent the whole answer into that chat. It counts
  as the panel now: the chat gets its own answer with `bot_reply`, the rest stays in the panel, and a task opened in
  such a turn has to say which one it is for (`thread`: the chat, or `panel`).
- Plain text left over from a turn with the panel and a chat shows in the panel as the panel's answer once the chat
  has its answer; it used to be hidden.
- **Feishu images reach the bot.** An image message, and the images in a rich-text post, used to be dropped. The bot
  sees them now, like images attached in the panel, and the work it hands out carries them. An image it cannot read
  (no permission, over 20 MB) is left out and logged.
- Keenable Search is in the app catalog.

## 0.17.3 — 2026-11-24

- **Tells you when a new version is out.** A card in the bottom-right corner, one for all installed `@kadaliao/dsh-*`
  plugins; **Update** has Harness install the new version and puts the old one back if that fails. See
  [Updates](docs/guide.en.md#updates).

## 0.17.2 — 2026-11-23

- A message the dispatcher adds to a task it opened earlier shows in the chat as its own words marked **Added**, not
  as the task a second time.
- **Tool approvals in the panel.** When a bot or a task waits for Harness to approve a tool, the panel shows it with
  **Allow once** and **Reject**; the task says it waits for your approval, and the watchdog leaves it alone.
- **Add from Magpie**: the skills of Magpie's library on this machine, linked rather than copied.
- A task with no project works in its bot's own workspace.

## 0.17.1 — 2026-11-21

- After a restart, only tasks that were already working are taken up again.

## 0.17.0 — 2026-11-21

- **Images in the chat.** Attach, paste or drop images in a bot's chat, a thread or a task; the bot sees them, and work
  it hands on takes them along. `bot_send_message` takes `images`. See
  [The chat](docs/guide.en.md#the-chat-reply-to-a-message-to-open-a-thread).
- **Your own teams.** Make a team with your own name, description, colour and lead, or rename a hired one. See
  [Hire a whole team](docs/guide.en.md#hire-a-whole-team-in-one-click).
- **Team memory consolidation works on models that route by conversation** (OpenCode Go answered **Consolidate
  now** with `400 MissingSessionID`). Each consolidation call names a conversation of its own now.
- **With Harness's sidebar collapsed**, the window buttons no longer sit over the Bots title and the **New bot** button.

## 0.16.2 — 2026-11-21

- **Feishu messages come with their chat context.** To use it, add the permission `im:message:readonly` to your Feishu
  app (and `im:message.group_msg` for the earlier messages of a topic, a sensitive scope an admin approves), then
  publish a new version of the app in the developer console. Until then messages arrive as before, and the Harness log
  says once which permission is missing. See [Feishu / Lark](docs/guide.en.md#feishu--lark).
- Chat history forwarded to the bot in a private chat is read now; it used to be dropped without a word.
- Tasks opened from now on keep the chat message they came from (any chat app); tasks opened before stay as they were.

## 0.16.1 — 2026-11-19

- **A turn that fails says so.** When a bot's answer fails after Harness's retries (the model gateway down, say), a
  notice takes its place in the panel and in the chat it was for; the chat used to go quiet.
- **The rail fits many teams.** A team folds to one line, and the views below the list are one-line tiles, two to a
  line.

## 0.16.0 — 2026-11-19

- **Every team has a lead, listed first.** The one-person company gets a fifth bot, **Compass** (operations): it keeps
  the week's plan (`plan.md`), hands each part to the role that fits, and runs the team's inbox sweep, weekly
  numbers and market pulse. A one-person company you hired before is offered Compass once in the panel: **Add**
  hires it with those routines and removes your dispatcher's copies still as hired (an edited one stays, and the
  dispatcher hands its work to Compass); **No thanks** is not asked again. The content studio lists Quill first.
- Quill is **Quill 主编** and Memo **Memo 主笔** in Chinese, where the name is still as hired.
- **Teams for your own bots**: **Team** in **New bot** and on the **Profile**.
- **Memory**: shared notes, project memory, and a last day on dated notes. Nothing to migrate: your notes stay
  shared, and the nightly consolidation is told to move a note about one project into it and to drop notes that only
  record the state of work. Review **Team memory** once and delete what is out of date.
- **Projects**: **Choose folder…** for the folder; the GitHub repository may be on GitHub Enterprise.
- **GitHub Issues** watches a GitHub Enterprise server when its repositories are written as their addresses (one
  server per app).

## 0.15.0 — 2026-11-19

0.12, 0.13 and 0.14 were not published on their own: they came with this version.

- **Team leads.** The dispatcher hands a team's work to the bot that leads it, and the lead answers you once.
- Teams hired since 0.11.1 get their lead at the first start: Builder in the software squad, Quill in the content
  studio, Memo in the research desk (the bot with that handle). Taking it away on the bot's Profile sticks.
- Builder's persona and bio, and the content studio's **Plan this week** task, take their new words where they still
  read as hired; ones you edited stay as they are.

## 0.14.0 — 2026-11-19

- **Hand work out from GitHub issues.** A labelled issue becomes a card, and comments go both ways. Nothing to
  migrate: GitHub Issues is a new app, and projects have a new **GitHub repository** field.
- The board's four columns share the window's width.
- A `done` report that comes while your message to the task waits unread keeps the task open, so that message is
  answered too.
- A card you hand to a bot on the board reads on its task as asked by you.

## 0.13.0 — 2026-11-19

- **Name a card in a message to reach it.** A message that starts with a card's reference (`OPC-12 …`) goes to that
  card's task when it has one; to ask the dispatcher about the card instead, put the reference later in the message.
- **Cards that wait for others**: **Starts after** on the page of a card in To do.

## 0.12.0 — 2026-11-19

- **The board.** **Requests** is a board now: the same requests, in columns (To do, In progress, Waiting for you,
  Done) instead of groups. Nothing to migrate: your requests stay as they were, under no project, without numbers.
- **Projects.** Make them with **Projects** on the board when you want cards numbered and their tasks working in a
  folder; the dispatcher sees them at its next step. Requests from before can be filed under one from their page.
  Tasks under way keep working where they started; a task opened after you give a project a folder works there.
- File a card yourself from the board.

## 0.11.1 — 2026-11-19

- **Every team joins the one dispatcher.** Team templates have no lead any more (0.16 brought leads back), and teams
  you hired are brought along at the first start. Only what still reads exactly as it was hired changes; a persona,
  bio or scheduled task you edited stays as it is:
  - a lead that is your dispatcher (Atlas, Lead, Editor or Desk) keeps its name and becomes the front desk: its persona
    and bio are the dispatcher's, the skills of its lead role go, and an app of that role (Lead's GitHub) is turned
    off, its keys kept;
  - members get their current persona and bio (Forge asks you itself, Builder has Tester and Review check its change,
    Quill keeps the calendar…);
  - the team's routine (morning brief, weekly review, inbox sweep, numbers, market pulse, topic planning) is the
    dispatcher's, at the times it had; one the dispatcher already has by that name is not added twice.
- A lead that is not your dispatcher would only pass its messages on: the panel names it once and offers to remove it
  (its teammates stay, its routine is already the dispatcher's).
- New members and skills (the research desk's Memo, Builder's GitHub, Echo's deep-research) come when you hire the
  team again, which updates the members you have, their personas included.
- Hiring no longer asks whether the team's lead becomes the dispatcher: the team joins the one you have.

## 0.11.0 — 2026-11-18

- **Requests.** Everything you asked for is listed with how far it got. Nothing to do: 0.11 adds `needs.json` for
  them. Tasks from before the upgrade belong to no request; when you follow one up in a chat, your words name a
  request for it.
- **One way for the dispatcher to work.** Hands-on mode is gone, and there is no mode to pick: with a teammate the
  dispatcher routes, on its own it does the work itself. A team that had picked Hands-on switches to routing and sees
  the notice once; turn on the small jobs you want the dispatcher to do itself under its **Abilities**.
- **No empty answers.** With models that follow the prompt to the letter (GPT, say), the occasional `returned a
  completed response with no content` (a bot answered with nothing after a report, and its task failed) is gone.

## 0.10.2 — 2026-11-18

- Memory notes and the nightly digest are written in the language you write to the bots in.
- A consolidation may answer at greater length: a thinking model used to spend it all on reasoning and come back empty.
- The package lives in its own repository, [kadaliao/dsh-bots](https://github.com/kadaliao/dsh-bots).

## 0.10.1 — 2026-11-18

- The dispatcher puts no question cards to you, so it keeps answering: "ask me first" goes to the teammate with the
  work, and what the dispatcher must know itself it asks in a line of its reply.
- A teammate's message to the dispatcher goes into its conversation instead of opening a task for it.
- A note about a task that comes while the dispatcher is working waits for its turn to end, so it is not answered to
  you.

## 0.10.0 — 2026-11-17

- **Threads.** Replies quote what they answer, and each is answered in a thread forked at that message: it sees what
  came before, and nothing said in the main chat since. In a chat app, replying to one of the bot's messages makes a
  thread for messages sent since this version.
- The dispatcher no longer hands work to itself: work that needs a tool it does not have goes to a teammate.
- **Quit and reopen Harness** once after the upgrade. A page reload alone gives you the new page while Harness still
  runs the old Bots, and replies don't land in threads; a banner at the top of the panel says so until you reopen it.
- Nothing else to do: bots, tasks, memory, schedules, chat apps and pairings stay as they are; 0.10 adds
  `discussions.json` for threads.
- The messages of 0.9's topics show in the chat in the order they were said, with a link to each topic's thread under
  its first message; in one with a live task, what you write there still goes to the task.
- Messages from before the upgrade can be replied to: Bots finds the message's place in the conversation's log by its
  time and forks there. When it cannot (a very long conversation, or one that is gone), it forks at the
  conversation's latest turn and tells the bot that the chat may have gone on past that message.
- Threads use Harness's session fork; on a Harness without it, a reply says to update Harness first.

## 0.9.0 — 2026-11-17

- **The panel chat in topics**: every message is a topic, or joins one, and shows at once.
- **A task answers you itself**, in the topic or chat its request came from.
- Nothing to do: bots, tasks, memory, schedules, chat apps and pairings stay as they are. The timeline in
  `messages.jsonl` gains fields for topics; older messages stay in the main timeline.
- A task opened before the upgrade that came from a chat or the panel now answers the person itself when it
  reports, like new ones.
- The dispatcher in **Router** mode loses web search in its own conversation (it hands searches to a task); **Turn back
  on** under its **Abilities** gives it back.

## 0.8.0 — 2026-11-17

- **Tasks**: each piece of work handed out runs in a conversation of its own, and the dispatcher routes the work
  instead of doing it. Chat threads route to their tasks; `bot_reply`, `bot_recall` and `bot_ticket`; a watchdog for
  stuck tasks; tasks pick up after a restart. A bot's question shows as a card in the panel. Bots draw their own
  avatars.
- Bots, memory, scheduled tasks, topics, chat apps and pairings stay as they are. 0.8 adds `tickets.json` for tasks.
- A team that already had bots switches to **Router**: the dispatcher stops doing work itself and loses the
  tools listed under [The dispatcher as a router](docs/guide.en.md#the-dispatcher-as-a-router) in its own conversation, and
  work handed from one bot to another becomes a task. The Bots panel says so once, with **Open its profile** and
  **Got it**; the notice waits until the team has a bot besides the dispatcher. (From 0.8 to 0.10 the dispatcher's
  **Profile** could switch **How it works** back to **Hands-on**; 0.11 has no such choice.)
- Replies to chat apps follow the request they answer ([Chats and threads](docs/guide.en.md#chats-and-threads)); in 0.7 they
  went to the chat of the latest request.
- Thread history starts here: messages from before the upgrade belong to no thread, so reading a chat thread with
  `bot_recall` shows only what was said there since.
- In **Usage**, what 0.7 called tasks are runs now (**Runs**, **Recent runs**), with the same numbers. **By task**
  starts with the first task after the upgrade.

## 0.7.1 — 2026-11-17

- Dollar amounts stay amounts in bot replies (`$9 … $90` no longer reads as a formula).

## 0.7.0 — 2026-11-16

- Each bot on its own model, a usage view, topics that keep conversations from growing forever, and memory.

## 0.6.1 — 2026-11-16

- Up to 50 skills on at once, up to 200 kept.

## 0.6.0 — 2026-11-16

0.5.0 was not published on its own: it came with this version.

- Message the team from Feishu / Lark and Slack too.

## 0.5.0 — 2026-11-16

- Add skills from a local folder; no duplicate skills; the list of Harness skills scrolls.

## 0.4.0 — 2026-11-16

- Message the team from Telegram or Discord; apps show their logos.

## 0.3.0 – 0.3.3 — 2026-11-15

- The first release: Grok-style bot teams that message each other. Later patches kept the descriptions of a hired
  team's Harness skills and gave the robot in the icon a smile.
