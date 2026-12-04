import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:flutter/widgets.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:intl/intl.dart' as intl;

import 'app_localizations_en.dart';
import 'app_localizations_zh.dart';

// ignore_for_file: type=lint

/// Callers can lookup localized strings with an instance of AppLocalizations
/// returned by `AppLocalizations.of(context)`.
///
/// Applications need to include `AppLocalizations.delegate()` in their app's
/// `localizationDelegates` list, and the locales they support in the app's
/// `supportedLocales` list. For example:
///
/// ```dart
/// import 'l10n/app_localizations.dart';
///
/// return MaterialApp(
///   localizationsDelegates: AppLocalizations.localizationsDelegates,
///   supportedLocales: AppLocalizations.supportedLocales,
///   home: MyApplicationHome(),
/// );
/// ```
///
/// ## Update pubspec.yaml
///
/// Please make sure to update your pubspec.yaml to include the following
/// packages:
///
/// ```yaml
/// dependencies:
///   # Internationalization support.
///   flutter_localizations:
///     sdk: flutter
///   intl: any # Use the pinned version from flutter_localizations
///
///   # Rest of dependencies
/// ```
///
/// ## iOS Applications
///
/// iOS applications define key application metadata, including supported
/// locales, in an Info.plist file that is built into the application bundle.
/// To configure the locales supported by your app, you’ll need to edit this
/// file.
///
/// First, open your project’s ios/Runner.xcworkspace Xcode workspace file.
/// Then, in the Project Navigator, open the Info.plist file under the Runner
/// project’s Runner folder.
///
/// Next, select the Information Property List item, select Add Item from the
/// Editor menu, then select Localizations from the pop-up menu.
///
/// Select and expand the newly-created Localizations item then, for each
/// locale your application supports, add a new item and select the locale
/// you wish to add from the pop-up menu in the Value field. This list should
/// be consistent with the languages listed in the AppLocalizations.supportedLocales
/// property.
abstract class AppLocalizations {
  AppLocalizations(String locale)
    : localeName = intl.Intl.canonicalizedLocale(locale.toString());

  final String localeName;

  static AppLocalizations of(BuildContext context) {
    return Localizations.of<AppLocalizations>(context, AppLocalizations)!;
  }

  static const LocalizationsDelegate<AppLocalizations> delegate =
      _AppLocalizationsDelegate();

  /// A list of this localizations delegate along with the default localizations
  /// delegates.
  ///
  /// Returns a list of localizations delegates containing this delegate along with
  /// GlobalMaterialLocalizations.delegate, GlobalCupertinoLocalizations.delegate,
  /// and GlobalWidgetsLocalizations.delegate.
  ///
  /// Additional delegates can be added by appending to this list in
  /// MaterialApp. This list does not have to be used at all if a custom list
  /// of delegates is preferred or required.
  static const List<LocalizationsDelegate<dynamic>> localizationsDelegates =
      <LocalizationsDelegate<dynamic>>[
        delegate,
        GlobalMaterialLocalizations.delegate,
        GlobalCupertinoLocalizations.delegate,
        GlobalWidgetsLocalizations.delegate,
      ];

  /// A list of this localizations delegate's supported locales.
  static const List<Locale> supportedLocales = <Locale>[
    Locale('en'),
    Locale('zh'),
  ];

  /// No description provided for @appTitle.
  ///
  /// In en, this message translates to:
  /// **'DSH Bots'**
  String get appTitle;

  /// No description provided for @tabChat.
  ///
  /// In en, this message translates to:
  /// **'Chat'**
  String get tabChat;

  /// No description provided for @tabWaiting.
  ///
  /// In en, this message translates to:
  /// **'Waiting for you'**
  String get tabWaiting;

  /// No description provided for @tabBoard.
  ///
  /// In en, this message translates to:
  /// **'Board'**
  String get tabBoard;

  /// No description provided for @tabMore.
  ///
  /// In en, this message translates to:
  /// **'More'**
  String get tabMore;

