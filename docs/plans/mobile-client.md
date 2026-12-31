# Bots 手机客户端

> 状态（2026-12-07）：第 0–4 阶段做完，随 Bots 0.24.0 发布。App 1.0.0 已提交 App Store 审核（只上 iPhone；不上中国大陆和法国），安卓版在发布页放 APK，不上 Google Play。名字、包名、推送方案已定，见[已定的事](#已定的事)。
> - 第 0 阶段：App 经 SSH（手机生成的受限密钥、导入的私钥或密码）或 Tailscale 扫码配对连上电脑，显示 bot 列表和实时状态。
> - 第 1 阶段：聊天、讨论串、图片和文件、提问和审批、「待处理」，经事件流实时刷新。
> - 第 2 阶段：看板（按项目、时间、关键词筛选，归档）、卡片详情（开始、完成、放弃、重命名、合并、描述、换项目、等别的卡、附件）、项目、任务列表和任务详情。
> - 第 3 阶段：「更多」里的团队（新建、改名换色、定负责人、删除、雇用模板团队）、新建 bot（从预设开始）、bot 资料（头像：相册、AI 生成、字母和颜色；名字、用户名、简介、人设、模型和思考强度、团队、负责人、技能、能力、应用、定时任务、记忆、自动批准、设为调度者、删除）、应用（应用库、填 Key、连给哪些 bot、聊天应用的配对）、定时任务、记忆（共享笔记、项目记忆、每个 bot 的、每日摘要和立即整理）、用量、Bots 设置和模型来源。聊天页点顶部的 bot 打开它的资料。插件不用改：手机端口本来就转发面板的全部路由。
> - 推送：见[通知](#通知)。
> - 演示模式：首屏「先看看演示」加一台「演示电脑」，由手机自己回答（`mobile/lib/demo/`）：一个虚构团队正在做「豆记 2.0」的发布，聊天、待处理、看板、团队、定时任务、记忆、用量、应用和设置都有内容，可以发消息、回答提问，改动不保存。给没有电脑的人试用，也给苹果审核和商店截图用（`mobile/integration_test/demo_tour_test.dart` 截每个主要页面）。
> - 局域网直连与统一扫码配对（2026-12-23 新增，2026-12-24 合并入口）：插件新增局域网 HTTPS 直连（`lib/mobile-tls.mjs` 零依赖生成自签 ECDSA P-256 证书，持久化在 `mobile-cert.pem` / `mobile-key.pem`），并在面板「设置 → 手机」中将局域网直连与 Tailscale 直连合并为统一的「扫码直连」开关与配对区：自动发现本机 Tailscale 与局域网私网 IP，支持点选切换及手动覆盖自定义 IP/域名/端口（适用于纯局域网 Wi-Fi、路由器 Tailscale 子网路由、内网 DNS 或端口映射），局域网二维码携带证书 SHA-256 指纹（`fp=`），App 端采用空信任库强证书固定（`SecurityContext(withTrustedRoots: false)` + DER SHA-256 常量时间比对），与既有 SSH / Tailscale 直连完全隔离且向后兼容。
> 验证过：插件和 App 的测试；Node 真实局域网 HTTPS ↔ Dart `LanLink` 跨进程握手与证书固定测试；iOS 模拟器上经 SSH 连真 Harness，走真实界面（`mobile/integration_test/`：连接、看板全流程、管理：新建 bot、改简介、关一项能力、定时任务的新建暂停删除、新建团队并定负责人、共享笔记的增删、用量、设置、模型来源、应用库；雇用「研究台」模板团队）。
> 还没验证：Tailscale 直连和扫码（这台 Mac mini 上没有 Tailscale 地址）、真机；第 3 阶段里要联网或要模型的几步没在真 Harness 上走过：从 GitHub 导入技能（包括雇用要导入技能的模板团队）、AI 生成头像、聊天应用上线和配对、立即整理。

## 要做什么

一个 Flutter 写的 iOS / Android App，给所有 Bots 用户用：在手机上和 bot 聊天、回答提问、批准工具、看看板和任务、管理 bot 和团队、看用量。
它连的是用户自己电脑上跑着的 Harness，不经过我们的服务器；只有推送要经过我们的中转，而且中转看不到内容（见[通知](#通知)）。

面板能做的事手机上基本都能做。做不了的只有必须在电脑上完成的：在 Harness 里打开 bot 的原始会话、用电脑上的程序打开文件、一键安装插件。

## 手机怎么连上 Harness

现在连不上，原因有两个：

- 桌面版 Harness 只监听 `127.0.0.1`，端口每次启动随机分配。
- Harness 的登录是给浏览器设计的：一次性启动 token 换签名 cookie，cookie 绑定 host:port，不认 `Authorization` 头。插件拿不到启动 token，也不该去伪造 cookie。

所以 Bots 自己开一个给手机用的端口（下称**手机端口**），只提供 `/__dsh_bots/` 下的接口，用自己的 token 鉴权。手机有两种方式连到这个端口：

| 方式 | 手机怎么连 | 凭据 | 适合 |
|---|---|---|---|
| **SSH** | SSH 登录电脑，转发到 `127.0.0.1:<手机端口>` | SSH 密钥或密码；连上后读 `~/.dsh/cache/bots/mobile.json` 里的端口和 token | 能 SSH 到这台电脑的情况：Tailscale、局域网、公网跳板、frp 这类内网穿透（转发电脑的 SSH 端口），以及云服务器上用 `dsh web` 跑的 Harness |
| **扫码直连（局域网 HTTPS / Tailscale）** | 在面板打开统一的「扫码直连」后，经 HTTPS 直连电脑局域网 IP 或自定义地址/域名/端口，或直接连电脑 Tailscale IP（100.x）上的手机端口 | 在面板上扫码配对，每台手机一个 token；局域网二维码同时携带 TLS 证书 SHA-256 指纹 `fp=`，App 严格固定该证书指纹 | 同一个 Wi-Fi 局域网、路由器跑 Tailscale 子网路由（电脑本机不装 Tailscale）、有内网 DNS/端口映射，或手机和电脑都装了 Tailscale 且不想开远程登录 |

SSH 是主要方式：不用在面板上配对，Harness 重启了也不用重新设置。扫码直连给不想开远程登录的人用。

### SSH 密钥只能连 Bots

一把能登录的 SSH 密钥能做的远不止连 Bots：它能开完整的命令行。App 是给所有人用的，手机丢了或者 App 出了问题，丢的就是整台电脑。所以 App 生成的密钥默认带上限制，
`authorized_keys` 里那一行是这样的：

```
restrict,port-forwarding,permitopen="127.0.0.1:7878",command="cat .dsh/cache/bots/mobile.json" ssh-ed25519 AAAA… DSH Bots (iPhone)
```

`restrict` 关掉终端、代理转发等一切，`port-forwarding` 和 `permitopen` 只放开到手机端口的转发，`command` 让这把密钥不管要执行什么，都只输出连接信息（端口和 token）。
这要求手机端口固定，所以手机端口默认是 7878，不再随机；被占用时才退回随机端口，这时受限密钥连不上，App 和面板都会说明原因。

2026-12-04 用本机的 OpenSSH 10.5（另起一个测试用的 sshd）验证过：执行任何命令都只输出连接信息；只能转发到 `127.0.0.1:7878`，转发到别的端口或写成 `localhost:7878`
都被拒（administratively prohibited）；不能开终端；SFTP 用不了。这把密钥还能做反向转发（`-R`，在电脑的回环地址上开一个通回手机的端口），这不给手机任何访问电脑的能力，
不另外限制（`permitlisten="none"` 在 `authorized_keys` 里不是合法写法，会让整把密钥失效）。

App 在添加电脑时直接给出这一行，以及一条可以粘贴到终端的 `echo '…' >> ~/.ssh/authorized_keys`。密码登录和导入自己的密钥照样支持（和 Termius 这类 SSH App 一样），
但那样手机拿到的是整个账户的权限，表单上会写明，并推荐用 App 生成的受限密钥。

参照了 [Orca](https://orca.dev/docs/ssh) 的做法：它的桌面端连远程主机时也是在主机上跑一个只监听回环地址的服务，经 SSH 转发过去；主机指纹第一次连接时记下，变了就拒绝；
支持 ssh-agent、密钥、密码和键盘交互认证。它的手机 App 不走 SSH，而是扫码和桌面端配对，在局域网直连或经它的中转。
局域网直连采用自签 TLS 证书 + 扫码带外固定证书指纹（`fp=`）：绝不在局域网上明文传输配对码、设备 token 或对话内容，且客户端使用空信任库强证书固定，防止局域网和子网路由上的中间人攻击。

### 插件这边（Host）

- 启动时在 `127.0.0.1:7878` 上开手机端口（端口可以在面板上改；被占用时退回由系统挑的空闲端口），把 `{ v: 1, apiVersion, port, token, botsVersion, pid, startedAt }`
  写进 `~/.dsh/cache/bots/mobile.json`（权限 0600），退出时删掉。`token` 每次启动重新生成，只给 SSH 方式用：能读到这个文件的人，本来就能读 `bots.json`。
- 打开 Tailscale 直连后，另在本机的 Tailscale 地址上用同一个端口号再开一个。Tailscale 地址指 `os.networkInterfaces()` 里属于 `100.64.0.0/10` 或 `fd7a:115c:a1e0::/48`、
  而且网卡是 Tailscale 的（macOS 上是 `utun*`，Linux 上是 `tailscale0`）的地址：运营商的 CGNAT 也用 100.64.0.0/10，只看地址会把端口开到运营商网络上。这个端口只认配对过的设备 token。设备记在 `devices.json`（0600），只存 token 的 SHA-256，面板上列出来，可以逐个撤销。
- 两个端口用同一套路由。`mountRoutes()` 现在把处理函数注册到 Harness 的 `webServer`；再给它一个我们自己的注册表，手机端口按同样的
  exact / prefix 规则分发，`avatar`、`image`、`delivered`、`logo` 一并带上。处理函数本来就是 Node 的 `(req, res)`，不用改。
- 每个请求先查：`Authorization: Bearer <token>`，用常量时间比较；`Host` 必须是正在监听的地址；带 `Origin` 或 `Sec-Fetch-Site` 的一律拒绝
  （那是浏览器发来的，这样可以挡住 DNS rebinding 和网页偷偷连过来）。不回任何 CORS 头。
- 新路由：
  - `GET mobile/hello`：`{ ok, apiVersion, botsVersion, host: { name, os } }`，App 握手用。`apiVersion` 太旧时，App 提示用户更新 Bots。
  - `GET mobile`（只给面板）：手机端口的状态、Tailscale 直连开没开、监听的地址、已配对的设备。
  - `POST mobile/settings { tailscale, port? }`；`POST mobile/pair` 生成二维码内容（地址、端口、5 分钟内有效的一次性配对码）；
    `POST mobile/claim { code, name }` 由手机调用，用配对码换设备 token，这是唯一不要 token 的路由，有次数限制；`POST mobile/revoke { id }`。
- 同一台电脑同时跑桌面版和 `dsh web`（两份 Bots）时，`mobile.json` 记的是后启动的那份；Tailscale 的固定端口被先启动的占了，后启动的那份会在面板上说明。
  两份 Bots 同时跑本来就会互相干扰，这里不专门处理。

### 面板

**设置** 里加一节 **手机**：

- App 的下载链接（上架后）。
- SSH 方式的说明：macOS 上打开「系统设置 → 通用 → 共享 → 远程登录」；在 App 里填地址和用户名，再把 App 生成的公钥加进 `~/.ssh/authorized_keys`。
- Tailscale 直连的开关，打开后显示配对二维码和已配对的设备。

### App 这边

- SSH 用 [dartssh2](https://pub.dev/packages/dartssh2)：支持密码、键盘交互和 Ed25519 / RSA / ECDSA 密钥、SFTP、`forwardLocal`。主机指纹第一次连接时记下，变了就拦住并提示。
- 读连接信息时先执行 `cat .dsh/cache/bots/mobile.json`（受限密钥不管执行什么都输出它），读不到 JSON 再改用 SFTP（Windows 上没有 `cat`）。
  转发的目标必须写成 `127.0.0.1`，不能写 `localhost`：`permitopen` 是按字符串比的。
  跳板机（ProxyJump）的做法是在第一跳的转发通道上再开一个 SSH 客户端，第一版只支持一跳。
- App 在手机上开一个只监听 `127.0.0.1` 的本地端口，每个连进来的连接都接到一条 `forwardLocal` 通道上。这样 HTTP 请求、图片、文件下载都用普通的
  HTTP 客户端和 `Image.network`，不用为 SSH 另写一套。Tailscale 直连不经过这一层，直接请求 100.x。
- 可以在 App 里生成 Ed25519 密钥（私钥不离开手机），也可以导入已有的私钥。私钥、密码和设备 token 存在 Keychain / Keystore（`flutter_secure_storage`）。
- 一个 App 可以加好几台电脑（家里的 Mac mini、笔记本、云服务器），切换电脑时整套数据跟着切换。
- 连不上时说清楚卡在哪一步：SSH 连不上、认证失败、主机指纹变了、电脑上没有 `mobile.json`（Harness 没开，或者 Bots 版本太旧）、手机端口不通。

## 实时更新

第一版和面板一样靠轮询：App 在前台时每 1.5 秒拉一次 `activity`，`state.version` 变了再拉 `state`，打开的聊天按需拉 `messages`。走 SSH 会慢一点，但够用。

事件流 `GET events`（SSE，只在手机端口上）已经做了（2026-12-05）：activity 变化、state 变化（带指纹，App 收到后再拉 state）、每条新消息，App 用它代替轮询。

## 通知

提问和审批要在锁屏时也能看到。苹果和 Google 的推送密钥只能放在发布者手里，用户的电脑没法直接推，所以我们自己跑一个**推送中转**。

- 地址先用 `https://dshbots.cclsp.top`（指向 rn），等 dsh-bots 有了自己的域名再换。中转的地址由插件告诉 App（`GET mobile/push` 的 `relay`），不写死在 App 里，换域名时只需要发一版插件；自己跑中转的人用 `DSH_BOTS_PUSH_RELAY` 指过去。
- 协议照搬 open-super-agent 的中转：中转对外是一个 Web Push 端点。App 拿插件的签名公钥（VAPID）去中转登记设备，拿到端点地址，再把端点和手机自己的加密公钥交给插件（`mobile/push/subscribe`）。
  插件按 Web Push 标准（RFC 8291 加密 + VAPID 签名）往这个地址发，中转只把密文转给 APNs 或 FCM，看不到内容。iOS 用 Notification Service Extension 解密后显示，Android 收到 data message 后自己解密再弹通知。
- **做好了**（2026-12-05）：
  - 插件：`lib/push.mjs`，加密结果和 RFC 8291 的示例逐字节一致。推什么：新的提问和审批、任务失败或卡住、bot 在面板聊天里的回复（发到聊天应用的不推）。人在电脑前时不推：面板 20 秒内请求过，而且 Mac 两分钟内有键鼠操作。面板「设置 → 手机」里能看到哪些手机收通知，可以发测试或移除。
  - 中转：本仓库 `relay/`，用 Node 写、不依赖第三方包，除了 APNs 还支持 FCM。跑在 rn 的 docker（compose 项目 `dshbots-relay`，`/opt/dshbots-relay`），Caddy 站点 `dshbots.cclsp.top`。APNs key 复制的是 open-super-agent 中转那把（Team Scoped）。FCM 要等有了 Firebase 服务账号再放进 `/opt/dshbots-relay/firebase.json`。
  - 隐私政策和介绍页由中转提供：`https://dshbots.cclsp.top/privacy`、`/`。
  - App（`mobile/lib/push/`、`ios/NotificationService/`、`ios/Shared/WebPush.swift`、`android/.../PushService.kt`，见 `mobile/README.md` 的「通知」）：
    每次连上电脑先到中转登记、再在电脑上订阅；每台电脑可以单独关、选种类、发测试；删电脑时注销。iOS 由通知服务扩展解密，Android 由 FCM 服务解密后自己弹通知。
    点通知先切到那台电脑，再打开对应页面：提问和审批到「待处理」，任务到任务详情，bot 的回复到聊天。App 图标的角标和「待处理」的数字一致。
    验证过：模拟器上的 App 经 SSH 连上真 Harness，在真中转登记、在电脑上订阅，插件发的测试通知经中转和 APNs 沙盒送到模拟器，
    通知扩展两秒内解开并显示（2026-12-05）；
    Dart、Swift、Kotlin 三份解密都对得上 RFC 8291 的示例，iOS 扩展把插件加密的通知还原成标题、正文、角标和跳转（RunnerTests）。
  - Android：Firebase 项目建好，服务账号在 rn 的 `/opt/dshbots-relay/firebase.json`。验证过：模拟器（带 Google 服务的镜像）经 SSH 连真 Harness，插件发的测试通知经中转和 FCM 送到，由 App 解密后弹出（2026-12-06）。
  - App ID 由 Xcode 自动签名登记（`com.kadaliao.dshbots` 带推送和 App Group，通知扩展带 App Group）。
- 国内安卓手机大多没有 Google 服务，收不到 FCM。这一版不接各厂商的推送：App 发现手机没有 Google 服务时，在通知设置里说明，并给一个「接到飞书」按钮，打开飞书聊天应用的设置。接上以后，提问、审批和汇报发到飞书，由飞书提醒（2026-12-07）。
- 个推第一期（[#98](https://github.com/kadaliao/dsh-bots/issues/98)，2026-12-27）：在通知设置里可以改用个推，和 FCM 一样送密文、由 App 解密，中转多一个平台 `getui`。SDK 放在同一个 APK 里，默认禁用，用户同意后才启用（见 `mobile/README.md` 的「通知」）。App 被系统杀掉后收不到，要等再次打开。
  第二期：各手机厂商的离线通道。开发者账号仍要一家家注册，有的要企业账号或先上架；App 被杀后通知由厂商通道直接显示，做不到端到端加密，只能推不带内容的提醒。
  先写了小米的代码（[#139](https://github.com/kadaliao/dsh-bots/issues/139)，2026-12-31），中转和 App 两边默认都关着，没有真机验证。查文档发现小米也要先上架自家应用商店才能启用推送；按个推的说明，不要求上架的是华为、荣耀和魅族，但申请消息分类都要先上架（见 `relay/README.md` 和 `mobile/README.md`）。

## 页面

底部四个标签：

- **聊天**：bot 列表按团队分组（和面板一样可以收起），显示谁在忙、在做什么、有几个问题在等你。点进去就是聊天，bot 在左、你在右；
  长按一条消息选「回复」开讨论串。可以发文字、图片（相册或拍照），引用电脑上的文件（走 `files` 路由，在电脑的文件里搜）。
  bot 交给你的文件显示成卡片，点开下载预览。可以开新话题。
- **待处理**：`state.asks`（提问和审批）和 `state.attention`（失败、卡住、在等你的任务），逐条处理。审批就是「允许一次」和「拒绝」两个大按钮。
- **看板**：按项目看卡片（待办、进行中、等你、完成）。卡片详情里有你的原话、描述、相关任务和汇报；可以新建卡片、改标题、合并、取消、标记完成、归到项目。
  在任务详情里可以停止或重试。
- **更多**：团队（雇用、改名、负责人）、bot 资料（名字、头像、人设、模型、技能、能力、连接、自动批准）、定时任务、记忆（bot 的、团队的、项目的）、
  用量（按 bot、任务、天）、应用（Key 和面板上一样打码显示，只能填写，看不到原值）、设置、已添加的电脑。

界面中英双语，跟随系统语言。用词和面板一致，对照 `locale/*.json` 的词条。

手机上做不了的操作，点了会说明原因：在 Harness 里打开原始会话、在电脑上用默认程序打开文件、一键安装插件和 Open Computer Use、从本机目录导入技能。

## 代码放哪

放在本仓库的 `mobile/` 目录里：接口改动和 App 一起提交、一起审，`API.md` 也只需要一份。npm 包的 `files` 是白名单，`mobile/` 不会被打进包里。
App 单独打版本号，tag 用 `app-v*`，和插件的 `v*` 分开；CI 另加一个 Flutter workflow（`flutter analyze`、`flutter test`）。

插件这边手机端口的代码放 `lib/mobile.mjs`，测试放 `test/mobile.test.mjs`。

## 分阶段

| 阶段 | 内容 | 做完的标志 |
|---|---|---|
| 0 连接 | 插件：手机端口、`mobile.json`、`mobile/hello`、Tailscale 直连和配对、面板「手机」一节。App：骨架、电脑列表、SSH（含生成密钥、指纹校验）、扫码配对、bot 列表和实时状态 | 一台 iPhone 和一台 Android，分别经 SSH 和 Tailscale 直连看到 bot 列表，状态会跟着变；Tailscale 断开时提示清楚 |
| 1 聊天与待处理 | 聊天、讨论串、图片、引用文件、交付的文件；提问和审批；在等你的任务 | 在手机上让 bot 做一件需要审批的事，全程不碰电脑 |
| 2 看板与任务 | 看板、项目、卡片详情、任务详情和汇报、停止 / 重试 | 面板看板上能做的操作，手机上都能做 |
| 3 管理与用量 | 团队、bot 资料、定时任务、记忆、用量、应用、设置 | 从雇用团队到修改定时任务，都能在手机上完成 |
| 4 通知与上架 | 事件流、推送（按你定的方案）、图标、上架 App Store；安卓在发布页放 APK（2026-12-07 定：不上 Google Play） | 锁屏时收到提问，点通知直接打开那条提问 |

每个阶段插件和 App 一起发布：插件发新版时 `apiVersion` 加一，App 遇到旧版插件会提示更新。

## 已定的事

2026-12-04 定下：

- **名字**：DSH Bots。
- **包名**：iOS bundle ID 和 Android applicationId 都是 `com.kadaliao.dshbots`。
- **苹果开发者账号**：用户本人的（团队 `HMDAVG9B8J`）。
- **推送**：自建中转，见[通知](#通知)。
- **最低系统版本**：iOS 16、Android 8（API 26）。
- **安卓应用商店**：第一版国内商店和 Google Play 都不上，只在发布页放 APK（Google Play 是 2026-12-07 定的）。

还要用户自己在网页上做的（到第四阶段再做）：在苹果开发者网站登记 `com.kadaliao.dshbots`（打开推送、App Group）和它的通知扩展；建一个 Firebase 项目给 FCM 用；dsh-bots 的域名。

## 这版不做

- 局域网明文 HTTP 直连（局域网直连一律使用 HTTPS 自签证书 + 证书指纹固定）。
- 在手机上看 Harness 的原始会话（完整的工具调用记录）。以后可以加一个读会话事件的路由。
- 平板专用布局（平板上能用，就是放大的手机界面）。
- 离线缓存：连不上就是连不上，手机上不存聊天记录。
