# DSH Bots（手机 App）

Bots 插件的手机客户端，Flutter 写的，iOS 和 Android 一套代码。它连的是你自己电脑上运行着的 DeepSeek Harness，
方案和分阶段见 [docs/plans/mobile-client.md](../docs/plans/mobile-client.md)。

面板上常做的事手机上都能做：聊天（含停止、搜索聊天记录和未读数）、待处理、看板（含「待查看」分栏、底栏计数及与面板同步已读，需求的往来记录和子任务，按 SOP 建卡）和任务（逐个回答提问、换模型重试）、团队和 bot 资料、应用、定时任务、记忆、用量、设置，加上锁屏通知。
iPhone 版在 App Store（[DSH Bots](https://apps.apple.com/app/id6843223617)），安卓版在[发布页](https://github.com/kadaliao/dsh-bots/releases)下载 APK（不上 Google Play 和国内商店）。
安卓版支持在 App 内检查更新（启动时每天最多检查一次，也可在「更多」页手动检查），确认后下载并校验大小和 SHA-256，再拉起系统安装界面；1.0.2 及更早版本仍需先手动安装一次新版 APK。iOS 版仍由 App Store 更新。

- 包名：iOS 和 Android 都是 `com.kadaliao.dshbots`，显示名「DSH Bots」。
- 最低系统：iOS 16、Android 8（API 26）。
- 界面中英双语，跟随系统语言（`lib/l10n/*.arb`，用词和面板一致）。

## 怎么连上电脑

电脑上的 Bots（0.24 起）在 `127.0.0.1:7878` 开一个手机端口，把端口和 token 写进 `~/.dsh/cache/bots/mobile.json`。App 有两种连法：

- **SSH**：App 登录电脑，先运行 `cat .dsh/cache/bots/mobile.json` 读出端口和 token（不行再用 SFTP 读），然后把请求经 SSH 转发到
  `127.0.0.1:<端口>`。推荐用 App 生成的密钥：App 给出一行带限制的 authorized_keys，这把密钥只能转发到手机端口、只能读这一个文件，
  拿到它也登录不了 shell。也可以用密码或导入自己的私钥，但那样就能做这个账户能做的任何事。
- **扫码直连（局域网 HTTPS / Tailscale）**：电脑在面板 设置 → 手机 里打开「扫码直连」后，会在局域网私有 IP 上以自签 TLS 证书（`mobile-cert.pem` / `mobile-key.pem`）监听手机端口，并在本机装有 Tailscale 时同时监听 Tailscale 100.x 地址；支持自动发现并在多个地址间点选切换，或手动覆盖自定义 IP/域名/端口（也适用于路由器跑 Tailscale 子网路由、电脑本机没装 Tailscale 的场景）。在 App 里选「扫码直连」扫面板二维码即可配对，局域网二维码自带证书 SHA-256 指纹（`fp=`），App 每次连接都严格校验该指纹；每台手机一个 token，可以在面板上单独撤销。

主机指纹第一次连接时记下，之后变了会拦住。私钥、密码和 token 只存在 Keychain / Keystore 里。

## 通知

电脑上的 Bots 在有人要你回答、审批，任务失败或卡住，或者 bot 回复你的时候推送通知（你正在电脑前时不推）。
内容在电脑上用这台手机给的密钥加密（Web Push，RFC 8291），经推送中转（`relay/`，现在部署在 `dshbots.cclsp.top`）交给 APNs / FCM / 个推。
中转和苹果、Google、个推只看到密文，由手机自己解密后显示：

- iOS：通知服务扩展（`ios/NotificationService/`）解密。密钥放在 App 和扩展共用的钥匙串组 `group.com.kadaliao.dshbots` 里，
  解密代码两边共用（`ios/Shared/WebPush.swift`）。App 这一侧是 `ios/Runner/PushPlugin.swift`（权限、设备令牌、点开后跳到哪）。
- Android：`PushService.kt` 收 FCM 的 data 消息，用 App 私有存储里的密钥解密后自己显示，分「提问与审批」「任务」「Bot 的回复」三个通知渠道。
  Firebase 不用 google-services 插件：`python3 android/firebase_values.py google-services.json` 把项目参数写进 `android/app/src/main/res/values/firebase.xml`
  （`google_app_id`、`google_api_key`、`gcm_defaultSenderId`、`project_id`）就会启用。没有这个文件时，Android 上不注册推送，其他功能照常。
  这个文件不进仓库（`android/.gitignore`），发版构建前在本机生成；Firebase 项目是 `dsh-bots-420d5`。
- Dart 一侧：`lib/push/`。每次连上电脑，先到中转登记一次（之后只在令牌变了时更新），再在电脑上订阅（`mobile/push/subscribe`）。
  每台电脑可以单独关通知、选通知种类，在「电脑」页每台电脑的菜单里。删除电脑时注销登记。
- 没有 Google 服务的安卓手机（国内多数）收不到 FCM。App 发现这种情况，在通知设置里说明，并给两个按钮：「改用个推」和「接到飞书」（Bots 接上飞书后，提问、审批和汇报发到飞书）。
- 个推（`GetuiPush.kt`）：中转把同一份密文作为透传消息交给个推，`GetuiIntentService` 收到后走同一个 `PushService.show()` 解密显示。只在 App 进程还在时能收到；被系统杀掉后，个推最多留三天，等 App 再启动时送达。手机厂商的通道只写了小米的（见下面），还没开通。
  - SDK 是闭源的，所以默认完全不运行：它的组件在清单里全部禁用、不导出，用户在通知设置里选了个推并点「同意并使用」才启用；换回谷歌推送就再禁用。
  - 去掉了 SDK 自带的定位、读取电话状态、查询全部应用等权限，去掉了它捆绑的卓信 ID（广告用的设备标识），关掉了按位置和按应用推送、与其他 App 共用连接、IMEI / MAC / IP 等可选采集。升级 SDK 后用 `aapt2 dump permissions` 再核对一次。
  - 应用 ID 写在 `android/getui.properties`（一行 `appId=…`，不进仓库），没有这个文件时 App 里不出现个推。AppKey 和 MasterSecret 只放在中转服务器上（`GETUI_*`）。个推应用名是 `DSHBots`。
  - 先部署中转再发 App：老中转不认识个推，App 会提示「推送中转不支持个推」。
- 小米推送（个推的 `com.getui.opt:xmp`，也在 `GetuiPush.kt`）：小米、Redmi 手机上 App 没在运行时，由系统显示一条固定的提醒，看不到具体内容。点开后由 `PushNoticeActivity` 按登记编号打开那台电脑的「待处理」。**代码写好了，还没在真机上验证，也还没开通。**
  - 开通的前提：小米要求 App 先上架小米应用商店，才能启用推送和申请通知类别；私信类通知还要用模板。具体要求和中转的设置见 [relay/README.md](../relay/README.md#reminders-on-xiaomi-phones)。
  - 小米的 AppID 和 AppKey 写在 `android/getui.properties`（`xiaomiAppId=…`、`xiaomiAppKey=…`），AppSecret 只填进个推后台。缺了任何一个，App 就不提小米，和没有这项功能时一样。**真机验证通过、中转打开之前，不要把它们放进正式包**，否则 App 会说能提醒，实际不会。
  - 小米 SDK 的组件同样默认全部禁用，用户单独同意后才启用；以前只同意过个推的，继续只用个推，通知设置里会多一个「让小米提醒我」。是否同意过，看这些组件有没有启用。
  - 适配包会按清单里的 `XIAOMI_APP_ID` 自己去小米注册，所以那两个占位符留空，由 `GetuiPushService` 在同意之后注册。要在 `:pushservice` 进程里注册：小米 SDK 只认自己这个进程发起的注册。
  - 真机要测：前台、退到后台、从最近任务划掉、重启后没开过 App 各发一条测试通知，看划掉多久后改由小米提醒、会不会重复、点开是否到对应电脑。用 `adb logcat | grep Assist_` 看有没有拿到小米的 token。

Xcode 工程里的扩展 target 是 `ios/add_push_target.rb` 加的（只需运行一次，留着备查）。

## 演示模式

首屏的「先看看演示」加一台「演示电脑」：它不连任何电脑，所有接口由手机自己回答（`lib/demo/`），讲的是一个虚构团队在做「豆记 2.0」的发布。
里面的改动不保存。给还没装 Bots 的人试用，也给苹果审核用（审核说明见 `store/listing.md`）。
新页面读了演示没回答的接口时，`test/demo_test.dart` 会失败（`DemoApi.unknown`），在 `demo_api.dart` 里补上回答。

商店截图在演示电脑上截，每个主要页面一张：

```sh
flutter test integration_test/demo_tour_test.dart -d <模拟器> --dart-define=CLOCK=09:41
```

`CLOCK` 把 App 里的「现在」挪到今天 9:41，和模拟器状态栏一致（`lib/core/clock.dart`）。截图的握手见 `integration_test/ssh_connect.dart` 的 `shot`。

## 开发

```sh
cd mobile
flutter pub get
flutter analyze
flutter test
flutter run            # 连着的手机或打开的模拟器
```

`flutter test` 里有一个假的手机端口（`test/fake_harness.dart`），按接口约定检查 token、Host 和浏览器请求头。
SSH 那一段有一个要手动打开的端到端测试：它在临时目录里起一个只监听 127.0.0.1 的 sshd（不碰你的 `~/.ssh`，也不碰系统的 sshd），
用 App 生成的限制密钥走一遍完整连接：

```sh
DSH_BOTS_SSHD=1 flutter test test/ssh_e2e_test.dart
```

构建：

```sh
flutter build ios --simulator --debug   # 模拟器
flutter build apk --debug               # 需要 Android SDK 和 JDK
```

真机调试用你的开发者团队签名（`ios/Runner.xcodeproj` 里已经设好团队）。

发版：

- **iOS**：`flutter build ipa --release --build-number=<构建号>` 打出 App Store 用的包（自动签名，要能用登录钥匙串里的发布证书），
  再用 App Store Connect API key 上传：`xcrun altool --upload-app -f build/ios/ipa/*.ipa -t ios --apiKey <key id> --apiIssuer <issuer>`。
  版本号取 `pubspec.yaml` 的 `version`，要和 App Store Connect 里的版本一致。`Info.plist` 已写明 `ITSAppUsesNonExemptEncryption = NO`
  （只用标准加密算法，不在法国上架），上传后不用再答出口合规。只上 iPhone。
- **Android**：`flutter build apk --release`，打 `app-v<版本号>` tag 放到 GitHub 发布页。
  - 每版必须附带 APK 文件，命名为 `DSH-Bots-<版本号>.apk`（建议同时上传 `DSH-Bots-<版本号>.apk.sha256`；App 校验时优先用 GitHub Releases API 返回的资产 `digest`，缺失时回退读取同名的 `.sha256` 文件）。
  - 签名密钥由 `android/key.properties` 指定（`storeFile`、`storePassword`、`keyAlias`、`keyPassword`，不进仓库）；没有它时用调试密钥签名，那样的包不能发。之后每一版都要用同一把密钥签，换了密钥已装的用户就没法覆盖升级。
  - 打包前确认 `android/app/src/main/res/values/firebase.xml` 和 `android/getui.properties` 都在，缺了哪个，对应的推送就不可用。
  - 每次发版必须让 `pubspec.yaml` 里 `version` 的 `+` 后构建号（`versionCode`）严格递增，否则 Android 系统会拒绝覆盖安装。

代码结构：

- `lib/core/`：接口模型、配对链接、发现文件、密钥、和面板一样的分组和状态文字。
- `lib/transport/`：SSH（`ssh_link.dart`，含本地转发 `local_forward.dart`）和 Tailscale 两种连接，以及每一步的失败原因。
- `lib/state/providers.dart`：电脑列表、当前连接、bot 列表的轮询（和面板一样：`state` 每 5 秒，有 bot 在忙时 `activity` 每 1.5 秒）。
- `lib/ui/`：页面。