  /// No description provided for @comingSoon.
  ///
  /// In en, this message translates to:
  /// **'This comes in a later version.'**
  String get comingSoon;

  /// No description provided for @computers.
  ///
  /// In en, this message translates to:
  /// **'Computers'**
  String get computers;

  /// No description provided for @addComputer.
  ///
  /// In en, this message translates to:
  /// **'Add a computer'**
  String get addComputer;

  /// No description provided for @noComputers.
  ///
  /// In en, this message translates to:
  /// **'No computer yet. Add the computer that runs DeepSeek Harness with Bots.'**
  String get noComputers;

  /// No description provided for @addViaSsh.
  ///
  /// In en, this message translates to:
  /// **'Over SSH'**
  String get addViaSsh;

  /// No description provided for @addViaSshHint.
  ///
  /// In en, this message translates to:
  /// **'The computer has Remote Login (SSH) on and this phone can reach it: on Tailscale, the same Wi‑Fi or a public address.'**
  String get addViaSshHint;

  /// No description provided for @addViaTailscale.
  ///
  /// In en, this message translates to:
  /// **'Tailscale direct'**
  String get addViaTailscale;

  /// No description provided for @addViaTailscaleHint.
  ///
  /// In en, this message translates to:
  /// **'Scan the code under Settings → Phone in the Bots panel.'**
  String get addViaTailscaleHint;

  /// No description provided for @inUse.
  ///
  /// In en, this message translates to:
  /// **'In use'**
  String get inUse;

  /// No description provided for @useComputer.
  ///
  /// In en, this message translates to:
  /// **'Use'**
  String get useComputer;

  /// No description provided for @remove.
  ///
  /// In en, this message translates to:
  /// **'Remove'**
  String get remove;

  /// No description provided for @removeComputerConfirm.
  ///
  /// In en, this message translates to:
  /// **'Remove {name} from this phone? The keys and tokens kept for it on this phone are deleted too.'**
  String removeComputerConfirm(String name);

  /// No description provided for @cancel.
  ///
  /// In en, this message translates to:
  /// **'Cancel'**
  String get cancel;

  /// No description provided for @computerName.
  ///
  /// In en, this message translates to:
  /// **'Name'**
  String get computerName;

  /// No description provided for @computerNameHint.
  ///
  /// In en, this message translates to:
  /// **'Mac mini at home'**
  String get computerNameHint;

  /// No description provided for @sshHost.
  ///
  /// In en, this message translates to:
  /// **'Address'**
  String get sshHost;

  /// No description provided for @sshHostHint.
  ///
  /// In en, this message translates to:
  /// **'100.x.y.z, mac.local or a domain'**
  String get sshHostHint;

  /// No description provided for @sshPort.
  ///
  /// In en, this message translates to:
  /// **'SSH port'**
  String get sshPort;

  /// No description provided for @sshUser.
  ///
  /// In en, this message translates to:
  /// **'User name'**
  String get sshUser;

  /// No description provided for @authMethod.
  ///
  /// In en, this message translates to:
  /// **'Sign in with'**
  String get authMethod;

  /// No description provided for @authGenerated.
  ///
  /// In en, this message translates to:
  /// **'A key made on this phone'**
  String get authGenerated;

  /// No description provided for @authImported.
  ///
  /// In en, this message translates to:
  /// **'My own private key'**
  String get authImported;

  /// No description provided for @authPassword.
  ///
  /// In en, this message translates to:
  /// **'Password'**
  String get authPassword;

  /// No description provided for @authRestrictedNote.
  ///
  /// In en, this message translates to:
  /// **'Recommended: the key made here can only reach the Bots phone port. A password or your own key can do anything your account can.'**
  String get authRestrictedNote;

  /// No description provided for @generatedKeyTitle.
  ///
  /// In en, this message translates to:
  /// **'Let this phone in'**
  String get generatedKeyTitle;

