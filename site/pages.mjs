// Which guide sections make which page, and what search engines show for it. A `## ` section that is in neither
// `zh` nor `en` below stops the build, so a new chapter always gets an address and a description.
export const SITE = {
  origin: 'https://kadaliao.github.io',
  base: '/dsh-bots/',
  repo: 'https://github.com/kadaliao/dsh-bots',
  npm: 'https://www.npmjs.com/package/@kadaliao/dsh-bots',
  appStore: 'https://apps.apple.com/app/id6843223617',
  apk: 'https://github.com/kadaliao/dsh-bots/releases?q=Android&expanded=true',
  harness: 'https://deepseek.com/harness',
  bilibili: 'https://space.bilibili.com/19229338/lists/9869907?type=season',
  youtube: 'https://www.youtube.com/playlist?list=PLDNKAYcztqGA',
  market: 'https://raw.githubusercontent.com/kadaliao/dsh-plugins/main/marketplace.json',
};

export const GUIDE = [
  {
    slug: 'install', group: 'start',
    zh: { sections: ['安装', '更新'], nav: '安装和更新', h1: '安装 Bots 插件', title: '在 DeepSeek Harness 里安装 Bots 插件',
      description: '两种装法：在 Discover 里加入 DSH Plugins 索引，或把包名 @kadaliao/dsh-bots 贴进插件管理器。附更新方法和装最新代码的写法。' },
    en: { sections: ['Install', 'Updates'], nav: 'Install and update', h1: 'Install the Bots plugin', title: 'Install the Bots plugin in DeepSeek Harness',
      description: 'Add the DSH Plugins index in Discover, or paste @kadaliao/dsh-bots into the plugin manager. Also: how updates work and how to run the latest code.' },
  },
  {
    slug: 'videos', group: 'start',
    zh: { sections: ['视频教程'], nav: '视频教程', h1: 'Bots 视频教程', title: 'Bots 视频教程：从安装到派活，每集两三分钟',
      description: '《DSH-Bots 插件实战教程》全部视频：安装、派活、聊天、看板、自己组队、换模型、接工具、记忆、手机 App、飞书和数据安全。' },
  },
  {
    slug: 'teams', group: 'start',
    zh: { sections: ['一键雇用一支团队', '一段示例（一人公司）'], nav: '雇用团队', h1: '一键雇用一支 AI 团队', title: '雇用 AI 团队：一人公司、研发小队、内容工作室、研究台',
      description: '四套团队模板的成员、负责人和定时任务，调度员怎么分派，怎么自己组队、换负责人。附一人公司从派活到汇报的完整示例。' },
    en: { sections: ['Hire a whole team in one click', 'An example (one-person company)'], nav: 'Hire a team', h1: 'Hire a whole AI team in one click', title: 'Hire an AI team: one-person company, dev squad, studio',
      description: 'The four team templates, who leads each, what they do on a schedule, how the dispatcher hands out work, and how to build a team of your own.' },
  },
  {
    slug: 'chat', group: 'daily',
    zh: { sections: ['聊天：回复一条消息，就开一个讨论串'], nav: '聊天与讨论串', h1: '聊天：回复一条消息，就开一个讨论串', title: '和 bot 聊天：讨论串、贴图、引用文件',
      description: '回复任意一条消息就开一个讨论串，bot 只看得到那条消息和它之前的内容。怎么发图片、引用电脑上的文件、预览 bot 交付的文件和交互作品。' },
    en: { sections: ['The chat: reply to a message to open a thread'], nav: 'Chat and threads', h1: 'The chat: reply to a message to open a thread', title: 'Chat with your bots: threads, pictures, files',
      description: 'Reply to any message to open a thread that sees only that message and what came before. Send pictures, reference files, preview what bots deliver.' },
  },
  {
    slug: 'board', group: 'daily',
    zh: { sections: ['看板：每件事一张卡，按项目归档'], nav: '看板', h1: '看板：每件事一张卡，按项目归档', title: 'AI 团队的看板：每件事一张卡，按项目归档',
      description: '你要的每件事是一张卡，按项目编号，能设先后顺序。说明各栏的含义、拖动开工、待查看和已完成、项目的目录和简介。' },
    en: { sections: ['The board: every request as a card, filed under projects'], nav: 'The board', h1: 'The board: every request as a card, filed under projects', title: 'A kanban board for your AI team',
      description: 'Every request is a card, numbered within its project. What each column means, how dragging a card starts work, reviewing results, and projects.' },
  },
  {
    slug: 'tasks', group: 'daily',
    zh: { sections: ['任务：分派出去的工作各有各的会话'], nav: '任务与看门狗', h1: '任务：分派出去的工作各有各的会话', title: '任务怎么运转：并行、看门狗、提问和工具审批',
      description: '每件分派出去的工作在自己的会话里进行，默认同时做 4 个。看门狗怎么重试和催办，任务出问题先找谁，bot 提问和工具审批怎么处理。' },
    en: { sections: ['Tasks: delegated work in conversations of their own'], nav: 'Tasks and the watchdog', h1: 'Tasks: delegated work in conversations of their own', title: 'How tasks run: parallel work, watchdog, approvals',
      description: 'Each piece of delegated work runs in its own conversation, four at a time by default. How the watchdog retries, who handles trouble, and approvals.' },
  },
  {
    slug: 'memory', group: 'daily',
    zh: { sections: ['记忆', '话题：对话不会无限变长'], nav: '记忆和话题', h1: '记忆', title: 'AI 团队的记忆：个人、全局、小队、项目四层笔记',
      description: '每做完一件事自动记一笔，每晚整理一次，都能在面板里查看和修改。四层笔记分别给谁看，话题什么时候换新，记错了怎么改。' },
    en: { sections: ['Memory', "Topics: conversations that don't grow forever"], nav: 'Memory and topics', h1: 'Memory', title: 'Bot memory: personal, global, squad and project notes',
      description: 'Bots write a note after each piece of work and tidy them every night. Who reads which of the four layers, when a new topic starts, how to fix a note.' },
  },
  {
    slug: 'usage', group: 'daily',
    zh: { sections: ['用量'], nav: '用量和费用', h1: '用量', title: '用量统计：按 bot、模型、任务和日期看 tokens 和费用',
      description: 'Bots 统计每一次模型调用，可按 bot、模型、用途、定时任务、任务和日期查看，并和上一期对比。费用怎么估算，价格在哪里改。' },
    en: { sections: ['Usage'], nav: 'Usage and cost', h1: 'Usage', title: 'Token usage and cost by bot, model, task and day',
      description: 'Bots counts every model call and breaks it down by bot, model, purpose, schedule, task and day. How the cost is estimated and where to set prices.' },
  },
  {
    slug: 'skills-and-apps', group: 'setup',
    zh: { sections: ['充分利用 Harness 已有的能力'], nav: '技能、应用和定时任务', h1: '能力、技能、应用和定时任务', title: '给 bot 配技能、应用（MCP）和定时任务',
      description: '按 bot 开关能力，从 Harness、GitHub 或本地文件夹添加技能，连接 GitHub、Notion、Stripe 等应用和任意 MCP 服务，排定时任务。' },
    en: { sections: ['Built on what Harness already does'], nav: 'Skills, apps and schedules', h1: 'Abilities, skills, apps and scheduled tasks', title: 'Give bots skills, MCP apps and scheduled tasks',
      description: 'Turn abilities on per bot, add skills from Harness, GitHub or a folder, connect GitHub, Notion, Stripe or any MCP server, and schedule work.' },
  },
  {
    slug: 'models', group: 'setup',
    zh: { sections: ['每个 bot 用自己的模型'], nav: '模型', h1: '每个 bot 用自己的模型', title: '每个 bot 用自己的模型：自定义端点、Codex、Claude Code',
      description: '用 Harness 里已有的模型、任意 OpenAI / Anthropic / Gemini 兼容端点、Codex CLI 的登录，或让本机的 Claude Code、Antigravity CLI 来跑。' },
    en: { sections: ['Each bot on its own model'], nav: 'Models', h1: 'Each bot on its own model', title: 'A model per bot: custom endpoints, Codex, Claude Code',
      description: "Use the models Harness has, any OpenAI-, Anthropic- or Gemini-compatible endpoint, the Codex CLI's sign-in, or Claude Code and Antigravity CLI." },
  },
  {
    slug: 'computer-use', group: 'setup',
    zh: { sections: ['Computer Use 与 Axline', '图片'], nav: '操作电脑和画图', h1: '让 bot 操作 Mac：Computer Use 与 Axline', title: '让 bot 操作 Mac 应用和画图：Computer Use、Axline',
      description: 'bot 操作 macOS 应用的两种办法：Harness 自带的 Computer Use 和 MCP 服务 Axline，各要哪些权限。以及怎么装图片插件让 bot 画图。' },
    en: { sections: ['Computer Use and Axline', 'Images'], nav: 'Computer use and images', h1: 'Let bots use your Mac: Computer Use and Axline', title: 'Let bots use Mac apps and draw: Computer Use, Axline',
      description: "Two ways for a bot to operate macOS apps, Harness's Computer Use and the Axline MCP server, the permissions each needs, and the image plugin." },
  },
  {
    slug: 'mobile-app', group: 'anywhere', image: 'mobile',
    zh: { sections: ['在手机上用 Bots'], nav: '手机 App', h1: '在手机上用 Bots', title: 'DSH Bots 手机 App：在 iPhone 和安卓上带 AI 团队',
      description: '在 iPhone 和安卓上聊天、回答提问、批准工具、看看板。怎么扫码直连或经 SSH 连到自己的电脑，从外面连用 frp，通知怎么加密。' },
    en: { sections: ['Bots on your phone'], nav: 'Phone app', h1: 'Bots on your phone', title: 'DSH Bots app: your AI team on iPhone and Android',
      description: 'Chat, answer questions, approve tools and see the board from your phone. Connect by QR code or SSH, reach home through frp, encrypted notifications.' },
  },
  {
    slug: 'chat-apps', group: 'anywhere',
    zh: { sections: ['在飞书、Telegram、Slack 或 Discord 里给团队发消息'], nav: '飞书、Telegram、Slack、Discord', h1: '在飞书、Telegram、Slack 或 Discord 里派活', title: '在飞书、Telegram、Slack、Discord 里给 AI 团队派活',
      description: '四个聊天应用的接入步骤：飞书要开哪些权限、Slack 的应用清单、Telegram 和 Discord 的令牌。电脑不需要公网地址，只有配对过的人能说话。' },
    en: { sections: ['Message your team from Feishu, Telegram, Slack or Discord'], nav: 'Feishu, Telegram, Slack, Discord', h1: 'Message your team from Feishu, Telegram, Slack or Discord', title: 'Message your AI team from Slack, Telegram or Discord',
      description: 'Set up Feishu / Lark, Telegram, Slack or Discord: scopes, the Slack manifest and bot tokens. No public address needed, and only people you pair.' },
  },
  {
    slug: 'github-issues', group: 'anywhere',
    zh: { sections: ['从 GitHub issue 派活'], nav: 'GitHub issue', h1: '从 GitHub issue 派活', title: '给 GitHub issue 打个标签，AI 团队就接手',
      description: '给 issue 打上标签，它就变成看板上的一张卡，团队的回复写成 issue 评论。令牌权限、谁能让团队开工、GitHub Enterprise 的写法。' },
    en: { sections: ['Hand work out from GitHub issues'], nav: 'GitHub issues', h1: 'Hand work out from GitHub issues', title: 'Label a GitHub issue and your AI team picks it up',
      description: 'A labelled issue becomes a card on the board and the team answers in its comments. Token scopes, who can start work, and GitHub Enterprise.' },
  },
  {
    slug: 'hooks', group: 'anywhere',
    zh: { sections: ['从脚本和其他工具派活'], nav: '脚本和其他工具', h1: '从脚本和其他工具派活', title: '让脚本和工具给 AI 团队派活：Hook',
      description: '构建脚本、cron 任务或监控程序往本机地址发一段 JSON，看板上就多一张卡片，还能查进展、补充内容。怎么新建、令牌怎么保管、有哪些限制。' },
    en: { sections: ['Hand work out from scripts and other tools'], nav: 'Scripts and other tools', h1: 'Hand work out from scripts and other tools', title: 'Hooks: let scripts and tools give your AI team work',
      description: 'A build script, cron job or monitor sends JSON to a local address and a card appears on the board. How to make a hook, keep its token and follow a card.' },
  },
  {
    slug: 'how-it-works', group: 'about',
    zh: { sections: ['原理'], nav: '原理', h1: '原理', title: 'Bots 的原理：会话、任务、记忆和 bot 工具',
      description: '每个 bot 一个主会话、每个任务另有会话；人设怎么进系统提示词，bot 用哪些工具互相派活，聊天应用怎么连接。给想了解内部的人看。' },
    en: { sections: ['How it works'], nav: 'How it works', h1: 'How it works', title: 'How Bots works: sessions, tasks, memory, bot tools',
      description: "One main session per bot and one per task, how personas enter the system prompt, the tools bots use to delegate, and how chat apps connect." },
  },
  {
    slug: 'privacy', group: 'about',
    zh: { sections: ['存储与外发'], nav: '存储与外发', h1: '存储与外发', title: '数据存在哪里、什么会发出去',
      description: 'Bots 在你电脑上保存哪些文件，每一处联网发了什么、发给谁：模型、应用、聊天软件、npm、GitHub 和加密的手机通知。' },
    en: { sections: ['What it stores and sends'], nav: 'What it stores and sends', h1: 'What it stores and sends', title: 'Where your data lives and what leaves your computer',
      description: 'The files Bots keeps on your computer and every place it goes online: your models, your apps, chat apps, npm, GitHub and encrypted notifications.' },
  },
  {
    slug: 'limits', group: 'about',
    zh: { sections: ['限制'], nav: '限制', h1: '限制', title: 'Bots 目前的限制',
      description: '目前做不到或要留意的事：没有 bot 群聊、费用是估算、讨论串的边界、由 Claude Code 或 Antigravity CLI 来跑时的差别。' },
    en: { sections: ['Limits'], nav: 'Limits', h1: 'Limits', title: 'What Bots cannot do yet',
      description: 'Known limits: no group chats between bots, estimated costs, where a thread stops seeing, and what changes when Claude Code or Antigravity runs a bot.' },
  },
];

