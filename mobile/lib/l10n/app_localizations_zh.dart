// ignore: unused_import
import 'package:intl/intl.dart' as intl;

import 'app_localizations.dart';

// ignore_for_file: type=lint

/// The translations for Chinese (`zh`).
class AppLocalizationsZh extends AppLocalizations {
  AppLocalizationsZh([String locale = 'zh']) : super(locale);

  @override
  String get appTitle => 'DSH Bots';

  @override
  String get tabChat => '聊天';

  @override
  String get tabWaiting => '待处理';

  @override
  String get tabBoard => '看板';

  @override
  String get tabMore => '更多';

  @override
  String get comingSoon => '后面的版本再做。';

  @override
  String get computers => '电脑';

  @override
  String get addComputer => '添加电脑';

  @override
  String get noComputers => '还没有电脑。添加装了 Bots、运行着 DeepSeek Harness 的那台电脑。';

  @override
  String get addViaSsh => '通过 SSH';

  @override
  String get addViaSshHint =>
      '电脑开了远程登录（SSH），手机连得到它：在同一个 Tailscale 网络、同一个 Wi‑Fi，或者有公网地址。';

  @override
  String get addViaTailscale => 'Tailscale 直连';

  @override
  String get addViaTailscaleHint => '扫 Bots 面板 设置 → 手机 里的二维码。';

  @override
  String get inUse => '正在使用';

  @override
  String get useComputer => '使用';

  @override
  String get remove => '删除';

  @override
  String removeComputerConfirm(String name) {
    return '从这台手机删掉「$name」？手机上为它存的密钥和 token 也一起删除。';
  }

  @override
  String get cancel => '取消';

  @override
  String get computerName => '名称';

  @override
  String get computerNameHint => '家里的 Mac mini';

  @override
  String get sshHost => '地址';

  @override
  String get sshHostHint => '100.x.y.z、mac.local 或域名';

  @override
  String get sshPort => 'SSH 端口';

  @override
  String get sshUser => '用户名';

  @override
  String get authMethod => '登录方式';

  @override
  String get authGenerated => '手机生成的密钥';

  @override
  String get authImported => '导入私钥';

  @override
  String get authPassword => '密码';

  @override
  String get authRestrictedNote =>
      '推荐用手机生成的密钥：它只能连 Bots 的手机端口。用密码或你自己的私钥，能做你这个账户能做的任何事。';

  @override
  String get generatedKeyTitle => '让这台手机连进来';

  @override
  String get generatedKeyCommand => '用上面那个用户，在电脑的终端里运行：';

  @override
  String get generatedKeyLine => '或者把这一行加进 ~/.ssh/authorized_keys：';

  @override
  String get copy => '复制';

  @override
  String get copied => '已复制';

  @override
  String get privateKey => '私钥';

  @override
  String get passphrase => '私钥密码（没有就留空）';

  @override
  String get password => '密码';

  @override
  String get advanced => '高级';

  @override
  String get dataFolder => 'Harness 数据目录';

  @override
  String get dataFolderHelp => '相对于主目录。只有 Harness 设了 DSH_HOME 才需要改。';

  @override
  String get phonePort => '手机端口';

  @override
  String get phonePortHelp => '面板 设置 → 手机 里的端口，没改过就是 7878。';

  @override
  String get fieldRequired => '这一项要填';

  @override
  String get fieldBadPort => '端口是 1 到 65535 之间的数字';

  @override
  String get fieldBadFolder => '只能用字母、数字和 . _ - / ~';

  @override
  String get fieldBadKey => '这不是能读取的私钥';

  @override
  String get connectAndSave => '连接并保存';

  @override
  String get connecting => '正在连接…';

  @override
  String get pairTitle => 'Tailscale 配对';

  @override
  String get scanCode => '把相机对准面板上的二维码';

  @override
  String get pasteLink => '或者粘贴链接';

  @override
  String get phoneName => '这台手机的名字';

  @override
  String get phoneNameHelp => '显示在面板的手机列表里';

  @override
  String get pair => '配对';

  @override
  String get badLink => '这不是 DSH Bots 的配对链接。';

  @override
  String get pairExpired => '配对码过期了（5 分钟内有效），在面板上重新生成一个。';