  /// No description provided for @generatedKeyCommand.
  ///
  /// In en, this message translates to:
  /// **'Run this in Terminal on the computer, signed in as the user above:'**
  String get generatedKeyCommand;

  /// No description provided for @generatedKeyLine.
  ///
  /// In en, this message translates to:
  /// **'Or add this line to ~/.ssh/authorized_keys:'**
  String get generatedKeyLine;

  /// No description provided for @copy.
  ///
  /// In en, this message translates to:
  /// **'Copy'**
  String get copy;

  /// No description provided for @copied.
  ///
  /// In en, this message translates to:
  /// **'Copied'**
  String get copied;

  /// No description provided for @privateKey.
  ///
  /// In en, this message translates to:
  /// **'Private key'**
  String get privateKey;

  /// No description provided for @passphrase.
  ///
  /// In en, this message translates to:
  /// **'Passphrase (leave empty if none)'**
  String get passphrase;

  /// No description provided for @password.
  ///
  /// In en, this message translates to:
  /// **'Password'**
  String get password;

  /// No description provided for @advanced.
  ///
  /// In en, this message translates to:
  /// **'Advanced'**
  String get advanced;

  /// No description provided for @dataFolder.
  ///
  /// In en, this message translates to:
  /// **'Harness data folder'**
  String get dataFolder;

  /// No description provided for @dataFolderHelp.
  ///
  /// In en, this message translates to:
  /// **'Relative to the home folder. Change it only if Harness runs with DSH_HOME.'**
  String get dataFolderHelp;

  /// No description provided for @phonePort.
  ///
  /// In en, this message translates to:
  /// **'Phone port'**
  String get phonePort;

  /// No description provided for @phonePortHelp.
  ///
  /// In en, this message translates to:
  /// **'The port under Settings → Phone in the panel: 7878 unless you changed it.'**
  String get phonePortHelp;

  /// No description provided for @fieldRequired.
  ///
  /// In en, this message translates to:
  /// **'Fill this in'**
  String get fieldRequired;

  /// No description provided for @fieldBadPort.
  ///
  /// In en, this message translates to:
  /// **'A port is a number from 1 to 65535'**
  String get fieldBadPort;

  /// No description provided for @fieldBadFolder.
  ///
  /// In en, this message translates to:
  /// **'Only letters, digits and . _ - / ~'**
  String get fieldBadFolder;

  /// No description provided for @fieldBadKey.
  ///
  /// In en, this message translates to:
  /// **'This is not a private key this app can read'**
  String get fieldBadKey;

  /// No description provided for @connectAndSave.
  ///
  /// In en, this message translates to:
  /// **'Connect and save'**
  String get connectAndSave;

  /// No description provided for @connecting.
  ///
  /// In en, this message translates to:
  /// **'Connecting…'**
  String get connecting;

  /// No description provided for @pairTitle.
  ///
  /// In en, this message translates to:
  /// **'Pair over Tailscale'**
  String get pairTitle;

  /// No description provided for @scanCode.
  ///
  /// In en, this message translates to:
  /// **'Point the camera at the code in the panel'**
  String get scanCode;

  /// No description provided for @pasteLink.
  ///
  /// In en, this message translates to:
  /// **'Or paste the link'**
  String get pasteLink;

  /// No description provided for @phoneName.
  ///
  /// In en, this message translates to:
  /// **'This phone\'s name'**
  String get phoneName;

  /// No description provided for @phoneNameHelp.
  ///
  /// In en, this message translates to:
  /// **'Shown in the panel\'s list of phones'**
  String get phoneNameHelp;

  /// No description provided for @pair.
  ///
  /// In en, this message translates to:
  /// **'Pair'**
  String get pair;

  /// No description provided for @badLink.
  ///
  /// In en, this message translates to:
  /// **'This is not a DSH Bots pairing link.'**
  String get badLink;

  /// No description provided for @pairExpired.
  ///
  /// In en, this message translates to:
  /// **'The code has expired (it lasts 5 minutes). Make a new one in the panel.'**
  String get pairExpired;

