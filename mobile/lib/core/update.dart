// Android in-app updates: checks GitHub releases (`app-v*` with an APK asset), downloads the APK into cache/updates/
// as a `.part` file with live progress and cancellation, verifies both byte size and SHA-256, and hands the verified
// file to Android's package installer via the `dshbots/update` channel. iOS updates through the App Store.
import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:flutter/services.dart';
import 'package:http/http.dart' as http;
import 'package:path_provider/path_provider.dart';
import 'package:pointycastle/digests/sha256.dart';

import 'json.dart';

/// GitHub releases endpoint for this repository (app releases share the repo with plugin `v*` releases, so
/// `/releases/latest` cannot be used).
const String kReleasesApiUrl = 'https://api.github.com/repos/kadaliao/dsh-bots/releases?per_page=100';

/// Releases page opened in the browser when the user wants to download manually.
const String kReleasesPageUrl = 'https://github.com/kadaliao/dsh-bots/releases';

/// Automatic launch checks run at most once a day.
const Duration kAutoCheckInterval = Duration(hours: 24);

/// "Later" hides the automatic prompt for this version for one day (matching the plugin's update bar).
const Duration kUpdateSnoozeDuration = Duration(hours: 24);

/// Subdirectory under the app's cache folder (`preview_paths.xml`: `<cache-path name="updates" path="updates/" />`).
const String kUpdatesFolder = 'updates';

final _appTagPattern = RegExp(r'^app-v(\d+(?:\.\d+)*)$');
final _versionPattern = RegExp(r'^(\d+(?:\.\d+)*)$');
final _digestPattern = RegExp(r'^sha256:([0-9a-fA-F]{64})$', caseSensitive: false);
final _sha256LinePattern = RegExp(r'^([0-9a-fA-F]{64})(?:\s|$)');

/// Extracts the numeric version from an app release tag (`app-v1.0.3` -> `1.0.3`), or null for plugin tags,
/// prereleases, or malformed tags.
String? versionFromAppTag(String tag) => _appTagPattern.firstMatch(tag.trim())?.group(1);

/// Parses a dot-separated numeric version (`1.0.2` -> `[1, 0, 2]`), or null if invalid.
List<int>? parseVersion(String version) {
  final m = _versionPattern.firstMatch(version.trim());
  if (m == null) return null;
  return [for (final part in m.group(1)!.split('.')) int.parse(part)];
}

/// Compares two dot-separated numeric versions segment by segment (`1.0.10` > `1.0.2`, `1.2` == `1.2.0`).
int compareVersions(String a, String b) {
  final pa = parseVersion(a);
  final pb = parseVersion(b);
  if (pa == null || pb == null) return a.compareTo(b);
  final n = pa.length > pb.length ? pa.length : pb.length;
  for (var i = 0; i < n; i++) {
    final va = i < pa.length ? pa[i] : 0;
    final vb = i < pb.length ? pb[i] : 0;
    if (va != vb) return va.compareTo(vb);
  }
  return 0;
}

bool _isAllowedUrl(String raw, {required bool allowHttp}) {
  final uri = Uri.tryParse(raw);
  if (uri == null || !uri.hasAuthority) return false;
  return uri.isScheme('https') || (allowHttp && uri.isScheme('http'));
}

/// A safe `.apk` file name inside `updates/`.
String safeApkFileName(String apkName, String version) {
  final cleaned = apkName.replaceAll(RegExp(r'[/\\\x00-\x1f]'), '_').replaceFirst(RegExp(r'^\.+'), '').trim();
  if (cleaned.isNotEmpty && cleaned.toLowerCase().endsWith('.apk')) return cleaned;
  final safeVersion = version.replaceAll(RegExp(r'[^0-9.]'), '');
  return 'DSH-Bots-${safeVersion.isEmpty ? 'update' : safeVersion}.apk';
}

/// An installable Android release from GitHub Releases.
class AppRelease {
  const AppRelease({
    required this.version,
    required this.tag,
    required this.apkName,
    required this.downloadUrl,
    required this.releaseUrl,
    required this.size,
    this.sha256 = '',
    this.sha256Url = '',
    this.notes = '',
    this.publishedAt = '',
  });

  final String version;
  final String tag;
  final String apkName;
  final String downloadUrl;
  final String releaseUrl;
  final int size;

  /// Lowercase 64-hex SHA-256 digest when known (from GitHub asset `digest` or companion `.sha256` file).
  final String sha256;

