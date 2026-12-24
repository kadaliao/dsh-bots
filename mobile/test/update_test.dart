// Android in-app updates: version comparison, app-v* filtering, once-a-day launch checks, Later/Skip rules, download
// with SHA-256 & size verification, cancellation, permission + restart resume, cache cleanup, and iOS staying silent.
import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';

import 'package:dsh_bots/core/computer.dart';
import 'package:dsh_bots/core/stores.dart';
import 'package:dsh_bots/core/update.dart';
import 'package:dsh_bots/state/providers.dart';
import 'package:dsh_bots/state/update_state.dart';
import 'package:dsh_bots/transport/link.dart';
import 'package:dsh_bots/ui/app.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:pointycastle/digests/sha256.dart';

import 'support.dart';

String _sha256Hex(List<int> bytes) {
  final d = SHA256Digest().process(Uint8List.fromList(bytes));
  return [for (final b in d) b.toRadixString(16).padLeft(2, '0')].join();
}

Map<String, Object?> _releaseJson({
  required String tag,
  bool draft = false,
  bool prerelease = false,
  String body = 'Bug fixes and improvements.',
  List<Map<String, Object?>>? assets,
  String? htmlUrl,
}) =>
    {
      'tag_name': tag,
      'draft': draft,
      'prerelease': prerelease,
      'body': body,
      'published_at': '2026-12-23T00:00:00Z',
      'html_url': htmlUrl ?? 'https://github.com/kadaliao/dsh-bots/releases/tag/$tag',
      'assets': assets ?? const [],
    };

Map<String, Object?> _apkAsset(String name, String url, int size, {String? digest}) => {
      'name': name,
      'browser_download_url': url,
      'size': size,
      'digest': ?digest,
    };

class FakeNativeUpdater implements NativeUpdater {
  FakeNativeUpdater({this.allowed = true, this.installOk = true, this.settingsOk = true});

  bool allowed;
  bool installOk;
  bool settingsOk;
  int openSettingsCalls = 0;
  final List<String> installedPaths = [];

  @override
  Future<bool> canInstall() async => allowed;

  @override
  Future<bool> openInstallSettings() async {
    openSettingsCalls++;
    return settingsOk;
  }

  @override
  Future<bool> installApk(String path) async {
    installedPaths.add(path);
    return installOk;
  }
}

class FakeUpdateService extends AppUpdateService {
  FakeUpdateService({required this.cacheRoot, this.skipFsCleanup = false}) : super(cacheDir: () async => cacheRoot, allowHttp: true);

  final Directory cacheRoot;
  final bool skipFsCleanup;
  int fetchCalls = 0;
  Future<AppRelease?> Function(String currentVersion)? onFetch;
  Future<DownloadedApk> Function(AppRelease release, void Function(int, int)? onProgress, DownloadCancel? cancel)? onDownload;

  @override
  Future<AppRelease?> fetchLatest(String currentVersion) async {
    fetchCalls++;
    final fn = onFetch;
    if (fn != null) return fn(currentVersion);
    return null;
  }

  @override
  Future<DownloadedApk> downloadApk(
    AppRelease release, {
    required String currentVersion,
    void Function(int received, int total)? onProgress,
    DownloadCancel? cancel,
  }) async {
    final fn = onDownload;
    if (fn != null) return fn(release, onProgress, cancel);
    return super.downloadApk(release, currentVersion: currentVersion, onProgress: onProgress, cancel: cancel);
  }

  @override
  Future<void> cleanupCache({String? keepFileName}) async {
    if (skipFsCleanup) return;
    await super.cleanupCache(keepFileName: keepFileName);
  }
}

