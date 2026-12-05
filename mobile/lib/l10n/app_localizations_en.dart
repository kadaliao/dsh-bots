// ignore: unused_import
import 'package:intl/intl.dart' as intl;

import 'app_localizations.dart';

// ignore_for_file: type=lint

/// The translations for English (`en`).
class AppLocalizationsEn extends AppLocalizations {
  AppLocalizationsEn([String locale = 'en']) : super(locale);

  @override
  String get appTitle => 'DSH Bots';

  @override
  String get tabChat => 'Chat';

  @override
  String get tabWaiting => 'Waiting for you';

  @override
  String get tabBoard => 'Board';

  @override
  String get tabMore => 'More';

  @override
  String get comingSoon => 'This comes in a later version.';

  @override
  String get computers => 'Computers';

  @override
  String get addComputer => 'Add a computer';

  @override
  String get noComputers =>
      'No computer yet. Add the computer that runs DeepSeek Harness with Bots.';

  @override
  String get addViaSsh => 'Over SSH';

  @override
  String get addViaSshHint =>
      'The computer has Remote Login (SSH) on and this phone can reach it: on Tailscale, the same Wi‑Fi or a public address.';

  @override
  String get addViaTailscale => 'Tailscale direct';

  @override
  String get addViaTailscaleHint =>
      'Scan the code under Settings → Phone in the Bots panel.';

  @override
  String get inUse => 'In use';

  @override
  String get useComputer => 'Use';

  @override
  String get remove => 'Remove';

  @override
  String removeComputerConfirm(String name) {
    return 'Remove $name from this phone? The keys and tokens kept for it on this phone are deleted too.';
  }

  @override
  String get cancel => 'Cancel';

  @override
  String get computerName => 'Name';

  @override
  String get computerNameHint => 'Mac mini at home';

  @override
  String get sshHost => 'Address';

  @override
  String get sshHostHint => '100.x.y.z, mac.local or a domain';

  @override
  String get sshPort => 'SSH port';

  @override
  String get sshUser => 'User name';

  @override
  String get authMethod => 'Sign in with';

  @override
  String get authGenerated => 'A key made on this phone';

  @override
  String get authImported => 'My own private key';

  @override
  String get authPassword => 'Password';

  @override
  String get authRestrictedNote =>
      'Recommended: the key made here can only reach the Bots phone port. A password or your own key can do anything your account can.';

  @override
  String get generatedKeyTitle => 'Let this phone in';

  @override
  String get generatedKeyCommand =>
      'Run this in Terminal on the computer, signed in as the user above:';

  @override
  String get generatedKeyLine => 'Or add this line to ~/.ssh/authorized_keys:';

  @override
  String get copy => 'Copy';

  @override
  String get copied => 'Copied';

  @override
  String get privateKey => 'Private key';

  @override
  String get passphrase => 'Passphrase (leave empty if none)';

  @override
  String get password => 'Password';

  @override
  String get advanced => 'Advanced';

  @override
  String get dataFolder => 'Harness data folder';

  @override
  String get dataFolderHelp =>
      'Relative to the home folder. Change it only if Harness runs with DSH_HOME.';

  @override
  String get phonePort => 'Phone port';

  @override
  String get phonePortHelp =>
      'The port under Settings → Phone in the panel: 7878 unless you changed it.';

  @override
  String get fieldRequired => 'Fill this in';

  @override
  String get fieldBadPort => 'A port is a number from 1 to 65535';

  @override
  String get fieldBadFolder => 'Only letters, digits and . _ - / ~';

  @override
  String get fieldBadKey => 'This is not a private key this app can read';

  @override
  String get connectAndSave => 'Connect and save';

  @override
  String get connecting => 'Connecting…';

  @override
  String get pairTitle => 'Pair over Tailscale';

  @override
  String get scanCode => 'Point the camera at the code in the panel';

  @override
  String get pasteLink => 'Or paste the link';

  @override
  String get phoneName => 'This phone\'s name';

  @override
  String get phoneNameHelp => 'Shown in the panel\'s list of phones';

  @override
  String get pair => 'Pair';

  @override
  String get badLink => 'This is not a DSH Bots pairing link.';

  @override
  String get pairExpired =>
      'The code has expired (it lasts 5 minutes). Make a new one in the panel.';

  @override
  String get pairInvalid =>
      'The code was not accepted; it may have been used already. Make a new one in the panel.';