  /// Fallback URL of `<apkName>.sha256` when the release API did not include `digest`.
  final String sha256Url;
  final String notes;
  final String publishedAt;

  AppRelease copyWith({String? sha256, int? size}) => AppRelease(
        version: version,
        tag: tag,
        apkName: apkName,
        downloadUrl: downloadUrl,
        releaseUrl: releaseUrl,
        size: size ?? this.size,
        sha256: sha256 ?? this.sha256,
        sha256Url: sha256Url,
        notes: notes,
        publishedAt: publishedAt,
      );

  Map<String, Object?> toJson() => {
        'version': version,
        'tag': tag,
        'apkName': apkName,
        'downloadUrl': downloadUrl,
        'releaseUrl': releaseUrl,
        'size': size,
        'sha256': sha256,
        'sha256Url': sha256Url,
        'notes': notes,
        'publishedAt': publishedAt,
      };

  static AppRelease? fromJson(Object? raw) {
    final m = jMap(raw);
    final version = jStr(m['version']);
    final tag = jStr(m['tag']);
    final apkName = jStr(m['apkName']);
    final downloadUrl = jStr(m['downloadUrl']);
    if (parseVersion(version) == null || tag.isEmpty || apkName.isEmpty || downloadUrl.isEmpty) return null;
    final releaseUrl = jStr(m['releaseUrl']);
    return AppRelease(
      version: version,
      tag: tag,
      apkName: apkName,
      downloadUrl: downloadUrl,
      releaseUrl: releaseUrl.isEmpty ? kReleasesPageUrl : releaseUrl,
      size: jInt(m['size']),
      sha256: jStr(m['sha256']).toLowerCase(),
      sha256Url: jStr(m['sha256Url']),
      notes: jStr(m['notes']),
      publishedAt: jStr(m['publishedAt']),
    );
  }
}

/// A verified APK saved in `cache/updates/`, persisted across an Android permission-grant restart.
class PendingUpdate {
  const PendingUpdate({required this.release, required this.filePath, this.awaitingPermission = false});

  final AppRelease release;
  final String filePath;
  final bool awaitingPermission;

  PendingUpdate copyWith({AppRelease? release, String? filePath, bool? awaitingPermission}) => PendingUpdate(
        release: release ?? this.release,
        filePath: filePath ?? this.filePath,
        awaitingPermission: awaitingPermission ?? this.awaitingPermission,
      );

  Map<String, Object?> toJson() => {
        'release': release.toJson(),
        'filePath': filePath,
        'awaitingPermission': awaitingPermission,
      };

  static PendingUpdate? fromJson(Object? raw) {
    final m = jMap(raw);
    final release = AppRelease.fromJson(m['release']);
    final filePath = jStr(m['filePath']);
    if (release == null || filePath.isEmpty) return null;
    return PendingUpdate(release: release, filePath: filePath, awaitingPermission: jTrue(m['awaitingPermission']));
  }
}

/// Parses one GitHub release object into an [AppRelease] if it is a published, non-prerelease `app-v*` release with a
/// valid APK asset.
AppRelease? parseAppRelease(Object? raw, {bool allowHttp = false}) {
  final m = jMap(raw);
  if (jTrue(m['draft']) || jTrue(m['prerelease'])) return null;
  final tag = jStr(m['tag_name']);
  final version = versionFromAppTag(tag);
  if (version == null) return null;

  final assets = [for (final a in jList(m['assets'])) jMap(a)];
  final apks = [
    for (final a in assets)
      if (jStr(a['name']).toLowerCase().endsWith('.apk') &&
          _isAllowedUrl(jStr(a['browser_download_url']), allowHttp: allowHttp) &&
          jInt(a['size']) > 0)
        a,
  ];
  if (apks.isEmpty) return null;

  final expectedName = 'dsh-bots-$version.apk';
  final apk = apks.where((a) => jStr(a['name']).toLowerCase() == expectedName).firstOrNull ??
      apks.where((a) => jStr(a['name']).toLowerCase().startsWith('dsh-bots-')).firstOrNull ??
      apks.first;

  final apkName = jStr(apk['name']);
  final downloadUrl = jStr(apk['browser_download_url']);
  final size = jInt(apk['size']);
  final digestMatch = _digestPattern.firstMatch(jStr(apk['digest']).trim());
  final sha256 = digestMatch?.group(1)?.toLowerCase() ?? '';

  final shaName = '${apkName.toLowerCase()}.sha256';
  final shaAsset = assets
      .where((a) => jStr(a['name']).toLowerCase() == shaName && _isAllowedUrl(jStr(a['browser_download_url']), allowHttp: allowHttp))
      .firstOrNull;
  final sha256Url = shaAsset == null ? '' : jStr(shaAsset['browser_download_url']);

  final htmlUrl = jStr(m['html_url']);
  final releaseUrl = _isAllowedUrl(htmlUrl, allowHttp: allowHttp) ? htmlUrl : kReleasesPageUrl;

  return AppRelease(
    version: version,
    tag: tag,
    apkName: apkName,
    downloadUrl: downloadUrl,
    releaseUrl: releaseUrl,
    size: size,
    sha256: sha256,
    sha256Url: sha256Url,
    notes: jStr(m['body']).trim(),
    publishedAt: jStr(m['published_at']).trim(),
  );
}