  /// No description provided for @pairInvalid.
  ///
  /// In en, this message translates to:
  /// **'The code was not accepted; it may have been used already. Make a new one in the panel.'**
  String get pairInvalid;

  /// No description provided for @pairTooMany.
  ///
  /// In en, this message translates to:
  /// **'Too many tries. Wait a minute, then make a new code.'**
  String get pairTooMany;

  /// No description provided for @cameraUnavailable.
  ///
  /// In en, this message translates to:
  /// **'The camera is not available. Paste the link instead, or allow the camera in Settings.'**
  String get cameraUnavailable;

  /// No description provided for @errSshUnreachable.
  ///
  /// In en, this message translates to:
  /// **'Can\'t reach SSH at {host}:{port}. Is the computer on, and can this phone reach it (Tailscale on, same network)?'**
  String errSshUnreachable(String host, String port);

  /// No description provided for @errSshAuth.
  ///
  /// In en, this message translates to:
  /// **'The computer refused the sign-in: the user name, password or key is wrong, or the key\'s line is not in ~/.ssh/authorized_keys yet.'**
  String get errSshAuth;

  /// No description provided for @errHostKeyChanged.
  ///
  /// In en, this message translates to:
  /// **'This computer\'s SSH fingerprint changed (it was {old}, now {now}). If you reinstalled it or it is another computer now, remove it and add it again; otherwise something may be posing as it, so don\'t connect.'**
  String errHostKeyChanged(String old, String now);

  /// No description provided for @errNoDiscovery.
  ///
  /// In en, this message translates to:
  /// **'{path} is not on the computer. Harness may not be running, or Bots is older than 0.24.'**
  String errNoDiscovery(String path);

  /// No description provided for @errPhoneOff.
  ///
  /// In en, this message translates to:
  /// **'Over SSH is switched off on this computer, under Settings → Phone in the panel. Switch it on and try again.'**
  String get errPhoneOff;

  /// No description provided for @errPortRefused.
  ///
  /// In en, this message translates to:
  /// **'Nothing answers on the computer\'s phone port 127.0.0.1:{port}. Harness may have just quit: open it and try again.'**
  String errPortRefused(String port);

  /// No description provided for @errForwardProhibited.
  ///
  /// In en, this message translates to:
  /// **'This key may only reach 127.0.0.1:{port}, and the phone port on the computer is another one (taken, or changed). Look under Settings → Phone in the panel.'**
  String errForwardProhibited(String port);

  /// No description provided for @errUnauthorizedSsh.
  ///
  /// In en, this message translates to:
  /// **'The computer did not accept the token; Harness may have just restarted. Try again.'**
  String get errUnauthorizedSsh;

  /// No description provided for @errUnauthorizedDevice.
  ///
  /// In en, this message translates to:
  /// **'This phone was removed in the panel. Pair it again.'**
  String get errUnauthorizedDevice;

  /// No description provided for @errForbidden.
  ///
  /// In en, this message translates to:
  /// **'The computer refused the request: it looked like a browser\'s, or the address is not one it serves.'**
  String get errForbidden;

  /// No description provided for @errBotsTooOld.
  ///
  /// In en, this message translates to:
  /// **'Bots on the computer is too old for this app (phone API {have}, this app needs {need}). Update Bots in Harness.'**
  String errBotsTooOld(String have, String need);

  /// No description provided for @errTailscaleUnreachable.
  ///
  /// In en, this message translates to:
  /// **'Can\'t reach {host}:{port}. Is Tailscale on on this phone, and is Tailscale direct on under Settings → Phone in the panel?'**
  String errTailscaleUnreachable(String host, String port);

  /// No description provided for @errDropped.
  ///
  /// In en, this message translates to:
  /// **'The connection dropped.'**
  String get errDropped;

  /// No description provided for @errOther.
  ///
  /// In en, this message translates to:
  /// **'Something went wrong: {detail}'**
  String errOther(String detail);

