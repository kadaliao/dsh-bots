# 应用共用，每个 Bot 管自己的连接

> 状态：计划，等确认。目标版本 0.22.0。

## 要做什么

现在每个 Bot 各存一份应用（`bot.apps`），Key 也跟着 Bot 存。五个 Bot 都要用 GitHub，就要填五次 Token；换 Token 也要改五处。

改成两层：

- **应用**：整个 Bots 共用一份。应用库在这里，添加应用、填 Key 只做一次。同一个应用可以添加多份（两个 GitHub 账号、两个 Git 仓库）。
- **连接**：每个 Bot 一页，列出这个 Bot 能用哪些已添加的应用。连上就能用，断开就不能用。

这和 Grok Bot 一半一样：Grok 的应用整个账号共用（"Apps are account-wide. A connected app is available to every Bot you run."），但不能按 Bot 挑。我们多了"每个 Bot 挑"这一层：一是让每个岗位只带它需要的工具，二是每个应用都是一个 MCP 服务，全带上会话启动慢、提示词也长。

## 用词

"连接"只指 **Bot 和应用之间的那根线**，不指应用自己的状态（Key 填没填、聊天入口在不在线）。

| 场合 | 中文 | English |
|---|---|---|
| 侧栏的全局页 | 应用 | Apps |
| 应用库（可添加的全部应用） | 应用库 | App library |
| 应用页里已经加好的 | 已添加 | Added |
| 添加按钮 | 添加 | Add |
| 应用状态 | 可以用 / 缺 Key | Ready / Needs a key |
| 应用被谁用 | 连在 3 个 Bot 上 / 还没连到 Bot | Used by 3 bots / Not used by any bot |
| Bot 的分页（原来叫「应用」） | 连接 | Connections |
| Bot 页上的动作 | 连接应用 / 断开 | Connect an app / Disconnect |
| 聊天入口在不在线（原来叫"已连接：@x"） | 在线：@x / 正在上线… / 离线 | Online: @x / Going online… / Offline |

最后一行是为了让"连接"这个词不重名：Telegram、Slack 这些通道在线，现在面板上写的是"已连接：@你的bot"，改成"在线"。飞书文档里的"长连接"是飞书自己的叫法，照旧。

## 数据

新文件 `apps.json`，和 `bots.json` 放在一起：

```jsonc
{
  "version": 1,
  "apps": [
    {
      "id": "app-…",            // 迁移来的沿用原来的 id
      "template": "github",     // 应用库里的 id；自定义的是 mcp-stdio / mcp-http
      "name": "GitHub",         // 显示名，同一应用多份时用来区分（"GitHub · 公司"）
      "serverName": "github",   // MCP 服务名，全局唯一；工具名是 mcp__<serverName>__<tool>
      "values": { … },          // 用户填的字段，Key 在这里
      "config": { … }           // 自定义应用的命令或地址
    }
  ]
}
```

Bot 上去掉 `apps`，换成 `connections: [{ app: "app-…" }]`。只有连和不连，没有"连着但关掉"：Key 在应用那一层，断开不会丢任何东西，再连一次就回来了。

规则：

- 一个 Bot 最多连 20 个应用（和现在一样）。`serverName` 全局唯一，所以一个 Bot 可以同时连两个 GitHub（`github`、`github-2`）。
- 字段默认值里的 `{bot}` 照旧在连接时换成这个 Bot 的 handle，所以"长期记忆"应用加一份、连给几个 Bot，每个 Bot 还是各写各的记忆文件。用户自己填了固定路径的，连着的 Bot 就共用这个文件。
- 聊天入口（Telegram、Discord、飞书、Slack、GitHub Issues）也是应用，一个 Token 一份。区别是**一份只能连一个 Bot**：服务端拒绝第二个连接，面板提示"已经连在 @x 上"。现在的"同一个 Token 只能在一处运行"检查保留。
- 页面拿到的所有密钥字段都打码。**现在只有聊天入口的 Token 打码，其他应用的 Key（比如 GitHub Token）是明文发到页面上的**（`maskBot` 只处理聊天应用），这次一起修掉。

## 运行

