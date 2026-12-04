// Runs on a simulator or a phone against a real Harness, through the real screens:
//   flutter test integration_test/connect_over_ssh_test.dart -d <device> \
//     --dart-define=SSH_HOST=127.0.0.1 --dart-define=SSH_PORT=22 --dart-define=SSH_USER=<user> \
//     --dart-define=SSH_KEY_B64=<base64 of a private key the computer accepts>
// It adds the computer with an imported key, connects, and waits for the bot list.
import 'dart:convert';

import 'package:dsh_bots/l10n/app_localizations.dart';
import 'package:dsh_bots/main.dart' as app;
import 'package:flutter_test/flutter_test.dart';
import 'package:integration_test/integration_test.dart';
import 'package:material_ui/material_ui.dart';

const host = String.fromEnvironment('SSH_HOST');
const port = String.fromEnvironment('SSH_PORT', defaultValue: '22');
const user = String.fromEnvironment('SSH_USER');
const keyB64 = String.fromEnvironment('SSH_KEY_B64');
const expectBot = String.fromEnvironment('EXPECT_BOT', defaultValue: 'Atlas');
const holdSeconds = int.fromEnvironment('HOLD_SECONDS');

Future<void> pumpUntil(WidgetTester tester, Finder f, {Duration timeout = const Duration(seconds: 40)}) async {
  final end = DateTime.now().add(timeout);
  while (DateTime.now().isBefore(end)) {
    await tester.pump(const Duration(milliseconds: 250));
    if (f.evaluate().isNotEmpty) return;
  }
  throw TestFailure('not found within $timeout: $f');
}

void main() {
  IntegrationTestWidgetsFlutterBinding.ensureInitialized();

  testWidgets('add a computer over SSH and see its bots', (tester) async {
    if (host.isEmpty || keyB64.isEmpty) {
      markTestSkipped('pass SSH_HOST, SSH_USER and SSH_KEY_B64');
      return;
    }
    app.main();
    await tester.pumpAndSettle();
    final l = AppLocalizations.of(tester.element(find.byType(Scaffold).first));

    await tester.tap(find.text(l.addViaSsh));
    await tester.pumpAndSettle();
    final fields = find.byType(TextFormField);
    await tester.enterText(fields.at(0), 'Test Mac');
    await tester.enterText(fields.at(1), host);
    await tester.enterText(fields.at(2), user);
    await tester.enterText(fields.at(3), port);
    await tester.tap(find.text(l.authImported));
    await tester.pumpAndSettle();
    await tester.enterText(find.byType(TextFormField).at(4), utf8.decode(base64.decode(keyB64)));
    await tester.pumpAndSettle();
    // The form is a lazy list: the button is built only once scrolled to.
    final connect = find.text(l.connectAndSave);
    await tester.scrollUntilVisible(connect, 200, scrollable: find.byType(Scrollable).first);
    await tester.tap(connect);

    await pumpUntil(tester, find.text(expectBot));
    expect(find.text(expectBot), findsWidgets);
    for (var i = 0; i < holdSeconds * 4; i++) {
      await tester.pump(const Duration(milliseconds: 250));
    }
  });
}