/// Picks the highest eligible `app-v*` release strictly newer than [currentVersion], or null when already up to date.
AppRelease? pickLatestAppRelease(List<Object?> releases, String currentVersion, {bool allowHttp = false}) {
  AppRelease? best;
  for (final item in releases) {
    final r = parseAppRelease(item, allowHttp: allowHttp);
    if (r == null) continue;
    if (compareVersions(r.version, currentVersion) <= 0) continue;
    if (best == null || compareVersions(r.version, best.version) > 0) best = r;
  }
  return best;
}

/// Extracts the 64-hex SHA-256 hash from a `.sha256` file (`<hex>  <filename>` or bare `<hex>`).
String? parseSha256Text(String text) => _sha256LinePattern.firstMatch(text.trim())?.group(1)?.toLowerCase();

enum UpdateErrorKind { network, rateLimited, badResponse, checksum, cancelled, storage, install }

class UpdateException implements Exception {
  const UpdateException(this.kind, [this.detail = '']);

  final UpdateErrorKind kind;
  final String detail;

  @override
  String toString() => detail.isEmpty ? 'UpdateException($kind)' : 'UpdateException($kind: $detail)';
}

/// Cancels an in-flight APK download immediately by closing its HTTP client.
class DownloadCancel {
  bool _cancelled = false;
  final List<void Function()> _listeners = [];

  bool get isCancelled => _cancelled;

  void cancel() {
    if (_cancelled) return;
    _cancelled = true;
    for (final fn in [..._listeners]) {
      fn();
    }
    _listeners.clear();
  }

  void onCancel(void Function() fn) {
    if (_cancelled) {
      fn();
    } else {
      _listeners.add(fn);
    }
  }
}

class DownloadedApk {
  const DownloadedApk({required this.file, required this.sha256, required this.size});

  final File file;
  final String sha256;
  final int size;
}

String _hex(Uint8List bytes) => [for (final b in bytes) b.toRadixString(16).padLeft(2, '0')].join();

/// Streams [file] through SHA-256 without loading the whole APK into memory.
Future<String> sha256OfFile(File file) async {
  final digest = SHA256Digest();
  await for (final chunk in file.openRead()) {
    final bytes = chunk is Uint8List ? chunk : Uint8List.fromList(chunk);
    digest.update(bytes, 0, bytes.length);
  }
  final out = Uint8List(digest.digestSize);
  digest.doFinal(out, 0);
  return _hex(out);
}

/// Parses `Link: <...>; rel="next"` from a GitHub API response header.
Uri? _nextPageUri(String? linkHeader) {
  if (linkHeader == null || linkHeader.isEmpty) return null;
  for (final part in linkHeader.split(',')) {
    final m = RegExp(r'<([^>]+)>\s*;\s*rel="next"').firstMatch(part);
    if (m != null) return Uri.tryParse(m.group(1)!);
  }
  return null;
}

/// Fetches releases, downloads APKs into `cache/updates/`, verifies size & SHA-256, and cleans stale files.
class AppUpdateService {
  AppUpdateService({
    Uri? releasesUri,
    http.Client Function()? clientFactory,
    Future<Directory> Function()? cacheDir,
    this.allowHttp = false,
    this.checkTimeout = const Duration(seconds: 15),
    this.downloadTimeout = const Duration(seconds: 30),
  })  : _releasesUri = releasesUri ?? Uri.parse(kReleasesApiUrl),
        _clientFactory = clientFactory ?? http.Client.new,
        _cacheDir = cacheDir ?? getTemporaryDirectory;