  @override
  String get pairInvalid => '配对码不对，可能已经用过了。在面板上重新生成一个。';

  @override
  String get pairTooMany => '试的次数太多了。等一分钟，再生成新的配对码。';

  @override
  String get cameraUnavailable => '用不了相机。改为粘贴链接，或者在系统设置里允许使用相机。';

  @override
  String errSshUnreachable(String host, String port) {
    return '连不上 $host:$port 的 SSH。电脑开着吗？手机连得到它吗（Tailscale 开着、在同一个网络）？';
  }

  @override
  String get errSshAuth =>
      '电脑拒绝了登录：用户名、密码或密钥不对，或者密钥那一行还没加进 ~/.ssh/authorized_keys。';

  @override
  String errHostKeyChanged(String old, String now) {
    return '这台电脑的 SSH 指纹变了（原来是 $old，现在是 $now）。如果你重装过系统或换了电脑，删掉它再重新添加；否则可能有别的机器在冒充它，先别连。';
  }

  @override
  String errNoDiscovery(String path) {
    return '电脑上没有 $path。可能 Harness 没开，或者 Bots 早于 0.24。';
  }

  @override
  String get errPhoneOff => '这台电脑在面板 设置 → 手机 里关掉了「经 SSH 连接」。打开它再试。';

  @override
  String errPortRefused(String port) {
    return '电脑上的手机端口 127.0.0.1:$port 没有响应。Harness 可能刚退出，打开它再试。';
  }

  @override
  String errForwardProhibited(String port) {
    return '这把密钥只允许连 127.0.0.1:$port，电脑上的手机端口不是这个（被占用或改过），到面板 设置 → 手机 里看。';
  }

  @override
  String get errUnauthorizedSsh => '电脑不认这个 token，Harness 可能刚重启过。再连一次。';

  @override
  String get errUnauthorizedDevice => '这台手机已在面板里被移除，请重新配对。';

  @override
  String get errForbidden => '电脑拒绝了这个请求：看起来像浏览器发的，或者地址不对。';

  @override
  String errBotsTooOld(String have, String need) {
    return '电脑上的 Bots 太旧（手机接口版本 $have，这个 App 需要 $need），请在 Harness 里把 Bots 更新到最新版。';
  }

  @override
  String errTailscaleUnreachable(String host, String port) {
    return '连不上 $host:$port。手机上的 Tailscale 开着吗？面板 设置 → 手机 里打开 Tailscale 直连了吗？';
  }

  @override
  String get errDropped => '连接断了。';

  @override
  String errOther(String detail) {
    return '出错了：$detail';
  }

  @override
  String get retry => '重试';

  @override
  String get dispatcher => '调度者';

  @override
  String get otherBots => '其他';

  @override
  String get teamLead => '负责人';

  @override
  String get statusRunning => '工作中';

  @override
  String get statusIdle => '空闲';

  @override
  String get statusOffline => '离线';

  @override
  String askingBadge(int n) {
    return '$n 个问题等你回答';
  }

  @override
  String get noBots => '还没有 Bot。';

  @override
  String get avatarDrawing => '正在画新头像…';

  @override
  String botsVersion(String version, String computer) {
    return '$computer 上的 Bots $version';
  }

  @override
  String get actThinking => '思考中';

  @override
  String get actWriting => '正在写回复';

  @override
  String actRun(String detail) {
    return '运行 $detail';
  }

  @override
  String get actRunBare => '运行命令';

  @override
  String actRead(String detail) {
    return '读取 $detail';
  }

  @override
  String get actReadBare => '读取文件';

  @override
  String actEdit(String detail) {
    return '修改 $detail';
  }

  @override
  String get actEditBare => '修改文件';

  @override
  String actWrite(String detail) {
    return '写入 $detail';
  }

  @override
  String get actWriteBare => '写文件';

  @override
  String actFind(String detail) {
    return '查找 $detail';
  }

  @override
  String get actFindBare => '查找文件';

  @override
  String actSearch(String detail) {
    return '搜索“$detail”';
  }

  @override
  String get actSearchBare => '联网搜索';

  @override
  String actFetch(String detail) {
    return '阅读 $detail';
  }

