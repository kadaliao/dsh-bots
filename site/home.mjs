// The words of the home page, in both languages. Facts come from README.md / README.en.md and docs/guide*.md.
import { SITE } from './pages.mjs';

const C = { compass: '#7c5cff', forge: '#0f766e', echo: '#db2777', harbor: '#2563eb', ledger: '#ca8a04', builder: '#2563eb', tester: '#ea580c', review: '#475569', quill: '#16a34a', scout: '#7c3aed', pixel: '#ea580c', memo: '#ca8a04', analyst: '#0891b2', market: '#7c3aed', skeptic: '#475569' };
const b = (id, name, role, task, extra = {}) => ({ id, name, role, task, color: C[id], ...extra });

export const HOME = {
  zh: {
    title: 'Bots：DeepSeek Harness 插件，在自己电脑上雇一支 AI 团队',
    description: 'Bots 是 DeepSeek Harness 的开源插件：一键雇用一支 AI 团队，每个 bot 有自己的人设、模型、技能和记忆。你只跟调度员说一声，它拆解、分派、跟进，再向你汇报。',
    og: '在自己电脑上，雇一支 AI 团队',
    h1: ['在自己电脑上，', '雇一支 AI 团队'],
    lede: `Bots 是 <a href="${SITE.harness}">DeepSeek Harness</a> 的插件。事情告诉调度员就行：它拆开、分给对口的 bot、盯着做完，再向你汇报一次。`,
    install: '安装 Bots', watch: '看视频教程',
    note: (v) => `免费，MIT 开源。当前版本 <a href="{changelog}">${v}</a>`,
    tabs: '选一支团队', asked: '你对调度员 Atlas 说', reported: 'Atlas 向你汇报', doing: '在做', done: '做完了', idle: '没它的事，歇着', lead: '负责人',
    example: '对话是示例。四套模板都能一键雇用，也可以自己建 bot、自己组队。', exampleLink: '看看每支团队怎么分工',
    teams: [
      { id: 'opc', name: '一人公司', ask: '下周要发布新版本，帮我安排一下。', report: 'bug 已清零，公告草稿明天给你审。要你决定：新版本定价要不要上调？', bots: [
        b('compass', 'Compass', '运营', '排好发布计划，分给队友', { lead: true }), b('forge', 'Forge', '工程师', '修完 3 个 P1 bug 并自审，周三前合并'), b('echo', 'Echo', '增长', '起草发布公告和三条社媒短帖'), b('harbor', 'Harbor', '客户', null), b('ledger', 'Ledger', '财务', '发布后一周，每天看新订阅和退款', { done: '排进日程了' })] },
      { id: 'dev', name: '研发小队', ask: '有人登录后白屏，查清楚，修好它。', report: '修好了：刷新 token 和首页的第一个请求抢跑。测试通过，审查没有遗留问题，等你合并。', bots: [
        b('builder', 'Builder', '开发', '拆成两个小改动，先跟你确认计划', { lead: true }), b('tester', 'Tester', '测试', '先稳定复现白屏，改完再测一遍'), b('review', 'Review', '审查', '看 diff，只报真问题')] },
      { id: 'content', name: '内容工作室', ask: '这周写一篇讲本地优先软件的文章。', report: '初稿和 3 张配图好了。标题有两个备选，你来定。', bots: [
        b('quill', 'Quill', '主编', '定提纲，写初稿', { lead: true }), b('scout', 'Scout', '研究员', '找三个真实案例，附上来源链接'), b('pixel', 'Pixel', '设计', '按提纲画一张题图、两张示意图')] },
      { id: 'research', name: '研究台', ask: '要不要做平板版？给我一个有依据的结论。', report: '结论：先不做。成本、用户占比，还有 Skeptic 的两处质疑，都写在备忘录里。', bots: [
        b('memo', 'Memo', '主笔', '汇总各方材料，写成备忘录', { lead: true }), b('analyst', 'Analyst', '分析师', '估算开发和维护成本'), b('market', 'Market', '市场', '查平板用户占比和同类产品'), b('skeptic', 'Skeptic', '怀疑者', '挑出草稿里站不住的结论')] },
    ],
    features: [
      { id: 'tasks', h: '几件事同时做，对话框还是空着的', p: '分派出去的每件工作是一个任务，在自己的会话里进行，默认同时做 4 个。出了问题，先由派活的 bot 补充信息、重试或换人做，它处理不了才来找你。看门狗每 5 分钟检查一遍，没动静的催一次，卡住的标出来。bot 跑偏了，点「停止」就叫停。', link: ['tasks', '任务怎么运转'], img: 'chat', crop: [840, 870, 1840, 730] },
      { id: 'board', h: '你要的每件事，都是看板上的一张卡', p: '卡片按项目编号，比如 OPC-12，还能排先后：这张等那张做完再开始。从待办拖到进行中，团队就开工。要你回答或批准的，单独放在「等你处理」。', link: ['board', '看板的用法'], img: 'board', crop: [670, 400, 2190, 740] },
      { id: 'memory', h: '记得住你说过的，记错了你能改', p: '每做完一件事，bot 自动记一笔，每晚整理一次。笔记分四层：bot 自己的、所有人共享的、小队的、项目的。每一条都在面板里，随时能看、能改、能删，整理改错了也能撤销。', link: ['memory', '记忆怎么分层'], img: 'memory', crop: [670, 270, 1690, 770] },
      { id: 'models', h: '每个 bot 用自己的模型，花了多少看得清', p: '可以用 Harness 里已有的模型，任意 OpenAI、Anthropic、Gemini 兼容端点，Codex CLI 的登录，也能让本机的 Claude Code 自己来跑；设了备用模型，额度用完时任务换它接着做。用量按 bot、模型、任务和日期统计，费用按公开价格表估算。', link: ['models', '怎么给 bot 换模型'], img: 'usage', crop: [670, 180, 2190, 1015] },
    ],
    tools: { h: '连上你在用的工具，在聊天软件里派活', p: '应用库里有三十来个应用，也能添加任意 MCP 服务，Key 填一次全队共用。把飞书、Telegram、Slack 或 Discord 连给调度员，发条消息就能派活，结果和文件回到同一个聊天。给 GitHub issue 打个标签，团队也会接手。', links: [['skills-and-apps', '应用、技能和定时任务'], ['chat-apps', '接入聊天软件'], ['github-issues', '从 GitHub issue 派活']] },
    phone: { h: '出门在外，用手机带队', p: 'DSH Bots App 直接连你自己的电脑，不用注册账号。聊天、叫停、搜聊天记录、回答提问、批准工具、看看板，面板上常做的事手机上都能做。没连电脑也可以先点「先看看演示」。', ios: 'iPhone 版（App Store）', apk: '安卓版（APK）', note: 'iPhone 版没有在中国大陆和法国的 App Store 上架，下载要用其他地区的 Apple 账户。', link: ['mobile-app', '怎么连到自己的电脑'] },
    data: { h: '数据在你自己的电脑上', stay: { h: '留在电脑上', li: ['bot 的资料、任务、看板、记忆和用量，都是 <code>~/.dsh/cache/bots/</code> 下的文件', '你填的应用 Key 和聊天 Bot 的令牌，只有你自己的账户能读', '你引用的文件和 bot 交付的文件只记路径，不另存一份'] }, go: { h: '会发出去', li: ['对话和要整理的记忆，发给你给 bot 选的模型', 'bot 用到的应用和聊天软件，由你自己连接', '检查更新时问 npm，每周从 GitHub 下载一次价格表', '从公共 CDN 下载小文件，用来估算使用人数，不带标识，可以关', '手机通知在电脑上加密后才发出，中转服务器看不到内容'] }, link: ['privacy', '每一处联网的完整清单'] },
    start: { h: '安装', steps: [
      { h: '装好 DeepSeek Harness', p: `从 <a href="${SITE.harness}">DeepSeek Harness 官网</a>安装；有 Node.js 的话，也可以直接运行下面这条命令。然后在设置里配好一个模型。`, code: 'npx @deepseek-ai/dsh web' },
      { h: '加入插件索引', p: '在 Plugins → Experimental plugins 里打开 Custom plugin markets，再到 Discover → Sources 里加入这个地址：', code: SITE.market },
      { h: '安装 Bots，雇用团队', p: '在 Discover 里安装 Bots，刷新一次页面。打开左侧栏的 Bots 面板，挑一套模板，点「雇用这个团队」。' }],
      alt: '不想开 Discover？把包名贴进插件管理器也行：', altCode: '@kadaliao/dsh-bots', links: [['install', '完整的安装说明'], ['videos', '跟着视频做']] },
    copy: '复制', copied: '已复制',
    faqH: '常见问题',
    faq: [
      ['Bots 和 DeepSeek Harness 是什么关系？', `DeepSeek Harness 是 DeepSeek 开源的智能体框架，功能都靠插件扩展。Bots 是其中一个第三方插件，由独立开发者维护，不是 DeepSeek 的官方产品。`],
      ['要花钱吗？', 'Bots 插件和手机 App 都免费，代码以 MIT 许可开源。bot 调用模型的费用，由你直接付给自己选的模型供应商；面板的用量页会按 bot 和任务估算花了多少。'],
      ['和 Grok Bot 有什么不同？', 'Bots 借鉴了 Grok bot 的做法：每个 bot 有名字、头像和人设，彼此能发消息。不同的是，Bots 跑在你自己的电脑上，模型由你选，代码开源。它和 xAI 没有关系。'],
      ['电脑要一直开着吗？', '要让 bot 干活，电脑上的 Harness 得开着。错过的定时任务，下次启动时会补跑最近的一次；关着的时候打了标签的 GitHub issue，启动后也会接手。'],
      ['会不会自己乱跑，烧掉很多 tokens？', '有几道限制：默认最多同时做 4 个任务，同一对 bot 10 分钟内最多互发 16 条消息，卡住的任务会标出来。工具要不要审批，跟随 Harness 的设置。花了多少，用量页里能看到每个 bot、每个任务的数字。'],
      ['Windows 和 Linux 能用吗？', '能运行 DeepSeek Harness 的电脑就能装 Bots。只有操作 Mac 应用的功能限 macOS；本机交互作品需要的组件目前支持 macOS 和 Linux。'],
      ['我的数据会传到哪里？', 'Bots 没有自己的账号系统，也不收集你的数据。对话发给你配置的模型，应用数据发给你连接的服务，手机通知加密后经中转送达。使用人数按公共 CDN 上一个小文件的下载次数估算，不带任何标识，可以关掉。每一处联网都写在手册的「存储与外发」里。'],
    ],
    more: '手册', changelog: '更新日志',
  },
  en: {
    title: 'Bots for DeepSeek Harness: an AI team on your own computer',
    description: 'An open-source DeepSeek Harness plugin. Hire a team of AI bots, each with its own persona, model, skills and memory, and tell one dispatcher what you want.',
    og: 'Hire a team of AI bots on your own computer',
    h1: ['Hire a team of AI bots', 'on your own computer'],
    lede: `Bots is a plugin for <a href="${SITE.harness}">DeepSeek Harness</a>. Tell the dispatcher what you want; it splits the work, hands it to the right bots, sees it through and reports back once.`,
    install: 'Install Bots', watch: 'Watch the tutorials (in Chinese)',
    note: (v) => `Free and open source under MIT. Current version <a href="{changelog}">${v}</a>`,
    tabs: 'Pick a team', asked: 'You tell Atlas, the dispatcher', reported: 'Atlas reports back', doing: 'Working', done: 'Done', idle: 'Not needed, resting', lead: 'lead',
    example: 'The conversations are examples. All four templates hire in one click, and you can build bots and teams of your own.', exampleLink: 'See how each team splits the work',
    teams: [
      { id: 'opc', name: 'One-person company', ask: 'We release the new version next week. Organise it.', report: 'Bugs cleared, launch draft for your review tomorrow. Your call: do we raise the price?', bots: [
        b('compass', 'Compass', 'operations', 'Plan the release and split it up', { lead: true }), b('forge', 'Forge', 'engineer', 'Fix the three P1 bugs, merge by Wednesday'), b('echo', 'Echo', 'growth', 'Draft the launch post and three social posts'), b('harbor', 'Harbor', 'customers', null), b('ledger', 'Ledger', 'finance', 'Check new subscriptions and refunds daily for a week', { done: 'On the schedule' })] },
      { id: 'dev', name: 'Software squad', ask: 'Someone gets a blank screen after signing in. Find out why and fix it.', report: 'Fixed: the token refresh raced the first home request. Tests pass, review is clean, ready for you to merge.', bots: [
        b('builder', 'Builder', 'developer', 'Plan two small changes and check them with you', { lead: true }), b('tester', 'Tester', 'testing', 'Reproduce the blank screen, then retest the fix'), b('review', 'Review', 'code review', 'Read the diff, report only real problems')] },
      { id: 'content', name: 'Content studio', ask: 'Write a piece on local-first software this week.', report: 'The draft and three pictures are ready. Two titles to choose from; you pick.', bots: [
        b('quill', 'Quill', 'editor', 'Set the outline, write the draft', { lead: true }), b('scout', 'Scout', 'research', 'Find three real cases, with links'), b('pixel', 'Pixel', 'design', 'Draw a cover and two diagrams from the outline')] },
      { id: 'research', name: 'Research desk', ask: 'Should we build a tablet version? I want an answer with evidence.', report: "Not yet. Cost, share of users and Skeptic's two objections are in the memo.", bots: [
        b('memo', 'Memo', 'writer', 'Pull the findings into one memo', { lead: true }), b('analyst', 'Analyst', 'analysis', 'Estimate the cost to build and maintain'), b('market', 'Market', 'market', 'Look up tablet share and similar products'), b('skeptic', 'Skeptic', 'objections', 'Find the claims in the draft that do not hold')] },
    ],
    features: [
      { id: 'tasks', h: 'Several things at once, and the chat stays free', p: 'Each piece of work handed out is a task in a conversation of its own, four at a time by default. When one hits trouble, the bot that handed it out adds information, retries or finds someone else, and comes to you only when that does not help. A watchdog checks every 5 minutes, nudges quiet tasks and flags stalled ones. When a bot is on the wrong track, press Stop.', link: ['tasks', 'How tasks run'], img: 'chat', crop: [840, 870, 1840, 670] },
      { id: 'board', h: 'Everything you ask for is a card on the board', p: 'Cards are numbered within a project, like OPC-12, and one card can wait for another. Drag a card from To do to In progress and the team starts. Questions and approvals sit in a column of their own, Waiting for you.', link: ['board', 'How the board works'], img: 'board', crop: [670, 436, 2190, 820] },
      { id: 'memory', h: 'It remembers what you said, and you can correct it', p: "A bot writes a note after each piece of work and tidies its notes every night. There are four layers: the bot's own, everyone's, the squad's and the project's. Every note is in the panel for you to read, edit or delete, and a tidy that got it wrong can be undone.", link: ['memory', 'The four layers of memory'], img: 'memory', crop: [670, 270, 1690, 840] },
      { id: 'models', h: 'A model for each bot, and a bill you can read', p: "Use the models Harness already has, any OpenAI-, Anthropic- or Gemini-compatible endpoint or the Codex CLI's sign-in, or let Claude Code on your computer run a bot itself. With a fallback model set, a task carries on when the first one runs out of quota. Usage is counted by bot, model, task and day, with costs estimated from public prices.", link: ['models', 'Choose a model for a bot'], img: 'usage', crop: [670, 215, 2190, 1015] },
    ],
    tools: { h: 'Works with your tools, takes work from your chat app', p: 'The library has about thirty apps and takes any MCP server, with each key entered once for the whole team. Connect Slack, Telegram, Discord or Feishu to the dispatcher and a message is enough to hand out work; the result and its files come back to the same chat. Label a GitHub issue and the team picks that up too.', links: [['skills-and-apps', 'Apps, skills and schedules'], ['chat-apps', 'Connect a chat app'], ['github-issues', 'Work from GitHub issues']] },
    phone: { h: 'Lead the team from your phone', p: 'The DSH Bots app connects straight to your own computer, with no account to sign up for. Chat, stop a bot, search the chats, answer questions, approve tools and see the board: the phone does what you do most in the panel. No computer at hand? Tap Try the demo.', ios: 'iPhone (App Store)', apk: 'Android (APK)', note: 'The iPhone app is not on the App Store in mainland China or France.', link: ['mobile-app', 'Connect the app to your computer'] },
    data: { h: 'Your data is on your own computer', stay: { h: 'Stays there', li: ["The bots' profiles, tasks, board, memory and usage, as files under <code>~/.dsh/cache/bots/</code>", 'The app keys and chat bot tokens you enter, readable only by your own account', 'Files you reference and files bots deliver: only the path is recorded, no second copy'] }, go: { h: 'Goes out', li: ['Conversations, and the memory being tidied, to the model you chose for the bot', 'Whatever a bot does in the apps and chat apps you connected', 'An update check with npm, and a price list from GitHub once a week', 'Tiny files from a public CDN, to estimate the number of users: no ID, and you can switch it off', 'Phone notifications, encrypted on your computer before they leave; the relay cannot read them'] }, link: ['privacy', 'The full list of connections'] },
    start: { h: 'Install', steps: [
      { h: 'Get DeepSeek Harness', p: `Install it from the <a href="${SITE.harness}">DeepSeek Harness site</a>, or, with Node.js, run the command below. Then set up a model in its settings.`, code: 'npx @deepseek-ai/dsh web' },
      { h: 'Add the plugin index', p: 'Turn on Custom plugin markets under Plugins → Experimental plugins, then add this address under Discover → Sources:', code: SITE.market },
      { h: 'Install Bots and hire a team', p: 'Install Bots in Discover and refresh the page once. Open the Bots panel in the sidebar, pick a template and click Hire this team.' }],
      alt: 'Rather not use Discover? Paste the package name into the plugin manager:', altCode: '@kadaliao/dsh-bots', links: [['install', 'Full install notes']] },
    copy: 'Copy', copied: 'Copied',
    faqH: 'Questions',
    faq: [
      ['How does Bots relate to DeepSeek Harness?', "DeepSeek Harness is DeepSeek's open-source agent harness, extended through plugins. Bots is a third-party plugin maintained by an independent developer; it is not an official DeepSeek product."],
      ['Does it cost anything?', 'The plugin and the phone app are free, and the code is open source under the MIT licence. You pay the model provider you choose for what the bots use; the usage page estimates the cost by bot and by task.'],
      ['How is it different from Grok Bot?', 'Bots borrows the idea of Grok-style bots: each has a name, a face and a persona, and they message each other. Here they run on your own computer, on models you choose, and the code is open. Bots is not affiliated with xAI.'],
      ['Does my computer have to stay on?', 'Harness has to be running for the bots to work. A scheduled task missed while it was off runs once at the next start, and GitHub issues labelled in the meantime are picked up then too.'],
      ['Can the bots run away and burn tokens?', 'There are limits: four tasks at once by default, at most 16 messages in 10 minutes between the same two bots, and stalled tasks are flagged. Tool approvals follow your Harness settings. The usage page shows the numbers for each bot and task.'],
      ['Does it work on Windows and Linux?', 'Bots installs wherever DeepSeek Harness runs. Only operating Mac apps needs macOS, and local interactive artifacts currently need macOS or Linux.'],
      ['Where does my data go?', 'Bots has no accounts and collects nothing about you. Conversations go to the model you set up, app data goes to the services you connect, and phone notifications pass through a relay encrypted. The number of users is estimated from downloads of a tiny file on a public CDN, with no ID, and you can switch that off. The guide lists every connection under What it stores and sends.'],
    ],
    more: 'Guide', changelog: 'Changelog',
  },
};

export const LOGOS = [['feishu', 'Feishu / Lark'], ['telegram', 'Telegram'], ['slack', 'Slack'], ['discord', 'Discord'], ['github', 'GitHub'], ['notion', 'Notion'], ['stripe', 'Stripe'], ['hubspot', 'HubSpot'], ['sentry', 'Sentry'], ['supabase', 'Supabase'], ['postgres', 'PostgreSQL'], ['sqlite', 'SQLite'], ['playwright', 'Playwright'], ['context7', 'Context7'], ['exa', 'Exa'], ['tavily', 'Tavily'], ['brave', 'Brave Search'], ['firecrawl', 'Firecrawl']];