  /// No description provided for @retry.
  ///
  /// In en, this message translates to:
  /// **'Try again'**
  String get retry;

  /// No description provided for @dispatcher.
  ///
  /// In en, this message translates to:
  /// **'Dispatcher'**
  String get dispatcher;

  /// No description provided for @otherBots.
  ///
  /// In en, this message translates to:
  /// **'Other'**
  String get otherBots;

  /// No description provided for @teamLead.
  ///
  /// In en, this message translates to:
  /// **'Lead'**
  String get teamLead;

  /// No description provided for @statusRunning.
  ///
  /// In en, this message translates to:
  /// **'Working'**
  String get statusRunning;

  /// No description provided for @statusIdle.
  ///
  /// In en, this message translates to:
  /// **'Idle'**
  String get statusIdle;

  /// No description provided for @statusOffline.
  ///
  /// In en, this message translates to:
  /// **'Offline'**
  String get statusOffline;

  /// No description provided for @askingBadge.
  ///
  /// In en, this message translates to:
  /// **'{n} waiting for your answer'**
  String askingBadge(int n);

  /// No description provided for @noBots.
  ///
  /// In en, this message translates to:
  /// **'No bots yet.'**
  String get noBots;

  /// No description provided for @avatarDrawing.
  ///
  /// In en, this message translates to:
  /// **'Drawing a new avatar…'**
  String get avatarDrawing;

  /// No description provided for @botsVersion.
  ///
  /// In en, this message translates to:
  /// **'Bots {version} on {computer}'**
  String botsVersion(String version, String computer);

  /// No description provided for @actThinking.
  ///
  /// In en, this message translates to:
  /// **'Thinking'**
  String get actThinking;

  /// No description provided for @actWriting.
  ///
  /// In en, this message translates to:
  /// **'Writing the reply'**
  String get actWriting;

  /// No description provided for @actRun.
  ///
  /// In en, this message translates to:
  /// **'Running {detail}'**
  String actRun(String detail);

  /// No description provided for @actRunBare.
  ///
  /// In en, this message translates to:
  /// **'Running a command'**
  String get actRunBare;

  /// No description provided for @actRead.
  ///
  /// In en, this message translates to:
  /// **'Reading {detail}'**
  String actRead(String detail);

  /// No description provided for @actReadBare.
  ///
  /// In en, this message translates to:
  /// **'Reading a file'**
  String get actReadBare;

  /// No description provided for @actEdit.
  ///
  /// In en, this message translates to:
  /// **'Editing {detail}'**
  String actEdit(String detail);

  /// No description provided for @actEditBare.
  ///
  /// In en, this message translates to:
  /// **'Editing a file'**
  String get actEditBare;

  /// No description provided for @actWrite.
  ///
  /// In en, this message translates to:
  /// **'Writing {detail}'**
  String actWrite(String detail);

  /// No description provided for @actWriteBare.
  ///
  /// In en, this message translates to:
  /// **'Writing a file'**
  String get actWriteBare;

  /// No description provided for @actFind.
  ///
  /// In en, this message translates to:
  /// **'Looking for {detail}'**
  String actFind(String detail);

  /// No description provided for @actFindBare.
  ///
  /// In en, this message translates to:
  /// **'Looking through files'**
  String get actFindBare;

  /// No description provided for @actSearch.
  ///
  /// In en, this message translates to:
  /// **'Searching for “{detail}”'**
  String actSearch(String detail);

  /// No description provided for @actSearchBare.
  ///
  /// In en, this message translates to:
  /// **'Searching the web'**
  String get actSearchBare;

  /// No description provided for @actFetch.
  ///
  /// In en, this message translates to:
  /// **'Reading {detail}'**
  String actFetch(String detail);

  /// No description provided for @actFetchBare.
  ///
  /// In en, this message translates to:
  /// **'Reading a web page'**
  String get actFetchBare;

  /// No description provided for @actDelegate.
  ///
  /// In en, this message translates to:
  /// **'Handing work to {detail}'**
  String actDelegate(String detail);

