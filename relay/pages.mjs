/**
 * The relay's few pages: what DSH Bots is (`/`) and its privacy policy (`/privacy`), in Chinese and English on one
 * page. The App Store and Google Play link to them.
 */
const REPO = 'https://github.com/kadaliao/dsh-bots';

const page = (title, body) => `<!DOCTYPE html>
<html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<style>
  :root { color-scheme: light dark; --fg: #1d1d1f; --muted: #6e6e73; --line: #d2d2d7; --accent: #5b4bdb; }
  @media (prefers-color-scheme: dark) { :root { --fg: #f5f5f7; --muted: #a1a1a6; --line: #424245; --accent: #a99bff; } }
  body { margin: 0; font: 16px/1.65 -apple-system, BlinkMacSystemFont, "PingFang SC", "Helvetica Neue", sans-serif; color: var(--fg); }
  main { max-width: 680px; margin: 0 auto; padding: 48px 22px 72px; }
  h1 { font-size: 28px; line-height: 1.25; margin: 0 0 6px; }
  h2 { font-size: 19px; margin: 32px 0 8px; }
  p, li { margin: 8px 0; }
  .muted { color: var(--muted); font-size: 14px; }
  hr { border: 0; border-top: 1px solid var(--line); margin: 48px 0; }
  a { color: var(--accent); }
  code { font: 14px ui-monospace, SFMono-Regular, Menlo, monospace; }
</style></head><body><main>${body}</main></body></html>`;

export const homePage = () =>
  page(
    'DSH Bots',
    `<h1>DSH Bots</h1>
<p>DSH Bots 是 <a href="${REPO}">Bots 插件</a>（DeepSeek Harness 的插件）的手机 App：在手机上和你电脑上的 bot 聊天，回答它们的提问，批准它们要做的操作，看任务和用量。App 通过 SSH 或 Tailscale 直接连你自己的电脑。</p>
<p>这个地址是 App 的推送中转：bot 有事找你时，经它把通知送到你的手机。它看不到通知的内容。</p>
<p><a href="/privacy">隐私政策</a> · <a href="${REPO}/issues">反馈问题</a></p>
<hr>
<p>DSH Bots is the phone app for the <a href="${REPO}">Bots plugin</a> for DeepSeek Harness: chat with the bots on your computer, answer their questions, approve what they want to do, and follow tasks and usage. The app connects straight to your own computer over SSH or Tailscale.</p>
<p>This address is the app's push relay: when a bot needs you, the notification reaches your phone through it. The relay cannot read what notifications say.</p>
<p><a href="/privacy">Privacy policy</a> · <a href="${REPO}/issues">Report a problem</a></p>`,
  );