  @override
  String get pairTooMany =>
      'Too many tries. Wait a minute, then make a new code.';

  @override
  String get cameraUnavailable =>
      'The camera is not available. Paste the link instead, or allow the camera in Settings.';

  @override
  String errSshUnreachable(String host, String port) {
    return 'Can\'t reach SSH at $host:$port. Is the computer on, and can this phone reach it (Tailscale on, same network)?';
  }

  @override
  String get errSshAuth =>
      'The computer refused the sign-in: the user name, password or key is wrong, or the key\'s line is not in ~/.ssh/authorized_keys yet.';

  @override
  String errHostKeyChanged(String old, String now) {
    return 'This computer\'s SSH fingerprint changed (it was $old, now $now). If you reinstalled it or it is another computer now, remove it and add it again; otherwise something may be posing as it, so don\'t connect.';
  }

  @override
  String errNoDiscovery(String path) {
    return '$path is not on the computer. Harness may not be running, or Bots is older than 0.24.';
  }

  @override
  String get errPhoneOff =>
      'Over SSH is switched off on this computer, under Settings → Phone in the panel. Switch it on and try again.';

  @override
  String errPortRefused(String port) {
    return 'Nothing answers on the computer\'s phone port 127.0.0.1:$port. Harness may have just quit: open it and try again.';
  }

  @override
  String errForwardProhibited(String port) {
    return 'This key may only reach 127.0.0.1:$port, and the phone port on the computer is another one (taken, or changed). Look under Settings → Phone in the panel.';
  }

  @override
  String get errUnauthorizedSsh =>
      'The computer did not accept the token; Harness may have just restarted. Try again.';

  @override
  String get errUnauthorizedDevice =>
      'This phone was removed in the panel. Pair it again.';

  @override
  String get errForbidden =>
      'The computer refused the request: it looked like a browser\'s, or the address is not one it serves.';

  @override
  String errBotsTooOld(String have, String need) {
    return 'Bots on the computer is too old for this app (phone API $have, this app needs $need). Update Bots in Harness.';
  }

  @override
  String errTailscaleUnreachable(String host, String port) {
    return 'Can\'t reach $host:$port. Is Tailscale on on this phone, and is Tailscale direct on under Settings → Phone in the panel?';
  }

  @override
  String get errDropped => 'The connection dropped.';

  @override
  String errOther(String detail) {
    return 'Something went wrong: $detail';
  }

  @override
  String get retry => 'Try again';

  @override
  String get dispatcher => 'Dispatcher';

  @override
  String get otherBots => 'Other';

  @override
  String get teamLead => 'Lead';

  @override
  String get statusRunning => 'Working';

  @override
  String get statusIdle => 'Idle';

  @override
  String get statusOffline => 'Offline';

  @override
  String askingBadge(int n) {
    return '$n waiting for your answer';
  }

  @override
  String get noBots => 'No bots yet.';

  @override
  String get avatarDrawing => 'Drawing a new avatar…';

  @override
  String botsVersion(String version, String computer) {
    return 'Bots $version on $computer';
  }

  @override
  String get actThinking => 'Thinking';

  @override
  String get actWriting => 'Writing the reply';

  @override
  String actRun(String detail) {
    return 'Running $detail';
  }

  @override
  String get actRunBare => 'Running a command';

  @override
  String actRead(String detail) {
    return 'Reading $detail';
  }

  @override
  String get actReadBare => 'Reading a file';

  @override
  String actEdit(String detail) {
    return 'Editing $detail';
  }

  @override
  String get actEditBare => 'Editing a file';

  @override
  String actWrite(String detail) {
    return 'Writing $detail';
  }

  @override
  String get actWriteBare => 'Writing a file';

  @override
  String actFind(String detail) {
    return 'Looking for $detail';
  }

  @override
  String get actFindBare => 'Looking through files';

  @override
  String actSearch(String detail) {
    return 'Searching for “$detail”';
  }

  @override
  String get actSearchBare => 'Searching the web';

  @override
  String actFetch(String detail) {
    return 'Reading $detail';
  }

  @override
  String get actFetchBare => 'Reading a web page';

  @override
  String actDelegate(String detail) {
    return 'Handing work to $detail';
  }

  @override
  String actFollowup(String detail) {
    return 'Writing to task $detail';
  }

  @override
  String get actReport => 'Reporting back';

