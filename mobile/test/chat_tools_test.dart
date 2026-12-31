// Bots 0.39 on the phone: stopping a bot in its chat, searching the chats, and the card of a bot that asks for a key.
import 'package:dsh_bots/core/chat_logic.dart';
import 'package:dsh_bots/core/manage.dart';
import 'package:dsh_bots/core/tasks.dart';
import 'package:dsh_bots/core/timeline.dart';
import 'package:dsh_bots/ui/key_card.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';

import 'support.dart';

final t0 = DateTime(2026, 12, 5, 9).millisecondsSinceEpoch;
const min = 60 * 1000;

/// [state] with bot [id] changed.
Map<String, Object?> withBot(Map<String, Object?> state, String id, Map<String, Object?> change) => {
      ...state,
      'bots': [for (final b in state['bots'] as List) (b as Map)['id'] == id ? {...b, ...change} : b],
    };

Map<String, Object?> brave({Map<String, Object?> values = const {}, String issue = '', int? changedAt, List<String> usedBy = const ['b1']}) =>
    {'id': 'app-brave', 'template': 'brave', 'name': 'Brave Search', 'values': values, 'issue': issue, 'usedBy': usedBy, 'changedAt': ?changedAt};

Map<String, Object?> braveCatalog() => {
      'templates': [
        {
          'id': 'brave', 'name': {'en': 'Brave Search', 'zh': 'Brave 搜索'}, 'description': {'en': 'Search the web', 'zh': '搜索网页'}, 'category': 'search', 'icon': 'B', 'color': '#fb542b',
          'fields': [
            {'key': 'BRAVE_API_KEY', 'label': {'en': 'API key', 'zh': 'API Key'}, 'kind': 'secret', 'required': true},
          ],
        },
      ],
      'categories': [], 'abilities': [], 'models': [], 'skills': [], 'zone': 'Asia/Shanghai',
    };

Map<String, Object?> asking({bool missing = true, bool answered = false, String topic = ''}) => {
      'id': 'k1', 'from': 'b1', 'to': 'user', 'kind': 'dm', 'text': 'I need the Brave key for this.', 'at': t0 + min, 'askKey': {'app': 'app-brave', 'name': 'Brave Search', if (missing) 'missing': true},
      if (answered) 'answered': true,
      if (topic.isNotEmpty) 'topic': topic,
    };

