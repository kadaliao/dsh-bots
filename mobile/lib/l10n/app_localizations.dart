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

  /// No description provided for @you.
  ///
  /// In en, this message translates to:
  /// **'You'**
  String get you;

  /// No description provided for @scheduler.
  ///
  /// In en, this message translates to:
  /// **'Schedule'**
  String get scheduler;

  /// No description provided for @today.
  ///
  /// In en, this message translates to:
  /// **'Today'**
  String get today;

  /// No description provided for @toName.
  ///
  /// In en, this message translates to:
  /// **'to {name}'**
  String toName(String name);

  /// No description provided for @showMore.
  ///
  /// In en, this message translates to:
  /// **'Show more'**
  String get showMore;

  /// No description provided for @showLess.
  ///
  /// In en, this message translates to:
  /// **'Show less'**
  String get showLess;

  /// No description provided for @loading.
  ///
  /// In en, this message translates to:
  /// **'Loading…'**
  String get loading;

  /// No description provided for @chatFailed.
  ///
  /// In en, this message translates to:
  /// **'The chat could not be read.'**
  String get chatFailed;

  /// No description provided for @chatEmptyTitle.
  ///
  /// In en, this message translates to:
  /// **'Say hi to {name}'**
  String chatEmptyTitle(String name);

  /// No description provided for @chatEmptyBody.
  ///
  /// In en, this message translates to:
  /// **'Messages you send land in this bot’s own conversation, where it works on them with its persona, skills and apps.'**
  String get chatEmptyBody;

  /// No description provided for @suggestP1.
  ///
  /// In en, this message translates to:
  /// **'Here is what I am working on this week. Help me plan it and hand out the work.'**
  String get suggestP1;

  /// No description provided for @suggestP2.
  ///
  /// In en, this message translates to:
  /// **'Ask everyone for a status update and give me a short summary.'**
  String get suggestP2;

  /// No description provided for @suggestP3.
  ///
  /// In en, this message translates to:
  /// **'What do you need to know about my business to be useful?'**
  String get suggestP3;

  /// No description provided for @suggestB1.
  ///
  /// In en, this message translates to:
  /// **'Introduce yourself: what can you do for me, and what do you need from me?'**
  String get suggestB1;

  /// No description provided for @suggestB2.
  ///
  /// In en, this message translates to:
  /// **'Look at what is on your plate and suggest the first thing to do today.'**
  String get suggestB2;

  /// No description provided for @suggestB3.
  ///
  /// In en, this message translates to:
  /// **'Show me which of your skills and apps are ready, and which still need setup.'**
  String get suggestB3;

  /// No description provided for @workingPlain.
  ///
  /// In en, this message translates to:
  /// **'Working…'**
  String get workingPlain;

  /// No description provided for @liveTotal.
  ///
  /// In en, this message translates to:
  /// **'step {n} · {time} so far'**
  String liveTotal(int n, String time);

  /// No description provided for @elapsedS.
  ///
  /// In en, this message translates to:
  /// **'{s}s'**
  String elapsedS(int s);

  /// No description provided for @elapsedM.
  ///
  /// In en, this message translates to:
  /// **'{m}m {s}s'**
  String elapsedM(int m, String s);

  /// No description provided for @elapsedH.
  ///
  /// In en, this message translates to:
  /// **'{h}h {m}m'**
  String elapsedH(int h, String m);

  /// No description provided for @justNow.
  ///
  /// In en, this message translates to:
  /// **'just now'**
  String get justNow;

  /// No description provided for @agoMin.
  ///
  /// In en, this message translates to:
  /// **'{n} min ago'**
  String agoMin(int n);

  /// No description provided for @agoHour.
  ///
  /// In en, this message translates to:
  /// **'{n} h ago'**
  String agoHour(int n);

  /// No description provided for @agoDay.
  ///
  /// In en, this message translates to:
  /// **'{n} d ago'**
  String agoDay(int n);

  /// No description provided for @composer.
  ///
  /// In en, this message translates to:
  /// **'Message @{handle}'**
  String composer(String handle);

  /// No description provided for @replyAction.
  ///
  /// In en, this message translates to:
  /// **'Reply'**
  String get replyAction;

  /// No description provided for @replyingTo.
  ///
  /// In en, this message translates to:
  /// **'Replying to {name}'**
  String replyingTo(String name);

  /// No description provided for @cancelReply.
  ///
  /// In en, this message translates to:
  /// **'Cancel the reply'**
  String get cancelReply;

  /// No description provided for @threadWord.
  ///
  /// In en, this message translates to:
  /// **'Thread'**
  String get threadWord;

  /// No description provided for @threadReplyOne.
  ///
  /// In en, this message translates to:
  /// **'1 reply'**
  String get threadReplyOne;

  /// No description provided for @threadReplies.
  ///
  /// In en, this message translates to:
  /// **'{n} replies'**
  String threadReplies(int n);

  /// No description provided for @threadUnread.
  ///
  /// In en, this message translates to:
  /// **'{n} new'**
  String threadUnread(int n);

  /// No description provided for @threadEmpty.
  ///
  /// In en, this message translates to:
  /// **'No replies yet. Replying here quotes this message'**
  String get threadEmpty;

  /// No description provided for @quoteWho.
  ///
  /// In en, this message translates to:
  /// **'{name}: '**
  String quoteWho(String name);

  /// No description provided for @threadComposer.
  ///
  /// In en, this message translates to:
  /// **'Reply in this thread'**
  String get threadComposer;

  /// No description provided for @threadRunning.
  ///
  /// In en, this message translates to:
  /// **'Replying…'**
  String get threadRunning;

  /// No description provided for @openThread.
  ///
  /// In en, this message translates to:
  /// **'Open the thread'**
  String get openThread;

  /// No description provided for @movedIn.
  ///
  /// In en, this message translates to:
  /// **'Moved into this thread'**
  String get movedIn;

  /// No description provided for @msgPending.
  ///
  /// In en, this message translates to:
  /// **'Queued'**
  String get msgPending;

  /// No description provided for @msgFailed.
  ///
  /// In en, this message translates to:
  /// **'Not sent'**
  String get msgFailed;

  /// No description provided for @resend.
  ///
  /// In en, this message translates to:
  /// **'Send again'**
  String get resend;

  /// No description provided for @sendFailed.
  ///
  /// In en, this message translates to:
  /// **'Could not send the message.'**
  String get sendFailed;

  /// No description provided for @actionFailed.
  ///
  /// In en, this message translates to:
  /// **'That did not work.'**
  String get actionFailed;

  /// No description provided for @listSep.
  ///
  /// In en, this message translates to:
  /// **', '**
  String get listSep;

  /// No description provided for @viaChannel.
  ///
  /// In en, this message translates to:
  /// **'{app} · {who}'**
  String viaChannel(String app, String who);

  /// No description provided for @notSentChats.
  ///
  /// In en, this message translates to:
  /// **'Not sent to any chat: this turn involved several ({chats}).'**
  String notSentChats(String chats);

  /// No description provided for @deliveredNotSent.
  ///
  /// In en, this message translates to:
  /// **'Not sent to a topic'**
  String get deliveredNotSent;

  /// No description provided for @openTask.
  ///
  /// In en, this message translates to:
  /// **'Open task'**
  String get openTask;

  /// No description provided for @addedToTask.
  ///
  /// In en, this message translates to:
  /// **'Added'**
  String get addedToTask;

  /// No description provided for @scheduled.
  ///
  /// In en, this message translates to:
  /// **'Scheduled'**
  String get scheduled;

  /// No description provided for @newTopic.
  ///
  /// In en, this message translates to:
  /// **'New topic'**
  String get newTopic;

  /// No description provided for @newTopicDone.
  ///
  /// In en, this message translates to:
  /// **'{name} starts a new topic'**
  String newTopicDone(String name);

  /// No description provided for @topicDivider.
  ///
  /// In en, this message translates to:
  /// **'New topic · {reason}'**
  String topicDivider(String reason);

  /// No description provided for @topicReasonManual.
  ///
  /// In en, this message translates to:
  /// **'started by you'**
  String get topicReasonManual;

  /// No description provided for @topicReasonIdle.
  ///
  /// In en, this message translates to:
  /// **'after a quiet spell'**
  String get topicReasonIdle;

  /// No description provided for @topicReasonContext.
  ///
  /// In en, this message translates to:
  /// **'the conversation grew large'**
  String get topicReasonContext;

  /// No description provided for @feishu.
  ///
  /// In en, this message translates to:
  /// **'Feishu'**
  String get feishu;

  /// No description provided for @deliveredSave.
  ///
  /// In en, this message translates to:
  /// **'Download'**
  String get deliveredSave;

  /// No description provided for @deliveredShareHint.
  ///
  /// In en, this message translates to:
  /// **'Tap to download and share'**
  String get deliveredShareHint;

  /// No description provided for @deliveredGone.
  ///
  /// In en, this message translates to:
  /// **'No longer there: moved or deleted'**
  String get deliveredGone;

  /// No description provided for @deliveredSaveFailed.
  ///
  /// In en, this message translates to:
  /// **'Could not download it'**
  String get deliveredSaveFailed;

  /// No description provided for @downloading.
  ///
  /// In en, this message translates to:
  /// **'Downloading…'**
  String get downloading;

  /// No description provided for @copyText.
  ///
  /// In en, this message translates to:
  /// **'Copy text'**
  String get copyText;

  /// No description provided for @imageOf.
  ///
  /// In en, this message translates to:
  /// **'Image {n} of {count}'**
  String imageOf(int n, int count);

  /// No description provided for @attachPhotos.
  ///
  /// In en, this message translates to:
  /// **'Photos'**
  String get attachPhotos;

  /// No description provided for @attachCamera.
  ///
  /// In en, this message translates to:
  /// **'Camera'**
  String get attachCamera;

  /// No description provided for @attachFile.
  ///
  /// In en, this message translates to:
  /// **'Reference a file'**
  String get attachFile;

  /// No description provided for @attachFileHint.
  ///
  /// In en, this message translates to:
  /// **'A file on the computer, by its path'**
  String get attachFileHint;

  /// No description provided for @imageFailed.
  ///
  /// In en, this message translates to:
  /// **'The image could not be stored'**
  String get imageFailed;

  /// No description provided for @imageUnsupported.
  ///
  /// In en, this message translates to:
  /// **'Only PNG, JPEG, WebP and GIF images can be sent'**
  String get imageUnsupported;

  /// No description provided for @uploading.
  ///
  /// In en, this message translates to:
  /// **'Uploading…'**
  String get uploading;

  /// No description provided for @tooManyImages.
  ///
  /// In en, this message translates to:
  /// **'At most 10 images a message'**
  String get tooManyImages;

  /// No description provided for @tooManyFiles.
  ///
  /// In en, this message translates to:
  /// **'At most 10 files a message'**
  String get tooManyFiles;

  /// No description provided for @photosDenied.
  ///
  /// In en, this message translates to:
  /// **'DSH Bots may not read your photos. Allow it in Settings.'**
  String get photosDenied;

  /// No description provided for @cameraDenied.
  ///
  /// In en, this message translates to:
  /// **'DSH Bots may not use the camera. Allow it in Settings.'**
  String get cameraDenied;

  /// No description provided for @filePickerSearch.
  ///
  /// In en, this message translates to:
  /// **'Search by file name, or paste a full path'**
  String get filePickerSearch;

  /// No description provided for @filePickerIn.
  ///
  /// In en, this message translates to:
  /// **'Files in {dir}'**
  String filePickerIn(String dir);

  /// No description provided for @filePickerEmpty.
  ///
  /// In en, this message translates to:
  /// **'No file matches'**
  String get filePickerEmpty;

  /// No description provided for @filePickerMore.
  ///
  /// In en, this message translates to:
  /// **'More files match: type more of the name'**
  String get filePickerMore;

  /// No description provided for @filePickerFailed.
  ///
  /// In en, this message translates to:
  /// **'The files could not be listed'**
  String get filePickerFailed;

  /// No description provided for @send.
  ///
  /// In en, this message translates to:
  /// **'Send'**
  String get send;

  /// No description provided for @removeAttachment.
  ///
  /// In en, this message translates to:
  /// **'Remove'**
  String get removeAttachment;

  /// No description provided for @askTitle.
  ///
  /// In en, this message translates to:
  /// **'{name} is asking you'**
  String askTitle(String name);

  /// No description provided for @askNativeTitle.
  ///
  /// In en, this message translates to:
  /// **'{name} is waiting for you in the conversation'**
  String askNativeTitle(String name);

  /// No description provided for @askNativeHint.
  ///
  /// In en, this message translates to:
  /// **'Answer this one in the conversation.'**
  String get askNativeHint;

  /// No description provided for @askApprovalTitle.
  ///
  /// In en, this message translates to:
  /// **'{name} is waiting for your approval'**
  String askApprovalTitle(String name);

  /// No description provided for @askApprovalTool.
  ///
  /// In en, this message translates to:
  /// **'Tool: {tool}'**
  String askApprovalTool(String tool);

  /// No description provided for @askApprovalHint.
  ///
  /// In en, this message translates to:
  /// **'Allowing it lets this one call go ahead. You can also decide in the conversation.'**
  String get askApprovalHint;

  /// No description provided for @approvalAllowOnce.
  ///
  /// In en, this message translates to:
  /// **'Allow once'**
  String get approvalAllowOnce;

  /// No description provided for @approvalReject.
  ///
  /// In en, this message translates to:
  /// **'Reject'**
  String get approvalReject;

  /// No description provided for @askContinued.
  ///
  /// In en, this message translates to:
  /// **'{name} went on with other work; your answer still reaches it.'**
  String askContinued(String name);

  /// No description provided for @askMulti.
  ///
  /// In en, this message translates to:
  /// **'Choose all that apply'**
  String get askMulti;

  /// No description provided for @askOtherPlaceholder.
  ///
  /// In en, this message translates to:
  /// **'Or type your own answer'**
  String get askOtherPlaceholder;

  /// No description provided for @askFreePlaceholder.
  ///
  /// In en, this message translates to:
  /// **'Type your answer'**
  String get askFreePlaceholder;

  /// No description provided for @askSubmit.
  ///
  /// In en, this message translates to:
  /// **'Submit'**
  String get askSubmit;

  /// No description provided for @askFailed.
  ///
  /// In en, this message translates to:
  /// **'The answer could not be sent.'**
  String get askFailed;

  /// No description provided for @askForTask.
  ///
  /// In en, this message translates to:
  /// **'Task: {title}'**
  String askForTask(String title);

  /// No description provided for @needsYouEmpty.
  ///
  /// In en, this message translates to:
  /// **'Nothing waits for you.'**
  String get needsYouEmpty;

  /// No description provided for @asksSection.
  ///
  /// In en, this message translates to:
  /// **'Questions and approvals'**
  String get asksSection;

  /// No description provided for @tasksNeeds.
  ///
  /// In en, this message translates to:
  /// **'Tasks that need you'**
  String get tasksNeeds;

  /// No description provided for @stageQuestion.
  ///
  /// In en, this message translates to:
  /// **'Needs your answer'**
  String get stageQuestion;

  /// No description provided for @stageFailed.
  ///
  /// In en, this message translates to:
  /// **'Failed'**
  String get stageFailed;

  /// No description provided for @stageStalled.
  ///
  /// In en, this message translates to:
  /// **'Stuck'**
  String get stageStalled;

  /// No description provided for @stageQueued.
  ///
  /// In en, this message translates to:
  /// **'Queued'**
  String get stageQueued;

  /// No description provided for @stageWorking.
  ///
  /// In en, this message translates to:
  /// **'Working'**
  String get stageWorking;

  /// No description provided for @stageDone.
  ///
  /// In en, this message translates to:
  /// **'Done'**
  String get stageDone;

  /// No description provided for @stageStopped.
  ///
  /// In en, this message translates to:
  /// **'Stopped'**
  String get stageStopped;

  /// No description provided for @reportProgress.
  ///
  /// In en, this message translates to:
  /// **'Progress'**
  String get reportProgress;

  /// No description provided for @reportDone.
  ///
  /// In en, this message translates to:
  /// **'Done'**
  String get reportDone;

  /// No description provided for @reportBlocked.
  ///
  /// In en, this message translates to:
  /// **'Blocked'**
  String get reportBlocked;

  /// No description provided for @reportQuestion.
  ///
  /// In en, this message translates to:
  /// **'Question'**
  String get reportQuestion;

  /// No description provided for @askingChip.
  ///
  /// In en, this message translates to:
  /// **'Asks you'**
  String get askingChip;

  /// No description provided for @approvalChip.
  ///
  /// In en, this message translates to:
  /// **'Needs your approval'**
  String get approvalChip;

  /// No description provided for @askedByYou.
  ///
  /// In en, this message translates to:
  /// **'asked by you'**
  String get askedByYou;

  /// No description provided for @askedBy.
  ///
  /// In en, this message translates to:
  /// **'asked by {name}'**
  String askedBy(String name);

  /// No description provided for @untitledTask.
  ///
  /// In en, this message translates to:
  /// **'Untitled task'**
  String get untitledTask;

  /// No description provided for @taskRetry.
  ///
  /// In en, this message translates to:
  /// **'Retry'**
  String get taskRetry;

  /// No description provided for @taskClose.
  ///
  /// In en, this message translates to:
  /// **'Mark done'**
  String get taskClose;

  /// No description provided for @taskStop.
  ///
  /// In en, this message translates to:
  /// **'Stop'**
  String get taskStop;

  /// No description provided for @taskDidStop.
  ///
  /// In en, this message translates to:
  /// **'Task stopped.'**
  String get taskDidStop;

  /// No description provided for @taskDidRetry.
  ///
  /// In en, this message translates to:
  /// **'Task started again.'**
  String get taskDidRetry;

  /// No description provided for @taskDidClose.
  ///
  /// In en, this message translates to:
  /// **'Task marked done.'**
  String get taskDidClose;

  /// No description provided for @taskStopTitle.
  ///
  /// In en, this message translates to:
  /// **'Stop “{title}”?'**
  String taskStopTitle(String title);

  /// No description provided for @taskStopBody.
  ///
  /// In en, this message translates to:
  /// **'{name} stops working on it now. You can retry it later.'**
  String taskStopBody(String name);

  /// No description provided for @taskCloseTitle.
  ///
  /// In en, this message translates to:
  /// **'Mark “{title}” done?'**
  String taskCloseTitle(String title);

  /// No description provided for @taskCloseBody.
  ///
  /// In en, this message translates to:
  /// **'{name} stops working on it, and the task counts as done.'**
  String taskCloseBody(String name);

  /// No description provided for @taskStarted.
  ///
  /// In en, this message translates to:
  /// **'started {when}'**
  String taskStarted(String when);

  /// No description provided for @taskReports.
  ///
  /// In en, this message translates to:
  /// **'Reports'**
  String get taskReports;

  /// No description provided for @taskNoReports.
  ///
  /// In en, this message translates to:
  /// **'No report yet. {name} reports when it is done, stuck, or has a question.'**
  String taskNoReports(String name);

  /// No description provided for @taskAsked.
  ///
  /// In en, this message translates to:
  /// **'What was asked'**
  String get taskAsked;

  /// No description provided for @taskMissing.
  ///
  /// In en, this message translates to:
  /// **'This task is not available. It may have been archived.'**
  String get taskMissing;

  /// No description provided for @taskArchived.
  ///
  /// In en, this message translates to:
  /// **'This task is archived. A new message in its chat goes to the dispatcher.'**
  String get taskArchived;

  /// No description provided for @taskMessagePlaceholder.
  ///
  /// In en, this message translates to:
  /// **'Add to this task…'**
  String get taskMessagePlaceholder;

  /// No description provided for @taskAnswerPlaceholder.
  ///
  /// In en, this message translates to:
  /// **'Answer {name}…'**
  String taskAnswerPlaceholder(String name);

  /// No description provided for @taskMessageSent.
  ///
  /// In en, this message translates to:
  /// **'Sent to {name}.'**
  String taskMessageSent(String name);

  /// No description provided for @taskTitle.
  ///
  /// In en, this message translates to:
  /// **'Task'**
  String get taskTitle;

  /// No description provided for @more.
  ///
  /// In en, this message translates to:
  /// **'More'**
  String get more;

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
