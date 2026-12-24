// Riverpod state for Android in-app updates: launch check (at most once a day), manual check, download with progress
// and cancellation, "Install unknown apps" permission handoff (including process restart), and stale APK cleanup.
import 'dart:async';
import 'dart:io';

import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../core/clock.dart';
import '../core/stores.dart';
import '../core/update.dart';
import '../ui/home.dart';
import 'providers.dart';

/// Platform updater (null on iOS and desktop tests unless overridden).
final nativeUpdaterProvider = Provider<NativeUpdater?>((ref) => platformUpdater());

final updateStoreProvider = Provider<UpdateStore>((ref) => UpdateStore(ref.watch(prefsProvider)));

final updateServiceProvider = Provider<AppUpdateService>((ref) => AppUpdateService());

/// The running app's version. Overridden in tests.
final appVersionProvider = Provider<String>((ref) => kAppVersion);

/// Current time for update throttling and snooze expiry. Overridden in tests.
final updateClockProvider = Provider<DateTime Function()>((ref) => appNow);

enum UpdatePhase {
  idle,
  checking,
  upToDate,
  available,
  downloading,
  needsPermission,
  readyToInstall,
  error,
}

class UpdateView {
  const UpdateView({
    this.phase = UpdatePhase.idle,
    this.offer,
    this.apkPath,
    this.received = 0,
    this.total = 0,
    this.error,
    this.manual = false,
    this.awaitingPermission = false,
    this.promptToken = 0,
  });

  final UpdatePhase phase;
  final AppRelease? offer;
  final String? apkPath;
  final int received;
  final int total;
  final UpdateException? error;
  final bool manual;
  final bool awaitingPermission;

  /// Incremented whenever the UI should automatically open the update sheet (a new non-snoozed/non-skipped release
  /// from an automatic check, or resuming an already-downloaded APK after an Android permission restart).
  final int promptToken;

  double? get progress => total > 0 ? (received / total).clamp(0.0, 1.0) : null;

  bool get busy => phase == UpdatePhase.checking || phase == UpdatePhase.downloading;

  UpdateView copyWith({
    UpdatePhase? phase,
    AppRelease? offer,
    bool clearOffer = false,
    String? apkPath,
    bool clearApkPath = false,
    int? received,
    int? total,
    UpdateException? error,
    bool clearError = false,
    bool? manual,
    bool? awaitingPermission,
    int? promptToken,
  }) =>
      UpdateView(
        phase: phase ?? this.phase,
        offer: clearOffer ? null : (offer ?? this.offer),
        apkPath: clearApkPath ? null : (apkPath ?? this.apkPath),
        received: received ?? this.received,
        total: total ?? this.total,
        error: clearError ? null : (error ?? this.error),
        manual: manual ?? this.manual,
        awaitingPermission: awaitingPermission ?? this.awaitingPermission,
        promptToken: promptToken ?? this.promptToken,
      );
}

class UpdateNotifier extends Notifier<UpdateView> {
  bool _started = false;
  DownloadCancel? _cancel;

  @override
  UpdateView build() {
    ref.onDispose(() {
      _cancel?.cancel();
      _cancel = null;
    });
    return const UpdateView();
  }

  NativeUpdater? get _native => ref.read(nativeUpdaterProvider);
  UpdateStore get _store => ref.read(updateStoreProvider);
  AppUpdateService get _service => ref.read(updateServiceProvider);
  String get _currentVersion => ref.read(appVersionProvider);
  DateTime Function() get _now => ref.read(updateClockProvider);

  /// Runs once on app launch: cleans up installed/stale APKs, resumes an install interrupted by Android's
  /// unknown-sources permission restart, and checks GitHub at most once a day without disturbing the user on errors.
  Future<void> start() async {
    final native = _native;
    if (native == null || _started) return;
    _started = true;

    final prefs = await _store.load();
    if (!ref.mounted) return;

    final resumed = await _reconcilePending(prefs, native);
    if (!ref.mounted || resumed) return;

    final nowMs = _now().millisecondsSinceEpoch;
    if (prefs.lastCheckedAt > 0 && nowMs - prefs.lastCheckedAt < kAutoCheckInterval.inMilliseconds) return;

    try {
      final latest = await _service.fetchLatest(_currentVersion);
      if (!ref.mounted) return;
      await _store.setLastCheckedAt(_now().millisecondsSinceEpoch);
      if (!ref.mounted || latest == null) return;
      if (prefs.skippedVersion == latest.version) return;
      if (prefs.snoozedVersion == latest.version && nowMs < prefs.snoozedUntil) return;
      // Do not clobber a manual check or download that started meanwhile.
      if (state.phase != UpdatePhase.idle) return;
      state = UpdateView(phase: UpdatePhase.available, offer: latest, promptToken: state.promptToken + 1);
    } catch (_) {
      // Automatic checks fail quietly.
    }
  }