  @override
  String get actAsk => 'Asking you';

  @override
  String get actDraw => 'Drawing a picture';

  @override
  String actHelper(String detail) {
    return 'Helper: $detail';
  }

  @override
  String get actHelperBare => 'Working with a helper';

  @override
  String actSkill(String detail) {
    return 'Using the skill $detail';
  }

  @override
  String get actSkillBare => 'Loading a skill';

  @override
  String actMemory(String detail) {
    return 'Searching memory for “$detail”';
  }

  @override
  String get actMemoryBare => 'Searching memory';

  @override
  String get actRemember => 'Updating memory';

  @override
  String get actReply => 'Replying in a chat';

  @override
  String actRecall(String detail) {
    return 'Looking up $detail';
  }

  @override
  String get actRecallBare => 'Looking something up';

  @override
  String get actTeam => 'Updating the team';

  @override
  String get actSchedule => 'Scheduling';

  @override
  String get actPlan => 'Updating its plan';

  @override
  String get actJob => 'Checking a background job';

  @override
  String get actOffice => 'Working on a document';

  @override
  String actTool(String detail) {
    return 'Using $detail';
  }

  @override
  String appVersion(String version) {
    return 'App version $version';
  }

  @override
  String get edit => 'Edit';

  @override
  String get saveAnyway => 'Save anyway';

  @override
  String pairWith(String name, String address) {
    return 'Pair with $name at $address';
  }

  @override
  String get newComputer => 'New computer';

  @override
  String get editComputer => 'Edit computer';

  @override
  String get you => 'You';

  @override
  String get scheduler => 'Schedule';

  @override
  String get today => 'Today';

  @override
  String toName(String name) {
    return 'to $name';
  }

  @override
  String get showMore => 'Show more';

  @override
  String get showLess => 'Show less';

  @override
  String get loading => 'Loading…';

  @override
  String get chatFailed => 'The chat could not be read.';

  @override
  String chatEmptyTitle(String name) {
    return 'Say hi to $name';
  }

  @override
  String get chatEmptyBody =>
      'Messages you send land in this bot’s own conversation, where it works on them with its persona, skills and apps.';

  @override
  String get suggestP1 =>
      'Here is what I am working on this week. Help me plan it and hand out the work.';

  @override
  String get suggestP2 =>
      'Ask everyone for a status update and give me a short summary.';

  @override
  String get suggestP3 =>
      'What do you need to know about my business to be useful?';

  @override
  String get suggestB1 =>
      'Introduce yourself: what can you do for me, and what do you need from me?';

  @override
  String get suggestB2 =>
      'Look at what is on your plate and suggest the first thing to do today.';

  @override
  String get suggestB3 =>
      'Show me which of your skills and apps are ready, and which still need setup.';

  @override
  String get workingPlain => 'Working…';

  @override
  String liveTotal(int n, String time) {
    return 'step $n · $time so far';
  }

  @override
  String elapsedS(int s) {
    return '${s}s';
  }

  @override
  String elapsedM(int m, String s) {
    return '${m}m ${s}s';
  }

  @override
  String elapsedH(int h, String m) {
    return '${h}h ${m}m';
  }

  @override
  String get justNow => 'just now';

  @override
  String agoMin(int n) {
    return '$n min ago';
  }

  @override
  String agoHour(int n) {
    return '$n h ago';
  }

  @override
  String agoDay(int n) {
    return '$n d ago';
  }

  @override
  String composer(String handle) {
    return 'Message @$handle';
  }

  @override
  String get replyAction => 'Reply';

  @override
  String replyingTo(String name) {
    return 'Replying to $name';
  }

  @override
  String get cancelReply => 'Cancel the reply';

  @override
  String get threadWord => 'Thread';

  @override
  String get threadReplyOne => '1 reply';

  @override
  String threadReplies(int n) {
    return '$n replies';
  }

  @override
  String threadUnread(int n) {
    return '$n new';
  }

  @override
  String get threadEmpty => 'No replies yet. Replying here quotes this message';

  @override
  String quoteWho(String name) {
    return '$name: ';
  }

  @override
  String get threadComposer => 'Reply in this thread';

  @override
  String get threadRunning => 'Replying…';

  @override
  String get openThread => 'Open the thread';

  @override
  String get movedIn => 'Moved into this thread';

  @override
  String get msgPending => 'Queued';