void main() {
  group('version comparison and app-v* release filtering', () {
    test('compares numeric segments and rejects non-app tags', () {
      expect(versionFromAppTag('app-v1.0.3'), '1.0.3');
      expect(versionFromAppTag('app-v2.10'), '2.10');
      expect(versionFromAppTag('v0.32.5'), isNull);
      expect(versionFromAppTag('mobile-v1.0.3'), isNull);
      expect(versionFromAppTag('app-v1.0.3-rc.1'), isNull);
      expect(versionFromAppTag('app-v'), isNull);

      expect(compareVersions('1.0.2', '1.0.2'), 0);
      expect(compareVersions('1.2', '1.2.0'), 0);
      expect(compareVersions('1.0.3', '1.0.2'), greaterThan(0));
      expect(compareVersions('1.0.10', '1.0.2'), greaterThan(0));
      expect(compareVersions('1.10.0', '1.2.9'), greaterThan(0));
      expect(compareVersions('2.0.0', '1.99.99'), greaterThan(0));
      expect(compareVersions('1.0.1', '1.0.2'), lessThan(0));
    });

    test('picks highest published app-v* release with an APK asset, ignoring plugin v*, drafts, and prereleases', () {
      final sha = 'a' * 64;
      final releases = [
        // Plugin release with a huge version and even an apk asset: ignored.
        _releaseJson(tag: 'v9.9.9', assets: [_apkAsset('plugin.apk', 'https://example.com/p.apk', 100, digest: 'sha256:$sha')]),
        // Draft app release: ignored.
        _releaseJson(tag: 'app-v2.0.0', draft: true, assets: [_apkAsset('DSH-Bots-2.0.0.apk', 'https://example.com/2.apk', 100, digest: 'sha256:$sha')]),
        // Prerelease app release: ignored.
        _releaseJson(tag: 'app-v1.9.0', prerelease: true, assets: [_apkAsset('DSH-Bots-1.9.0.apk', 'https://example.com/19.apk', 100, digest: 'sha256:$sha')]),
        // App release without APK asset: ignored.
        _releaseJson(tag: 'app-v1.5.0', assets: [{'name': 'notes.txt', 'browser_download_url': 'https://example.com/n.txt', 'size': 10}]),
        // Insecure http download URL rejected by default.
        _releaseJson(tag: 'app-v1.4.0', assets: [_apkAsset('DSH-Bots-1.4.0.apk', 'http://example.com/14.apk', 100, digest: 'sha256:$sha')]),
        // Lower valid release.
        _releaseJson(tag: 'app-v1.0.3', body: 'Older update', assets: [_apkAsset('DSH-Bots-1.0.3.apk', 'https://example.com/103.apk', 100, digest: 'sha256:$sha')]),
        // Highest valid release, with both apk and .apk.sha256 companion.
        _releaseJson(tag: 'app-v1.0.10', body: '**What changed**', assets: [
          _apkAsset('other.apk', 'https://example.com/other.apk', 50, digest: 'sha256:$sha'),
          _apkAsset('DSH-Bots-1.0.10.apk', 'https://example.com/1010.apk', 200, digest: 'sha256:${sha.toUpperCase()}'),
          {'name': 'DSH-Bots-1.0.10.apk.sha256', 'browser_download_url': 'https://example.com/1010.apk.sha256', 'size': 85},
        ]),
      ];

      final picked = pickLatestAppRelease(releases, '1.0.2');
      expect(picked, isNotNull);
      expect(picked!.version, '1.0.10');
      expect(picked.tag, 'app-v1.0.10');
      expect(picked.apkName, 'DSH-Bots-1.0.10.apk');
      expect(picked.size, 200);
      expect(picked.sha256, sha);
      expect(picked.sha256Url, 'https://example.com/1010.apk.sha256');
      expect(picked.notes, '**What changed**');

      // Already on 1.0.10: no update.
      expect(pickLatestAppRelease(releases, '1.0.10'), isNull);
    });
  });

  group('AppUpdateService HTTP, verification, and cancellation', () {
    late Directory cache;
    HttpOverrides? savedHttpOverrides;
    setUp(() {
      cache = Directory.systemTemp.createTempSync('update-svc-');
      savedHttpOverrides = HttpOverrides.current;
      HttpOverrides.global = null;
    });
    tearDown(() {
      HttpOverrides.global = savedHttpOverrides;
      cache.deleteSync(recursive: true);
    });

    test('downloads APK via .part, verifies size and SHA-256 (digest and .sha256 fallback), reuses verified cache, and cleans stale files', () async {
      final apkBytes = utf8.encode('fake-apk-binary-content-v1.0.3' * 64);
      final sha = _sha256Hex(apkBytes);
      var apkHits = 0;
      String? seenUserAgent;
      final server = await HttpServer.bind(InternetAddress.loopbackIPv4, 0);
      addTearDown(server.close);
      final base = 'http://127.0.0.1:${server.port}';

      server.listen((req) async {
        seenUserAgent = req.headers.value(HttpHeaders.userAgentHeader);
        if (req.uri.path == '/releases') {
          req.response
            ..headers.contentType = ContentType.json
            ..write(jsonEncode([
              _releaseJson(tag: 'v0.32.5'),
              _releaseJson(
                tag: 'app-v1.0.3',
                body: 'Release notes 1.0.3',
                assets: [
                  _apkAsset('DSH-Bots-1.0.3.apk', '$base/download/DSH-Bots-1.0.3.apk', apkBytes.length),
                  {'name': 'DSH-Bots-1.0.3.apk.sha256', 'browser_download_url': '$base/download/DSH-Bots-1.0.3.apk.sha256', 'size': 85},
                ],
              ),
            ]));
          await req.response.close();
        } else if (req.uri.path == '/download/DSH-Bots-1.0.3.apk.sha256') {
          req.response.write('$sha  DSH-Bots-1.0.3.apk\n');
          await req.response.close();
        } else if (req.uri.path == '/download/DSH-Bots-1.0.3.apk') {
          apkHits++;
          req.response
            ..headers.contentLength = apkBytes.length
            ..add(apkBytes);
          await req.response.close();
        } else {
          req.response.statusCode = 404;
          await req.response.close();
        }
      });

      // Seed a stale old APK in cache/updates/ to ensure cleanup removes it after downloading the new one.
      final updatesDir = Directory('${cache.path}/updates')..createSync(recursive: true);
      final stale = File('${updatesDir.path}/DSH-Bots-1.0.1.apk')..writeAsStringSync('old');

      final service = AppUpdateService(
        releasesUri: Uri.parse('$base/releases'),
        cacheDir: () async => cache,
        allowHttp: true,
      );
      final release = await service.fetchLatest('1.0.2');
      expect(release, isNotNull);
      expect(seenUserAgent, 'DSH-Bots/1.0.2');
      expect(release!.sha256, isEmpty);
      expect(release.sha256Url, '$base/download/DSH-Bots-1.0.3.apk.sha256');

      final progress = <(int, int)>[];
      final downloaded = await service.downloadApk(
        release,
        currentVersion: '1.0.2',
        onProgress: (g, t) => progress.add((g, t)),
      );
      expect(downloaded.sha256, sha);
      expect(downloaded.size, apkBytes.length);
      expect(await downloaded.file.exists(), isTrue);
      expect(File('${downloaded.file.path}.part').existsSync(), isFalse);
      expect(stale.existsSync(), isFalse);
      expect(progress.last, (apkBytes.length, apkBytes.length));
      expect(apkHits, 1);

      // Downloading again with the resolved sha256 reuses the verified file on disk without another HTTP download.
      final reused = await service.downloadApk(release.copyWith(sha256: sha), currentVersion: '1.0.2');
      expect(reused.file.path, downloaded.file.path);
      expect(apkHits, 1);
    });

    test('deletes .part and fails with checksum error on SHA-256 mismatch, size mismatch, or missing SHA-256', () async {
      final apkBytes = utf8.encode('corrupted-or-tampered-apk');
      final realSha = _sha256Hex(apkBytes);
      final server = await HttpServer.bind(InternetAddress.loopbackIPv4, 0);
      addTearDown(server.close);
      final base = 'http://127.0.0.1:${server.port}';
      server.listen((req) async {
        req.response
          ..headers.contentLength = apkBytes.length
          ..add(apkBytes);
        await req.response.close();
      });

      final service = AppUpdateService(cacheDir: () async => cache, allowHttp: true);

      // Wrong SHA-256.
      final badShaRelease = AppRelease(
        version: '1.0.3',
        tag: 'app-v1.0.3',
        apkName: 'DSH-Bots-1.0.3.apk',
        downloadUrl: '$base/bad-sha.apk',
        releaseUrl: kReleasesPageUrl,
        size: apkBytes.length,
        sha256: '0' * 64,
      );
      await expectLater(
        service.downloadApk(badShaRelease, currentVersion: '1.0.2'),
        throwsA(isA<UpdateException>().having((e) => e.kind, 'kind', UpdateErrorKind.checksum)),
      );
      final updatesDir = Directory('${cache.path}/updates');
      expect(updatesDir.existsSync() ? updatesDir.listSync() : const [], isEmpty);

      // Wrong byte size (even with matching SHA-256).
      final badSizeRelease = AppRelease(
        version: '1.0.3',
        tag: 'app-v1.0.3',
        apkName: 'DSH-Bots-1.0.3.apk',
        downloadUrl: '$base/bad-size.apk',
        releaseUrl: kReleasesPageUrl,
        size: apkBytes.length + 10,
        sha256: realSha,
      );
      await expectLater(
        service.downloadApk(badSizeRelease, currentVersion: '1.0.2'),
        throwsA(isA<UpdateException>().having((e) => e.kind, 'kind', UpdateErrorKind.checksum)),
      );
      expect(updatesDir.listSync(), isEmpty);

      // Missing SHA-256 completely.
      final noShaRelease = AppRelease(
        version: '1.0.3',
        tag: 'app-v1.0.3',
        apkName: 'DSH-Bots-1.0.3.apk',
        downloadUrl: '$base/no-sha.apk',
        releaseUrl: kReleasesPageUrl,
        size: apkBytes.length,
      );
      await expectLater(
        service.downloadApk(noShaRelease, currentVersion: '1.0.2'),
        throwsA(isA<UpdateException>().having((e) => e.kind, 'kind', UpdateErrorKind.checksum)),
      );
    });

    test('cancelling an in-flight download aborts promptly and cleans up .part', () async {
      final server = await HttpServer.bind(InternetAddress.loopbackIPv4, 0);
      addTearDown(() => server.close(force: true));
      final base = 'http://127.0.0.1:${server.port}';
      final chunkSent = Completer<void>();

      server.listen((req) async {
        req.response.bufferOutput = false;
        req.response.headers.contentLength = 1024 * 1024;
        req.response.add(List<int>.filled(4096, 0x41));
        await req.response.flush();
        if (!chunkSent.isCompleted) chunkSent.complete();
        // Hold the connection open until the client cancels.
        await Future<void>.delayed(const Duration(seconds: 10));
        try {
          await req.response.close();
        } catch (_) {}
      });

      final service = AppUpdateService(cacheDir: () async => cache, allowHttp: true);
      final cancel = DownloadCancel();
      final release = AppRelease(
        version: '1.0.3',
        tag: 'app-v1.0.3',
        apkName: 'DSH-Bots-1.0.3.apk',
        downloadUrl: '$base/slow.apk',
        releaseUrl: kReleasesPageUrl,
        size: 1024 * 1024,
        sha256: 'b' * 64,
      );

      final future = service.downloadApk(
        release,
        currentVersion: '1.0.2',
        cancel: cancel,
        onProgress: (got, _) {
          if (got > 0) cancel.cancel();
        },
      );
      await chunkSent.future;
      await expectLater(
        future,
        throwsA(isA<UpdateException>().having((e) => e.kind, 'kind', UpdateErrorKind.cancelled)),
      );
      final updatesDir = Directory('${cache.path}/updates');
      expect(updatesDir.existsSync() ? updatesDir.listSync() : const [], isEmpty);
    });

    test('follows Link rel=next when page 1 has 100 plugin releases and reports rate limits', () async {
      final sha = 'c' * 64;
      final server = await HttpServer.bind(InternetAddress.loopbackIPv4, 0);
      addTearDown(server.close);
      final base = 'http://127.0.0.1:${server.port}';
      var pageCalls = 0;

      server.listen((req) async {
        pageCalls++;
        if (req.uri.path == '/rate-limit') {
          req.response
            ..statusCode = 403
            ..headers.set('x-ratelimit-remaining', '0')
            ..write('rate limited');
          await req.response.close();
        } else if (req.uri.queryParameters['page'] == '2') {
          req.response
            ..headers.contentType = ContentType.json
            ..write(jsonEncode([
              _releaseJson(tag: 'app-v1.0.4', assets: [_apkAsset('DSH-Bots-1.0.4.apk', '$base/a.apk', 10, digest: 'sha256:$sha')]),
            ]));
          await req.response.close();
        } else {
          req.response
            ..headers.contentType = ContentType.json
            ..headers.set('link', '<$base/releases?per_page=100&page=2>; rel="next"')
            ..write(jsonEncode([for (var i = 0; i < 100; i++) _releaseJson(tag: 'v0.$i.0')]));
          await req.response.close();
        }
      });

      final service = AppUpdateService(releasesUri: Uri.parse('$base/releases?per_page=100'), cacheDir: () async => cache, allowHttp: true);
      final found = await service.fetchLatest('1.0.2');
      expect(found?.version, '1.0.4');
      expect(pageCalls, 2);

      final limited = AppUpdateService(releasesUri: Uri.parse('$base/rate-limit'), cacheDir: () async => cache, allowHttp: true);
      await expectLater(
        limited.fetchLatest('1.0.2'),
        throwsA(isA<UpdateException>().having((e) => e.kind, 'kind', UpdateErrorKind.rateLimited)),
      );
    });
  });

  group('UpdateNotifier lifecycle, throttling, Later/Skip, permissions, restart, and cleanup', () {
    late Directory cache;
    setUp(() => cache = Directory.systemTemp.createTempSync('update-state-'));
    tearDown(() => cache.deleteSync(recursive: true));

    AppRelease sampleRelease(String version, List<int> bytes) => AppRelease(
          version: version,
          tag: 'app-v$version',
          apkName: 'DSH-Bots-$version.apk',
          downloadUrl: 'https://example.com/DSH-Bots-$version.apk',
          releaseUrl: 'https://github.com/kadaliao/dsh-bots/releases/tag/app-v$version',
          size: bytes.length,
          sha256: _sha256Hex(bytes),
          notes: '**Changes in $version**\n- Faster updates',
        );

    ProviderContainer makeContainer({
      required MemoryStore store,
      required FakeUpdateService service,
      NativeUpdater? native,
      String version = '1.0.2',
      required DateTime Function() clock,
    }) {
      final c = ProviderContainer(
        overrides: [
          prefsProvider.overrideWithValue(store),
          nativeUpdaterProvider.overrideWithValue(native),
          updateServiceProvider.overrideWithValue(service),
          appVersionProvider.overrideWithValue(version),
          updateClockProvider.overrideWithValue(clock),
        ],
      );
      addTearDown(c.dispose);
      return c;
    }

    test('iOS (no NativeUpdater) never checks for updates', () async {
      final store = MemoryStore();
      final service = FakeUpdateService(cacheRoot: cache)
        ..onFetch = (_) async => sampleRelease('1.0.3', utf8.encode('apk'));
      final c = makeContainer(store: store, service: service, native: null, clock: () => DateTime(2026, 12, 23, 10));

      await c.read(updateProvider.notifier).start();
      await c.read(updateProvider.notifier).checkManually();
      expect(service.fetchCalls, 0);
      expect(c.read(updateProvider).phase, UpdatePhase.idle);
    });

    test('auto-check runs at most once per day and fails quietly when offline', () async {
      var now = DateTime(2026, 12, 23, 10);
      final store = MemoryStore();
      final native = FakeNativeUpdater();
      final r103 = sampleRelease('1.0.3', utf8.encode('apk'));
      var online = false;
      final service = FakeUpdateService(cacheRoot: cache)
        ..onFetch = (_) async {
          if (!online) throw const UpdateException(UpdateErrorKind.network, 'offline');
          return r103;
        };

      // Offline launch: fails quietly and does not consume the daily quota.
      final c1 = makeContainer(store: store, service: service, native: native, clock: () => now);
      await c1.read(updateProvider.notifier).start();
      expect(service.fetchCalls, 1);
      expect(c1.read(updateProvider).phase, UpdatePhase.idle);
      expect(c1.read(updateProvider).promptToken, 0);

      // Next launch online: checks and offers 1.0.3.
      online = true;
      final c2 = makeContainer(store: store, service: service, native: native, clock: () => now);
      await c2.read(updateProvider.notifier).start();
      expect(service.fetchCalls, 2);
      expect(c2.read(updateProvider).phase, UpdatePhase.available);
      expect(c2.read(updateProvider).promptToken, 1);

      // Launch 6 hours later: skipped by once-a-day throttle.
      now = now.add(const Duration(hours: 6));
      final c3 = makeContainer(store: store, service: service, native: native, clock: () => now);
      await c3.read(updateProvider.notifier).start();
      expect(service.fetchCalls, 2);

      // Launch 25 hours after the check: checks again.
      now = now.add(const Duration(hours: 19));
      final c4 = makeContainer(store: store, service: service, native: native, clock: () => now);
      await c4.read(updateProvider.notifier).start();
      expect(service.fetchCalls, 3);
      expect(c4.read(updateProvider).promptToken, 1);
    });

    test('Later snoozes for 24h and Skip suppresses until a newer version, while manual check ignores both', () async {
      var now = DateTime(2026, 12, 23, 10);
      final store = MemoryStore();
      final native = FakeNativeUpdater();
      var currentRelease = sampleRelease('1.0.3', utf8.encode('apk103'));
      final service = FakeUpdateService(cacheRoot: cache)..onFetch = (_) async => currentRelease;

      // First check finds 1.0.3 -> user taps Later.
      final c1 = makeContainer(store: store, service: service, native: native, clock: () => now);
      await c1.read(updateProvider.notifier).start();
      expect(c1.read(updateProvider).offer?.version, '1.0.3');
      await c1.read(updateProvider.notifier).later();
      expect(c1.read(updateProvider).phase, UpdatePhase.idle);

      // Simulate lastCheckedAt aged out while still within 24h snooze: auto-check stays quiet.
      now = now.add(const Duration(hours: 12));
      await UpdateStore(store).setLastCheckedAt(now.subtract(const Duration(hours: 25)).millisecondsSinceEpoch);
      final c2 = makeContainer(store: store, service: service, native: native, clock: () => now);
      await c2.read(updateProvider.notifier).start();
      expect(c2.read(updateProvider).phase, UpdatePhase.idle);
      expect(c2.read(updateProvider).promptToken, 0);

      // Manual check ignores Later and offers 1.0.3.
      final manualAfterLater = await c2.read(updateProvider.notifier).checkManually();
      expect(manualAfterLater.phase, UpdatePhase.available);
      expect(manualAfterLater.offer?.version, '1.0.3');

      // User taps Skip this version.
      await c2.read(updateProvider.notifier).skip();

      // 48 hours later: auto-check still ignores skipped 1.0.3.
      now = now.add(const Duration(hours: 48));
      final c3 = makeContainer(store: store, service: service, native: native, clock: () => now);
      await c3.read(updateProvider.notifier).start();
      expect(c3.read(updateProvider).phase, UpdatePhase.idle);
      expect(c3.read(updateProvider).promptToken, 0);

      // Manual check STILL ignores Skip and offers 1.0.3.
      final manualAfterSkip = await c3.read(updateProvider.notifier).checkManually();
      expect(manualAfterSkip.phase, UpdatePhase.available);

      // A newer version (1.0.4) arrives: auto-check prompts again!
      currentRelease = sampleRelease('1.0.4', utf8.encode('apk104'));
      now = now.add(const Duration(hours: 25));
      final c4 = makeContainer(store: store, service: service, native: native, clock: () => now);
      await c4.read(updateProvider.notifier).start();
      expect(c4.read(updateProvider).phase, UpdatePhase.available);
      expect(c4.read(updateProvider).offer?.version, '1.0.4');
      expect(c4.read(updateProvider).promptToken, 1);
    });

    test('permission grant in-process, restart-after-permission resume, and post-install APK cleanup', () async {
      final now = DateTime(2026, 12, 23, 10);
      final store = MemoryStore();
      final apkBytes = utf8.encode('verified-apk-1.0.3');
      final r103 = sampleRelease('1.0.3', apkBytes);
      final updatesDir = Directory('${cache.path}/updates')..createSync(recursive: true);
      final apkFile = File('${updatesDir.path}/DSH-Bots-1.0.3.apk');

      final service = FakeUpdateService(cacheRoot: cache)
        ..onFetch = ((_) async => r103)
        ..onDownload = (rel, onProgress, cancel) async {
          apkFile.writeAsBytesSync(apkBytes);
          onProgress?.call(apkBytes.length, apkBytes.length);
          return DownloadedApk(file: apkFile, sha256: rel.sha256, size: apkBytes.length);
        };

      // 1. Not allowed yet: download succeeds, moves to needsPermission.
      final native = FakeNativeUpdater(allowed: false);
      final c1 = makeContainer(store: store, service: service, native: native, clock: () => now);
      await c1.read(updateProvider.notifier).checkManually();
      await c1.read(updateProvider.notifier).startUpdate();
      expect(c1.read(updateProvider).phase, UpdatePhase.needsPermission);
      expect(native.installedPaths, isEmpty);

      // User taps Open Settings, returns without granting -> stays on needsPermission.
      await c1.read(updateProvider.notifier).openInstallSettings();
      expect(native.openSettingsCalls, 1);
      await c1.read(updateProvider.notifier).onAppResumed();
      expect(c1.read(updateProvider).phase, UpdatePhase.needsPermission);
      expect(native.installedPaths, isEmpty);

      // User taps Open Settings again, grants permission, and returns in-process -> launches installer!
      await c1.read(updateProvider.notifier).openInstallSettings();
      native.allowed = true;
      await c1.read(updateProvider.notifier).onAppResumed();
      expect(c1.read(updateProvider).phase, UpdatePhase.readyToInstall);
      expect(native.installedPaths, [apkFile.path]);

      // 2. Simulate OS killing the app right after Open Settings with permission now granted:
      // Persist awaitingPermission = true, launch a fresh container (still on 1.0.2).
      await UpdateStore(store).setPending(PendingUpdate(release: r103, filePath: apkFile.path, awaitingPermission: true).toJson());
      final nativeAfterRestart = FakeNativeUpdater(allowed: true);
      final fetchBefore = service.fetchCalls;
      final cRestart = makeContainer(store: store, service: service, native: nativeAfterRestart, version: '1.0.2', clock: () => now);
      await cRestart.read(updateProvider.notifier).start();
      expect(service.fetchCalls, fetchBefore, reason: 'resumed directly from verified cached APK without re-fetching');
      expect(cRestart.read(updateProvider).phase, UpdatePhase.readyToInstall);
      expect(cRestart.read(updateProvider).promptToken, 1);
      expect(nativeAfterRestart.installedPaths, [apkFile.path]);

      // 3. Upgrade succeeds: app launches as 1.0.3 -> old APK and pending record are cleaned up!
      expect(apkFile.existsSync(), isTrue);
      final cUpgraded = makeContainer(store: store, service: service, native: nativeAfterRestart, version: '1.0.3', clock: () => now);
      await cUpgraded.read(updateProvider.notifier).start();
      expect(apkFile.existsSync(), isFalse);
      expect((await UpdateStore(store).load()).pending, isNull);
    });
  });

  group('UI: More tab, UpdateSheet, offline check, and iOS gating', () {
    late Directory cache;
    setUp(() => cache = Directory.systemTemp.createTempSync('update-ui-'));
    tearDown(() => cache.deleteSync(recursive: true));

    Future<void> pumpApp(
      WidgetTester tester, {
      required MemoryStore store,
      required FakeUpdateService service,
      NativeUpdater? native,
      bool computerOffline = false,
      DateTime Function()? clock,
    }) async {
      tester.view.physicalSize = const Size(1179, 2556);
      tester.view.devicePixelRatio = 3;
      addTearDown(tester.view.reset);
      await tester.pumpWidget(ProviderScope(
        retry: (_, _) => null,
        overrides: [
          prefsProvider.overrideWithValue(store),
          secretsProvider.overrideWithValue(store),
          connectorProvider.overrideWithValue((c, s) async {
            if (computerOffline) throw const ConnectError(ConnectStep.dropped);
            return FakeLink(FakeApi(sampleState()));
          }),
          nativeUpdaterProvider.overrideWithValue(native),
          updateServiceProvider.overrideWithValue(service),
          appVersionProvider.overrideWithValue('1.0.2'),
          if (clock != null) updateClockProvider.overrideWithValue(clock),
        ],
        child: const DshBotsApp(),
      ));
      await settle(tester);
    }

    testWidgets('iOS hides Check for updates on the More tab', (tester) async {
      const c = Computer(id: 'c1', name: 'Mac mini', kind: ComputerKind.tailscale, host: '100.1.2.3', port: 7878);
      final store = await storeWith([c]);
      final service = FakeUpdateService(cacheRoot: cache, skipFsCleanup: true);
      await pumpApp(tester, store: store, service: service, native: null);
      await tester.tap(find.text('More'));
      await settle(tester);
      expect(find.text('Check for updates'), findsNothing);
      expect(find.text('App version 1.0.2'), findsOneWidget);
      await tester.pumpWidget(const SizedBox());
    });

    testWidgets('Android manual check on More tab works with computer offline, showing up-to-date and errors clearly', (tester) async {
      const c = Computer(id: 'c1', name: 'Mac mini', kind: ComputerKind.tailscale, host: '100.1.2.3', port: 7878);
      final store = await storeWith([c]);
      // Mark auto-check recent so launch does not hit fetch.
      final now = DateTime(2026, 12, 23, 12);
      await UpdateStore(store).setLastCheckedAt(now.millisecondsSinceEpoch);

      var fail = false;
      final service = FakeUpdateService(cacheRoot: cache, skipFsCleanup: true)
        ..onFetch = (_) async {
          if (fail) throw const UpdateException(UpdateErrorKind.network, 'offline');
          return null;
        };

      await pumpApp(tester, store: store, service: service, native: FakeNativeUpdater(), computerOffline: true, clock: () => now);
      // Even though the computer link failed, More tab is usable.
      await tester.tap(find.text('More'));
      await settle(tester);
      expect(find.byKey(const ValueKey('more-check-update')), findsOneWidget);

      await tester.tap(find.byKey(const ValueKey('more-check-update')));
      await settle(tester);
      expect(find.text('You’re on the latest version (1.0.2).'), findsWidgets);

      fail = true;
      await tester.tap(find.byKey(const ValueKey('more-check-update')));
      await settle(tester);
      expect(find.textContaining('Could not reach GitHub'), findsWidgets);
      await tester.pumpWidget(const SizedBox());
    });

    testWidgets('Android auto-check opens UpdateSheet with release notes, download progress, cancellation, permission prompt, and checksum error fallback', (tester) async {
      const c = Computer(id: 'c1', name: 'Mac mini', kind: ComputerKind.tailscale, host: '100.1.2.3', port: 7878);
      final store = await storeWith([c]);
      final apkBytes = utf8.encode('real-apk-bytes');
      final release = AppRelease(
        version: '1.0.3',
        tag: 'app-v1.0.3',
        apkName: 'DSH-Bots-1.0.3.apk',
        downloadUrl: 'https://example.com/DSH-Bots-1.0.3.apk',
        releaseUrl: 'https://github.com/kadaliao/dsh-bots/releases/tag/app-v1.0.3',
        size: apkBytes.length,
        sha256: _sha256Hex(apkBytes),
        notes: 'In-app Android updates are here.',
      );

      final native = FakeNativeUpdater(allowed: false);
      var mode = 'cancel';
      Completer<DownloadedApk>? pendingDownload;
      final service = FakeUpdateService(cacheRoot: cache, skipFsCleanup: true)
        ..onFetch = ((_) async => release)
        ..onDownload = (rel, onProgress, cancel) async {
          if (mode == 'cancel') {
            onProgress?.call(5, apkBytes.length);
            pendingDownload = Completer<DownloadedApk>();
            cancel?.onCancel(() {
              if (!pendingDownload!.isCompleted) {
                pendingDownload!.completeError(const UpdateException(UpdateErrorKind.cancelled));
              }
            });
            return pendingDownload!.future;
          }
          if (mode == 'checksum') throw const UpdateException(UpdateErrorKind.checksum, 'sha256 mismatch');
          final dir = Directory('${cache.path}/updates')..createSync(recursive: true);
          final file = File('${dir.path}/DSH-Bots-1.0.3.apk')..writeAsBytesSync(apkBytes);
          onProgress?.call(apkBytes.length, apkBytes.length);
          return DownloadedApk(file: file, sha256: rel.sha256, size: apkBytes.length);
        };

      await pumpApp(tester, store: store, service: service, native: native);
      // Auto-check opens the update sheet.
      expect(find.text('DSH Bots 1.0.3 is available'), findsOneWidget);
      expect(find.text('In-app Android updates are here.'), findsOneWidget);
      expect(find.byKey(const ValueKey('update-now')), findsOneWidget);
      expect(find.byKey(const ValueKey('update-later')), findsOneWidget);
      expect(find.byKey(const ValueKey('update-skip')), findsOneWidget);

      // Tap Update -> progress shows -> Cancel returns cleanly to available.
      await tester.tap(find.byKey(const ValueKey('update-now')));
      await settle(tester);
      expect(find.byKey(const ValueKey('update-cancel')), findsOneWidget);
      await tester.tap(find.byKey(const ValueKey('update-cancel')));
      await settle(tester);
      expect(find.byKey(const ValueKey('update-now')), findsOneWidget);

      // Tap Update -> checksum mismatch error shows Retry and Open releases page.
      mode = 'checksum';
      await tester.tap(find.byKey(const ValueKey('update-now')));
      await settle(tester);
      expect(find.textContaining('failed verification'), findsOneWidget);
      expect(find.byKey(const ValueKey('update-retry')), findsOneWidget);
      expect(find.byKey(const ValueKey('update-releases')), findsOneWidget);

      // Retry succeeds -> not allowed yet -> shows permission explanation and Open Settings button.
      mode = 'ok';
      await tester.tap(find.byKey(const ValueKey('update-retry')));
      await settle(tester);
      expect(find.byKey(const ValueKey('update-settings')), findsOneWidget);

      await tester.tap(find.byKey(const ValueKey('update-settings')));
      await settle(tester);
      expect(native.openSettingsCalls, 1);

      // Close cleanly.
      await tester.pumpWidget(const SizedBox());
    });
  });
}