  @override
  String get actFetchBare => '阅读网页';

  @override
  String actDelegate(String detail) {
    return '把工作交给 $detail';
  }

  @override
  String actFollowup(String detail) {
    return '给任务 $detail 发消息';
  }

  @override
  String get actReport => '汇报进展';

  @override
  String get actAsk => '在问你';

  @override
  String get actDraw => '画图中';

  @override
  String actHelper(String detail) {
    return '助手：$detail';
  }

  @override
  String get actHelperBare => '让助手帮忙';

  @override
  String actSkill(String detail) {
    return '使用技能 $detail';
  }

  @override
  String get actSkillBare => '加载技能';

  @override
  String actMemory(String detail) {
    return '搜索记忆“$detail”';
  }

  @override
  String get actMemoryBare => '搜索记忆';

  @override
  String get actRemember => '更新记忆';

  @override
  String get actReply => '回复聊天';

  @override
  String actRecall(String detail) {
    return '查阅 $detail';
  }

  @override
  String get actRecallBare => '查阅记录';

  @override
  String get actTeam => '调整团队';

  @override
  String get actSchedule => '安排定时任务';

  @override
  String get actPlan => '更新计划';

  @override
  String get actJob => '查看后台任务';

  @override
  String get actOffice => '处理文档';

  @override
  String actTool(String detail) {
    return '使用 $detail';
  }

  @override
  String appVersion(String version) {
    return 'App 版本 $version';
  }

  @override
  String get edit => '编辑';

  @override
  String get saveAnyway => '仍然保存';

  @override
  String pairWith(String name, String address) {
    return '和 $address 上的「$name」配对';
  }

  @override
  String get newComputer => '添加电脑';

  @override
  String get editComputer => '编辑电脑';

  @override
  String get you => '你';

  @override
  String get scheduler => '定时任务';

  @override
  String get today => '今天';

  @override
  String toName(String name) {
    return '发给 $name';
  }

  @override
  String get showMore => '展开';

  @override
  String get showLess => '收起';

  @override
  String get loading => '加载中…';

  @override
  String get chatFailed => '聊天记录没有读到。';

  @override
  String chatEmptyTitle(String name) {
    return '和 $name 打个招呼';
  }

  @override
  String get chatEmptyBody => '你发的消息会进入这个 Bot 自己的会话，它会用自己的人设、技能和应用来处理。';

  @override
  String get suggestP1 => '这是我这周要推进的事，帮我排个计划，并分派给大家。';

  @override
  String get suggestP2 => '问一下每个人的进展，给我一份简短汇总。';

  @override
  String get suggestP3 => '要帮上忙，你需要了解我业务的哪些情况？';

  @override
  String get suggestB1 => '介绍一下你自己：你能帮我做什么？需要我提供什么？';

  @override
  String get suggestB2 => '看看你手上有什么事，建议今天先做哪一件。';

  @override
  String get suggestB3 => '告诉我你的技能和应用哪些已经可用，哪些还需要配置。';

  @override
  String get workingPlain => '工作中…';

  @override
  String liveTotal(int n, String time) {
    return '第 $n 步 · 已用 $time';
  }

  @override
  String elapsedS(int s) {
    return '$s 秒';
  }

  @override
  String elapsedM(int m, String s) {
    return '$m 分 $s 秒';
  }

  @override
  String elapsedH(int h, String m) {
    return '$h 小时 $m 分';
  }

  @override
  String get justNow => '刚刚';

  @override
  String agoMin(int n) {
    return '$n 分钟前';
  }

  @override
  String agoHour(int n) {
    return '$n 小时前';
  }

  @override
  String agoDay(int n) {
    return '$n 天前';
  }

  @override
  String composer(String handle) {
    return '给 @$handle 发消息';
  }

  @override
  String get replyAction => '回复';

  @override
  String replyingTo(String name) {
    return '回复 $name';
  }

  @override
  String get cancelReply => '取消回复';

  @override
  String get threadWord => '讨论串';

  @override
  String get threadReplyOne => '1 条回复';

  @override
  String threadReplies(int n) {
    return '$n 条回复';
  }

  @override
  String threadUnread(int n) {
    return '$n 条新回复';
  }