  @override
  String get msgFailed => 'Not sent';

  @override
  String get resend => 'Send again';

  @override
  String get sendFailed => 'Could not send the message.';

  @override
  String get actionFailed => 'That did not work.';

  @override
  String get listSep => ', ';

  @override
  String viaChannel(String app, String who) {
    return '$app · $who';
  }

  @override
  String notSentChats(String chats) {
    return 'Not sent to any chat: this turn involved several ($chats).';
  }

  @override
  String get deliveredNotSent => 'Not sent to a topic';

  @override
  String get openTask => 'Open task';

  @override
  String get addedToTask => 'Added';

  @override
  String get scheduled => 'Scheduled';

  @override
  String get newTopic => 'New topic';

  @override
  String newTopicDone(String name) {
    return '$name starts a new topic';
  }

  @override
  String topicDivider(String reason) {
    return 'New topic · $reason';
  }

  @override
  String get topicReasonManual => 'started by you';

  @override
  String get topicReasonIdle => 'after a quiet spell';

  @override
  String get topicReasonContext => 'the conversation grew large';

  @override
  String get feishu => 'Feishu';

  @override
  String get deliveredSave => 'Download';

  @override
  String get deliveredShareHint => 'Tap to download and share';

  @override
  String get deliveredGone => 'No longer there: moved or deleted';

  @override
  String get deliveredSaveFailed => 'Could not download it';

  @override
  String get downloading => 'Downloading…';

  @override
  String get copyText => 'Copy text';

  @override
  String imageOf(int n, int count) {
    return 'Image $n of $count';
  }

  @override
  String get attachPhotos => 'Photos';

  @override
  String get attachCamera => 'Camera';

  @override
  String get attachFile => 'Reference a file';

  @override
  String get attachFileHint => 'A file on the computer, by its path';

  @override
  String get imageFailed => 'The image could not be stored';

  @override
  String get imageUnsupported =>
      'Only PNG, JPEG, WebP and GIF images can be sent';

  @override
  String get uploading => 'Uploading…';

  @override
  String get tooManyImages => 'At most 10 images a message';

  @override
  String get tooManyFiles => 'At most 10 files a message';

  @override
  String get photosDenied =>
      'DSH Bots may not read your photos. Allow it in Settings.';

  @override
  String get cameraDenied =>
      'DSH Bots may not use the camera. Allow it in Settings.';

  @override
  String get filePickerSearch => 'Search by file name, or paste a full path';

  @override
  String filePickerIn(String dir) {
    return 'Files in $dir';
  }

  @override
  String get filePickerEmpty => 'No file matches';

  @override
  String get filePickerMore => 'More files match: type more of the name';

  @override
  String get filePickerFailed => 'The files could not be listed';

  @override
  String get send => 'Send';

  @override
  String get removeAttachment => 'Remove';

  @override
  String askTitle(String name) {
    return '$name is asking you';
  }

  @override
  String askNativeTitle(String name) {
    return '$name is waiting for you in the conversation';
  }

  @override
  String get askNativeHint => 'Answer this one in the conversation.';

  @override
  String askApprovalTitle(String name) {
    return '$name is waiting for your approval';
  }

  @override
  String askApprovalTool(String tool) {
    return 'Tool: $tool';
  }

  @override
  String get askApprovalHint =>
      'Allowing it lets this one call go ahead. You can also decide in the conversation.';

  @override
  String get approvalAllowOnce => 'Allow once';

  @override
  String get approvalReject => 'Reject';

  @override
  String askContinued(String name) {
    return '$name went on with other work; your answer still reaches it.';
  }

  @override
  String get askMulti => 'Choose all that apply';

  @override
  String get askOtherPlaceholder => 'Or type your own answer';

  @override
  String get askFreePlaceholder => 'Type your answer';

  @override
  String get askSubmit => 'Submit';

  @override
  String get askFailed => 'The answer could not be sent.';

  @override
  String askForTask(String title) {
    return 'Task: $title';
  }

  @override
  String get needsYouEmpty => 'Nothing waits for you.';

  @override
  String get asksSection => 'Questions and approvals';

  @override
  String get tasksNeeds => 'Tasks that need you';

  @override
  String get stageQuestion => 'Needs your answer';

  @override
  String get stageFailed => 'Failed';

  @override
  String get stageStalled => 'Stuck';

  @override
  String get stageQueued => 'Queued';

