// Replies not read yet: counted on the bot and on the Chat tab; read once the chat's end has been on screen.
import 'package:dsh_bots/core/models.dart';
import 'package:dsh_bots/push/push.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';

import 'support.dart';

final t0 = DateTime(2026, 12, 5, 9).millisecondsSinceEpoch;
const min = 60 * 1000;

Map<String, Object?> chat(int count, {bool unread = true}) => {
      'items': [
        for (var i = 0; i < count; i++) {'id': 'm$i', 'from': i.isEven ? 'user' : 'b1', 'to': i.isEven ? 'b1' : 'user', 'kind': i.isEven ? 'user' : 'dm', 'text': 'Message number $i', 'at': t0 + i * min, if (unread && i == count - 1) 'unread': true},
      ],
      'threads': const <String, Object?>{},
    };

Map<String, Object?> withUnread(Map<String, Object?> state, int n) => {
      ...state,
      'bots': [
        for (final b in state['bots']! as List) {...b as Map<String, Object?>, if (b['id'] == 'b1' && n > 0) 'unread': n},
      ],
    };

void main() {
  test('the state adds up what is unread', () {
    expect(BotsState.parse(withUnread(sampleState(), 3)).unread, 3);
    expect(BotsState.parse(sampleState()).unread, 0);
  });

  Future<FakeApi> open(WidgetTester tester, {NativePush? push}) async {
    final api = await openApp(tester, botsVersion: '0.48.0', push: push, streaming: true);
    api.state = withUnread(api.state, 2);
    tell(api, 'state', {'stamp': 'a'});
    await settle(tester);
    return api;
  }

  List<Map<String, Object?>> seen(FakeApi api) => [for (final p in api.posts) if (p.$1 == 'messages/seen') p.$2];

  testWidgets('counted on the bot and on the Chat tab, not on the app\'s icon', (tester) async {
    final push = FakePush();
    await open(tester, push: push);
    expect(find.byKey(const ValueKey('unread-b1')), findsOneWidget);
    expect(find.byTooltip('2 unread'), findsOneWidget);
    expect(find.descendant(of: find.byType(NavigationBar), matching: find.text('2')), findsWidgets);
    expect(push.badge, isNot(greaterThan(3)), reason: 'what waits for an answer only');
    await tester.pumpWidget(const SizedBox());
  });

  testWidgets('opened at its end: read, told once; the count goes', (tester) async {
    final api = await open(tester);
    api.gets['messages'] = () => chat(4);
    api.answers['messages/seen'] = (_) {
      api.state = withUnread(sampleState(), 0);
      api.gets['messages'] = () => chat(4, unread: false);
      return {'ok': true};
    };
    await tester.tap(find.text('Atlas'));
    await settle(tester);
    await tester.pump(const Duration(seconds: 6));
    await settle(tester);
    expect(seen(api), [{'bot': 'b1', 'id': 'm3'}]);
    await tester.tap(find.byType(BackButton));
    await settle(tester);
    expect(find.byKey(const ValueKey('unread-b1')), findsNothing);
    await tester.pumpWidget(const SizedBox());
  });

  testWidgets('scrolled back, a new reply is not read until its end is reached', (tester) async {
    final api = await open(tester);
    var n = 60;
    api.gets['messages'] = () => chat(n, unread: n > 60);
    await tester.tap(find.text('Atlas'));
    await settle(tester);
    await tester.drag(find.text('Message number 57'), const Offset(0, 900));
    await settle(tester);
    n = 62;
    tell(api, 'message', {'id': 'm61', 'bots': ['b1']});
    await settle(tester);
    await settle(tester);
    expect(seen(api), isEmpty);
    await tester.scrollUntilVisible(find.text('Message number 61'), -400, scrollable: find.ancestor(of: find.textContaining('Message number').first, matching: find.byType(Scrollable)).first);
    await settle(tester);
    await settle(tester);
    expect(seen(api), [{'bot': 'b1', 'id': 'm61'}]);
    await tester.pumpWidget(const SizedBox());
  });

  testWidgets('not while the app is in the background', (tester) async {
    final api = await open(tester);
    api.gets['messages'] = () => chat(4);
    await tester.tap(find.text('Atlas'));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 100));
    expect(find.text('Message number 3'), findsOneWidget);
    tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.inactive);
    tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.hidden);
    tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.paused);
    await tester.pump(const Duration(seconds: 6));
    expect(seen(api), isEmpty);
    api.events = null; // the stream opened again would be another one
    tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.hidden);
    tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.inactive);
    tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.resumed);
    await settle(tester);
    await settle(tester);
    expect(seen(api), [{'bot': 'b1', 'id': 'm3'}]);
    await tester.pumpWidget(const SizedBox());
  });
}
