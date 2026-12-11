// A handed-over file previewed on the phone, natively: Markdown on the app's own page, a PDF in Quick Look (iOS) or the
// app that opens PDFs (Android). Needs no computer. Screenshots use the handshake of ssh_connect.dart's `shot`:
//
//   flutter test integration_test/preview_test.dart -d <simulator>
//
// On Android the PDF opens in another app, and the test goes on only once that app is closed: press Back on the
// emulator after the PDF shows.
import 'dart:convert';
import 'dart:io';

import 'package:cupertino_ui/cupertino_ui.dart' show GlobalCupertinoLocalizations;
import 'package:dsh_bots/l10n/app_localizations.dart';
import 'package:dsh_bots/ui/file_preview.dart';
import 'package:flutter_localizations/flutter_localizations.dart' show GlobalWidgetsLocalizations;
import 'package:flutter_test/flutter_test.dart';
import 'package:integration_test/integration_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:path_provider/path_provider.dart';

import 'ssh_connect.dart' show hold, shot;

/// A one-page PDF that says [text].
List<int> onePagePdf(String text) {
  final content = 'BT /F1 28 Tf 40 120 Td ($text) Tj ET';
  final objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 420 240] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    '<< /Length ${content.length} >>\nstream\n$content\nendstream',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  final out = StringBuffer('%PDF-1.4\n');
  final offsets = <int>[];
  for (var i = 0; i < objects.length; i++) {
    offsets.add(out.length);
    out.write('${i + 1} 0 obj\n${objects[i]}\nendobj\n');
  }
  final xref = out.length;
  out.write('xref\n0 ${objects.length + 1}\n0000000000 65535 f \n');
  for (final o in offsets) {
    out.write('${o.toString().padLeft(10, '0')} 00000 n \n');
  }
  out.write('trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n$xref\n%%EOF\n');
  return ascii.encode(out.toString());
}

void main() {
  IntegrationTestWidgetsFlutterBinding.ensureInitialized();

  testWidgets('Markdown on the app\'s page, a PDF in the system viewer', (tester) async {
    // Where the app downloads handed-over files (what Android's file provider may hand on).
    final dir = Directory('${(await getTemporaryDirectory()).path}/delivered/preview-test')..createSync(recursive: true);
    final md = File('${dir.path}/weekly-report.md')
      ..writeAsStringSync('# Weekly report\n\nShipped **Bots 0.25**.\n\n- Claude Code runs a bot\n- squad memory\n\n```sh\nnpm test\n```\n');
    final pdf = File('${dir.path}/plan.pdf')..writeAsBytesSync(onePagePdf('Hello from a bot'));
    await tester.pumpWidget(MaterialApp(
      localizationsDelegates: const [
        AppLocalizations.delegate,
        GlobalMaterialLocalizations.delegate,
        GlobalWidgetsLocalizations.delegate,
        GlobalCupertinoLocalizations.delegate,
      ],
      supportedLocales: AppLocalizations.supportedLocales,
      home: Builder(
        builder: (context) => Scaffold(
          body: Center(
            child: Column(mainAxisSize: MainAxisSize.min, children: [
              TextButton(onPressed: () => previewFile(context, md, name: 'weekly-report.md'), child: const Text('open md')),
              TextButton(onPressed: () => previewFile(context, pdf, name: 'plan.pdf'), child: const Text('open pdf')),
            ]),
          ),
        ),
      ),
    ));
    await tester.pumpAndSettle();

    await tester.tap(find.text('open md'));
    await hold(tester, const Duration(seconds: 2));
    expect(find.text('Weekly report'), findsOneWidget);
    expect(find.text('npm test'), findsOneWidget);
    await shot(tester, 'preview-md');
    Navigator.of(tester.element(find.text('Weekly report'))).pop();
    await hold(tester, const Duration(seconds: 1));

    await tester.tap(find.text('open pdf'));
    // Quick Look is over the app now; Flutter's page is under it. The first time a simulator starts it, it takes a few
    // seconds.
    await hold(tester, const Duration(seconds: 6));
    await shot(tester, 'preview-pdf');
  });
}