  @override
  String get stageWorking => 'Working';

  @override
  String get stageDone => 'Done';

  @override
  String get stageStopped => 'Stopped';

  @override
  String get reportProgress => 'Progress';

  @override
  String get reportDone => 'Done';

  @override
  String get reportBlocked => 'Blocked';

  @override
  String get reportQuestion => 'Question';

  @override
  String get askingChip => 'Asks you';

  @override
  String get approvalChip => 'Needs your approval';

  @override
  String get askedByYou => 'asked by you';

  @override
  String askedBy(String name) {
    return 'asked by $name';
  }

  @override
  String get untitledTask => 'Untitled task';

  @override
  String get taskRetry => 'Retry';

  @override
  String get taskClose => 'Mark done';

  @override
  String get taskStop => 'Stop';

  @override
  String get taskDidStop => 'Task stopped.';

  @override
  String get taskDidRetry => 'Task started again.';

  @override
  String get taskDidClose => 'Task marked done.';

  @override
  String taskStopTitle(String title) {
    return 'Stop “$title”?';
  }

  @override
  String taskStopBody(String name) {
    return '$name stops working on it now. You can retry it later.';
  }

  @override
  String taskCloseTitle(String title) {
    return 'Mark “$title” done?';
  }

  @override
  String taskCloseBody(String name) {
    return '$name stops working on it, and the task counts as done.';
  }

  @override
  String taskStarted(String when) {
    return 'started $when';
  }

  @override
  String get taskReports => 'Reports';

  @override
  String taskNoReports(String name) {
    return 'No report yet. $name reports when it is done, stuck, or has a question.';
  }

  @override
  String get taskAsked => 'What was asked';

  @override
  String get taskMissing =>
      'This task is not available. It may have been archived.';

  @override
  String get taskArchived =>
      'This task is archived. A new message in its chat goes to the dispatcher.';

  @override
  String get taskMessagePlaceholder => 'Add to this task…';

  @override
  String taskAnswerPlaceholder(String name) {
    return 'Answer $name…';
  }

  @override
  String taskMessageSent(String name) {
    return 'Sent to $name.';
  }

  @override
  String get taskTitle => 'Task';

  @override
  String get more => 'More';

  @override
  String get notifications => 'Notifications';

  @override
  String get pushReceive => 'Notifications from this computer';

  @override
  String get pushKindAsks => 'Questions and approvals';

  @override
  String get pushKindTasks => 'Tasks that failed or stalled';

  @override
  String get pushKindMessages => 'Bots\' replies to you';

  @override
  String get pushKindsHint =>
      'Nothing is sent while you are at the computer. What a notification says is encrypted on the computer; only this phone can read it.';

  @override
  String get pushOn => 'On';

  @override
  String get pushOff => 'Off';

  @override
  String get pushLater => 'On from the next connection to this computer';

  @override
  String get pushPermission => 'Notifications for DSH Bots are off in Settings';

  @override
  String get pushOpenSettings => 'Open Settings';

  @override
  String get pushToken =>
      'This phone got no push token. On Android, this build of the app cannot receive notifications.';

  @override
  String get pushRelay =>
      'Could not reach the push relay; trying again at the next connection';

  @override
  String get pushComputer =>
      'The computer did not accept this phone; trying again at the next connection';

  @override
  String get pushUnsupported =>
      'The Bots plugin on this computer has no notifications yet: update it to 0.24 or later';

  @override
  String get pushError =>
      'Something went wrong; trying again at the next connection';

  @override
  String get pushTest => 'Send a test notification';

  @override
  String get pushTestSent => 'Sent. It should arrive in a few seconds.';

  @override
  String get pushTestFailed => 'The computer could not send it';

  @override
  String get needs => 'Requests';

  @override
  String get needsYou => 'Waiting for you';

  @override
  String get needsWorking => 'In progress';

  @override
  String get needsWorkingEmpty => 'Nothing is in progress.';

  @override
  String get needsDone => 'Done';

  @override
  String get needsDoneEmpty => 'Nothing delivered yet.';

  @override
  String needsShowStopped(int n) {
    return 'Show dropped ($n)';
  }

  @override
  String get needsHideStopped => 'Hide dropped';

  @override
  String get needsEmptyTitle => 'No requests yet';

  @override
  String get needsEmptyBody =>
      'File a card with New card, or ask your dispatcher for something in the chat. Each request shows up here as a card, with how far the team got.';