export const GROUPS = {
  start: { zh: '入门', en: 'Start' },
  daily: { zh: '日常使用', en: 'Every day' },
  setup: { zh: '配置', en: 'Set up' },
  anywhere: { zh: '在别处用', en: 'Elsewhere' },
  about: { zh: '了解更多', en: 'Under the hood' },
};

/** What each screenshot in docs/ shows, for people and search engines that cannot see it. */
export const ALT = {
  chat: { zh: 'Bots 面板：左侧是调度员和两支团队的 bot，右侧是和 Atlas 的聊天，四件工作已分派给四个 bot 同时进行', en: 'The Bots panel: the dispatcher and two teams of bots on the left, a chat with Atlas on the right with four tasks handed to four bots' },
  board: { zh: '看板：待办、进行中、等你处理、已完成四栏，卡片带项目编号和负责的 bot', en: 'The board: to do, in progress, waiting for you and done, with project numbers and the bots at work on each card' },
  teams: { zh: '团队模板页：一人公司、研发小队、内容工作室、研究台，各有「雇用这个团队」按钮', en: 'Team templates: one-person company, software squad, content studio and research desk, each with a hire button' },
  memory: { zh: '一个 bot 的记忆页：它记得的事、最近做过的事和当前话题', en: "A bot's memory: what it remembers, what it did lately and the current topic" },
  'team-memory': { zh: '团队记忆页：全局共享、小队和项目的笔记', en: 'Team memory: notes shared by everyone, by a squad and by a project' },
  usage: { zh: '用量页：总 tokens、估算费用，以及按 bot、模型和用途的明细', en: 'Usage: total tokens and estimated cost, broken down by bot, model and purpose' },
  apps: { zh: '应用页：团队已添加的 GitHub、Telegram、Playwright 等应用和它们连着哪些 bot', en: 'Apps the team added, such as GitHub, Telegram and Playwright, and the bots each one is connected to' },
  connections: { zh: '一个 bot 的连接页：它能用的应用', en: "A bot's connections: the apps it can use" },
  mobile: { zh: 'DSH Bots 手机 App 的四个界面：bot 列表、聊天、待处理和看板', en: 'Four screens of the DSH Bots phone app: the bot list, a chat, what waits for you and the board' },
  'model-sources': { zh: '模型来源设置：自定义端点、Codex 登录和本机 Agent 程序', en: "Model sources: custom endpoints, the Codex sign-in and local agent programs" },
};