  /// No description provided for @actFollowup.
  ///
  /// In en, this message translates to:
  /// **'Writing to task {detail}'**
  String actFollowup(String detail);

  /// No description provided for @actReport.
  ///
  /// In en, this message translates to:
  /// **'Reporting back'**
  String get actReport;

  /// No description provided for @actAsk.
  ///
  /// In en, this message translates to:
  /// **'Asking you'**
  String get actAsk;

  /// No description provided for @actDraw.
  ///
  /// In en, this message translates to:
  /// **'Drawing a picture'**
  String get actDraw;

  /// No description provided for @actHelper.
  ///
  /// In en, this message translates to:
  /// **'Helper: {detail}'**
  String actHelper(String detail);

  /// No description provided for @actHelperBare.
  ///
  /// In en, this message translates to:
  /// **'Working with a helper'**
  String get actHelperBare;

  /// No description provided for @actSkill.
  ///
  /// In en, this message translates to:
  /// **'Using the skill {detail}'**
  String actSkill(String detail);

  /// No description provided for @actSkillBare.
  ///
  /// In en, this message translates to:
  /// **'Loading a skill'**
  String get actSkillBare;

  /// No description provided for @actMemory.
  ///
  /// In en, this message translates to:
  /// **'Searching memory for “{detail}”'**
  String actMemory(String detail);

  /// No description provided for @actMemoryBare.
  ///
  /// In en, this message translates to:
  /// **'Searching memory'**
  String get actMemoryBare;

  /// No description provided for @actRemember.
  ///
  /// In en, this message translates to:
  /// **'Updating memory'**
  String get actRemember;

  /// No description provided for @actReply.
  ///
  /// In en, this message translates to:
  /// **'Replying in a chat'**
  String get actReply;

  /// No description provided for @actRecall.
  ///
  /// In en, this message translates to:
  /// **'Looking up {detail}'**
  String actRecall(String detail);

  /// No description provided for @actRecallBare.
  ///
  /// In en, this message translates to:
  /// **'Looking something up'**
  String get actRecallBare;

  /// No description provided for @actTeam.
  ///
  /// In en, this message translates to:
  /// **'Updating the team'**
  String get actTeam;

  /// No description provided for @actSchedule.
  ///
  /// In en, this message translates to:
  /// **'Scheduling'**
  String get actSchedule;

  /// No description provided for @actPlan.
  ///
  /// In en, this message translates to:
  /// **'Updating its plan'**
  String get actPlan;

  /// No description provided for @actJob.
  ///
  /// In en, this message translates to:
  /// **'Checking a background job'**
  String get actJob;

  /// No description provided for @actOffice.
  ///
  /// In en, this message translates to:
  /// **'Working on a document'**
  String get actOffice;

  /// No description provided for @actTool.
  ///
  /// In en, this message translates to:
  /// **'Using {detail}'**
  String actTool(String detail);

  /// No description provided for @appVersion.
  ///
  /// In en, this message translates to:
  /// **'App version {version}'**
  String appVersion(String version);

  /// No description provided for @edit.
  ///
  /// In en, this message translates to:
  /// **'Edit'**
  String get edit;

  /// No description provided for @saveAnyway.
  ///
  /// In en, this message translates to:
  /// **'Save anyway'**
  String get saveAnyway;

  /// No description provided for @pairWith.
  ///
  /// In en, this message translates to:
  /// **'Pair with {name} at {address}'**
  String pairWith(String name, String address);

  /// No description provided for @newComputer.
  ///
  /// In en, this message translates to:
  /// **'New computer'**
  String get newComputer;

  /// No description provided for @editComputer.
  ///
  /// In en, this message translates to:
  /// **'Edit computer'**
  String get editComputer;

  /// No description provided for @notifications.
  ///
  /// In en, this message translates to:
  /// **'Notifications'**
  String get notifications;