  @override
  String get needsUnavailable => 'Could not load your requests.';

  @override
  String needsWeek(int done, int n, int waiting, int working) {
    return 'This week: $n requests · $done done · $working in progress · $waiting waiting for you';
  }

  @override
  String get needsAllTasks => 'All tasks';

  @override
  String get needStatusWaiting => 'Waiting for you';

  @override
  String get needStatusWorking => 'In progress';

  @override
  String get needStatusFailed => 'Not done';

  @override
  String get needStatusDone => 'Done';

  @override
  String get needStatusStopped => 'Dropped';

  @override
  String get needStatusTodo => 'To do';

  @override
  String needWorkingOf(int done, int total) {
    return '$done/$total done';
  }

  @override
  String needSomeFailed(int n) {
    return '$n of its tasks did not get done';
  }

  @override
  String needSomeStalled(int n) {
    return '$n of its tasks got stuck';
  }

  @override
  String needDelivered(String when) {
    return 'delivered $when';
  }

  @override
  String needAsked(String when) {
    return 'asked $when';
  }

  @override
  String get allNeeds => 'All requests';

  @override
  String get needMissing => 'This request is not available.';

  @override
  String get needYourWords => 'What you said';

  @override
  String get needAutoHint =>
      'Titled with your own words: the dispatcher did not restate it.';

  @override
  String get needResults => 'What was delivered';

  @override
  String get needNoResults => 'Nothing delivered yet.';

  @override
  String get cardNoTasks => 'No tasks yet.';

  @override
  String needTasks(int n) {
    return 'The tasks behind it ($n)';
  }

  @override
  String needQuestion(String name) {
    return '$name asks:';
  }

  @override
  String get needAnswer => 'Answer';

  @override
  String get needRename => 'Rename';

  @override
  String get needRenamed => 'Renamed.';

  @override
  String get needTitleLabel => 'Title';

  @override
  String get needDrop => 'Drop it';

  @override
  String needDropTitle(String title) {
    return 'Drop “$title”?';
  }

  @override
  String get needDropBody =>
      'Its unfinished tasks stop, and it shows as dropped.';

  @override
  String get needDropped => 'Dropped.';

  @override
  String get boardTodo => 'To do';

  @override
  String get allProjects => 'All';

  @override
  String get noProject => 'No project';

  @override
  String get newCard => 'New card';

  @override
  String get cardTitle => 'Title';

  @override
  String get cardTitlePlaceholder => 'What you want, in a line';

  @override
  String get cardDescription => 'Description';

  @override
  String get cardDescriptionHint =>
      'Details, links, what done looks like. The bot that takes it reads all of it.';

  @override
  String get cardAttachments => 'Images and files';

  @override
  String get cardDescriptionPlaceholder => 'Optional';

  @override
  String get cardNoDescription => 'No description.';

  @override
  String get cardProject => 'Project';

  @override
  String get cardAssignee => 'Who takes it';

  @override
  String cardToDispatcher(String name) {
    return '$name (the dispatcher decides)';
  }

  @override
  String get cardDispatcherHint =>
      'The dispatcher reads the card in its chat and hands it to the teammates who fit; their answers show there and on the card.';

  @override
  String get cardDirectHint =>
      'It goes straight to that bot as a task. Its answers show in the dispatcher\'s chat and on the card.';

  @override
  String get cardLater => 'Add to To do';

  @override
  String get cardStart => 'Start';

  @override
  String get cardStarted => 'Started.';

  @override
  String get cardFiled => 'Added to To do.';

  @override
  String cardNotStarted(String reason) {
    return 'Filed, but it did not start: $reason';
  }

  @override
  String get cardMarkDone => 'Mark done';

  @override
  String get cardMarkedDone => 'Marked done.';

  @override
  String cardDoneTitle(String title) {
    return 'Mark “$title” done?';
  }

  @override
  String get cardDoneBody =>
      'Its tasks still under way are closed as done, and their work stops.';

  @override
  String get cardSaved => 'Saved.';

  @override
  String get cardMoved => 'Moved.';

  @override
  String get boardFiled => 'Filed';

  @override
  String get boardAnyTime => 'Any time';

  @override
  String get boardPeriodToday => 'Today';

  @override
  String get boardPeriodWeek => 'This week';

  @override
  String get boardPeriodMonth => 'This month';

