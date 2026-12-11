// Pictures and files against a real Harness over SSH (the defines of connect_over_ssh_test.dart): a bot's picture is
// kept on the phone once fetched, and a file a message references opens in the app (Bots 0.25.3). Seed first, with
// curl on the phone port: an image avatar for the first bot (`POST avatar {id, dataUrl}`) and a message to it that
// references a Markdown file (`POST send {to, text, files: [<full path>]}`) whose name is FILE_NAME and whose first
// heading is FILE_HEADING.
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:integration_test/integration_test.dart';
import 'package:path_provider/path_provider.dart';

import 'ssh_connect.dart';

const fileName = String.fromEnvironment('FILE_NAME', defaultValue: '周报.md');
const fileHeading = String.fromEnvironment('FILE_HEADING', defaultValue: '本周进展');

void main() {
  IntegrationTestWidgetsFlutterBinding.ensureInitialized();

  testWidgets('a bot\'s picture is kept on the phone; a referenced file opens in the app', (tester) async {
    if (!haveComputer) {
      markTestSkipped('pass SSH_HOST, SSH_USER and SSH_KEY_B64');
      return;
    }
    await connectOverSsh(tester);
    await hold(tester, const Duration(seconds: 3));
    final pictures = Directory('${(await getApplicationCacheDirectory()).path}/pictures');
    expect(pictures.existsSync() ? pictures.listSync(recursive: true).whereType<File>().where((f) => !f.path.endsWith('.part')) : const <File>[], isNotEmpty,
        reason: 'the avatar fetched is kept');
    await shot(tester, 'files-1-bots');

    await tester.tap(find.text(expectBot).first);
    final chip = find.textContaining(fileName);
    await pumpUntil(tester, chip);
    await hold(tester, const Duration(seconds: 1));
    await shot(tester, 'files-2-chat');

    await tester.ensureVisible(chip.last);
    await hold(tester, const Duration(milliseconds: 500));
    await tester.tap(chip.last);
    await pumpUntil(tester, find.text(fileHeading));
    await shot(tester, 'files-3-preview');
  });
}
