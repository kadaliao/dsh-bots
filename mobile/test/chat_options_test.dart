// A task's question in a chat or a thread, answered there with one of its options.
import 'package:dsh_bots/core/chat_logic.dart';
import 'package:dsh_bots/core/tasks.dart';
import 'package:dsh_bots/core/timeline.dart';
import 'package:dsh_bots/ui/asks.dart';
import 'package:dsh_bots/ui/questions.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';

import 'support.dart';

final t0 = DateTime(2026, 12, 5, 9).millisecondsSinceEpoch;
const min = 60 * 1000;

const colours = [
  {'label': 'Blue', 'description': 'As on the site'},
  {'label': 'Green'},
];

/// A question as the chat has it; its report is a moment older.
Map<String, Object?> asked(String id, int at, {String text = 'Which colour?', List<Map<String, Object?>> options = colours, bool multi = false, bool answered = false, String topic = ''}) => {
      'id': id, 'from': 'b3', 'to': 'user', 'chat': 'b1', 'kind': 'reply', 'ticket': 't1', 'status': 'question', 'text': text, 'at': at + 3, 'options': options,
      if (multi) 'multiSelect': true,
      if (answered) 'answered': true,
      if (topic.isNotEmpty) 'topic': topic,
    };

Map<String, Object?> report(int at, {String text = 'Which colour?', List<Map<String, Object?>> options = colours, bool waiting = true}) =>
    {'at': at, 'status': 'question', 'text': text, 'options': options, waiting ? 'waiting' : 'answered': true};

Map<String, Object?> task(List<Map<String, Object?>> reports) => {
      'id': 't1', 'title': 'Make the poster', 'botId': 'b3', 'stage': 'question', 'requester': {'kind': 'bot', 'botId': 'b1'}, 'createdAt': t0, 'updatedAt': t0 + min, 'sessionId': 's3', 'text': 'A poster', 'reports': reports,
    };

Map<String, Object?> chat(List<Map<String, Object?>> items, {Map<String, Object?> threads = const {}}) => {
      'items': [
        {'id': 'u1', 'from': 'user', 'to': 'b1', 'chat': 'b1', 'kind': 'user', 'text': 'A poster, please', 'at': t0},
        ...items,
      ],
      'threads': threads,
    };