  @override
  String get boardPeriodLastMonth => 'Last month';

  @override
  String get boardPeriodCustom => 'Custom';

  @override
  String get boardSearch => 'Search number, title or description';

  @override
  String get boardClear => 'Clear filters';

  @override
  String boardMatches(int n) {
    return 'Matching cards: $n';
  }

  @override
  String get boardNoMatches =>
      'No card matches. Try other words or another period.';

  @override
  String boardArchivedCount(int n) {
    return 'Archived cards: $n';
  }

  @override
  String get boardArchivedEmpty =>
      'Nothing archived yet. A card that is done or dropped can be archived from its page.';

  @override
  String boardShowing(int n) {
    return 'Showing the $n most recently changed cards.';
  }

  @override
  String get boardLoadMore => 'Load more';

  @override
  String get boardArchived => 'Archived';

  @override
  String get boardBack => 'Back to the board';

  @override
  String get cardArchive => 'Archive';

  @override
  String get cardArchiveHint =>
      'Take it off the board. It stays under Archived, where you can search for it, open it and restore it.';

  @override
  String get cardArchivedToast =>
      'Archived. It is under Archived on the board.';

  @override
  String get cardArchived => 'Archived';

  @override
  String get cardRestore => 'Restore';

  @override
  String get cardRestored => 'Back on the board.';

  @override
  String cardFiledWhen(String when) {
    return 'filed $when';
  }

  @override
  String get taskForRequest => 'Its request';

  @override
  String get projectRepo => 'GitHub repository';

  @override
  String get projectRepoHint =>
      'Issues from it (GitHub Issues app) are filed under this project. owner/repo, or its address (GitHub Enterprise too); leave it empty for none.';

  @override
  String get projectRepoPlaceholder =>
      'owner/repo or https://github.example.com/owner/repo';

  @override
  String get cardAfter => 'Starts after';

  @override
  String get cardAfterNone => 'Nothing: now, or when I start it';

  @override
  String get cardAfterHint =>
      'It waits in To do and starts by itself once that card is done, with what it delivered.';

  @override
  String cardStartAfter(String ref) {
    return 'Start after $ref';
  }

  @override
  String cardQueued(String ref) {
    return 'It starts once $ref is done.';
  }

  @override
  String afterWaiting(String refs) {
    return 'After $refs';
  }

  @override
  String afterStuck(String refs) {
    return 'Waits for $refs, which will not get done';
  }

  @override
  String get afterHint =>
      'It starts by itself once these are done, and reads what they delivered.';

  @override
  String get afterStuckHint =>
      'One of them was dropped or did not get done: it will not start by itself. Start it, or wait for others.';

  @override
  String afterFailed(String reason) {
    return 'Did not start: $reason';
  }

  @override
  String afterFailedHint(String reason) {
    return 'They are done, but it did not start: $reason. Once that is fixed it starts by itself; or start it now.';
  }

  @override
  String get afterNoneHint =>
      'Make it start by itself once other cards are done.';

  @override
  String get afterAdd => 'Wait for a card…';

  @override
  String get afterRemove => 'Do not wait for it';

  @override
  String afterThenDispatcher(String name) {
    return 'Then to $name (the dispatcher)';
  }

  @override
  String afterThenBot(String name) {
    return 'Then to $name';
  }

  @override
  String get projects => 'Projects';

  @override
  String get projectsIntro =>
      'File cards under a project to number them (OPC-12), and to give their tasks a folder to work in and a brief to read.';

  @override
  String get projectsEmpty => 'No projects yet.';

  @override
  String get projectNew => 'New project';

  @override
  String projectEditTitle(String key) {
    return 'Edit $key';
  }

  @override
  String get projectName => 'Name';

  @override
  String get projectKey => 'Key';

  @override
  String get projectKeyAuto => 'From the name';

  @override
  String get projectKeyHint =>
      'Cards are numbered with it: OPC-1, OPC-2… 2–6 capital letters or digits.';

  @override
  String get projectDir => 'Folder';

  @override
  String get projectDirHint =>
      'Its tasks work in this folder (Harness adds it as a workspace). Leave it empty for the Bots workspace.';

  @override
  String get projectNoDir => 'No folder: its tasks work in the Bots workspace';

  @override
  String get projectBrief => 'Brief';

  @override
  String get projectBriefHint =>
      'Every task of the project reads it: goals, conventions, links.';

