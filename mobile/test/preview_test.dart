// A handed-over file opens in the app: Markdown, text and pictures on a page of its own, the rest in the system's
// viewer.
import 'dart:convert';
import 'dart:io';

import 'package:dsh_bots/l10n/app_localizations.dart';
import 'package:dsh_bots/ui/file_preview.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';

void main() {
  test('what shows a file, by its name', () {
    PreviewKind? k(String name, {bool ios = true}) => previewKindOfName(name, ios: ios);
    expect(k('report.md'), PreviewKind.markdown);
    expect(k('Notes.MARKDOWN'), PreviewKind.markdown);
    expect(k('cover.png'), PreviewKind.image);
    expect(k('photo.JPG'), PreviewKind.image);
    expect(k('main.dart'), PreviewKind.text);
    expect(k('data.json'), PreviewKind.text);
    expect(k('Dockerfile'), PreviewKind.text);
    expect(k('plan.pdf'), PreviewKind.system);
    expect(k('deck.pptx'), PreviewKind.system);
    expect(k('page.html'), PreviewKind.system);
    expect(k('clip.mp4'), PreviewKind.system);
    expect(k('photo.heic'), PreviewKind.system);
    // Quick Look shows a table; Android has nothing of its own for it.
    expect(k('sales.csv'), PreviewKind.system);
    expect(k('sales.csv', ios: false), PreviewKind.text);
    // No extension: its bytes say.
    expect(k('NOTES'), isNull);
    expect(previewKindOfBytes(utf8.encode('plain words, 中文')), PreviewKind.text);
    // The sample ends inside a character.
    expect(previewKindOfBytes(utf8.encode('plain words, 中文').sublist(0, 15)), PreviewKind.text);
    expect(previewKindOfBytes([0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 13]), PreviewKind.system);
    expect(previewKindOfBytes([0xff, 0xfe, 0xfd, 0x41, 0x42, 0x43, 0x44, 0x45, 0x46]), PreviewKind.system);
  });

  test('a file too big for a page goes to the system viewer; big Markdown shows as text', () async {
    final dir = Directory.systemTemp.createTempSync('preview');
    addTearDown(() => dir.deleteSync(recursive: true));
    final big = File('${dir.path}/big.md')..writeAsStringSync('# x\n' * (previewMarkdownLimit ~/ 4 + 1));
    expect(await previewKindOf(big, 'big.md', ios: true), PreviewKind.text);
    final huge = File('${dir.path}/huge.log')..writeAsBytesSync(List.filled(previewTextLimit + 1, 0x61));
    expect(await previewKindOf(huge, 'huge.log', ios: true), PreviewKind.system);
    final bare = File('${dir.path}/NOTES')..writeAsStringSync('remember the milk');
    expect(await previewKindOf(bare, 'NOTES', ios: true), PreviewKind.text);
  });

  testWidgets('Markdown reads as Markdown, with a share button', (tester) async {
    final dir = Directory.systemTemp.createTempSync('preview');
    addTearDown(() => dir.deleteSync(recursive: true));
    final f = File('${dir.path}/report.md')..writeAsStringSync('# Weekly report\n\n- shipped **0.25**\n');
    await tester.runAsync(() async {
      await tester.pumpWidget(MaterialApp(
        localizationsDelegates: AppLocalizations.localizationsDelegates,
        supportedLocales: AppLocalizations.supportedLocales,
        home: FilePreviewPage(file: f, name: 'report.md', kind: PreviewKind.markdown),
      ));
      // The file is really read, which takes as long as the computer is busy.
      for (var i = 0; i < 200 && find.text('Weekly report').evaluate().isEmpty; i++) {
        await Future<void>.delayed(const Duration(milliseconds: 50));
        await tester.pump();
      }
    });
    await tester.pump();
    expect(find.text('report.md'), findsOneWidget);
    expect(find.text('Weekly report'), findsOneWidget);
    expect(find.text('# Weekly report'), findsNothing);
    expect(find.byTooltip('Share or save'), findsOneWidget);
  });
}