  final Uri _releasesUri;
  final http.Client Function() _clientFactory;
  final Future<Directory> Function() _cacheDir;
  final bool allowHttp;
  final Duration checkTimeout;
  final Duration downloadTimeout;

  static const _maxPages = 3;

  Future<Directory> updatesDirectory() async => Directory('${(await _cacheDir()).path}/$kUpdatesFolder');

  Map<String, String> _apiHeaders(String currentVersion) => {
        'Accept': 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
        'User-Agent': 'DSH-Bots/$currentVersion',
      };

  /// Queries GitHub Releases for the newest published `app-v*` APK strictly newer than [currentVersion].
  /// Returns null when the installed version is already the latest.
  Future<AppRelease?> fetchLatest(String currentVersion) async {
    final client = _clientFactory();
    try {
      Uri? next = _releasesUri;
      AppRelease? best;
      var sawAnyAppRelease = false;
      for (var page = 0; page < _maxPages && next != null; page++) {
        http.Response res;
        try {
          res = await client.get(next, headers: _apiHeaders(currentVersion)).timeout(checkTimeout);
        } on TimeoutException {
          throw const UpdateException(UpdateErrorKind.network, 'timed out');
        } on SocketException catch (e) {
          throw UpdateException(UpdateErrorKind.network, e.message);
        } on http.ClientException catch (e) {
          throw UpdateException(UpdateErrorKind.network, e.message);
        }
        if (res.statusCode == 429 || (res.statusCode == 403 && res.headers['x-ratelimit-remaining'] == '0')) {
          throw UpdateException(UpdateErrorKind.rateLimited, 'HTTP ${res.statusCode}');
        }
        if (res.statusCode != 200) {
          throw UpdateException(UpdateErrorKind.badResponse, 'HTTP ${res.statusCode}');
        }
        Object? decoded;
        try {
          decoded = jsonDecode(res.body);
        } on FormatException {
          throw const UpdateException(UpdateErrorKind.badResponse, 'invalid JSON');
        }
        if (decoded is! List) {
          throw const UpdateException(UpdateErrorKind.badResponse, 'unexpected response');
        }
        for (final item in decoded) {
          final parsed = parseAppRelease(item, allowHttp: allowHttp);
          if (parsed == null) continue;
          sawAnyAppRelease = true;
          if (compareVersions(parsed.version, currentVersion) > 0 &&
              (best == null || compareVersions(parsed.version, best.version) > 0)) {
            best = parsed;
          }
        }
        // Releases are newest-first: stop once we have seen at least one app release or reached the last page.
        if (sawAnyAppRelease || decoded.length < 100) break;
        final candidate = _nextPageUri(res.headers['link']);
        if (candidate == null || !_isAllowedUrl(candidate.toString(), allowHttp: allowHttp)) break;
        next = candidate;
      }
      return best;
    } finally {
      client.close();
    }
  }

  /// Verifies that [file] exists, matches [expectedSize] (when positive), and has the exact [expectedSha256].
  Future<bool> verifyApkFile(File file, {required int expectedSize, required String expectedSha256}) async {
    final want = expectedSha256.trim().toLowerCase();
    if (want.length != 64 || !await file.exists()) return false;
    try {
      if (expectedSize > 0 && await file.length() != expectedSize) return false;
      return await sha256OfFile(file) == want;
    } on FileSystemException {
      return false;
    }
  }

  Future<String> _resolveSha256(AppRelease release, http.Client client, String currentVersion, DownloadCancel? cancel) async {
    if (release.sha256.length == 64) return release.sha256.toLowerCase();
    if (release.sha256Url.isEmpty || !_isAllowedUrl(release.sha256Url, allowHttp: allowHttp)) {
      throw const UpdateException(UpdateErrorKind.checksum, 'missing sha256');
    }
    if (cancel?.isCancelled == true) throw const UpdateException(UpdateErrorKind.cancelled);
    http.Response res;
    try {
      res = await client.get(Uri.parse(release.sha256Url), headers: {'User-Agent': 'DSH-Bots/$currentVersion'}).timeout(checkTimeout);
    } on TimeoutException {
      throw const UpdateException(UpdateErrorKind.network, 'timed out');
    } on SocketException catch (e) {
      throw UpdateException(UpdateErrorKind.network, e.message);
    } on http.ClientException catch (e) {
      if (cancel?.isCancelled == true) throw const UpdateException(UpdateErrorKind.cancelled);
      throw UpdateException(UpdateErrorKind.network, e.message);
    }
    if (cancel?.isCancelled == true) throw const UpdateException(UpdateErrorKind.cancelled);
    if (res.statusCode != 200) throw UpdateException(UpdateErrorKind.badResponse, 'HTTP ${res.statusCode}');
    final parsed = parseSha256Text(res.body);
    if (parsed == null) throw const UpdateException(UpdateErrorKind.checksum, 'invalid sha256 file');
    return parsed;
  }