  @override
  String get projectBriefPlaceholder =>
      'What this project is, and how work on it is done';

  @override
  String get projectSaved => 'Project saved.';

  @override
  String get projectRemove => 'Remove project';

  @override
  String projectRemoveTitle(String name) {
    return 'Remove “$name”?';
  }

  @override
  String get projectRemoveBody =>
      'Its cards stay on the board, under no project, and lose their numbers. Tasks under way go on where they are.';

  @override
  String projectRemoved(int n) {
    return 'Removed. $n cards are under no project now.';
  }

  @override
  String get tasks => 'Tasks';

  @override
  String get tasksSub =>
      'Work your bots have taken on. Each task runs in its own conversation, so several move at once.';

  @override
  String get tasksNeedsEmpty => 'Nothing needs you right now.';

  @override
  String get tasksProgress => 'In progress';

  @override
  String get tasksProgressEmpty => 'Nothing is in progress.';

  @override
  String get tasksDone => 'Recently done';

  @override
  String get tasksDoneEmpty => 'Nothing finished yet.';

  @override
  String get tasksUnavailable => 'Could not load the tasks.';

  @override
  String get tasksEmptyTitle => 'No tasks yet';

  @override
  String tasksEmptyBotTitle(String name) {
    return 'No tasks for $name yet';
  }

  @override
  String get tasksEmptyBody =>
      'When the dispatcher hands work to a teammate, it shows up here as a task you can follow, answer and stop.';

  @override
  String get allTasks => 'All tasks';

  @override
  String get taskNoConversation => 'It has not started yet.';

  @override
  String get taskFactBot => 'Bot';

  @override
  String get taskFactAsked => 'Asked by';

  @override
  String get taskFactFrom => 'From';

  @override
  String get taskFactUpdated => 'Last update';

  @override
  String get taskRelated => 'Related tasks';

  @override
  String get taskParent => 'Part of';

  @override
  String taskChildren(int n) {
    return 'Sub-tasks ($n)';
  }

  @override
  String get taskUsage => 'Usage';

  @override
  String get taskNoUsage => 'No model calls yet.';

  @override
  String get save => 'Save';

  @override
  String get close => 'Close';

  @override
  String get allBots => 'All bots';

  @override
  String get filterBot => 'Filter by bot';

  @override
  String get removeImage => 'Remove this image';

  @override
  String get removeFile => 'Remove this file';

  @override
  String get openConversation => 'Open conversation';

  @override
  String get tileRuns => 'Runs';

  @override
  String get tileTokens => 'Tokens';

  @override
  String get tileCost => 'Estimated cost';

  @override
  String get tileCalls => 'Model calls';

  @override
  String get chooseFolder => 'Choose folder…';

  @override
  String get removedBot => 'Removed bot';

  @override
  String get boardTodoEmpty =>
      'Cards you file for later wait here. Long-press one to start it.';

  @override
  String get cardAttachmentsHint =>
      'Photos from this phone, or files on the computer (from the project\'s folder, or the dispatcher\'s without one). They go with the card when it starts.';

  @override
  String get boardPeriodPick => 'Filed';

  @override
  String boardDates(String from, String to) {
    return '$from – $to';
  }

  @override
  String get cardActions => 'What to do with it';

  @override
  String get needMerge => 'Merge into another card';

  @override
  String get needMergeHint =>
      'This card\'s words and tasks join the one you pick, and this card goes away.';

  @override
  String get needMergePick => 'Merge into which card?';

  @override
  String get needMerged => 'Merged.';

  @override
  String needMergeTitle(String target, String title) {
    return 'Merge “$title” into $target?';
  }

  @override
  String get needMergeUnsupported =>
      'This needs a newer Bots on the computer: update Bots, then try again.';

  @override
  String get needMoveTo => 'Move to a project';

  @override
  String get projectDirPhone =>
      'Type the folder\'s full path on the computer (~/ works). Choosing a folder only works in the panel on the computer.';

  @override
  String get openConversationPhone =>
      'A task\'s conversation opens in Harness on the computer, not on the phone.';

  @override
  String get taskOfCard => 'Its card';

  @override
  String taskCost(String amount) {
    return '$amount';
  }

  @override
  String taskTokensValue(String tokens) {
    return '$tokens';
  }

  @override
  String get cardOpenTask => 'Open the task';
}
