import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';
import 'dart:ui' as ui;

import 'package:flutter/foundation.dart';
import 'package:flutter/painting.dart';
import 'package:path_provider/path_provider.dart';
import 'package:pointycastle/digests/sha256.dart';

import '../core/api.dart';

// Pictures of a computer kept on this phone. An avatar (`/__dsh_bots/avatar/<id>?v=<n>`, a new `v` for a new picture)
// and a chat's image (`/__dsh_bots/image/<id>`, one image for good) never change at their path, so each is fetched
// once and read from this phone after: across connections (an SSH forward is on another port each time, so the URL is
// not the same) and after the app was closed. They go in the app's cache folder, which the system may empty.

final Expando<String> _computers = Expando('computer');

/// Says which computer [api] reaches: the pictures fetched through it are kept as that computer's.
void keepPicturesOf(BotsApi api, String computerId) => _computers[api] = computerId;

/// The computer [api] reaches, once [keepPicturesOf] said.
String? computerOf(BotsApi api) => _computers[api];

/// A short name for [text], safe for a file (the start of its SHA-256).
String keyOf(String text) {
  final d = SHA256Digest().process(Uint8List.fromList(utf8.encode(text)));
  return [for (final b in d.take(16)) b.toRadixString(16).padLeft(2, '0')].join();
}

/// The picture at [rootPath] through [api]: kept on this phone once fetched, when the computer is known
/// ([keepPicturesOf]); fetched each time as before otherwise.
ImageProvider linkImage(BotsApi api, String rootPath) {
  final computer = _computers[api];
  if (computer == null || computer.isEmpty || !rootPath.startsWith(kRoutePrefix)) {
    return NetworkImage(api.resolve(rootPath).toString(), headers: api.headers);
  }
  return KeptImage(api: api, computer: computer, path: rootPath);
}

/// A computer's picture kept on this phone ([keptPicture]). Two are the same picture when they are the same path of the
/// same computer, whichever link fetched them, so the app's memory cache holds across connections too.
@immutable
class KeptImage extends ImageProvider<KeptImage> {
  const KeptImage({required this.api, required this.computer, required this.path, this.root});

  final BotsApi api;
  final String computer;

  /// From the root, query included.
  final String path;

  /// Where pictures are kept instead of the app's cache folder (tests).
  final Directory? root;

  @override
  Future<KeptImage> obtainKey(ImageConfiguration configuration) => SynchronousFuture<KeptImage>(this);

  @override
  ImageStreamCompleter loadImage(KeptImage key, ImageDecoderCallback decode) =>
      MultiFrameImageStreamCompleter(codec: _load(decode), scale: 1, debugLabel: path);

  Future<ui.Codec> _load(ImageDecoderCallback decode) async {
    final bytes = await keptPicture(api, computer, path, root: root);
    try {
      return await decode(await ui.ImmutableBuffer.fromUint8List(bytes));
    } catch (_) {
      // Not a picture after all: not kept, so the next try fetches it again.
      await forgetPicture(computer, path, root: root);
      rethrow;
    }
  }

  @override
  bool operator ==(Object other) => other is KeptImage && other.computer == computer && other.path == path;

  @override
  int get hashCode => Object.hash(computer, path);

  @override
  String toString() => 'KeptImage($computer, $path)';
}

Future<Directory>? _cacheFolder;

Future<Directory> _folderOf(String computer, Directory? root) async {
  final base = root ?? await (_cacheFolder ??= getApplicationCacheDirectory());
  return Directory('${base.path}/pictures/${_name(computer)}');
}

/// A name safe for a file, one for each text.
String _name(String s) => base64Url.encode(utf8.encode(s)).replaceAll('=', '');

/// The file of [path]: its path's name, then its query's (`<path>.<query>`), so the older versions of one picture are
/// the files that start the same.
Future<File> _fileOf(String computer, String path, Directory? root) async {
  final dir = await _folderOf(computer, root);
  final q = path.indexOf('?');
  final name = q < 0 ? _name(path) : '${_name(path.substring(0, q))}.${_name(path.substring(q + 1))}';
  return File('${dir.path}/$name');
}

/// The bytes of the picture at [path] (from the root, query included) of [computer]: the copy on this phone, else
/// fetched through [api] and kept.
Future<Uint8List> keptPicture(BotsApi api, String computer, String path, {Directory? root}) async {
  final file = await _fileOf(computer, path, root);
  try {
    final kept = await file.readAsBytes();
    if (kept.isNotEmpty) return kept;
  } on FileSystemException {
    // Not kept yet.
  }
  final answer = await api.open(path.substring(kRoutePrefix.length), accept: 'image/*');
  if (answer.status != 200) {
    unawaited(answer.body.drain<void>().then((_) {}, onError: (Object _) {}));
    throw ApiException(ApiFailure.badResponse, 'HTTP ${answer.status}', answer.status);
  }
  final b = BytesBuilder(copy: false);
  await for (final chunk in answer.body) {
    b.add(chunk);
  }
  final bytes = b.takeBytes();
  if (bytes.isEmpty) throw const ApiException(ApiFailure.badResponse, 'empty');
  try {
    await file.parent.create(recursive: true);
    // Whole or not at all: a copy is written aside and then put in place.
    final part = File('${file.path}.part');
    await part.writeAsBytes(bytes, flush: true);
    await part.rename(file.path);
    await _dropOlder(file);
  } on FileSystemException {
    // Not kept this time: fetched again next time.
  }
  return bytes;
}

/// An avatar's earlier pictures (the same path, another `v`) are not shown again.
Future<void> _dropOlder(File kept) async {
  final name = kept.uri.pathSegments.last;
  final dot = name.indexOf('.');
  if (dot < 0) return;
  final stem = name.substring(0, dot + 1);
  await for (final e in kept.parent.list()) {
    final other = e.uri.pathSegments.last;
    if (e is File && other != name && other.startsWith(stem) && !other.endsWith('.part')) {
      await e.delete().then((_) {}, onError: (Object _) {});
    }
  }
}

Future<void> forgetPicture(String computer, String path, {Directory? root}) async {
  final file = await _fileOf(computer, path, root);
  await file.delete().then((_) {}, onError: (Object _) {});
}

/// Every picture kept of [computer] (it was removed from the app).
Future<void> forgetPicturesOf(String computer, {Directory? root}) async {
  try {
    final dir = await _folderOf(computer, root);
    if (await dir.exists()) await dir.delete(recursive: true);
  } catch (_) {
    // A cache: the system clears it in time.
  }
}
