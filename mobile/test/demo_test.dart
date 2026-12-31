// The demo computer (lib/demo): opened from the first screen, every main screen reads only what it answers, a message
// gets the demo's reply, a question can be answered.
import 'package:dsh_bots/core/computer.dart';
import 'package:dsh_bots/core/models.dart';
import 'package:dsh_bots/demo/demo_api.dart';
import 'package:dsh_bots/demo/demo_world.dart';
import 'package:dsh_bots/l10n/app_localizations.dart';
import 'package:dsh_bots/state/providers.dart';
import 'package:dsh_bots/ui/app.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';

import 'support.dart';

void main() {
  testWidgets('the demo: first screen, chat, waiting, board, more', (tester) async {
    final m = await storeWith(const []);
    tester.view.physicalSize = const Size(1179, 2556);
    tester.view.devicePixelRatio = 3;
    addTearDown(tester.view.reset);
    await tester.pumpWidget(ProviderScope(
      retry: (_, _) => null,
      overrides: [prefsProvider.overrideWithValue(m), secretsProvider.overrideWithValue(m)],
      child: const DshBotsApp(),
    ));
    await tester.pumpAndSettle();
    final l = AppLocalizations.of(tester.element(find.byType(Scaffold).first));

    await tester.tap(find.text(l.tryDemo));
    await tester.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 300)));
    await settle(tester);
    expect(find.text('Atlas'), findsWidgets);
    final container = ProviderScope.containerOf(tester.element(find.byType(Scaffold).first));
    expect((await container.read(computersProvider.future)).active?.kind, ComputerKind.demo);
    final api = container.read(currentLinkProvider)!.api as DemoApi;

    // Atlas's chat, a message and the demo's answer.
    await tester.tap(find.text('Atlas').first);
    await settle(tester);
    expect(find.textContaining('This is a demo'), findsNothing);
    await tester.enterText(find.byType(TextField).last, 'Ship it');
    await tester.pump();
    await tester.tap(find.byTooltip(l.send));
    await settle(tester);
    await tester.pump(const Duration(seconds: 2));
    await settle(tester);
    expect(find.textContaining('This is a demo'), findsOneWidget);
    await tester.tap(find.byType(BackButton));
    await settle(tester);

    // The search finds the message just sent, and opens the chat at it.
    await tester.tap(find.byKey(const ValueKey('search')));
    await settle(tester);
    await tester.enterText(find.byType(TextField), 'ship it');
    await settle(tester);
    expect(find.text('${l.chatHits} · 1'), findsOneWidget);
    await tester.tap(find.byWidgetPredicate((w) => '${w.key}'.contains('hit-')));
    await settle(tester);
    expect(find.text('Ship it'), findsOneWidget);
    await tester.tap(find.byType(BackButton).last);
    await settle(tester);
    await tester.tap(find.byType(BackButton).last);
    await settle(tester);

    // Waiting: Compass's question, answered with a tap.
    await tester.tap(find.text(l.tabWaiting));
    await settle(tester);
    expect(tester.takeException(), isNull, reason: 'waiting');
    expect(find.text('Which day should Brewlog 2.0 launch?'), findsOneWidget);
    await tester.tap(find.text('Thursday'));
    await settle(tester);
    expect(find.text('Which day should Brewlog 2.0 launch?'), findsNothing);
    expect(api.world.tickets[DemoWorld.t4]!['stage'], 'done');

    // The approval beside it: allowed with a tap, and gone.
    await tester.tap(find.text(l.approvalAllowOnce));
    await settle(tester);
    expect(tester.takeException(), isNull, reason: 'approve');
    expect(find.text(l.approvalAllowOnce), findsNothing);
    expect(api.world.tickets[DemoWorld.t3]!['stage'], 'done');
    expect(api.world.asks, isEmpty);

    // The board: To review holds November revenue and spend (plus BL-3 after answering Compass's question).
    await tester.tap(find.text(l.tabBoard));
    await settle(tester);
    expect(tester.takeException(), isNull, reason: 'board');
    expect(find.textContaining('Blank screen after signing in'), findsWidgets);
    final reviewTab = find.descendant(of: find.byType(TabBar), matching: find.text(l.needsReview));
    await tester.ensureVisible(reviewTab);
    await tester.tap(reviewTab);
    await settle(tester);
    expect(find.text('November revenue and spend'), findsOneWidget);
    await tester.tap(find.text('November revenue and spend'));
    await settle(tester);
    expect(api.world.needs.firstWhere((n) => n['id'] == 'nd-demo-7')['viewed'], 1);
    await tester.tap(find.byType(BackButton).last);
    await settle(tester);
    expect(find.text('November revenue and spend'), findsNothing, reason: 'moved out of To review once opened');

    // Everything under More.
    await tester.tap(find.text(l.tabMore));
    await settle(tester);
    expect(tester.takeException(), isNull, reason: 'more');
    for (final title in [l.teams, l.appsTitle, l.scheduler, l.memory, l.usage, l.settingsTitle]) {
      await tester.tap(find.text(title));
      await settle(tester);
      expect(tester.takeException(), isNull, reason: title);
      await tester.tap(find.byType(BackButton).last);
      await settle(tester);
    }

    // A bot's profile, from the Teams page.
    await tester.tap(find.text(l.teams));
    await settle(tester);
    await tester.tap(find.text('Forge').first);
    await settle(tester);
    expect(find.text('Product engineer: builds features, fixes bugs, reviews and ships.'), findsWidgets);

    expect(api.unknown, isEmpty, reason: 'every read has a demo answer');
    expect(api.world.asks.where((a) => a['botId'] == DemoWorld.compass), isEmpty);
  });

  test('the demo: an approval can be turned down, and a task lists the one it handed on', () async {
    final w = DemoWorld(zh: false, catalog: const {'models': []}, templates: const []);
    final api = DemoApi(w);
    addTearDown(api.close);
    final ask = w.asks.firstWhere((a) => a['approval'] is Map);
    expect(await api.post('asks/${ask['id']}/answer', {'outcome': 'rejected'}), containsPair('ok', true));
    expect(w.asks, isNot(contains(ask)));
    expect(((await api.get('tickets/${DemoWorld.t2}'))! as Map).toString(), contains(DemoWorld.t8));
    expect(w.tickets[DemoWorld.t2]!['children'], [DemoWorld.t8]);
  });

  test('the demo in Chinese, and its usage over each range', () {
    final w = DemoWorld(zh: true, catalog: const {'models': []}, templates: const []);
    expect(w.bots[DemoWorld.compass]!['name'], 'Compass 运营');
    for (final r in ['today', '7d', '30d', '90d', 'all']) {
      final u = w.usage(r);
      expect((u['series'] as List).length, {'today': 1, '7d': 7, '30d': 30, '90d': 90, 'all': 120}[r]);
      expect(BotsState.parse({'bots': [for (final id in w.order) w.bots[id]]}).bots.length, 6);
    }
  });

  test('demo API reports needs.review, filters review=1, and marks viewed only by exact id and completion', () async {
    final w = DemoWorld(zh: false, catalog: const {'models': []}, templates: const []);
    final api = DemoApi(w);
    addTearDown(api.close);

    final st1 = BotsState.parse(await api.get('state'));
    expect(st1.needsReview, 1);

    final reviewList = ((await api.get('needs?review=1'))! as Map)['items'] as List;
    expect(reviewList.map((x) => (x as Map)['id']), ['nd-demo-7']);

    // Stale completion does not clear review.
    final stale = await api.post('needs/nd-demo-7/viewed', {'completion': 99});
    expect(stale, {'ok': true, 'review': true});
    expect(BotsState.parse(await api.get('state')).needsReview, 1);

    // Matching id and completion clears review.
    final ok = await api.post('needs/nd-demo-7/viewed', {'completion': 1});
    expect(ok, {'ok': true, 'review': false});
    expect(BotsState.parse(await api.get('state')).needsReview, 0);
  });
}