  @override
  String get threadEmpty => '还没有回复。在这里回复会引用这条消息';

  @override
  String quoteWho(String name) {
    return '$name：';
  }

  @override
  String get threadComposer => '在讨论串里回复';

  @override
  String get threadRunning => '正在回复…';

  @override
  String get openThread => '打开讨论串';

  @override
  String get movedIn => '归入此讨论串';

  @override
  String get msgPending => '排队中';

  @override
  String get msgFailed => '发送失败';

  @override
  String get resend => '重发';

  @override
  String get sendFailed => '消息没有发出去。';

  @override
  String get actionFailed => '操作没有成功。';

  @override
  String get listSep => '、';

  @override
  String viaChannel(String app, String who) {
    return '$app · $who';
  }

  @override
  String notSentChats(String chats) {
    return '没有发到任何聊天：这一轮涉及多个聊天（$chats）。';
  }

  @override
  String get deliveredNotSent => '未发送到话题';

  @override
  String get openTask => '打开任务';

  @override
  String get addedToTask => '补充';

  @override
  String get scheduled => '定时';

  @override
  String get newTopic => '新话题';

  @override
  String newTopicDone(String name) {
    return '$name 开始了新话题';
  }

  @override
  String topicDivider(String reason) {
    return '新话题 · $reason';
  }

  @override
  String get topicReasonManual => '你开启的';

  @override
  String get topicReasonIdle => '闲置后自动开启';

  @override
  String get topicReasonContext => '对话太长自动开启';

  @override
  String get feishu => '飞书';

  @override
  String get deliveredSave => '下载';

  @override
  String get deliveredShareHint => '点击下载并分享';

  @override
  String get deliveredGone => '文件已不在原处（被移动或删除）';

  @override
  String get deliveredSaveFailed => '下载失败';

  @override
  String get downloading => '下载中…';

  @override
  String get copyText => '复制文字';

  @override
  String imageOf(int n, int count) {
    return '第 $n 张，共 $count 张';
  }

  @override
  String get attachPhotos => '照片';

  @override
  String get attachCamera => '拍照';

  @override
  String get attachFile => '引用文件';

  @override
  String get attachFileHint => '电脑上的文件，按路径引用';

  @override
  String get imageFailed => '图片没能保存';

  @override
  String get imageUnsupported => '只能发送 PNG、JPEG、WebP、GIF 图片';

  @override
  String get uploading => '上传中…';

  @override
  String get tooManyImages => '一条消息最多 10 张图片';

  @override
  String get tooManyFiles => '一条消息最多引用 10 个文件';

  @override
  String get photosDenied => 'DSH Bots 没有照片权限，到系统设置里打开。';

  @override
  String get cameraDenied => 'DSH Bots 没有相机权限，到系统设置里打开。';

  @override
  String get filePickerSearch => '按文件名搜索，或粘贴完整路径';

  @override
  String filePickerIn(String dir) {
    return '$dir 里的文件';
  }

  @override
  String get filePickerEmpty => '没有匹配的文件';

  @override
  String get filePickerMore => '还有更多匹配的文件，多输入几个字缩小范围';

  @override
  String get filePickerFailed => '读取文件列表失败';

  @override
  String get send => '发送';

  @override
  String get removeAttachment => '移除';

  @override
  String askTitle(String name) {
    return '$name 在问你';
  }

  @override
  String askNativeTitle(String name) {
    return '$name 在对话里等你决定';
  }

  @override
  String get askNativeHint => '这一项请在对话里回答。';

  @override
  String askApprovalTitle(String name) {
    return '$name 在等你批准';
  }

  @override
  String askApprovalTool(String tool) {
    return '工具：$tool';
  }

  @override
  String get askApprovalHint => '允许只放行这一次调用。也可以在对话里决定。';

  @override
  String get approvalAllowOnce => '允许一次';

  @override
  String get approvalReject => '拒绝';

  @override
  String askContinued(String name) {
    return '$name 先去做别的了，你的回答仍会送到。';
  }

  @override
  String get askMulti => '可多选';

  @override
  String get askOtherPlaceholder => '或者输入你自己的回答';

  @override
  String get askFreePlaceholder => '输入你的回答';