  /// Downloads [release]'s APK into `cache/updates/` via a `.part` file, verifying byte count and SHA-256.
  /// If a verified copy for this release is already on disk, returns it without downloading again.
  Future<DownloadedApk> downloadApk(
    AppRelease release, {
    required String currentVersion,
    void Function(int received, int total)? onProgress,
    DownloadCancel? cancel,
  }) async {
    if (!_isAllowedUrl(release.downloadUrl, allowHttp: allowHttp)) {
      throw const UpdateException(UpdateErrorKind.badResponse, 'invalid download URL');
    }
    final client = _clientFactory();
    cancel?.onCancel(client.close);
    IOSink? sink;
    File? part;
    try {
      final expectedSha = await _resolveSha256(release, client, currentVersion, cancel);
      final dir = await updatesDirectory();
      final fileName = safeApkFileName(release.apkName, release.version);
      final target = File('${dir.path}/$fileName');

      // Reuse an already-downloaded verified APK (e.g. after returning from install permission settings).
      if (await verifyApkFile(target, expectedSize: release.size, expectedSha256: expectedSha)) {
        final len = await target.length();
        onProgress?.call(len, len);
        return DownloadedApk(file: target, sha256: expectedSha, size: len);
      }

      if (cancel?.isCancelled == true) throw const UpdateException(UpdateErrorKind.cancelled);
      await dir.create(recursive: true);
      part = File('${target.path}.part');
      if (await part.exists()) await part.delete();

      final request = http.Request('GET', Uri.parse(release.downloadUrl))..headers['User-Agent'] = 'DSH-Bots/$currentVersion';
      http.StreamedResponse response;
      try {
        response = await client.send(request).timeout(downloadTimeout);
      } on TimeoutException {
        if (cancel?.isCancelled == true) throw const UpdateException(UpdateErrorKind.cancelled);
        throw const UpdateException(UpdateErrorKind.network, 'timed out');
      } on SocketException catch (e) {
        if (cancel?.isCancelled == true) throw const UpdateException(UpdateErrorKind.cancelled);
        throw UpdateException(UpdateErrorKind.network, e.message);
      } on http.ClientException catch (e) {
        if (cancel?.isCancelled == true) throw const UpdateException(UpdateErrorKind.cancelled);
        throw UpdateException(UpdateErrorKind.network, e.message);
      }

      if (cancel?.isCancelled == true) throw const UpdateException(UpdateErrorKind.cancelled);
      if (response.statusCode != 200) {
        unawaited(response.stream.drain<void>().then((_) {}, onError: (Object _) {}));
        throw UpdateException(UpdateErrorKind.badResponse, 'HTTP ${response.statusCode}');
      }

      final total = (response.contentLength != null && response.contentLength! > 0) ? response.contentLength! : release.size;
      final digest = SHA256Digest();
      var received = 0;
      sink = part.openWrite();
      onProgress?.call(0, total);
      try {
        final done = Completer<void>();
        late final StreamSubscription<List<int>> sub;
        void abortCancelled() {
          unawaited(sub.cancel().then((_) {}, onError: (Object _) {}));
          if (!done.isCompleted) done.completeError(const UpdateException(UpdateErrorKind.cancelled));
        }

        sub = response.stream.timeout(downloadTimeout).listen(
          (chunk) {
            if (cancel?.isCancelled == true) return abortCancelled();
            final bytes = chunk is Uint8List ? chunk : Uint8List.fromList(chunk);
            sink!.add(bytes);
            digest.update(bytes, 0, bytes.length);
            received += bytes.length;
            onProgress?.call(received, total);
            if (cancel?.isCancelled == true) abortCancelled();
          },
          onError: (Object err, StackTrace st) {
            if (done.isCompleted) return;
            if (cancel?.isCancelled == true) {
              done.completeError(const UpdateException(UpdateErrorKind.cancelled));
            } else {
              done.completeError(err, st);
            }
          },
          onDone: () {
            if (!done.isCompleted) done.complete();
          },
          cancelOnError: true,
        );
        cancel?.onCancel(abortCancelled);
        await done.future;
        await sink.flush();
        await sink.close();
        sink = null;
      } on UpdateException {
        rethrow;
      } on TimeoutException {
        if (cancel?.isCancelled == true) throw const UpdateException(UpdateErrorKind.cancelled);
        throw const UpdateException(UpdateErrorKind.network, 'timed out');
      } on SocketException catch (e) {
        if (cancel?.isCancelled == true) throw const UpdateException(UpdateErrorKind.cancelled);
        throw UpdateException(UpdateErrorKind.network, e.message);
      } on http.ClientException catch (e) {
        if (cancel?.isCancelled == true) throw const UpdateException(UpdateErrorKind.cancelled);
        throw UpdateException(UpdateErrorKind.network, e.message);
      }

      if (cancel?.isCancelled == true) throw const UpdateException(UpdateErrorKind.cancelled);
      if (release.size > 0 && received != release.size) {
        throw UpdateException(UpdateErrorKind.checksum, 'size mismatch ($received != ${release.size})');
      }
      final out = Uint8List(digest.digestSize);
      digest.doFinal(out, 0);
      final actualSha = _hex(out);
      if (actualSha != expectedSha) {
        throw const UpdateException(UpdateErrorKind.checksum, 'sha256 mismatch');
      }

      if (await target.exists()) await target.delete();
      await part.rename(target.path);
      part = null;
      await cleanupCache(keepFileName: fileName);
      return DownloadedApk(file: target, sha256: actualSha, size: received);
    } on UpdateException {
      await _cleanupPart(sink, part);
      rethrow;
    } on FileSystemException catch (e) {
      await _cleanupPart(sink, part);
      throw UpdateException(UpdateErrorKind.storage, e.message);
    } catch (e) {
      await _cleanupPart(sink, part);
      if (cancel?.isCancelled == true) throw const UpdateException(UpdateErrorKind.cancelled);
      throw UpdateException(UpdateErrorKind.network, '$e');
    } finally {
      client.close();
    }
  }

