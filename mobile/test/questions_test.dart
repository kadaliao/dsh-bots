// The task page: the questions that wait for the person, which one a message answers, what answered the others, the
// model it runs on, and the SOP it goes by; and the command an approval is about.
import 'package:dsh_bots/core/tasks.dart';
import 'package:dsh_bots/ui/chat_widgets.dart';
import 'package:dsh_bots/ui/key_card.dart';
import 'package:dsh_bots/ui/questions.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';

import 'support.dart';

final t0 = DateTime(2026, 12, 3, 10).millisecondsSinceEpoch;
const min = 60 * 1000;

Map<String, Object?> question(int at, String asks, {String more = '', List<String> options = const [], bool multi = false, Map<String, Object?> extra = const {'waiting': true}}) => {
      'at': at,
      'status': 'question',
      'question': asks,
      'text': more.isEmpty ? asks : '$asks\n\n$more',
      if (options.isNotEmpty) 'options': [for (final o in options) {'label': o}],
      if (multi) 'multiSelect': true,
      ...extra,
    };

Map<String, Object?> task(List<Map<String, Object?>> reports, {String stage = 'question', Map<String, Object?> extra = const {}}) => {
      'id': 'tfail0001',
      'title': 'Ship the release',
      'botId': 'b3',
      'stage': stage,
      'requester': {'kind': 'user'},
      'createdAt': t0,
      'updatedAt': t0 + min,
      'sessionId': 's3',
      'text': 'Ship it',
      'reports': reports,
      ...extra,
    };

const said = 'tickets/tfail0001/message';