  /// Checks any persisted downloaded APK: cleans up once installed (version <= current), or resumes installation if
  /// the OS restarted the app after granting "Install unknown apps". Returns true when an install was resumed.
  Future<bool> _reconcilePending(UpdatePrefs prefs, NativeUpdater native) async {
    final pending = PendingUpdate.fromJson(prefs.pending);
    if (pending == null) {
      await _service.cleanupCache();
      return false;
    }
    if (compareVersions(pending.release.version, _currentVersion) <= 0) {
      await _store.setPending(null);
      await _service.cleanupCache();
      return false;
    }

    final file = File(pending.filePath);
    final valid = await _service.verifyApkFile(file, expectedSize: pending.release.size, expectedSha256: pending.release.sha256);
    if (!ref.mounted) return false;
    if (!valid) {
      await _store.setPending(null);
      await _service.cleanupCache();
      return false;
    }

    final keepName = file.uri.pathSegments.isEmpty ? null : file.uri.pathSegments.last;
    await _service.cleanupCache(keepFileName: keepName);
    if (!ref.mounted) return false;

    if (!pending.awaitingPermission) return false;
    final allowed = await native.canInstall();
    if (!ref.mounted) return false;
    // Clear the flag either way so we do not loop if the user declined permission or cancels the installer.
    await _store.setPending(pending.copyWith(awaitingPermission: false).toJson());
    if (!ref.mounted) return false;
    if (!allowed) return false;

    state = UpdateView(
      phase: UpdatePhase.readyToInstall,
      offer: pending.release,
      apkPath: pending.filePath,
      promptToken: state.promptToken + 1,
    );
    final launched = await native.installApk(pending.filePath);
    if (!ref.mounted) return true;
    if (!launched) {
      state = state.copyWith(phase: UpdatePhase.error, error: const UpdateException(UpdateErrorKind.install));
    }
    return true;
  }

  /// Manual check from the More tab: always hits GitHub, ignores Later/Skip, and reports up-to-date or failure clearly.
  Future<UpdateView> checkManually() async {
    final native = _native;
    if (native == null) return state;
    if (state.phase == UpdatePhase.downloading) return state;

    state = state.copyWith(phase: UpdatePhase.checking, manual: true, clearError: true);
    try {
      final latest = await _service.fetchLatest(_currentVersion);
      if (!ref.mounted) return state;
      await _store.setLastCheckedAt(_now().millisecondsSinceEpoch);
      if (!ref.mounted) return state;
      if (latest == null) {
        state = UpdateView(phase: UpdatePhase.upToDate, manual: true, promptToken: state.promptToken);
        return state;
      }
      state = UpdateView(
        phase: UpdatePhase.available,
        offer: latest,
        manual: true,
        promptToken: state.promptToken,
      );
      return state;
    } on UpdateException catch (e) {
      if (!ref.mounted) return state;
      state = UpdateView(phase: UpdatePhase.error, error: e, manual: true, promptToken: state.promptToken);
      return state;
    } catch (e) {
      if (!ref.mounted) return state;
      state = UpdateView(phase: UpdatePhase.error, error: UpdateException(UpdateErrorKind.network, '$e'), manual: true, promptToken: state.promptToken);
      return state;
    }
  }

  /// Snoozes the offered version for 24 hours (automatic checks only).
  Future<void> later() async {
    final offer = state.offer;
    if (offer == null || state.phase == UpdatePhase.downloading) return;
    await _store.snooze(offer.version, _now().millisecondsSinceEpoch + kUpdateSnoozeDuration.inMilliseconds);
    if (ref.mounted) state = UpdateView(promptToken: state.promptToken);
  }

  /// Skips the offered version until a newer one is published (automatic checks only).
  Future<void> skip() async {
    final offer = state.offer;
    if (offer == null || state.phase == UpdatePhase.downloading) return;
    await _store.skip(offer.version);
    if (ref.mounted) state = UpdateView(promptToken: state.promptToken);
  }

