// Avatars and chat images are fetched once and kept on the phone: across connections (a new port each time over SSH)
// and after the app was closed.
import 'dart:io';
import 'dart:typed_data';

import 'package:dsh_bots/core/api.dart';
import 'package:dsh_bots/ui/link_image.dart';
import 'package:flutter/painting.dart';
import 'package:flutter_test/flutter_test.dart';

/// A computer serving pictures, on [port] (an SSH forward's, new each connection).
class PictureApi extends BotsApi {
  PictureApi(this.port, this.pictures);

  final int port;
  final Map<String, List<int>> pictures;
  final asked = <String>[];

  @override
  Uri get baseUrl => Uri.parse('http://127.0.0.1:$port');

  @override
  Map<String, String> get headers => const {};

  @override
  Future<Object?> get(String path) => throw UnimplementedError();

  @override
  Future<Map<String, Object?>> post(String path, Map<String, Object?> body, {Duration? timeout}) => throw UnimplementedError();

  @override
  Future<StreamedAnswer> open(String path, {Future<void>? abort, String accept = '*/*', Map<String, String> extra = const {}}) async {
    asked.add(path);
    final p = pictures[path];
    if (p == null) return const StreamedAnswer(status: 404, headers: {}, body: Stream<List<int>>.empty());
    return StreamedAnswer(status: 200, headers: {'content-length': '${p.length}'}, body: Stream.value(p));
  }

  @override
  void close() {}
}

void main() {
  late Directory root;
  setUp(() => root = Directory.systemTemp.createTempSync('pictures'));
  tearDown(() => root.deleteSync(recursive: true));

  const v1 = '/__dsh_bots/avatar/bot-a?v=m1';
  const v2 = '/__dsh_bots/avatar/bot-a?v=m2';

  test('fetched once, then read from the phone, whatever link asks', () async {
    final pictures = {'avatar/bot-a?v=m1': [1, 2, 3]};
    final first = PictureApi(50001, pictures);
    expect(await keptPicture(first, 'c1', v1, root: root), Uint8List.fromList([1, 2, 3]));
    expect(first.asked, ['avatar/bot-a?v=m1']);
    // Connected again: another port, nothing asked.
    final again = PictureApi(50002, pictures);
    expect(await keptPicture(again, 'c1', v1, root: root), Uint8List.fromList([1, 2, 3]));
    expect(again.asked, isEmpty);
    // Another computer's bot of the same id is its own picture.
    final other = PictureApi(50003, {'avatar/bot-a?v=m1': [9]});
    expect(await keptPicture(other, 'c2', v1, root: root), Uint8List.fromList([9]));
    expect(other.asked, ['avatar/bot-a?v=m1']);
  });

  test('a new avatar is fetched and the old one dropped; a picture not there is not kept', () async {
    final api = PictureApi(50001, {'avatar/bot-a?v=m1': [1], 'avatar/bot-a?v=m2': [2], 'image/att-1': [7, 7]});
    await keptPicture(api, 'c1', v1, root: root);
    await keptPicture(api, 'c1', '/__dsh_bots/image/att-1', root: root);
    expect(await keptPicture(api, 'c1', v2, root: root), Uint8List.fromList([2]));
    final files = Directory('${root.path}/pictures').listSync(recursive: true).whereType<File>().toList();
    expect(files, hasLength(2), reason: 'the new avatar and the chat image');
    await expectLater(keptPicture(api, 'c1', '/__dsh_bots/avatar/bot-b?v=x', root: root), throwsA(isA<ApiException>()));
    expect(Directory('${root.path}/pictures').listSync(recursive: true).whereType<File>(), hasLength(2));
    await forgetPicturesOf('c1', root: root);
    expect(Directory('${root.path}/pictures').listSync(recursive: true).whereType<File>(), isEmpty);
  });

  test('the same picture of the same computer is one image to the app, through any link', () {
    final a = PictureApi(50001, const {});
    final b = PictureApi(50002, const {});
    expect(linkImage(a, v1), isA<NetworkImage>(), reason: 'a link not yet tied to a computer fetches as before');
    keepPicturesOf(a, 'c1');
    keepPicturesOf(b, 'c1');
    expect(linkImage(a, v1), linkImage(b, v1));
    expect(linkImage(a, v1), isNot(linkImage(a, v2)));
  });
}