- 会话启动时（`install`）按 Bot 的连接找到应用，用应用的字段生成 MCP 配置。`mcpConfigOf(app, bot)` 改成吃"应用 + Bot"。
- 判断要不要重装的签名（`signatureOf`）改成包含连上的应用的内容。在应用页改一次 Key，连着它的所有 Bot 都会重装，不用一个个改。
- 聊天通道现在按"Bot id + 应用 id"记状态（配对的人、讨论串、去重）。迁移沿用原来的应用 id，这些记录不用动。
- 删 Bot 只删它的连接，应用和 Key 留在应用页。连在它身上的聊天入口变成"还没连到 Bot"，要连给别的 Bot 时重新配对。
- `bot_list` 里每个 Bot 的 `apps:` 一行、人设里的「Your apps」照旧，内容从连接算出来。
- 删一个应用时提示"会从 3 个 Bot 上断开"，确认后一起断开。

## 面板

**侧栏加「应用」**，和「用量」「记忆」排在一起。

- 上面是已添加的应用：图标、名字、状态（可以用 / 缺 Key）、连在哪些 Bot 上（头像串）。点开是编辑表单：字段（Key 打码）、"连到哪些 Bot"的勾选、删除。
- 下面是应用库：现在 Bot「应用」分页里的分类、搜索、卡片，原样搬过来。加号添加。
- "从其他 Agent 导入"、"自定义 MCP"、Open Computer Use 的安装按钮、图片插件的安装按钮都搬到这里。
- 从这里新加的应用，默认一个 Bot 都不连，表单里自己勾。

**Bot 的「应用」分页改名「连接」**。

- 列出连着的应用，每行一个"断开"。缺 Key 的标出来，点"去填写"跳到应用页那一份。
- "连接应用"打开一个选择器：已添加的应用，勾上就连；底部"添加新的应用"打开应用库，填完自动连到这个 Bot。
- 聊天入口的配对码、配对的人、在线状态、"在 Slack 中打开"这些和某个 Bot 绑在一起的东西，留在这一页。填 Token 在应用页（从连接页添加时就在同一个表单里填完）。

**其他地方**

- 雇用团队后弹出的"还需要填写 Key 的应用"：一个应用只列一次（不再按 Bot 列），"去填写"从跳 Bot 分页改成跳应用页。
- 团队模板页的应用标签：已经添加过的标"已添加"，没有的标"雇用后在应用页填 Key"。

## 雇用团队

模板里写的应用（比如有的岗位带 `github`、`context7`）：

- 应用页已经有这个应用：连上第一份。
- 没有：添加一份空的（缺 Key），再连上。用户之后在应用页填一次，团队里用它的 Bot 都能用。
- 再雇一次同一个团队：已经连着的不重复连。

## 迁移（第一次启动 0.22 时自动做）

1. 先把 `bots.json` 备份成 `bots.json.bak-0.21`。
2. 把每个 Bot 的 `bot.apps` 收进 `apps.json`：
   - 同一个应用、填的字段和自定义配置都一样的，合成一份（比如三个 Bot 填了同一个 GitHub Token）。
   - 字段不一样的分成多份，名字后面加 Bot 名区分（"GitHub · Forge"），之后用户可以自己改名或合并。
   - 每份沿用第一次出现时的 id 和 `serverName`；`serverName` 撞了的加 `-2`。撞名的那个 Bot 的工具名会变（`mcp__github-2__…`），只在字段不一样的情况下发生。
3. 原来开着的应用变成连接；原来关掉的（`enabled: false`）只收进应用页，不连。
4. 聊天入口一份一份收，各自连回原来的 Bot，配对不用重做。
5. `bot.apps` 在 `bots.json` 里原样留一个版本，退回 0.21 时应用还在（退回后在 0.22 里做的改动看不到）。0.23 删掉。
6. 迁移写在单独的 `lib/apps-migration.mjs`，纯函数，跑两次结果一样。老的团队迁移（0.16 里领队当了调度员时，把不适合调度员的应用关掉）改成"断开"，顺序用测试钉住。

## 要改的文件