export const privacyPage = () =>
  page(
    'DSH Bots 隐私政策 / Privacy Policy',
    `<h1>DSH Bots 隐私政策</h1>
<p class="muted">生效日期：2026 年 12 月 31 日</p>
<p>DSH Bots 不要求注册账号，没有广告，也不追踪你。手机 App 不做统计分析；电脑上的 Bots 插件会估算使用人数，不收集你的数据，见下面的「使用人数」。</p>
<h2>使用人数（电脑上的 Bots 插件）</h2>
<p>插件在每天、每周、每月第一次运行时，会从公共 CDN jsDelivr（<code>cdn.jsdelivr.net</code>）各下载一个很小的文件。jsDelivr 公开每个文件的下载次数，我们用它估算有多少台电脑在用 Bots。请求里没有设备 ID，也没有你的任何数据，只有平常的 HTTP 头和地址里的 Bots 版本号。我们只能看到总数，这些总数谁都能查。jsDelivr 能看到请求的 IP 地址，按<a href="https://www.jsdelivr.com/terms/privacy-policy-jsdelivr-net">它的隐私政策</a>处理。在 Bots 的「设置 → 常规 → 隐私」里可以关掉，关掉后不再下载。</p>
<h2>你的对话和任务</h2>
<p>你的数据只在你自己添加的电脑和手机之间传输（通过 SSH，或 Tailscale 直连）。聊天、提问、任务、文件和用量不经过我们的服务器，由那台电脑上的 Bots 插件保存。</p>
<h2>检查更新（仅 Android）</h2>
<p>Android 版不在应用商店分发。为了让你能及时更新，Android 版在启动时（每天最多一次）以及你在「更多」页手动点「检查更新」时，会向 GitHub（<code>api.github.com</code>）查询本仓库的公开版本列表；只有在你确认更新后，才会从 GitHub 下载安装包（APK）。这些请求只包含常规的 HTTP 头和当前 App 版本号，不包含你的账号、电脑地址、密钥或任何对话数据。GitHub 按其隐私政策处理访问请求。iOS 版由 App Store 更新，不会为此访问 GitHub。</p>
<h2>保存在手机上的东西</h2>
<p>你添加的电脑（名称、地址、用户名、端口）、登录用的密钥或密码、电脑的主机指纹、配对得到的访问令牌，以及 App 的设置。密钥、密码和令牌存放在系统的安全存储里（iOS 钥匙串、Android Keystore）。删除电脑或卸载 App 时，这些都会删掉。</p>
<h2>通知</h2>
<p>如果你打开通知，手机会在我们的推送中转（<code>dshbots.cclsp.top</code>）登记一次。中转只保存：手机的推送令牌（苹果、Google 或个推发给 App 的）、平台（iOS、Android，或 Android 上的个推）、那台电脑用来签名的公钥，以及登记和最近一次送达的时间。</p>
<p>通知的内容在你的电脑上加密，只有你的手机能解开；中转和苹果、Google、个推都只看到密文。中转不记录访问日志。你在 App 里关掉通知或删除电脑时，登记会删除；90 天没用过的登记也会自动删除。通知最终由苹果推送服务（APNs）或 Firebase Cloud Messaging 送达，它们按各自的隐私政策处理推送令牌。</p>
<h2>个推（仅 Android，由你选择）</h2>
<p>没有 Google 服务的安卓手机收不到 Firebase 的通知。你可以在 App 的通知设置里改用个推，由每日互动股份有限公司提供。只有在你选了它并点「同意并使用」之后，App 才会启动「个推消息推送 SDK」；在那之前 SDK 不运行，也不收集任何信息。</p>
<ul>
<li>用途：生成这台手机的推送标识，并把通知送到这台手机。</li>
<li>收集的信息：设备平台、厂商、品牌、型号和系统版本，设备标识（OAID、Android ID），运营商信息，网络和 WiFi 连接信息（含 DHCP）。连接个推的服务器时，对方能看到手机的 IP 地址。</li>
<li>没有给它的：App 不申请电话状态、位置和读取已安装应用的权限，并关闭了 SDK 里 IMEI、IMSI、MAC、序列号、广告标识、基站和 IP 的可选采集，以及按位置推送、按应用推送、与其他 App 共用连接的功能；SDK 默认附带的「卓信 ID」没有打包进 App。</li>
<li>停用：在通知设置里换回谷歌推送，SDK 就停用；卸载 App 也一样。</li>
<li>个推的隐私政策：<a href="https://docs.getui.com/privacy/">docs.getui.com/privacy</a></li>
</ul>
<h2>小米推送（仅小米手机，由你选择）</h2>
<p>个推只有在 App 还在运行时才能把通知送到。在小米手机上，如果你用的 App 版本带有这项功能，还可以在 App 没在运行时由小米显示一条提醒，由北京小米移动软件有限公司提供。只有在你看过说明并点「同意并使用」之后，App 才会启动小米的推送 SDK；以前只同意过个推的，要再同意一次。</p>
<ul>
<li>用途：App 没在运行时，提醒你有新通知。</li>
<li>提醒的内容：每次都是同一句固定的话，另带这台手机在中转的登记编号，用来在你点开时打开对应的电脑。中转、个推和小米都看不到通知本身写了什么。</li>
<li>收集的信息：设备的厂商、型号、内存、系统版本和归属地，设备标识（OAID、加密的 Android ID），通知栏设置，App 的包名、版本和运行状态，以及提醒的内容和创建、送达、点击的时间。运营商名称和网络类型只在手机上读取，不会上传。App 去掉了 SDK 里上传日志的部分。</li>
<li>停用：在通知设置里换回谷歌推送，这个 SDK 就停用，并向小米注销这台手机；卸载 App 也会停用。</li>
<li>小米推送的隐私政策：<a href="https://dev.mi.com/xiaomihyperos/documentation/detail?pId=1819">dev.mi.com</a></li>
</ul>
<h2>相机和照片</h2>
<p>App 只在你扫描配对二维码时使用相机，只在你给 bot 发图片时读取你选的照片，图片直接发到你的电脑。</p>
<h2>儿童</h2>
<p>DSH Bots 是开发工具，不面向儿童。</p>
<h2>变更和联系</h2>
<p>政策有变化时会更新这个页面和上面的日期。有问题请在 <a href="${REPO}/issues">GitHub</a> 上提出。</p>
<hr>
<h1>DSH Bots Privacy Policy</h1>
<p class="muted">Effective December 31, 2026</p>
<p>DSH Bots needs no account, shows no ads and does not track you. The phone app has no analytics; the Bots plugin on your computer helps estimate the number of users without collecting your data, see “Number of users” below.</p>
<h2>Number of users (the Bots plugin on your computer)</h2>
<p>The first time the plugin runs in a day, a week and a month, it downloads a tiny file from the public CDN jsDelivr (<code>cdn.jsdelivr.net</code>). jsDelivr publishes how often each file was downloaded, and we use that to estimate how many computers run Bots. The request carries no device ID and nothing about you, only the usual HTTP headers and, in the address, the version of Bots. We see only totals, which anyone can look up. jsDelivr sees the IP address a request comes from and handles it under <a href="https://www.jsdelivr.com/terms/privacy-policy-jsdelivr-net">its privacy policy</a>. You can switch this off in Bots under Settings → General → Privacy; nothing is downloaded after that.</p>
<h2>Your conversations and tasks</h2>
<p>Your data travels directly between your phone and the computers you add (over SSH, or straight over Tailscale). Chats, questions, tasks, files and usage never pass through our servers; on the computer, the Bots plugin keeps them.</p>
<h2>Update checks (Android only)</h2>
<p>The Android app is distributed outside app stores. To let you stay up to date, the Android app queries GitHub (<code>api.github.com</code>) for this repository's public releases list on launch (at most once a day) and when you tap Check for updates under More; it downloads the APK from GitHub only after you confirm. These requests carry only standard HTTP headers and the current app version, never your account, computer addresses, keys or conversations. GitHub handles requests under its own privacy policy. The iOS app updates through the App Store and does not contact GitHub for updates.</p>
<h2>What stays on your phone</h2>
<p>The computers you add (name, address, user name, port), the key or password to sign in, each computer's host key fingerprint, access tokens from pairing, and the app's settings. Keys, passwords and tokens are kept in the system's secure storage (the iOS Keychain, the Android Keystore). Removing a computer or the app deletes them.</p>
<h2>Notifications</h2>
<p>If you turn notifications on, your phone registers once with our push relay (<code>dshbots.cclsp.top</code>). The relay keeps only: the phone's push token (issued to the app by Apple, Google or Getui), the platform (iOS, Android, or Getui on Android), the public key your computer signs with, and when it was registered and last delivered to.</p>
<p>Notifications are encrypted on your computer so that only your phone can read them; the relay, Apple, Google and Getui see only ciphertext. The relay keeps no access logs. A registration is deleted when you turn notifications off or remove the computer in the app, and after 90 days without use. Notifications are delivered by the Apple Push Notification service or Firebase Cloud Messaging, which handle push tokens under their own privacy policies.</p>
<h2>Getui (Android only, if you choose it)</h2>
<p>Android phones without Google services cannot get notifications through Firebase. In the app's notification settings you can use Getui instead, a push service by Merit Interactive Co., Ltd. (每日互动股份有限公司) in China. The app starts Getui's push SDK only after you pick it and tap Agree and use; until then the SDK does not run and collects nothing.</p>
<ul>
<li>Purpose: to give this phone a push identifier and to deliver notifications to it.</li>
<li>What it collects: the device's platform, manufacturer, brand, model and system version; device identifiers (OAID, Android ID); carrier information; network and Wi-Fi connection information (including DHCP). Getui's servers see the phone's IP address when it connects.</li>
<li>What it is not given: the app does not ask for access to the phone's state, your location or your installed apps. It turns off the SDK's optional collection of IMEI, IMSI, MAC address, serial number, advertising ID, cell towers and IP address, and its pushes by location or by installed apps and connections shared with other apps. ZXID, which the SDK brings along by default, is left out of the app.</li>
<li>Turning it off: going back to Google in the notification settings turns the SDK off, as does removing the app.</li>
<li>Getui's privacy policy (Chinese): <a href="https://docs.getui.com/privacy/">docs.getui.com/privacy</a></li>
</ul>
<h2>Xiaomi push (Xiaomi phones only, if you choose it)</h2>
<p>Getui can deliver notifications only while the app is running. On a Xiaomi phone, if your version of the app has this, Xiaomi can show a reminder while it is not, a service by Beijing Xiaomi Mobile Software Co., Ltd. The app starts Xiaomi's push SDK only after you have read what it does and tapped Agree and use; if you agreed to Getui alone before, you are asked again.</p>
<ul>
<li>Purpose: to remind you of new notifications while the app is not running.</li>
<li>What the reminder says: the same fixed words every time, with this phone's registration number on the relay, which opens the right computer when you tap it. Neither the relay nor Getui nor Xiaomi can read the notification itself.</li>
<li>What it collects: the device's manufacturer, model, memory, system version and region; device identifiers (OAID, encrypted Android ID); notification settings; the app's package name, version and whether it is running; and the reminder with the times it was made, delivered and tapped. The carrier's name and the network type are read on the phone only and not uploaded. The part of the SDK that uploads logs is left out of the app.</li>
<li>Turning it off: going back to Google in the notification settings turns the SDK off and unregisters this phone with Xiaomi; removing the app turns it off too.</li>
<li>Xiaomi's push privacy policy (Chinese): <a href="https://dev.mi.com/xiaomihyperos/documentation/detail?pId=1819">dev.mi.com</a></li>
</ul>
<h2>Camera and photos</h2>
<p>The app uses the camera only to scan a pairing code, and reads only the photos you pick to send to a bot; they go straight to your computer.</p>
<h2>Children</h2>
<p>DSH Bots is a developer tool and is not directed at children.</p>
<h2>Changes and contact</h2>
<p>Changes are posted on this page with a new date. Questions: <a href="${REPO}/issues">GitHub issues</a>.</p>`,
  );
