// A card: its sub-tasks, what it waits for, its history, words added to it, and the SOP it is done by.
import 'package:dsh_bots/core/board.dart';
import 'package:dsh_bots/core/tasks.dart';
import 'package:dsh_bots/ui/chat_widgets.dart';
import 'package:dsh_bots/ui/task_page.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';

import 'support.dart';

final t0 = DateTime(2026, 12, 3, 10).millisecondsSinceEpoch;
const min = 60 * 1000;

Map<String, Object?> ticket(String id, String title, {String botId = 'b2', String stage = 'working', String parentId = ''}) =>
    {'id': id, 'title': title, 'botId': botId, 'stage': stage, 'requester': {'kind': 'user'}, 'createdAt': t0, 'updatedAt': t0 + min, if (parentId.isNotEmpty) 'parentId': parentId};

Map<String, Object?> card(String status, [Map<String, Object?> extra = const {}]) => {
      'id': 'nwork0001',
      'title': 'Ship the site',
      'ref': 'OPC-2',
      'status': status,
      'done': 0,
      'total': 1,
      'bots': ['b2'],
      'createdAt': t0,
      'updatedAt': t0 + min,
      ...extra,
    };

final Map<String, Object?> sops = {
  'sops': [
    {'id': 'sop1', 'team': 'opc', 'name': 'Release', 'when': 'A new version goes out', 'steps': '1. Build'},
    {'id': 'sop2', 'team': 'lab', 'name': 'Experiment', 'when': '', 'steps': '1. Try'},
  ],
};

/// Two teams: one Compass leads, one without a lead.
final List<Map<String, Object?>> teams = [
  {'id': 'opc', 'name': {'en': 'One-person company'}, 'color': '#aa5500', 'lead': 'b3'},
  {'id': 'lab', 'name': {'en': 'Lab'}, 'color': '#00aa55'},
];