  /// Downloads (or reuses a verified cached copy of) the offered APK and launches the installer (or asks for permission).
  Future<void> startUpdate() async {
    final native = _native;
    final offer = state.offer;
    if (native == null || offer == null || state.phase == UpdatePhase.downloading) return;

    final cancel = DownloadCancel();
    _cancel = cancel;
    state = state.copyWith(
      phase: UpdatePhase.downloading,
      received: 0,
      total: offer.size,
      clearError: true,
      awaitingPermission: false,
    );

    var lastProgressAt = 0;
    try {
      final downloaded = await _service.downloadApk(
        offer,
        currentVersion: _currentVersion,
        cancel: cancel,
        onProgress: (received, total) {
          if (!ref.mounted || cancel.isCancelled || state.phase != UpdatePhase.downloading) return;
          final nowMs = DateTime.now().millisecondsSinceEpoch;
          if (received > 0 && (total <= 0 || received < total) && nowMs - lastProgressAt < 100) return;
          lastProgressAt = nowMs;
          state = state.copyWith(received: received, total: total);
        },
      );
      if (identical(_cancel, cancel)) _cancel = null;
      if (!ref.mounted) return;
      final resolvedOffer = offer.copyWith(sha256: downloaded.sha256, size: downloaded.size);
      await _store.setPending(PendingUpdate(release: resolvedOffer, filePath: downloaded.file.path).toJson());
      if (!ref.mounted) return;
      await _installOrAskPermission(resolvedOffer, downloaded.file.path, native);
    } on UpdateException catch (e) {
      if (identical(_cancel, cancel)) _cancel = null;
      if (!ref.mounted) return;
      if (e.kind == UpdateErrorKind.cancelled) {
        state = state.copyWith(phase: UpdatePhase.available, received: 0, clearError: true);
      } else {
        state = state.copyWith(phase: UpdatePhase.error, error: e, promptToken: state.promptToken + 1);
      }
    } catch (e) {
      if (identical(_cancel, cancel)) _cancel = null;
      if (!ref.mounted) return;
      state = state.copyWith(
        phase: UpdatePhase.error,
        error: UpdateException(UpdateErrorKind.network, '$e'),
        promptToken: state.promptToken + 1,
      );
    }
  }

  void cancelDownload() {
    _cancel?.cancel();
  }

  Future<void> _installOrAskPermission(AppRelease offer, String path, NativeUpdater native) async {
    final allowed = await native.canInstall();
    if (!ref.mounted) return;
    if (!allowed) {
      state = state.copyWith(
        phase: UpdatePhase.needsPermission,
        offer: offer,
        apkPath: path,
        clearError: true,
        awaitingPermission: false,
        promptToken: state.promptToken + 1,
      );
      return;
    }
    state = state.copyWith(
      phase: UpdatePhase.readyToInstall,
      offer: offer,
      apkPath: path,
      clearError: true,
      awaitingPermission: false,
    );
    final launched = await native.installApk(path);
    if (!ref.mounted) return;
    if (!launched) {
      state = state.copyWith(phase: UpdatePhase.error, error: const UpdateException(UpdateErrorKind.install));
    }
  }

  /// Sends the user to Android's "Install unknown apps" settings page and marks the pending APK so returning (or
  /// restarting after the OS kills the process) continues installation directly.
  Future<void> openInstallSettings() async {
    final native = _native;
    final offer = state.offer;
    final path = state.apkPath;
    if (native == null || offer == null || path == null) return;
    await _store.setPending(PendingUpdate(release: offer, filePath: path, awaitingPermission: true).toJson());
    if (!ref.mounted) return;
    state = state.copyWith(awaitingPermission: true, clearError: true);
    final opened = await native.openInstallSettings();
    if (!ref.mounted) return;
    if (!opened) {
      await _store.setPending(PendingUpdate(release: offer, filePath: path, awaitingPermission: false).toJson());
      if (ref.mounted) {
        state = state.copyWith(
          phase: UpdatePhase.error,
          awaitingPermission: false,
          error: const UpdateException(UpdateErrorKind.install),
        );
      }
    }
  }

  /// Called from [LifecycleGate] when the app returns to the foreground: if the user just came back from the
  /// "Install unknown apps" settings page with permission granted, launches the installer right away.
  Future<void> onAppResumed() async {
    final native = _native;
    if (native == null || state.phase != UpdatePhase.needsPermission || !state.awaitingPermission) return;
    final offer = state.offer;
    final path = state.apkPath;
    if (offer == null || path == null) return;

    final allowed = await native.canInstall();
    if (!ref.mounted) return;
    await _store.setPending(PendingUpdate(release: offer, filePath: path, awaitingPermission: false).toJson());
    if (!ref.mounted) return;
    if (!allowed) {
      state = state.copyWith(awaitingPermission: false);
      return;
    }
    await retryInstall();
  }

  /// Re-opens the system installer for an already-downloaded APK, or downloads again if the cache file disappeared.
  Future<void> retryInstall() async {
    final native = _native;
    final offer = state.offer;
    final path = state.apkPath;
    if (native == null || offer == null) return;
    if (path != null && await _service.verifyApkFile(File(path), expectedSize: offer.size, expectedSha256: offer.sha256)) {
      if (!ref.mounted) return;
      await _installOrAskPermission(offer, path, native);
      return;
    }
    if (!ref.mounted) return;
    await startUpdate();
  }
}

final updateProvider = NotifierProvider<UpdateNotifier, UpdateView>(UpdateNotifier.new);