void main() {
  group('logic', () {
    test('a message says that it was stopped, and which key it asks for', () {
      final m = Message.parse({...asking(answered: true), 'stopped': true})!;
      expect((m.askKey!.app, m.askKey!.name, m.askKey!.missing, m.answered, m.stopped), ('app-brave', 'Brave Search', true, true, true));
      final kept = m.copyWith(pending: false);
      expect((kept.askKey?.app, kept.answered, kept.stopped), ('app-brave', true, true));
      expect(Message.parse({'id': 'x', 'askKey': {'name': 'no app'}})!.askKey, isNull);
      final v = TicketView.parse({
        'id': 't1', 'title': 'T', 'botId': 'b1', 'stage': 'question', 'createdAt': 1, 'updatedAt': 2,
        'reports': [{'at': 5, 'status': 'question', 'text': 'Key?', 'askKey': {'app': 'app-brave'}, 'answered': true}],
      })!;
      expect((v.reports.single.askKey!.app, v.reports.single.answered), ('app-brave', true));
    });

    test('where a request for a key stands', () {
      final entry = Catalog.parse(braveCatalog()).template('brave');
      final ask = AskKey.parse({'app': 'app-brave', 'missing': true})!;
      final bad = AskKey.parse({'app': 'app-brave'})!;
      String state(AskKey a, Map<String, Object?>? app) => keyState(a, app == null ? null : TeamApp(raw: app), entry, botId: 'b1', at: t0);
      const key = {'BRAVE_API_KEY': '••••'};
      expect(state(ask, null), 'gone');
      expect(state(ask, brave(values: key, usedBy: ['b2'])), 'gone');
      expect(state(ask, brave()), 'missing');
      expect(state(bad, brave(values: key, issue: 'no such folder')), 'missing');
      expect(state(ask, brave(values: key)), 'ready');
      expect(state(bad, brave(values: key, changedAt: t0 - min)), 'check', reason: 'the key that did not work is still there');
      expect(state(bad, brave(values: key, changedAt: t0 + min)), 'ready');
    });

    test('what is enough to search for, and the words marked in a line', () {
      expect([searchable(''), searchable('a'), searchable('ab'), searchable('发')], [false, false, true, true]);
      expect(markWords('Ship the Shipment', 'ship'), [('Ship', true), (' the ', false), ('Ship', true), ('ment', false)]);
      expect(markWords('a+b (c)', '(c) a+b'), [('a+b', true), (' ', false), ('(c)', true)]);
      expect(markWords('plain', ''), [('plain', false)]);
    });

    test('hits: nothing without ok; the total is never less than what is listed', () {
      expect(ChatHits.parse({'ok': false}), isNull);
      final h = ChatHits.parse({'ok': true, 'total': 0, 'items': [{'id': 'm1', 'bot': 'b1', 'from': 'user', 'at': 1, 'text': 'x'}, {'id': 'no chat'}]})!;
      expect((h.items.single.id, h.total), ('m1', 1));
    });

    test('the thread that answers is named, to stop it there', () {
      final root = Message.parse({'id': 'u1', 'from': 'user', 'to': 'b1', 'kind': 'user', 'text': 'x', 'at': t0})!;
      final index = threadIndex([root], {'u1': ThreadSummary.parse({'answering': true, 'running': true})!});
      expect(chatWork(index, 'b1', const {}), (answering: true, answeringRoot: 'u1', ownTask: ''));
      expect(chatWork(threadIndex([root], const {}), 'b1', const {}).answering, isFalse);
    });
  });

  group('stop', () {
    testWidgets('a bot at work is stopped in its chat; the turn on screen is named', (tester) async {
      final api = await openApp(tester, botsVersion: '0.39.0');
      api.gets['messages'] = sampleChat;
      api.answers['turn/stop'] = (_) => {'ok': true, 'stopped': true, 'queued': 2};
      api.state = withBot(api.state, 'b1', {'status': 'running', 'activity': {'kind': 'thinking', 'startedAt': t0, 'stepAt': t0, 'steps': 1}});
      await tester.pump(const Duration(seconds: 6));
      await settle(tester);
      await tester.tap(find.text('Atlas'));
      await settle(tester);
      await tester.tap(find.text('Stop'));
      await tester.pump();
      expect(api.posts.where((p) => p.$1 == 'turn/stop').single.$2, {'bot': 'b1', 'turn': t0});
      expect(find.text('Stopping…'), findsOneWidget);
      await settle(tester);
      expect(find.text('Stopped. It goes on with the 2 messages waiting behind it.'), findsOneWidget);
      // It did not end: the button comes back.
      await tester.pump(const Duration(seconds: 11));
      await tester.pump();
      expect(find.text('Stop'), findsOneWidget);
      await tester.pumpWidget(const SizedBox());
    });

    testWidgets('refused: it says why, and can be tried again', (tester) async {
      final api = await openApp(tester, botsVersion: '0.39.0');
      api.gets['messages'] = sampleChat;
      api.answers['turn/stop'] = (_) => {'ok': false, 'reason': 'no such bot'};
      await tester.tap(find.text('Forge'));
      await settle(tester);
      await tester.tap(find.text('Stop'));
      await settle(tester);
      expect(find.text('no such bot'), findsOneWidget);
      expect(find.text('Stop'), findsOneWidget);
      await tester.pumpWidget(const SizedBox());
    });

    testWidgets('an older Bots has no such button', (tester) async {
      final api = await openApp(tester, botsVersion: '0.38.0');
      api.gets['messages'] = sampleChat;
      await tester.tap(find.text('Forge'));
      await settle(tester);
      expect(find.byKey(const ValueKey('working')), findsOneWidget);
      expect(find.text('Stop'), findsNothing);
      await tester.pumpWidget(const SizedBox());
    });

    testWidgets('an answer in a thread is stopped there, from the chat and from the thread', (tester) async {
      final api = await openApp(tester, botsVersion: '0.39.0');
      final chat = sampleChat();
      api.gets['messages'] = () => {...chat, 'threads': {'u1': {'count': 1, 'lastAt': t0 + 3 * min, 'last': {'from': 'b1', 'text': 'x'}, 'running': true, 'answering': true}}};
      api.answers['turn/stop'] = (_) => {'ok': true, 'stopped': false};
      await tester.tap(find.text('Atlas'));
      await settle(tester);
      await tester.tap(find.text('Stop'));
      await settle(tester);
      expect(api.posts.last.$2, {'bot': 'b1', 'topic': 'u1'});
      await tester.tap(find.textContaining('1 reply'));
      await settle(tester);
      api.posts.clear();
      await tester.tap(find.text('Stop'));
      await settle(tester);
      expect(api.posts.where((p) => p.$1 == 'turn/stop').single.$2, {'bot': 'b1', 'topic': 'u1'});
      await tester.pumpWidget(const SizedBox());
    });

    testWidgets('what was stopped is marked', (tester) async {
      final api = await openApp(tester, botsVersion: '0.39.0');
      api.gets['messages'] = () => {
            'items': [
              {'id': 'u1', 'from': 'user', 'to': 'b1', 'kind': 'user', 'text': 'Write it', 'at': t0},
              {'id': 'a1', 'from': 'b1', 'to': 'user', 'kind': 'reply', 'text': 'Half of', 'at': t0 + min, 'stopped': true},
              {'id': 'u2', 'from': 'user', 'to': 'b1', 'kind': 'user', 'text': 'Again', 'at': t0 + 2 * min, 'stopped': true},
            ],
            'threads': <String, Object?>{},
          };
      await tester.tap(find.text('Atlas'));
      await settle(tester);
      expect(find.text('Stopped'), findsNWidgets(2));
      await tester.pumpWidget(const SizedBox());
    });
  });

  group('search', () {
    /// A long chat: messages m0 … m299, the newest last.
    Map<String, Object?> longChat() => {
          'items': [for (var i = 0; i < 300; i++) {'id': 'm$i', 'from': i.isEven ? 'user' : 'b1', 'to': i.isEven ? 'b1' : 'user', 'kind': i.isEven ? 'user' : 'dm', 'text': 'message number $i', 'at': t0 + i * min}],
          'threads': <String, Object?>{},
        };

    Map<String, Object?> hit(int i) => {'ok': true, 'total': 40, 'items': [{'id': 'm$i', 'bot': 'b1', 'from': 'user', 'at': t0 + i * min, 'text': 'message number $i'}]};

    Finder tile(String id) => find.byKey(ValueKey('hit-$id'));

    testWidgets('bots by name, messages by their words; one opens its chat there, however far back', (tester) async {
      final api = await openApp(tester, botsVersion: '0.39.0');
      api.gets['messages'] = longChat;
      api.gets['messages/search'] = () => hit(7);
      await tester.tap(find.byKey(const ValueKey('search')));
      await tester.pumpAndSettle();
      await tester.enterText(find.byType(TextField), 'for');
      await tester.pump(const Duration(milliseconds: 100));
      expect(find.text('Forge'), findsOneWidget);
      expect(find.text('Compass'), findsNothing);
      await tester.enterText(find.byType(TextField), 'number 7');
      await settle(tester);
      expect(api.calls.where((c) => c.startsWith('messages/search')), ['messages/search?q=number+7'], reason: 'only once the typing stops');
      expect(find.text('Chats · 40'), findsOneWidget);
      expect(find.text('The latest 1 are shown. Add a word to find older ones.'), findsOneWidget);

      await tester.tap(tile('m7'));
      await tester.pumpAndSettle();
      expect(api.calls, contains('messages?limit=200&bot=b1&at=m7'));
      expect(api.calls, isNot(contains('messages?limit=200&bot=b1')), reason: 'read once, back to it at once');
      expect(find.text('message number 7').hitTestable(), findsOneWidget);
      expect(find.text('message number 8').hitTestable(), findsOneWidget, reason: 'what came after is under it');
      expect(tester.getTopLeft(find.text('message number 6')).dy, lessThan(tester.getTopLeft(find.text('message number 7')).dy));
      expect(tester.getTopLeft(find.text('message number 8')).dy, greaterThan(tester.getTopLeft(find.text('message number 7')).dy));

      await tester.tap(find.byTooltip('Latest messages'));
      await tester.pumpAndSettle();
      expect(find.text('message number 299').hitTestable(), findsOneWidget);
      expect(find.byTooltip('Latest messages'), findsNothing);
      await tester.pumpWidget(const SizedBox());
    });

    testWidgets('a recent message is shown where it is; sending goes to the end', (tester) async {
      final api = await openApp(tester, botsVersion: '0.39.0');
      api.gets['messages'] = longChat;
      api.gets['messages/search'] = () => hit(296);
      await tester.tap(find.byKey(const ValueKey('search')));
      await tester.pumpAndSettle();
      await tester.enterText(find.byType(TextField), 'number');
      await settle(tester);
      await tester.tap(tile('m296'));
      await tester.pumpAndSettle();
      expect(find.text('message number 296').hitTestable(), findsOneWidget);
      expect(find.text('message number 299').hitTestable(), findsOneWidget);
      expect(find.byTooltip('Latest messages'), findsNothing);
      await tester.pumpWidget(const SizedBox());
    });

    testWidgets('nothing found, a search that failed, a Bots without it: it says so', (tester) async {
      final api = await openApp(tester, botsVersion: '0.39.0');
      api.gets['messages/search'] = () => {'ok': true, 'total': 0, 'items': <Object?>[]};
      await tester.tap(find.byKey(const ValueKey('search')));
      await tester.pumpAndSettle();
      await tester.enterText(find.byType(TextField), 'zzz');
      await settle(tester);
      expect(find.text('No message has these words.'), findsOneWidget);
      api.gets.remove('messages/search');
      await tester.enterText(find.byType(TextField), 'zzzz');
      await settle(tester);
      expect(find.text('The chats could not be searched. Try again in a moment.'), findsOneWidget);
      await tester.tap(find.byTooltip('Clear'));
      await settle(tester);
      expect(find.text('Chats'), findsNothing);
      await tester.pumpWidget(const SizedBox());

      final old = await openApp(tester, botsVersion: '0.38.0');
      await tester.tap(find.byKey(const ValueKey('search')));
      await tester.pumpAndSettle();
      await tester.enterText(find.byType(TextField), 'atlas');
      await settle(tester);
      expect(find.text('Atlas'), findsOneWidget);
      expect(find.text('To search the chats, update Bots on the computer to 0.39.0 or later'), findsOneWidget);
      expect(old.calls.where((c) => c.startsWith('messages/search')), isEmpty);
      await tester.pumpWidget(const SizedBox());
    });
  });

  group('a key asked for', () {
    Future<FakeApi> chatWith(WidgetTester tester, Map<String, Object?> message, Map<String, Object?> app) async {
      final api = await openApp(tester, botsVersion: '0.39.0');
      api.state = {...api.state, 'apps': [app]};
      api.gets['catalog'] = braveCatalog;
      api.gets['messages'] = () => {
            'items': [{'id': 'u1', 'from': 'user', 'to': 'b1', 'kind': 'user', 'text': 'Look it up', 'at': t0}, message],
            'threads': <String, Object?>{},
          };
      await tester.pump(const Duration(seconds: 6));
      await settle(tester);
      await tester.tap(find.text('Atlas'));
      await settle(tester);
      return api;
    }

    testWidgets('filled in from the chat, then the bot is told to go on, in the main chat', (tester) async {
      final api = await chatWith(tester, asking(), brave());
      expect(find.text('Needs: API key'), findsOneWidget);
      api.answers['apps/save'] = (body) {
        api.state = {...api.state, 'apps': [brave(values: {'BRAVE_API_KEY': '••••'}, changedAt: t0 + 5 * min)]};
        return {'ok': true};
      };
      await tester.tap(find.text('Fill in'));
      await tester.pumpAndSettle();
      await tester.enterText(find.widgetWithText(TextField, 'API key *'), 'k-123');
      await tester.tap(find.text('Save'));
      await tester.pumpAndSettle();
      expect(api.posts.firstWhere((p) => p.$1 == 'apps/save').$2, {
        'app': {'id': 'app-brave', 'name': 'Brave Search', 'values': {'BRAVE_API_KEY': 'k-123'}},
        'bots': ['b1'],
      });
      expect(find.text('Filled in'), findsOneWidget);
      await tester.tap(find.text('Tell it to go on'));
      await settle(tester);
      expect(api.posts.where((p) => p.$1 == 'send').single.$2, {'to': 'b1', 'text': 'Brave Search is set up now. Please go on.'});
      expect(find.text('Tell it to go on'), findsNothing);
      await tester.pumpWidget(const SizedBox());
    });

    testWidgets('asked in a thread, it is told there; answered already, there is nothing to tell', (tester) async {
      var api = await chatWith(tester, asking(topic: 'u1'), brave(values: {'BRAVE_API_KEY': '••••'}));
      await tester.tap(find.text('Tell it to go on'));
      await settle(tester);
      expect(api.posts.where((p) => p.$1 == 'send').single.$2['replyTo'], 'k1');
      await tester.pumpWidget(const SizedBox());
      api = await chatWith(tester, asking(answered: true), brave(values: {'BRAVE_API_KEY': '••••'}));
      expect(find.text('Filled in'), findsOneWidget);
      expect(find.text('Tell it to go on'), findsNothing);
      await tester.pumpWidget(const SizedBox());
    });

    testWidgets('a key that did not work is to be checked; an app no longer connected says so', (tester) async {
      await chatWith(tester, asking(missing: false), brave(values: {'BRAVE_API_KEY': '••••'}, changedAt: t0));
      expect(find.text('The key it has may no longer work'), findsOneWidget);
      expect(find.text('Check the key'), findsOneWidget);
      await tester.pumpWidget(const SizedBox());
      await chatWith(tester, asking(), brave(usedBy: const []));
      expect(find.text('No longer connected to this bot'), findsOneWidget);
      expect(find.byType(FilledButton), findsNothing);
      await tester.pumpWidget(const SizedBox());
    });

    testWidgets('on a task: told in the task\'s conversation', (tester) async {
      final api = await openApp(tester, botsVersion: '0.39.0');
      api.state = {...api.state, 'apps': [brave(values: {'BRAVE_API_KEY': '••••'}, usedBy: const ['b3'])]};
      api.gets['catalog'] = braveCatalog;
      api.gets['tickets/tfail0001'] = () => {
            'id': 'tfail0001', 'title': 'Ship the release', 'botId': 'b3', 'stage': 'question', 'requester': {'kind': 'user'}, 'createdAt': t0, 'updatedAt': t0 + min, 'sessionId': 's3', 'text': 'Ship',
            'reports': [
              {'at': t0, 'status': 'question', 'text': 'First', 'askKey': {'app': 'app-brave', 'missing': true}},
              {'at': t0 + min, 'status': 'question', 'text': 'I need the key', 'askKey': {'app': 'app-brave', 'missing': true}},
            ],
          };
      await tester.pump(const Duration(seconds: 6));
      await settle(tester);
      await tester.tap(find.byIcon(Icons.inbox_outlined));
      await settle(tester);
      await tester.tap(find.text('Ship the release'));
      await settle(tester);
      expect(find.byType(KeyCard), findsOneWidget, reason: 'the latest question\'s only, as this Bots does not say which wait');
      await tester.tap(find.text('Tell it to go on'));
      await settle(tester);
      expect(api.posts.where((p) => p.$1 == 'tickets/tfail0001/message').single.$2, {'text': 'Brave Search is set up now. Please go on.', 'answers': t0 + min});
      await tester.pumpWidget(const SizedBox());
    });
  });
}