  /// No description provided for @pushReceive.
  ///
  /// In en, this message translates to:
  /// **'Notifications from this computer'**
  String get pushReceive;

  /// No description provided for @pushKindAsks.
  ///
  /// In en, this message translates to:
  /// **'Questions and approvals'**
  String get pushKindAsks;

  /// No description provided for @pushKindTasks.
  ///
  /// In en, this message translates to:
  /// **'Tasks that failed or stalled'**
  String get pushKindTasks;

  /// No description provided for @pushKindMessages.
  ///
  /// In en, this message translates to:
  /// **'Bots\' replies to you'**
  String get pushKindMessages;

  /// No description provided for @pushKindsHint.
  ///
  /// In en, this message translates to:
  /// **'Nothing is sent while you are at the computer. What a notification says is encrypted on the computer; only this phone can read it.'**
  String get pushKindsHint;

  /// No description provided for @pushOn.
  ///
  /// In en, this message translates to:
  /// **'On'**
  String get pushOn;

  /// No description provided for @pushOff.
  ///
  /// In en, this message translates to:
  /// **'Off'**
  String get pushOff;

  /// No description provided for @pushLater.
  ///
  /// In en, this message translates to:
  /// **'On from the next connection to this computer'**
  String get pushLater;

  /// No description provided for @pushPermission.
  ///
  /// In en, this message translates to:
  /// **'Notifications for DSH Bots are off in Settings'**
  String get pushPermission;

  /// No description provided for @pushOpenSettings.
  ///
  /// In en, this message translates to:
  /// **'Open Settings'**
  String get pushOpenSettings;

  /// No description provided for @pushToken.
  ///
  /// In en, this message translates to:
  /// **'This phone got no push token. On Android, this build of the app cannot receive notifications.'**
  String get pushToken;

  /// No description provided for @pushRelay.
  ///
  /// In en, this message translates to:
  /// **'Could not reach the push relay; trying again at the next connection'**
  String get pushRelay;

  /// No description provided for @pushComputer.
  ///
  /// In en, this message translates to:
  /// **'The computer did not accept this phone; trying again at the next connection'**
  String get pushComputer;

  /// No description provided for @pushUnsupported.
  ///
  /// In en, this message translates to:
  /// **'The Bots plugin on this computer has no notifications yet: update it to 0.24 or later'**
  String get pushUnsupported;

  /// No description provided for @pushError.
  ///
  /// In en, this message translates to:
  /// **'Something went wrong; trying again at the next connection'**
  String get pushError;

  /// No description provided for @pushTest.
  ///
  /// In en, this message translates to:
  /// **'Send a test notification'**
  String get pushTest;

  /// No description provided for @pushTestSent.
  ///
  /// In en, this message translates to:
  /// **'Sent. It should arrive in a few seconds.'**
  String get pushTestSent;

  /// No description provided for @pushTestFailed.
  ///
  /// In en, this message translates to:
  /// **'The computer could not send it'**
  String get pushTestFailed;
}

class _AppLocalizationsDelegate
    extends LocalizationsDelegate<AppLocalizations> {
  const _AppLocalizationsDelegate();

  @override
  Future<AppLocalizations> load(Locale locale) {
    return SynchronousFuture<AppLocalizations>(lookupAppLocalizations(locale));
  }

  @override
  bool isSupported(Locale locale) =>
      <String>['en', 'zh'].contains(locale.languageCode);

  @override
  bool shouldReload(_AppLocalizationsDelegate old) => false;
}

AppLocalizations lookupAppLocalizations(Locale locale) {
  // Lookup logic when only language code is specified.
  switch (locale.languageCode) {
    case 'en':
      return AppLocalizationsEn();
    case 'zh':
      return AppLocalizationsZh();
  }

  throw FlutterError(
    'AppLocalizations.delegate failed to load unsupported locale "$locale". This is likely '
    'an issue with the localizations generation tool. Please file an issue '
    'on GitHub with a reproducible sample app and the gen-l10n configuration '
    'that was used.',
  );
}