  @override
  String get askSubmit => '提交';

  @override
  String get askFailed => '回答没有发出去。';

  @override
  String askForTask(String title) {
    return '任务：$title';
  }

  @override
  String get needsYouEmpty => '没有要你处理的事。';

  @override
  String get asksSection => '提问与批准';

  @override
  String get tasksNeeds => '需要你处理的任务';

  @override
  String get stageQuestion => '等你回答';

  @override
  String get stageFailed => '失败';

  @override
  String get stageStalled => '卡住了';

  @override
  String get stageQueued => '排队中';

  @override
  String get stageWorking => '进行中';

  @override
  String get stageDone => '已完成';

  @override
  String get stageStopped => '已停止';

  @override
  String get reportProgress => '进展';

  @override
  String get reportDone => '完成';

  @override
  String get reportBlocked => '受阻';

  @override
  String get reportQuestion => '提问';

  @override
  String get askingChip => '在问你';

  @override
  String get approvalChip => '等你批准';

  @override
  String get askedByYou => '你发起';

  @override
  String askedBy(String name) {
    return '$name 发起';
  }

  @override
  String get untitledTask => '未命名任务';

  @override
  String get taskRetry => '重试';

  @override
  String get taskClose => '标为完成';

  @override
  String get taskStop => '停止';

  @override
  String get taskDidStop => '任务已停止。';

  @override
  String get taskDidRetry => '任务已重新开始。';

  @override
  String get taskDidClose => '任务已标为完成。';

  @override
  String taskStopTitle(String title) {
    return '停止“$title”？';
  }

  @override
  String taskStopBody(String name) {
    return '$name 会马上停下这件事，之后可以重试。';
  }

  @override
  String taskCloseTitle(String title) {
    return '把“$title”标为完成？';
  }

  @override
  String taskCloseBody(String name) {
    return '$name 会停下这件事，任务算作完成。';
  }

  @override
  String taskStarted(String when) {
    return '开始于$when';
  }

  @override
  String get taskReports => '汇报';

  @override
  String taskNoReports(String name) {
    return '还没有汇报。$name 完成、卡住或有问题时会汇报。';
  }

  @override
  String get taskAsked => '交代的内容';

  @override
  String get taskMissing => '这个任务不可用，可能已经归档。';

  @override
  String get taskArchived => '这个任务已归档。它所在聊天里的新消息会交给调度者。';

  @override
  String get taskMessagePlaceholder => '补充点什么…';

  @override
  String taskAnswerPlaceholder(String name) {
    return '回答 $name…';
  }

  @override
  String taskMessageSent(String name) {
    return '已发给 $name。';
  }

  @override
  String get taskTitle => '任务';

  @override
  String get more => '更多';

  @override
  String get notifications => '通知';

  @override
  String get pushReceive => '接收这台电脑的通知';

  @override
  String get pushKindAsks => '提问与审批';

  @override
  String get pushKindTasks => '失败或卡住的任务';

  @override
  String get pushKindMessages => 'bot 给你的回复';

  @override
  String get pushKindsHint => '你在电脑前时不会推送。通知内容在电脑上加密，只有这台手机能解开。';

  @override
  String get pushOn => '已开启';

  @override
  String get pushOff => '已关闭';

  @override
  String get pushLater => '下次连上这台电脑时开启';

  @override
  String get pushPermission => '系统设置里关掉了 DSH Bots 的通知';

  @override
  String get pushOpenSettings => '打开设置';

  @override
  String get pushToken => '这台手机没拿到推送令牌。Android 上，这个版本的 App 还收不了通知。';

  @override
  String get pushRelay => '连不上推送中转，下次连接时再试';

  @override
  String get pushComputer => '电脑没有接受这台手机的订阅，下次连接时再试';

  @override
  String get pushUnsupported => '这台电脑上的 Bots 插件还没有通知功能，请升级到 0.24 或更新的版本';

  @override
  String get pushError => '出了点问题，下次连接时再试';

  @override
  String get pushTest => '发一条测试通知';

  @override
  String get pushTestSent => '已发出，几秒内应该能收到。';

  @override
  String get pushTestFailed => '电脑没能发出去';
}