| 文件 | 改什么 |
|---|---|
| `lib/app-store.mjs`（新） | `apps.json` 读写、校验、`serverName` 唯一、打码和回填（从 `lib/channels.mjs` 的 `maskBot` / `unmaskApps` 挪过来，覆盖所有密钥字段） |
| `lib/apps-migration.mjs`（新） | 上面的迁移 |
| `lib/store.mjs` | `normalizeBot`：`connections`，留着旧 `apps` 不再写 |
| `lib/apps.mjs` | `mcpConfigFor` 吃应用 + Bot；应用库本身不变 |
| `lib/channels.mjs` | 从连接找聊天入口；一份只连一个 Bot |
| `lib/teams.mjs`、`lib/team-migration.mjs` | 模板应用的状态；老迁移改成不连 |
| `index.js` | `install`、`signatureOf`、`channelSecrets`、`channelNames`、`bot_list`、`state` 里的问题列表、雇用、删 Bot、`ocu/install`；新接口 `apps`（列表、保存、删除、连接、断开），`apps/import` 改成加到应用页；`save` 不再收 `apps` |
| `client.js` | 侧栏「应用」页；`AppsTab` 改成连接分页；"去填写"跳转；中英文案 |
| `locale/*.json`、`package.json` | 描述里的"应用"改成"连接的应用" |
| `README.md`、`README.en.md` | 「充分利用 Harness 已有的能力」里的应用一节、聊天入口各节（"Bot → 应用 → Telegram"改成先在应用页加、再连给调度员）、「存储与外发」加 `apps.json` |
| `CHANGELOG.md`、`CHANGELOG.en.md` | 0.22.0 |
| `docs/*.png` | 重拍 `apps.png`（变成应用页），加一张连接分页；`profile.png` 里拍到应用分页的话也重拍 |

## 测试和验收

单元和宿主测试（`npm test` 全过）：

- 迁移：相同 Key 合并、不同 Key 分开、`serverName` 撞名、关掉的不连、聊天入口 id 不变、自定义应用、跑两次一样、备份写出来了。
- 运行：会话装的是连上的应用；在应用页改 Key，连着的 Bot 都重装；删应用会断开；聊天入口不能连两个 Bot；删 Bot 后应用还在。
- 打码：`state` 和所有接口的返回里搜不到任何一个密钥值。
- 面板：添加、编辑、删除应用；连接、断开；从连接页添加后自动连上；"去填写"跳对地方。

真机：用本机一份真实 `bots.json` 的副本放进临时 `DSH_HOME`，起 `dsh web`，看迁移结果、两个页面，开一个 Bot 的会话确认 MCP 工具都在，Telegram 或飞书照常收发。

## 这版不做

- 每个应用里按工具开关（Grok 有）。
- Bot 自己连接、断开应用（给 `bot_update` 加参数）。现在 Bot 也不能自己加应用，保持一致。
- 聊天入口换 Bot 时把配对带过去。换的情况少，面板提示重新配对。
- OAuth 登录。现在的应用都是填 Key，不变。

## 做的时候和计划不一样的地方

- 连接页的「配置 / 去填写」直接打开同一个应用设置框，不跳到「应用」页；框里写着有几个 Bot 共用、改了对它们都生效。
- 在连接页「添加新的应用」时，不用填任何东西的应用（比如网页抓取）点一下就加好并连上这个 Bot；要填的才打开设置框。
- 面板给新应用预填的服务名也用 `github-2` 这种写法，和宿主、迁移一致（以前是 `files2`）。
- 聊天入口缺 Key 时的标记沿用原来的「需要配置」，没改成「缺 Key」：缺的也可能是路径。
- 英文界面「Reconnect」改成「Go online again」，和中文「重新上线」一样避开「连接」。

真机（2026-12-03，临时 `DSH_HOME`，Harness CLI `dsh web`）：

- 本机真实 `bots.json`（只有 Atlas）：迁移后 Open Computer Use 连着 Atlas，原来关着的 Playwright 只加进「应用」。
- 编造的三 Bot 名单：相同 Key 的 GitHub 合成一个连到两个 Bot，另一个 Key 单独成「GitHub · Scout」；两个 Bot 都有的长期记忆合成一个，
  每个 Bot 的记忆文件还是分开的；Scout 身上和 Atlas 同一个 Token 的 Telegram 没再连；关着的只加不连；`bots.json.bak-0.21` 写出来了；
  重启后不再迁移。
- 真会话：Forge 回答它有 `github, memory`（Tavily 缺 Key 没装），Scout 回答 `github, github2`。
- 用打码的值保存，存的 Key 指纹不变；把 Atlas 的 Telegram 连给 Scout 被拒（`taken`）。