void main() {
  group('parsing', () {
    test('a question: its background apart from what it asks, its answers, what answered it', () {
      final r = TaskReport.parse({
        ...question(t0, 'Which domain?', more: 'Both are free.', options: ['a.dev', 'b.dev'], extra: const {'answered': true}),
        'answeredAt': t0 + min,
        'answer': {'by': 'bot', 'botId': 'b1', 'text': 'a.dev'},
      })!;
      expect(r.question, 'Which domain?');
      expect(r.background, 'Both are free.');
      expect([for (final o in r.options) o.label], ['a.dev', 'b.dev']);
      expect((r.waiting, r.answered, r.answeredAt), (false, true, t0 + min));
      expect((r.answer!.botId, r.answer!.text), ('b1', 'a.dev'));
      expect(TaskReport.parse({'at': t0, 'status': 'progress', 'text': 'Going on'})!.background, 'Going on');
    });

    test('before Bots 0.43 only the latest question waits, while the task does', () {
      Map<String, Object?> old(int at, String text, {bool answered = false}) => {'at': at, 'status': 'question', 'text': text, if (answered) 'answered': true};
      expect([for (final r in TicketView.parse(task([old(t0, 'A'), old(t0 + min, 'B')]))!.waiting) r.text], ['B']);
      expect(TicketView.parse(task([old(t0, 'A')], stage: 'working'))!.waiting, isEmpty);
      expect(TicketView.parse(task([old(t0, 'A', answered: true)]))!.waiting, isEmpty);
      // One that says which of them wait is taken at its word.
      expect([for (final r in TicketView.parse(task([question(t0, 'A'), old(t0 + min, 'B')]))!.waiting) r.text], ['A']);
    });

    test('the models a retry may run on: the one it has is kept, none twice', () {
      const fast = {'provider': 'p', 'model': 'fast', 'when': 'small things'}, deep = {'provider': 'p', 'model': 'deep'};
      final v = TicketView.parse(task(const [], extra: const {'model': {'provider': 'q', 'model': 'gone'}, 'taskModels': [fast, deep, fast]}))!;
      expect([for (final m in v.retryModels) m.key], ['q::gone', 'p::fast', 'p::deep']);
      expect(TicketView.parse(task(const []))!.retryModels, isEmpty);
    });
  });

  Future<FakeApi> open(WidgetTester tester, Map<String, Object?> Function() ticket, {Map<String, Object?> state = const {}, String bots = '0.48.0'}) async {
    final api = await openApp(tester, botsVersion: bots, streaming: true);
    api.state = {...api.state, 'asks': const <Object?>[], ...state};
    api.gets['tickets/tfail0001'] = ticket;
    tell(api, 'state', {'stamp': 'a'});
    await settle(tester);
    await tester.tap(find.byIcon(Icons.inbox_outlined));
    await settle(tester);
    await tester.tap(find.text('Ship the release'));
    await settle(tester);
    return api;
  }

  Future<void> send(WidgetTester tester, String text) async {
    await toastGone(tester);
    await tester.enterText(find.byType(TextField).last, text);
    await tester.pump();
    await tester.tap(find.byTooltip('Send'));
    await settle(tester);
  }

  Finder cardOf(String asks) => find.ancestor(of: find.text(asks), matching: find.byType(WaitingQuestion));
  List<Map<String, Object?>> sent(FakeApi api) => [for (final p in api.posts) if (p.$1 == said) p.$2];

  group('questions', () {
    testWidgets('several wait: a message answers the one picked; without one it only adds to the task', (tester) async {
      final api = await open(tester, () => task([question(t0, 'Which domain?'), question(t0 + min, 'Which colour?'), {'at': t0 + 2 * min, 'status': 'progress', 'text': 'Going on with the rest'}]));
      expect(find.byType(WaitingQuestion), findsNWidgets(2));
      expect(find.textContaining('2 questions wait for your answer'), findsOneWidget);
      expect(find.text('Answering:'), findsNothing);

      await send(tester, 'Mind the budget');
      expect(sent(api).last, {'text': 'Mind the budget', 'answers': null});

      await tester.tap(find.descendant(of: cardOf('Which colour?'), matching: find.text('Answer')));
      await settle(tester);
      expect(find.text('Answering:'), findsOneWidget);
      expect(find.textContaining('2 questions wait'), findsNothing);
      await send(tester, 'Blue');
      expect(sent(api).last, {'text': 'Blue', 'answers': t0 + min});

      // Taken back: the next words only add to the task.
      await tester.tap(find.descendant(of: cardOf('Which domain?'), matching: find.text('Answer')));
      await settle(tester);
      await tester.tap(find.byTooltip('Not an answer: add to the task instead'));
      await settle(tester);
      expect(find.text('Answering:'), findsNothing);
      await send(tester, 'One more thing');
      expect(sent(api).last, {'text': 'One more thing', 'answers': null});
      await tester.pumpWidget(const SizedBox());
    });

    testWidgets('the only one is answered by what is sent; its options answer at a tap', (tester) async {
      final api = await open(tester, () => task([question(t0, 'Which domain?', more: 'Both are free.', options: ['a.dev', 'b.dev'])]));
      expect(find.text('Answering:'), findsOneWidget);
      expect(find.text('Both are free.'), findsWidgets);
      await tester.tap(find.descendant(of: cardOf('Which domain?').first, matching: find.text('b.dev')));
      await settle(tester);
      expect(sent(api), [{'text': 'b.dev', 'answers': t0}]);
      await send(tester, 'Neither');
      expect(sent(api).last, {'text': 'Neither', 'answers': t0});
      await tester.pumpWidget(const SizedBox());
    });

    testWidgets('a Bots before 0.43 takes any message as the answer: nothing says otherwise', (tester) async {
      final api = await open(tester, () => task([{'at': t0, 'status': 'question', 'text': 'Which domain?'}]), bots: '0.42.0');
      expect(find.text('Answering:'), findsOneWidget);
      expect(find.byTooltip('Not an answer: add to the task instead'), findsNothing);
      await send(tester, 'a.dev');
      expect(sent(api).single['text'], 'a.dev');
      await tester.pumpWidget(const SizedBox());
    });

    testWidgets('one of several answers: ticked, then submitted together', (tester) async {
      final api = await open(tester, () => task([question(t0, 'Which platforms?', options: ['iOS', 'Android', 'Web'], multi: true)]));
      FilledButton submit() => tester.widget<FilledButton>(find.widgetWithText(FilledButton, 'Submit'));
      expect(submit().onPressed, isNull);
      await tester.tap(find.text('Web'));
      await tester.pump();
      await tester.tap(find.text('iOS'));
      await tester.pump();
      expect(sent(api), isEmpty);
      await tester.tap(find.widgetWithText(FilledButton, 'Submit'));
      await settle(tester);
      expect(sent(api), [{'text': 'iOS, Web', 'answers': t0}]);
      await tester.pumpWidget(const SizedBox());
    });

    testWidgets('a draft for a question answered elsewhere does not go to the next one', (tester) async {
      var reports = [question(t0, 'Which domain?')];
      final api = await open(tester, () => task(reports));
      await tester.enterText(find.byType(TextField).last, 'a.dev, I think');
      await tester.pump();
      reports = [question(t0, 'Which domain?', extra: const {'answered': true}), question(t0 + min, 'Which colour?')];
      tell(api, 'state', {'stamp': 'b'});
      await settle(tester);
      expect(find.text('Which colour?'), findsWidgets);
      expect(find.text('Answering:'), findsNothing);
      await tester.tap(find.byTooltip('Send'));
      await settle(tester);
      expect(sent(api), [{'text': 'a.dev, I think', 'answers': null}]);
      await tester.pumpWidget(const SizedBox());
    });

    testWidgets('a draft left when an option answered its question does not go to the next one either', (tester) async {
      var reports = [question(t0, 'Which domain?', options: ['a.dev', 'b.dev'])];
      final api = await open(tester, () => task(reports));
      await tester.enterText(find.byType(TextField).last, 'Maybe another');
      await tester.pump();
      reports = [question(t0, 'Which domain?', extra: const {'answered': true}), question(t0 + min, 'Which colour?')];
      await tester.tap(find.text('b.dev'));
      tell(api, 'state', {'stamp': 'b'});
      await settle(tester);
      expect(sent(api), [{'text': 'b.dev', 'answers': t0}]);
      expect(find.text('Which colour?'), findsWidgets);
      expect(find.text('Answering:'), findsNothing);
      await tester.pumpWidget(const SizedBox());
    });

    testWidgets('refused: it says why, and the words come back into the box', (tester) async {
      final api = await open(tester, () => task([question(t0, 'Which domain?')]));
      api.answers[said] = (_) => {'ok': false, 'reason': 'that question was answered already'};
      await send(tester, 'a.dev');
      expect(find.text('that question was answered already'), findsWidgets);
      expect(tester.widget<TextField>(find.byType(TextField).last).controller!.text, 'a.dev');
      await tester.pumpWidget(const SizedBox());
    });

    testWidgets('what answered a question stands under it', (tester) async {
      await open(
        tester,
        () => task([
          {
            ...question(t0, 'Which domain?', extra: const {'answered': true}),
            'answeredAt': t0 + min,
            'answer': {'by': 'user', 'text': 'Take a.dev'},
          },
          {
            ...question(t0 + 2 * min, 'Which colour?', extra: const {'answered': true}),
            'answeredAt': t0 + 3 * min,
            'answer': {'by': 'bot', 'botId': 'b1', 'text': 'Blue, as on the site'},
          },
        ], stage: 'working'),
      );
      expect(find.byType(WaitingQuestion), findsNothing);
      await tester.scrollUntilVisible(find.text('Take a.dev'), 200, scrollable: find.byType(Scrollable).first);
      expect(find.text('Answered'), findsNWidgets(2));
      expect(find.text('Your answer'), findsOneWidget);
      expect(find.text('Atlas’s answer'), findsOneWidget);
      expect(find.text('Blue, as on the site'), findsOneWidget);
      await tester.pumpWidget(const SizedBox());
    });

    testWidgets('a key asked for stays to be filled in while the task reports on other things', (tester) async {
      await open(
        tester,
        () => task([
          {...question(t0, 'I need the key'), 'askKey': {'app': 'app-brave', 'missing': true}},
          {'at': t0 + min, 'status': 'progress', 'text': 'Going on with the rest'},
        ]),
        state: {
          'apps': [
            {'id': 'app-brave', 'template': 'brave-search', 'name': 'Brave Search', 'serverName': 'brave', 'values': <String, Object?>{}, 'config': <String, Object?>{}, 'usedBy': ['b3']},
          ],
        },
      );
      expect(find.byType(KeyCard), findsOneWidget);
      await tester.pumpWidget(const SizedBox());
    });
  });

  group('the model and the SOP', () {
    const fast = {'provider': 'p', 'model': 'fast', 'when': 'small things'}, deep = {'provider': 'p', 'model': 'deep'};

    testWidgets('a failed task: the model it ran on, and another for the retry', (tester) async {
      final api = await open(tester, () => task(const [], stage: 'failed', extra: const {'runsOn': fast, 'model': fast, 'taskModels': [fast, deep]}));
      expect(find.text('Model · fast, chosen for this task'), findsOneWidget);
      await tester.tap(find.byKey(const ValueKey('retry-model')));
      await tester.pumpAndSettle();
      await tester.tap(find.text('deep').last);
      await tester.pumpAndSettle();
      await tester.tap(find.text('Retry'));
      await settle(tester);
      expect(api.posts.where((p) => p.$1 == 'tickets/tfail0001/retry').single.$2, {'model': 'p::deep'});
      await tester.pumpWidget(const SizedBox());
    });

    testWidgets('left as it was, a retry names no model; the bot\'s own is an empty one', (tester) async {
      final api = await open(tester, () => task(const [], stage: 'failed', extra: const {'runsOn': fast, 'model': fast, 'taskModels': [fast]}));
      await tester.tap(find.text('Retry'));
      await settle(tester);
      await tester.tap(find.byKey(const ValueKey('retry-model')));
      await tester.pumpAndSettle();
      await tester.tap(find.text('The bot’s own model').last);
      await tester.pumpAndSettle();
      await tester.tap(find.text('Retry'));
      await settle(tester);
      expect([for (final p in api.posts) if (p.$1 == 'tickets/tfail0001/retry') p.$2], [<String, Object?>{}, {'model': ''}]);
      await tester.pumpWidget(const SizedBox());
    });

    testWidgets('one that went on with the fallback says so, and what failed; its SOP\'s steps are there to read', (tester) async {
      await open(
        tester,
        () => task(const [], stage: 'working', extra: const {
              'runsOn': deep,
              'fallback': {'to': deep, 'from': fast, 'error': 'HTTP 529 overloaded'},
              'sop': {'id': 'sop1', 'name': 'Release', 'steps': '1. Build it\n2. Ship it'},
            }),
      );
      expect(find.text('Model · Went on with the fallback deep after fast failed'), findsOneWidget);
      expect(find.text('HTTP 529 overloaded'), findsOneWidget);
      expect(find.byKey(const ValueKey('retry-model')), findsNothing);
      await tester.scrollUntilVisible(find.text('SOP: Release'), 200, scrollable: find.byType(Scrollable).first);
      expect(find.byWidgetPredicate((w) => w is MarkdownText && w.text.contains('Build it')), findsOneWidget);
      await tester.pumpWidget(const SizedBox());
    });
  });

  testWidgets('an approval shows the command it is about and the folder it runs in', (tester) async {
    final api = await openApp(tester, botsVersion: '0.48.0');
    api.state = {
      ...api.state,
      'asks': [
        {'id': 'ask-2', 'botId': 'b2', 'sessionId': 's-forge', 'at': 2, 'native': true, 'approval': {'tool': 'bash', 'display': {'en': 'Clean up'}, 'call': {'text': 'rm -rf build', 'folder': '/work/site'}}, 'questions': [
          {'id': 'call-1', 'question': 'Clean up'},
        ]},
      ],
    };
    await tester.pump(const Duration(seconds: 6));
    await settle(tester);
    await tester.tap(find.byIcon(Icons.inbox_outlined));
    await settle(tester);
    expect(find.text('Clean up'), findsOneWidget);
    expect(find.text('rm -rf build'), findsOneWidget);
    expect(find.text('in /work/site'), findsOneWidget);
    await tester.pumpWidget(const SizedBox());
  });

  testWidgets('a task is allowed until it ends; its page says so and takes it back', (tester) async {
    final api = await openApp(tester, botsVersion: '0.51.0');
    api.state = {
      ...api.state,
      'asks': [
        {'id': 'ask-2', 'botId': 'b3', 'sessionId': 's3', 'ticketId': 'tfail0001', 'at': 2, 'native': true, 'approval': {'tool': 'bash', 'display': {'en': 'Clean up'}, 'canTask': true}, 'questions': [
          {'id': 'call-1', 'question': 'Clean up'},
        ]},
      ],
    };
    api.gets['tickets/tfail0001'] = () => {...task(const [], stage: 'working'), 'allowTools': {'at': 5}};
    await tester.pump(const Duration(seconds: 6));
    await settle(tester);
    await tester.tap(find.byIcon(Icons.inbox_outlined));
    await settle(tester);
    expect(find.textContaining('commands that cost money included'), findsOneWidget);
    await tester.tap(find.text('Allow for this task'));
    await settle(tester);
    expect(api.posts.last.$1, 'asks/ask-2/answer');
    expect(api.posts.last.$2, {'outcome': 'allowed-once', 'task': true});
    await tester.tap(find.text('Ship the release').first);
    await settle(tester);
    expect(find.text('Tools: not asked until the task ends'), findsOneWidget);
    await tester.tap(find.text('Ask again'));
    await settle(tester);
    expect(api.posts.last.$1, 'tickets/tfail0001/ask-again');
    expect(find.text('You are asked again about this task’s tools.'), findsOneWidget);
    expect(tester.takeException(), isNull);
    await tester.pumpWidget(const SizedBox());
  });

  testWidgets('a long command scrolls in its box; both buttons stay in reach, also over a task', (tester) async {
    final long = [for (var i = 0; i < 60; i++) 'step-$i --with-a-rather-long-argument=$i'].join('\n');
    final api = await openApp(tester, botsVersion: '0.48.0');
    api.state = {
      ...api.state,
      'asks': [
        {'id': 'ask-2', 'botId': 'b3', 'sessionId': 's3', 'ticketId': 'tfail0001', 'at': 2, 'native': true, 'approval': {'tool': 'bash', 'display': {'en': 'Clean up'}, 'call': {'text': long, 'folder': '/work/site'}}, 'questions': [
          {'id': 'call-1', 'question': 'Clean up'},
        ]},
      ],
    };
    api.gets['tickets/tfail0001'] = () => task(const [], stage: 'working');
    await tester.pump(const Duration(seconds: 6));
    await settle(tester);
    await tester.tap(find.byIcon(Icons.inbox_outlined));
    await settle(tester);
    expect(find.text(long), findsOneWidget);
    expect(find.text('Reject').hitTestable(), findsOneWidget);
    expect(find.text('Allow once').hitTestable(), findsOneWidget);
    await tester.tap(find.text('Ship the release').first);
    await settle(tester);
    expect(tester.takeException(), isNull);
    await tester.ensureVisible(find.text('Allow once').last);
    await tester.pump();
    await tester.tap(find.text('Allow once').hitTestable().last);
    await settle(tester);
    expect(api.posts.last.$1, 'asks/ask-2/answer');
    await tester.pumpWidget(const SizedBox());
  });
}