void main() {
  test('the tasks behind a card: each followed by what it handed on; one whose parent is not listed stands alone', () {
    final v = NeedView.parse(card('working', {
      'tickets': [ticket('a', 'A'), ticket('b', 'B')],
      'subtasks': [ticket('b1', 'B1', parentId: 'b'), ticket('a1', 'A1', parentId: 'a'), ticket('a11', 'A11', parentId: 'a1'), ticket('x', 'X', parentId: 'gone')],
    }))!;
    expect([for (final (TicketRow t, int depth) in v.taskTree) (t.id, depth)], [('a', 0), ('a1', 1), ('a11', 2), ('b', 0), ('b1', 1), ('x', 0)]);
  });

  test('a card\'s history: words, tasks and reports; what is unknown is left out', () {
    final items = HistoryItem.list({
      'items': [
        {'kind': 'ask', 'at': 1, 'text': 'Ship it', 'questions': [{'ticket': 't', 'botId': 'b2', 'text': 'When?'}]},
        {'kind': 'task', 'at': 2, 'ticket': 't', 'botId': 'b2', 'title': 'Deploy'},
        {'kind': 'report', 'at': 3, 'ticket': 't', 'botId': 'b2', 'status': 'done', 'text': 'Done'},
        {'kind': 'new', 'at': 4},
      ],
    })!;
    expect([for (final x in items) x.runtimeType], [HistoryAsk, HistoryTask, HistoryReport]);
    expect((items.first as HistoryAsk).questions.single.text, 'When?');
    expect(HistoryItem.list({'ok': true}), isNull);
  });

  Future<FakeApi> board(WidgetTester tester, Map<String, Object?> Function() view, {String bots = '0.48.0', String column = '', bool withSops = false, bool open = true}) async {
    final api = await openApp(tester, botsVersion: bots);
    api.state = {...api.state, 'asks': const <Object?>[], 'teams': teams};
    api.gets['needs'] = () => {'items': [view()], 'next_offset': null};
    api.gets['projects'] = () => {'items': const <Object?>[]};
    api.gets['needs/nwork0001'] = view;
    if (withSops) api.gets['sops'] = () => sops;
    await tester.pump(const Duration(seconds: 6));
    await settle(tester);
    await tester.tap(find.text('Board'));
    await settle(tester);
    if (column.isNotEmpty) {
      final tab = find.descendant(of: find.byType(TabBar), matching: find.text(column));
      await tester.ensureVisible(tab);
      await tester.tap(tab);
      await settle(tester);
    }
    if (open) {
      await tester.tap(find.text('Ship the site'));
      await settle(tester);
    }
    return api;
  }

  Future<void> say(WidgetTester tester, String text) async {
    await toastGone(tester);
    await tester.enterText(find.byType(TextField).last, text);
    await tester.pump();
    await tester.tap(find.byTooltip('Send'));
    await settle(tester);
  }

  testWidgets('sub-tasks: how many still go on, on the board and on the card, and which', (tester) async {
    await board(tester, () => card('working', {
          'runningSubtasks': 1,
          'tickets': [ticket('tk1', 'Deploy the site', stage: 'done')],
          'subtasks': [ticket('tk2', 'Check the links', botId: 'b3', parentId: 'tk1')],
        }), open: false);
    expect(find.text('Sub-tasks still in progress: 1'), findsOneWidget);
    await tester.tap(find.text('Ship the site'));
    await settle(tester);
    expect(find.text('Sub-tasks still in progress: 1'), findsOneWidget);
    await tester.scrollUntilVisible(find.text('Check the links'), 200, scrollable: find.byType(Scrollable).first);
    expect(find.text('The tasks behind it (2)'), findsOneWidget);
    expect(tester.getTopLeft(find.text('Check the links')).dx, greaterThan(tester.getTopLeft(find.text('Deploy the site')).dx));
    await tester.pumpWidget(const SizedBox());
  });

  testWidgets('one waiting for an approval says so, in the person\'s language', (tester) async {
    await board(tester, () => card('waiting', {
          'waiting': ['tk1'],
          'latest': {'status': 'question', 'at': t0, 'botId': 'b2', 'ticket': 'tk1', 'preview': 'bash', 'approval': true, 'display': {'en': 'Delete the old build', 'zh': '删除旧的构建'}},
          'tickets': [ticket('tk1', 'Deploy the site')],
        }), column: 'Waiting for you');
    expect(find.text('Forge waits for your approval:'), findsOneWidget);
    expect(find.text('Delete the old build'), findsWidgets);
    await tester.pumpWidget(const SizedBox());
  });

  testWidgets('files handed over show among what was delivered, words or not', (tester) async {
    await board(tester, () => card('done', {
          'results': [
            {'at': t0, 'botId': 'b2', 'ticket': 'tk1', 'text': '', 'files': [{'path': '/work/report.pdf', 'name': 'report.pdf', 'sessionId': 's1', 'seq': 4, 'index': 0}]},
          ],
        }), column: 'Done');
    expect(find.text('What was delivered'), findsOneWidget);
    expect(find.byType(DeliveredCards), findsOneWidget);
    expect(find.textContaining('report.pdf'), findsOneWidget);
    await tester.pumpWidget(const SizedBox());
  });

  testWidgets('its history: the words with what they answered, the task taken on, its report; a task opens from it', (tester) async {
    final api = await board(tester, () => card('working', {'tickets': [ticket('tk1', 'Deploy the site')]}));
    api.gets['needs/nwork0001/history'] = () => {
          'items': [
            {'kind': 'ask', 'at': t0, 'text': 'Ship the site please'},
            {'kind': 'task', 'at': t0 + min, 'ticket': 'tk1', 'botId': 'b2', 'title': 'Deploy the site'},
            {'kind': 'report', 'at': t0 + 2 * min, 'ticket': 'tk1', 'botId': 'b2', 'status': 'question', 'text': 'Which domain?'},
            {'kind': 'ask', 'at': t0 + 3 * min, 'text': 'a.dev', 'questions': [{'ticket': 'tk1', 'botId': 'b2', 'text': 'Which domain?'}]},
          ],
        };
    await tester.tap(find.byTooltip('History'));
    await settle(tester);
    expect(find.text('Ship the site please'), findsOneWidget);
    expect(find.text('a.dev'), findsOneWidget);
    expect(find.byType(QuoteLine), findsOneWidget);
    api.gets['tickets/tk1'] = () => {...ticket('tk1', 'Deploy the site'), 'text': 'Deploy it', 'reports': const <Object?>[]};
    await tester.tap(find.text('Forge took on “Deploy the site”'));
    await settle(tester);
    expect(find.byType(TaskPage), findsOneWidget);
    await tester.pumpWidget(const SizedBox());
  });

  testWidgets('words added go to its task, or to the dispatcher, and it says to whom; refused, they come back', (tester) async {
    final api = await board(tester, () => card('working', {'tickets': [ticket('tk1', 'Deploy the site')]}));
    const path = 'needs/nwork0001/message';
    api.answers[path] = (_) => {'ok': true, ...card('working', {'tickets': [ticket('tk1', 'Deploy the site')]}), 'sentTo': {'ticket': 'tk1'}};
    await say(tester, 'Add a sitemap');
    expect(api.posts.last.$2, {'text': 'Add a sitemap'});
    expect(find.text('Sent to Forge’s task.'), findsOneWidget);
    api.answers[path] = (_) => {'ok': true, ...card('working'), 'sentTo': {'bot': 'b1'}};
    await say(tester, 'And a favicon');
    expect(find.text('Sent to Atlas.'), findsOneWidget);
    api.answers[path] = (_) => {'ok': false, 'reason': 'this card is archived'};
    await say(tester, 'One more');
    expect(find.text('this card is archived'), findsOneWidget);
    expect(tester.widget<TextField>(find.byType(TextField).last).controller!.text, 'One more');
    await tester.pumpWidget(const SizedBox());
  });

  testWidgets('in To do there is nothing to add to yet; an older Bots has neither box nor history', (tester) async {
    await board(tester, () => card('todo'), column: 'To do');
    expect(find.text('This card is in To do: start it, then add to it here.'), findsOneWidget);
    expect(find.byType(TextField), findsNothing);
    expect(find.byKey(const ValueKey('sop')), findsNothing, reason: 'no team has one');
    await tester.pumpWidget(const SizedBox());
    await board(tester, () => card('working'), bots: '0.25.0');
    expect(find.byTooltip('History'), findsNothing);
    expect(find.byType(TextField), findsNothing);
    await tester.pumpWidget(const SizedBox());
  });

  group('SOPs', () {
    testWidgets('a new card done by one: the team\'s lead takes it; one of a team without a lead cannot be chosen', (tester) async {
      final api = await board(tester, () => card('working'), withSops: true, open: false);
      await tester.tap(find.text('New card'));
      await settle(tester);
      await tester.enterText(find.widgetWithText(TextField, 'Title'), 'Ship 2.0');
      await tester.pump();
      await tester.ensureVisible(find.byKey(const ValueKey('sop')));
      await tester.tap(find.byKey(const ValueKey('sop')));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Experiment (no lead)').last);
      await tester.pumpAndSettle();
      expect(find.text('Release'), findsWidgets, reason: 'still open: that one is disabled');
      await tester.tap(find.text('Release').last);
      await tester.pumpAndSettle();
      expect(find.textContaining('Compass, the team’s lead, takes the card'), findsOneWidget);
      await tester.ensureVisible(find.text('Add to To do'));
      await tester.tap(find.text('Add to To do'));
      await settle(tester);
      final made = api.posts.where((p) => p.$1 == 'needs/create').single.$2;
      expect((made['sop'], made['assignee']), ('sop1', ''));
      await tester.pumpWidget(const SizedBox());
    });

    testWidgets('chosen on a card in To do; started, nobody asks who takes it', (tester) async {
      Map<String, Object?> now = card('todo');
      final api = await board(tester, () => now, withSops: true, column: 'To do');
      await tester.tap(find.byKey(const ValueKey('sop')));
      await tester.pumpAndSettle();
      now = card('todo', const {'sop': {'id': 'sop1', 'name': 'Release', 'lead': 'b3'}});
      await tester.tap(find.text('Release').last);
      await tester.pumpAndSettle();
      final saved = api.posts.last;
      expect(saved.$2, containsPair('sop', 'sop1'));
      await tester.pump(const Duration(seconds: 6));
      await settle(tester);
      await tester.ensureVisible(find.text('Start'));
      await tester.tap(find.text('Start'));
      await settle(tester);
      expect(api.posts.last.$1, 'needs/nwork0001/start');
      expect(api.posts.last.$2, {'assignee': ''});
      await tester.pumpWidget(const SizedBox());
    });

    testWidgets('deleted since: the card says so and does not start, from its page or by a long press', (tester) async {
      final api = await board(tester, () => card('todo', const {'sop': {'id': 'old', 'name': 'Old way', 'problem': 'gone'}}), withSops: true, column: 'To do', open: false);
      await tester.longPress(find.text('Ship the site'));
      await settle(tester);
      await tester.tap(find.text('Start'));
      await settle(tester);
      expect(find.textContaining('The SOP “Old way” was deleted.'), findsOneWidget);
      await tester.tap(find.text('Ship the site'));
      await settle(tester);
      expect(find.text('Old way'), findsWidgets);
      await tester.tap(find.text('Start'), warnIfMissed: false);
      await settle(tester);
      expect(api.posts.where((p) => p.$1.endsWith('/start')), isEmpty);
      await tester.pumpWidget(const SizedBox());
    });

    testWidgets('a card at work names the one it goes by', (tester) async {
      await board(tester, () => card('working', const {'sop': {'id': 'sop1', 'name': 'Release'}}), withSops: true);
      expect(find.text('SOP: Release'), findsOneWidget);
      expect(find.byKey(const ValueKey('sop')), findsNothing);
      await tester.pumpWidget(const SizedBox());
    });
  });
}