  Future<void> _cleanupPart(IOSink? sink, File? part) async {
    if (sink != null) await sink.close().then((_) {}, onError: (Object _) {});
    if (part != null) await part.delete().then((_) {}, onError: (Object _) {});
  }

  /// Removes old update packages and leftover `.part` files from `cache/updates/`, optionally keeping [keepFileName].
  Future<void> cleanupCache({String? keepFileName}) async {
    try {
      final dir = await updatesDirectory();
      if (!await dir.exists()) return;
      await for (final entry in dir.list()) {
        final name = entry.uri.pathSegments.isEmpty ? '' : entry.uri.pathSegments.last;
        if (keepFileName != null && name == keepFileName && !name.endsWith('.part')) continue;
        await entry.delete(recursive: true).then((_) {}, onError: (Object _) {});
      }
    } catch (_) {
      // Cache cleanup is best-effort.
    }
  }
}

/// Android native side of self-updates (`dshbots/update` in MainActivity.kt).
abstract class NativeUpdater {
  Future<bool> canInstall();
  Future<bool> openInstallSettings();
  Future<bool> installApk(String path);
}

class ChannelNativeUpdater implements NativeUpdater {
  static const _channel = MethodChannel('dshbots/update');

  @override
  Future<bool> canInstall() async {
    try {
      return await _channel.invokeMethod<bool>('canInstall') ?? false;
    } on PlatformException {
      return false;
    } on MissingPluginException {
      return false;
    }
  }

  @override
  Future<bool> openInstallSettings() async {
    try {
      return await _channel.invokeMethod<bool>('openInstallSettings') ?? false;
    } on PlatformException {
      return false;
    } on MissingPluginException {
      return false;
    }
  }

  @override
  Future<bool> installApk(String path) async {
    try {
      return await _channel.invokeMethod<bool>('install', {'path': path}) ?? false;
    } on PlatformException {
      return false;
    } on MissingPluginException {
      return false;
    }
  }
}

/// Only Android checks for and installs updates in-app; iOS updates through the App Store.
NativeUpdater? platformUpdater() => Platform.isAndroid ? ChannelNativeUpdater() : null;
