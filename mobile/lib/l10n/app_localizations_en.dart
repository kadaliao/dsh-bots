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
}
