# DSH Bots（手机 App）

Bots 插件的手机客户端，Flutter 写的，iOS 和 Android 一套代码。它连的是你自己电脑上运行着的 DeepSeek Harness，
方案和分阶段见 [docs/plans/mobile-client.md](../docs/plans/mobile-client.md)。

现在是第 0 阶段：能添加电脑、连上去、看到 bot 列表和每个 bot 正在做什么。聊天、待处理、看板还是占位页。

- 包名：iOS 和 Android 都是 `com.kadaliao.dshbots`，显示名「DSH Bots」。
- 最低系统：iOS 16、Android 8（API 26）。
- 界面中英双语，跟随系统语言（`lib/l10n/*.arb`，用词和面板一致）。

## 怎么连上电脑

电脑上的 Bots（0.24 起）在 `127.0.0.1:7878` 开一个手机端口，把端口和 token 写进 `~/.dsh/cache/bots/mobile.json`。App 有两种连法：

- **SSH**：App 登录电脑，先运行 `cat .dsh/cache/bots/mobile.json` 读出端口和 token（不行再用 SFTP 读），然后把请求经 SSH 转发到
  `127.0.0.1:<端口>`。推荐用 App 生成的密钥：App 给出一行带限制的 authorized_keys，这把密钥只能转发到手机端口、只能读这一个文件，
  拿到它也登录不了 shell。也可以用密码或导入自己的私钥，但那样就能做这个账户能做的任何事。
- **Tailscale 直连**：电脑在面板 设置 → 手机 里打开 Tailscale 直连后，在 100.x 地址上也监听手机端口。扫面板上的二维码配对，
  每台手机一个 token，可以在面板上单独撤销。

主机指纹第一次连接时记下，之后变了会拦住。私钥、密码和 token 只存在 Keychain / Keystore 里。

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

真机调试用你的开发者团队签名（`ios/Runner.xcodeproj` 里已经设好团队）。代码结构：

- `lib/core/`：接口模型、配对链接、发现文件、密钥、和面板一样的分组和状态文字。
- `lib/transport/`：SSH（`ssh_link.dart`，含本地转发 `local_forward.dart`）和 Tailscale 两种连接，以及每一步的失败原因。
- `lib/state/providers.dart`：电脑列表、当前连接、bot 列表的轮询（和面板一样：`state` 每 5 秒，有 bot 在忙时 `activity` 每 1.5 秒）。
- `lib/ui/`：页面。