void main() {
  group('logic', () {
    test('a message with the options of what it asks, until that no longer waits', () {
      final m = Message.parse(asked('q1', t0, multi: true))!;
      expect([for (final o in m.options) (o.label, o.description)], [('Blue', 'As on the site'), ('Green', '')]);
      expect((m.multiSelect, m.offers), (true, true));
      expect((m.copyWith(pending: false).options.length, m.copyWith(pending: false).multiSelect), (2, true));
      expect(Message.parse(asked('q1', t0, answered: true))!.offers, isFalse);
      expect(Message.parse(asked('q1', t0, options: const []))!.offers, isFalse);
      expect(Message.parse({...asked('q1', t0), 'status': 'done'})!.offers, isFalse);
    });

    test('the question of the task that a message shows', () {
      List<TaskReport> reports(List<Map<String, Object?>> r) => [for (final x in r) TaskReport.parse(x)!];
      const sizes = [{'label': 'A2'}, {'label': 'A3'}];
      final both = reports([report(t0 + min), report(t0 + 2 * min, options: sizes)]);
      expect(questionShown(Message.parse(asked('q1', t0 + min))!, both)?.at, t0 + min);
      expect(questionShown(Message.parse(asked('q2', t0 + 2 * min, options: sizes))!, both)?.at, t0 + 2 * min);
      // The same asked twice: each message its own; the later one is never taken for the earlier.
      final twice = reports([report(t0 + min), report(t0 + 9 * min)]);
      expect(questionShown(Message.parse(asked('q1', t0 + min))!, twice)?.at, t0 + min);
      expect(questionShown(Message.parse(asked('q2', t0 + 9 * min))!, twice)?.at, t0 + 9 * min);
      expect(questionShown(Message.parse(asked('q1', t0 + min))!, reports([report(t0 + 9 * min)])), isNull);
      expect(questionShown(Message.parse(asked('q2', t0 + 2 * min, options: sizes))!, reports([report(t0 + min)])), isNull);
    });
  });

  /// Atlas's chat with [items], and the task they are about with [reports].
  Future<FakeApi> open(WidgetTester tester, List<Map<String, Object?>> items, List<Map<String, Object?>> reports, {String bots = '0.49.0'}) async {
    final api = await openApp(tester, botsVersion: bots, streaming: true);
    api.gets['messages'] = () => chat(items);
    api.gets['tickets/t1'] = () => task(reports);
    await tester.tap(find.text('Atlas'));
    await settle(tester);
    return api;
  }

  List<Map<String, Object?>> sent(FakeApi api, [String path = 'send']) => [for (final p in api.posts) if (p.$1 == path) p.$2];
  Finder option(String label) => find.widgetWithText(ChoiceTile, label);
  Finder optionOf(String id, String label) => find.descendant(of: find.byWidgetPredicate((w) => w is ChatQuestion && w.m.id == id), matching: option(label));
  Future<void> close(WidgetTester tester) => tester.pumpWidget(const SizedBox());

  testWidgets('one tap answers: a reply to the question, whose options go', (tester) async {
    final api = await open(tester, [asked('q1', t0 + min)], [report(t0 + min)]);
    expect(find.text('Which colour?'), findsOneWidget);
    expect(find.text('As on the site'), findsOneWidget);
    await tester.tap(option('Blue'));
    await settle(tester);
    expect(sent(api).single, {'to': 'b1', 'text': 'Blue', 'replyTo': 'q1'});
    expect(sent(api, 'tickets/t1/message'), isEmpty);
    expect(find.byType(ChoiceTile), findsNothing);
    await close(tester);
  });

  testWidgets('with another question waiting, only this one is answered', (tester) async {
    const sizes = [{'label': 'A2'}, {'label': 'A3'}];
    final items = [asked('q1', t0 + min), asked('q2', t0 + 2 * min, text: 'Which size?', options: sizes)];
    final api = await open(tester, items, [report(t0 + min), report(t0 + 2 * min, text: 'Which size?', options: sizes)]);
    api.answers['tickets/t1/message'] = (_) {
      api.gets['messages'] = () => chat([asked('q1', t0 + min, answered: true), items.last]);
      return {'ok': true, ...task(const [])};
    };
    await tester.tap(option('Green'));
    await settle(tester);
    expect(sent(api, 'tickets/t1/message').single, {'text': 'Green', 'answers': t0 + min});
    expect(sent(api), isEmpty, reason: 'a message of the chat would answer both');
    expect(find.text('Sent to Compass.'), findsOneWidget);
    expect(option('Blue'), findsNothing);
    expect(option('A2'), findsOneWidget);
    await close(tester);
  });

  const yesNo = [{'label': 'Yes'}, {'label': 'No'}];
  // Asked in one turn: the reports are 2 ms apart, and each message is a moment younger than both.
  final twoAtOnce = [asked('q1', t0 + min, text: 'Add a logo?', options: yesNo), asked('q2', t0 + min + 2, text: 'Print it today?', options: yesNo)];
  List<Map<String, Object?>> bothReports({bool secondWaits = true}) =>
      [report(t0 + min, text: 'Add a logo?', options: yesNo), report(t0 + min + 2, text: 'Print it today?', options: yesNo, waiting: secondWaits)];

  for (final told in [false, true]) {
    final how = told ? 'the Host says which question a message shows' : 'an older Host does not say which';
    List<Map<String, Object?>> chatOf() => [for (final (i, m) in twoAtOnce.indexed) {...m, if (told) 'reportAt': t0 + min + 2 * i}];

    testWidgets('two questions at once with the same options: the one tapped is answered; $how', (tester) async {
      final api = await open(tester, chatOf(), bothReports());
      await tester.tap(optionOf('q1', 'Yes'));
      await settle(tester);
      expect(sent(api, 'tickets/t1/message'), [{'text': 'Yes', 'answers': t0 + min}]);
      await close(tester);
    });

    testWidgets('two questions at once, the second settled on the computer: tapping it does not answer the first; $how', (tester) async {
      final api = await open(tester, chatOf(), bothReports(secondWaits: false));
      await tester.tap(optionOf('q2', 'Yes'));
      await settle(tester);
      expect(api.posts.where((p) => p.$1 != 'messages/seen'), isEmpty);
      expect(find.text('That question no longer waits for an answer.'), findsOneWidget);
      await close(tester);
    });
  }

  testWidgets('settled meanwhile, it is not sent: it would answer the other question', (tester) async {
    final api = await open(tester, [asked('q1', t0 + min)], [report(t0 + min, waiting: false), report(t0 + 2 * min, text: 'Which size?', options: const [{'label': 'A2'}])]);
    api.gets['messages'] = () => chat([asked('q1', t0 + min, answered: true)]);
    await tester.tap(option('Blue'));
    await settle(tester);
    expect(api.posts.where((p) => p.$1 != 'messages/seen'), isEmpty);
    expect(find.text('That question no longer waits for an answer.'), findsOneWidget);
    expect(find.byType(ChoiceTile), findsNothing, reason: 'the chat was read again');
    await close(tester);
  });

  testWidgets('answered on the computer, its options go here too', (tester) async {
    final api = await open(tester, [asked('q1', t0 + min)], [report(t0 + min)]);
    expect(option('Blue'), findsOneWidget);
    api.gets['messages'] = () => chat([asked('q1', t0 + min, answered: true)]);
    tell(api, 'state', {'stamp': 'x'});
    await tester.pump(const Duration(seconds: 1));
    await settle(tester);
    expect(find.text('Which colour?'), findsOneWidget);
    expect(find.byType(ChoiceTile), findsNothing);
    await close(tester);
  });

  testWidgets('the task cannot be read: nothing goes out, and the options stay', (tester) async {
    final api = await open(tester, [asked('q1', t0 + min)], [report(t0 + min)]);
    api.failNext['tickets/t1'] = 1;
    await tester.tap(option('Blue'));
    await settle(tester);
    expect(sent(api), isEmpty);
    expect(find.text('Could not send the message.'), findsOneWidget);
    expect(option('Blue'), findsOneWidget);
    await close(tester);
  });

  testWidgets('a Bots before 0.43 takes any message as the answer: it is just sent', (tester) async {
    // It does not say which question waits, either.
    final api = await open(tester, [asked('q1', t0 + min)], [{...report(t0 + min)}..remove('waiting'), {'at': t0 + 2 * min, 'status': 'progress', 'text': 'On it'}], bots: '0.42.0');
    await tester.tap(option('Blue'));
    await settle(tester);
    expect(sent(api).single, {'to': 'b1', 'text': 'Blue', 'replyTo': 'q1'});
    await close(tester);
  });

  testWidgets('several are ticked, with words of one\'s own; new messages take nothing away', (tester) async {
    final q = asked('q1', t0 + min, multi: true);
    final api = await open(tester, [q], [report(t0 + min)]);
    expect(find.text('Choose all that apply'), findsOneWidget);
    expect(tester.widget<FilledButton>(find.widgetWithText(FilledButton, 'Submit')).onPressed, isNull);
    await tester.tap(option('Green'));
    await tester.pump();
    await tester.enterText(find.widgetWithText(TextField, 'Or type your own answer'), 'a little gold');
    await tester.pump();

    api.gets['messages'] = () => chat([
          q,
          for (var i = 0; i < 3; i++) {'id': 'n$i', 'from': 'b1', 'to': 'user', 'chat': 'b1', 'kind': 'dm', 'text': 'Something else $i', 'at': t0 + (3 + i) * min},
        ]);
    tell(api, 'message', {'id': 'n2', 'bots': ['b1']});
    await tester.pump(const Duration(seconds: 2));
    await settle(tester);
    expect(find.text('Something else 2'), findsOneWidget);
    expect(find.text('a little gold'), findsOneWidget);
    expect(tester.widget<ChoiceTile>(option('Green')).on, isTrue);

    await tester.tap(option('Blue'));
    await tester.pump();
    await tester.tap(find.text('Submit'));
    await settle(tester);
    expect(sent(api).single['text'], 'Blue, Green, a little gold', reason: 'in the order offered');
    await close(tester);
  });

  testWidgets('scrolled out of sight and back, what was written is still there', (tester) async {
    await open(tester, [
      asked('q1', t0 + min),
      for (var i = 0; i < 40; i++) {'id': 'n$i', 'from': i.isEven ? 'user' : 'b1', 'to': i.isEven ? 'b1' : 'user', 'chat': 'b1', 'kind': i.isEven ? 'user' : 'dm', 'text': 'Line $i\n\nmore\n\nand more', 'at': t0 + (3 + i) * min},
    ], [report(t0 + min)]);
    final list = find.byType(Scrollable).first;
    await tester.scrollUntilVisible(find.text('Or type your own answer'), 500, scrollable: list, maxScrolls: 60);
    await tester.enterText(find.widgetWithText(TextField, 'Or type your own answer'), 'Red');
    await tester.pump();
    await tester.drag(list, const Offset(0, -6000));
    await settle(tester);
    expect(find.text('Red').hitTestable(), findsNothing);
    await tester.scrollUntilVisible(find.text('Which colour?'), 500, scrollable: list, maxScrolls: 60);
    expect(find.text('Red'), findsOneWidget);
    await close(tester);
  });

  testWidgets('own words instead of an option; a refusal says why and keeps them', (tester) async {
    final api = await open(tester, [asked('q1', t0 + min)], [report(t0 + min)]);
    api.answers['send'] = (_) => {'ok': false, 'reason': 'the task is archived'};
    await tester.enterText(find.widgetWithText(TextField, 'Or type your own answer'), 'Red');
    await tester.pump();
    await tester.tap(find.descendant(of: find.byType(ChatQuestion), matching: find.byTooltip('Send')));
    await settle(tester);
    expect(sent(api).single['text'], 'Red');
    expect(find.text('the task is archived'), findsOneWidget);
    expect(find.descendant(of: find.byType(ChatQuestion), matching: find.text('Red')), findsOneWidget);
    await close(tester);
  });

  testWidgets('in a thread: answered in that thread', (tester) async {
    final items = [asked('q1', t0 + min, topic: 'u1'), {'id': 'a2', 'from': 'b1', 'to': 'user', 'chat': 'b1', 'kind': 'dm', 'text': 'Noted', 'at': t0 + 2 * min}];
    final api = await openApp(tester, botsVersion: '0.49.0', streaming: true);
    api.gets['messages'] = () => chat(items, threads: {'u1': {'count': 1, 'lastAt': t0 + min, 'last': {'from': 'b3', 'text': 'Which colour?'}}});
    api.gets['tickets/t1'] = () => task([report(t0 + min)]);
    await tester.tap(find.text('Atlas'));
    await settle(tester);
    await tester.longPress(find.text('Which colour?').last);
    await settle(tester);
    await tester.tap(find.text('Reply'));
    await tester.pumpAndSettle(const Duration(milliseconds: 100), EnginePhase.sendSemanticsUpdate, const Duration(seconds: 3)).catchError((_) => 0);
    await settle(tester);
    expect(find.text('Thread'), findsOneWidget);
    await tester.tap(option('Green').last);
    await settle(tester);
    expect(sent(api).single, {'to': 'b1', 'text': 'Green', 'replyTo': 'q1'});
    await close(tester);
  });
}
