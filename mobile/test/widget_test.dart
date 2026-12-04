import 'dart:async';
import 'dart:convert';

import 'package:dsh_bots/core/api.dart';
import 'package:dsh_bots/core/computer.dart';
import 'package:dsh_bots/core/models.dart';
import 'package:dsh_bots/core/stores.dart';
import 'package:dsh_bots/push/push.dart';
import 'package:dsh_bots/push/push_state.dart';
import 'package:dsh_bots/push/webpush.dart';
import 'package:dsh_bots/state/providers.dart';
import 'package:dsh_bots/transport/link.dart';
import 'package:dsh_bots/ui/app.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';

class FakeApi extends BotsApi {
  FakeApi(this.state);

  Map<String, Object?> state;
  final calls = <String>[];

  /// Answers to other GETs, by path (query included) or by path without its query.
  final Map<String, Object? Function()> gets = {};

  /// POSTs made, in order, and how to answer them by path (else `{ok: true}`).
  final posts = <(String, Map<String, Object?>)>[];
  final Map<String, Map<String, Object?> Function(Map<String, Object?> body)> answers = {};

  /// The event stream: null answers 404 (a Bots without it), so the app polls.
  StreamController<List<int>>? events;

  @override
  Uri get baseUrl => Uri.parse('http://127.0.0.1:1');

  @override
  Map<String, String> get headers => const {'authorization': 'Bearer t'};

  /// GETs to fail as unreachable, by path, and how many times.
  final Map<String, int> failNext = {};

  @override
  Future<Object?> get(String path) async {
    calls.add(path);
    if ((failNext[path] ?? 0) > 0) {
      failNext[path] = failNext[path]! - 1;
      throw const ApiException(ApiFailure.unreachable, 'connection closed');
    }
    if (path == 'state') return state;
    if (path == 'activity') return {'ok': true, 'bots': {}, 'taskActivity': {}};
    final answer = gets[path] ?? gets[path.split('?').first];
    if (answer != null) return answer();
    throw const ApiException(ApiFailure.badResponse, 'no such route', 404);
  }

  @override
  Future<Map<String, Object?>> post(String path, Map<String, Object?> body, {Duration? timeout}) async {
    posts.add((path, body));
    return answers[path]?.call(body) ?? {'ok': true};
  }

  @override
  Future<StreamedAnswer> open(String path, {Future<void>? abort, String accept = '*/*'}) async {
    calls.add(path);
    final e = events;
    if (path != 'events' || e == null) return StreamedAnswer(status: 404, headers: const {}, body: Stream<List<int>>.empty());
    return StreamedAnswer(status: 200, headers: const {'content-type': 'text/event-stream'}, body: e.stream);
  }

  @override
  void close() {}
}

class FakeLink implements Link {
  FakeLink(this.api);

  @override
  final FakeApi api;
  @override
  Hello get hello => const Hello(apiVersion: 1, botsVersion: '0.24.0', hostName: 'mac-mini', via: 'tailscale');
  @override
  Future<void> get done => Completer<void>().future;
  bool closed = false;
  @override
  bool get isClosed => closed;
  @override
  Future<void> close() async => closed = true;
}

Map<String, Object?> sampleState() => {
      'bots': [
        {'id': 'b1', 'name': 'Atlas', 'handle': 'atlas', 'role': 'primary', 'avatar': {'kind': 'initials', 'color': '#4d6bfe'}},
        {'id': 'b2', 'name': 'Forge', 'handle': 'forge', 'team': 'opc', 'avatar': {'kind': 'initials', 'color': '#00aa88'}, 'status': 'running', 'activity': {'kind': 'tool', 'tool': 'bash', 'detail': 'npm test'}, 'asking': 2},
        {'id': 'b3', 'name': 'Compass', 'handle': 'ops', 'team': 'opc', 'lead': true, 'avatar': {'kind': 'initials', 'color': '#aa5500'}},
      ],
      'primaryId': 'b1',
      'teams': [
        {'id': 'opc', 'name': {'en': 'One-person company', 'zh': '一人公司'}, 'color': '#aa5500'},
      ],
      'asks': [
        {'id': 'ask-1', 'botId': 'b2', 'sessionId': 's-forge', 'at': 1, 'questions': [
          {'id': 'q1', 'question': 'Which branch?', 'options': [{'label': 'main'}, {'label': 'dev'}]},
        ]},
        {'id': 'ask-2', 'botId': 'b2', 'sessionId': 's-forge', 'at': 2, 'native': true, 'approval': {'tool': 'bash', 'display': {'en': 'Run rm -rf build', 'zh': '运行 rm -rf build'}}, 'questions': [
          {'id': 'call-1', 'question': 'Run rm -rf build'},
        ]},
      ],
      'attention': [
        {'id': 'tfail0001', 'title': 'Ship the release', 'botId': 'b3', 'stage': 'failed', 'requester': {'kind': 'user'}, 'createdAt': 1, 'updatedAt': 2, 'lastReport': {'status': 'blocked', 'preview': 'npm publish failed'}},
      ],
    };

/// Atlas's chat: a question and its answer, then a thread under the first message that went on later.
Map<String, Object?> sampleChat() {
  final t = DateTime(2026, 12, 5, 9).millisecondsSinceEpoch;
  const m = 60 * 1000;
  return {
    'items': [
      {'id': 'u1', 'from': 'user', 'to': 'b1', 'kind': 'user', 'text': 'How do I run the tests?', 'at': t},
      {'id': 'a1', 'from': 'b1', 'to': 'user', 'kind': 'dm', 'text': 'Run this:\n\n```sh\nnpm test\n```', 'at': t + m},
      {'id': 'u2', 'from': 'user', 'to': 'b1', 'kind': 'user', 'text': 'Thanks!', 'at': t + 2 * m},
      {'id': 'a2', 'from': 'b1', 'to': 'user', 'kind': 'dm', 'text': 'Also: they pass now.', 'topic': 'u1', 'at': t + 3 * m},
    ],
    'threads': {
      'u1': {'count': 1, 'lastAt': t + 3 * m, 'last': {'from': 'b1', 'text': 'Also: they pass now.'}},
    },
  };
}

/// The platform's notifications, for the app: taps to send it, and the badge it set.
class FakePush implements NativePush {
  final tapped = StreamController<Map<String, String>>.broadcast();
  int? badge;
  String? shown;
  @override
  String get platform => 'ios';
  @override
  Future<String> permission() async => 'denied';
  @override
  Future<bool> requestPermission() async => false;
  @override
  Future<({String token, String env})?> token() async => null;
  @override
  Future<void> saveKeys(String id, String computerId, PushKeys keys) async {}
  @override
  Future<void> deleteKeys(String id) async {}
  @override
  Future<void> openSettings() async {}
  @override
  Future<void> showing(String? computerId) async => shown = computerId;
  @override
  Future<void> setBadge(int count) async => badge = count;
  @override
  Stream<Map<String, String>> taps() => tapped.stream;
}

Future<FakeApi> openApp(WidgetTester tester, {NativePush? push}) async {
  const c = Computer(id: 'c1', name: 'Mac mini', kind: ComputerKind.tailscale, host: '100.1.2.3', port: 7878);
  final m = await storeWith([c]);
  final api = FakeApi(sampleState());
  // A phone's screen.
  tester.view.physicalSize = const Size(1179, 2556);
  tester.view.devicePixelRatio = 3;
  addTearDown(tester.view.reset);
  await tester.pumpWidget(ProviderScope(
    retry: (_, _) => null,
    overrides: [
      prefsProvider.overrideWithValue(m),
      secretsProvider.overrideWithValue(m),
      connectorProvider.overrideWithValue((computer, store) async => FakeLink(api)),
      if (push != null) nativePushProvider.overrideWithValue(push),
    ],
    child: const DshBotsApp(),
  ));
  await tester.pumpAndSettle();
  return api;
}

/// Lets pages load without waiting for animations that never end (a spinner, the working clock).
Future<void> settle(WidgetTester tester) async {
  for (var i = 0; i < 6; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
}

Future<MemoryStore> storeWith(List<Computer> list) async {
  final m = MemoryStore();
  await ComputerStore(m, m).save(Computers(list, list.isEmpty ? '' : list.first.id));
  return m;
}

void main() {
  testWidgets('no computer yet: the two ways to add one', (tester) async {
    final m = await storeWith([]);
    await tester.pumpWidget(ProviderScope(
      retry: (_, _) => null,
      overrides: [prefsProvider.overrideWithValue(m), secretsProvider.overrideWithValue(m)],
      child: const DshBotsApp(),
    ));
    await tester.pumpAndSettle();
    expect(find.text('Over SSH'), findsOneWidget);
    expect(find.text('Tailscale direct'), findsOneWidget);
  });

  testWidgets('the bot list, grouped as in the panel, with what each does and what waits', (tester) async {
    const c = Computer(id: 'c1', name: 'Mac mini', kind: ComputerKind.tailscale, host: '100.1.2.3', port: 7878);
    final m = await storeWith([c]);
    final api = FakeApi(sampleState());
    final link = FakeLink(api);
    await tester.pumpWidget(ProviderScope(
      retry: (_, _) => null,
      overrides: [
        prefsProvider.overrideWithValue(m),
        secretsProvider.overrideWithValue(m),
        connectorProvider.overrideWithValue((computer, store) async => link),
      ],
      child: const DshBotsApp(),
    ));
    await tester.pumpAndSettle();
    expect(find.text('Mac mini'), findsOneWidget);
    expect(find.text('Dispatcher'), findsOneWidget);
    expect(find.text('One-person company'), findsOneWidget);
    expect(find.text('Atlas'), findsOneWidget);
    expect(find.text('Lead'), findsOneWidget);
    expect(find.text('Running npm test'), findsOneWidget);
    // Lead first within its team.
    expect(tester.getTopLeft(find.text('Compass')).dy, lessThan(tester.getTopLeft(find.text('Forge')).dy));
    // Waiting: 2 questions + 1 task, on the tab.
    expect(find.text('3'), findsOneWidget);
    expect(api.calls, contains('state'));
    // Gone from the tree: the polling stops with it.
    await tester.pumpWidget(const SizedBox());
    expect(link.closed, isTrue);
  });

  testWidgets('a failed connection says why and offers a retry', (tester) async {
    const c = Computer(id: 'c1', name: 'Laptop', kind: ComputerKind.ssh, host: '100.1.2.3', user: 'me');
    final m = await storeWith([c]);
    var tries = 0;
    await tester.pumpWidget(ProviderScope(
      retry: (_, _) => null,
      overrides: [
        prefsProvider.overrideWithValue(m),
        secretsProvider.overrideWithValue(m),
        connectorProvider.overrideWithValue((computer, store) async {
          tries++;
          throw const ConnectError(ConnectStep.forwardProhibited, {'port': '7878'});
        }),
      ],
      child: const DshBotsApp(),
    ));
    await tester.pumpAndSettle();
    expect(find.textContaining('127.0.0.1:7878'), findsOneWidget);
    await tester.tap(find.text('Try again'));
    await tester.pumpAndSettle();
    expect(tries, 2);
    await tester.pumpWidget(const SizedBox());
  });

  testWidgets('a chat: who said what, a code block, a thread\'s bar; sending; reply opens the thread', (tester) async {
    final api = await openApp(tester);
    api.gets['messages'] = sampleChat;
    api.answers['send'] = (body) => {
          'ok': true,
          'message': {'id': 'p9', 'from': 'user', 'to': 'b1', 'kind': 'user', 'text': body['text'], 'at': DateTime.now().millisecondsSinceEpoch, 'pending': true},
        };
    await tester.tap(find.text('Atlas'));
    await settle(tester);
    expect(api.calls, contains('messages?limit=200&bot=b1'));
    expect(find.text('How do I run the tests?'), findsOneWidget);
    expect(find.text('npm test'), findsOneWidget, reason: 'the code block, as code');
    expect(find.text('1 reply'), findsOneWidget, reason: 'the thread went on after other messages: its bar shows');
    // The person on the right, the bot on the left.
    expect(tester.getTopRight(find.text('Thanks!')).dx, greaterThan(tester.getTopRight(find.text('Also: they pass now.')).dx));

    await tester.enterText(find.byType(TextField), 'Ship it');
    await tester.pump();
    await tester.tap(find.byTooltip('Send'));
    await settle(tester);
    expect(api.posts.where((p) => p.$1 == 'send').single.$2, {'to': 'b1', 'text': 'Ship it'});
    expect(find.text('Ship it'), findsOneWidget);

    // Long-press a message, Reply: its thread opens.
    await tester.longPress(find.text('Thanks!'));
    await settle(tester);
    await tester.tap(find.text('Reply'));
    await settle(tester);
    expect(find.text('Reply in this thread'), findsOneWidget);
    expect(find.text('No replies yet. Replying here quotes this message'), findsOneWidget);
    await tester.pageBack();
    await settle(tester);
    // The thread's bar opens it too, with its reply.
    await tester.tap(find.text('1 reply'));
    await settle(tester);
    expect(find.text('Also: they pass now.'), findsOneWidget);
    expect(find.text('How do I run the tests?'), findsWidgets);
    await tester.pumpWidget(const SizedBox());
  });

  testWidgets('with the event stream: no polling; a new message of the bot reloads its chat; activity shows at once', (tester) async {
    const c = Computer(id: 'c1', name: 'Mac mini', kind: ComputerKind.tailscale, host: '100.1.2.3', port: 7878);
    final m = await storeWith([c]);
    final api = FakeApi(sampleState())..events = StreamController<List<int>>();
    api.gets['messages'] = sampleChat;
    tester.view.physicalSize = const Size(1179, 2556);
    tester.view.devicePixelRatio = 3;
    addTearDown(tester.view.reset);
    await tester.pumpWidget(ProviderScope(
      retry: (_, _) => null,
      overrides: [
        prefsProvider.overrideWithValue(m),
        secretsProvider.overrideWithValue(m),
        connectorProvider.overrideWithValue((computer, store) async => FakeLink(api)),
      ],
      child: const DshBotsApp(),
    ));
    await settle(tester);
    api.events!.add(utf8.encode('event: hello\ndata: {"at":1,"botsVersion":"0.24.0"}\n\n'));
    await settle(tester);
    await tester.tap(find.text('Atlas'));
    await settle(tester);
    int count(String p) => api.calls.where((c) => c == p).length;
    final states = count('state');
    final activities = count('activity');
    final chats = count('messages?limit=200&bot=b1');
    // Twelve seconds: polling would have asked for state twice and for activity eight times.
    for (var i = 0; i < 12; i++) {
      await tester.pump(const Duration(seconds: 1));
    }
    expect(count('state'), states);
    expect(count('activity'), activities);
    expect(count('messages?limit=200&bot=b1'), chats, reason: 'nothing runs: no watch either');
    // A message for Atlas: its chat reloads.
    api.events!.add(utf8.encode('event: message\ndata: {"id":"n1","bots":["b1"]}\n\n'));
    await settle(tester);
    expect(count('messages?limit=200&bot=b1'), chats + 1);
    // One for another bot does not.
    api.events!.add(utf8.encode('event: message\ndata: {"id":"n2","bots":["b3"]}\n\n'));
    await settle(tester);
    expect(count('messages?limit=200&bot=b1'), chats + 1);
    // Activity comes in the stream: Atlas works, and the chat shows it (a bot that starts brings the state again,
    // which says so too).
    final bots = [...(api.state['bots'] as List)];
    bots[0] = {...(bots[0] as Map<String, Object?>), 'status': 'running', 'activity': {'kind': 'tool', 'tool': 'bash', 'detail': 'ls'}};
    api.state = {...api.state, 'bots': bots};
    api.events!.add(utf8.encode('event: activity\ndata: {"ok":true,"at":2,"bots":{"b1":{"status":"running","activity":{"kind":"tool","tool":"bash","detail":"ls"}}},"taskActivity":{}}\n\n'));
    await settle(tester);
    expect(find.text('Running ls'), findsWidgets);
    await tester.pumpWidget(const SizedBox());
    expect(api.events!.hasListener, isFalse, reason: 'gone from the tree: the stream is closed');
    unawaited(api.events!.close());
  });

  testWidgets('one failed request is forgiven; two in a row end the link', (tester) async {
    final api = await openApp(tester);
    api.failNext['state'] = 1;
    for (var i = 0; i < 12; i++) {
      await tester.pump(const Duration(seconds: 1));
    }
    expect(find.text('Atlas'), findsOneWidget, reason: 'still connected');
    expect(find.text('Try again'), findsNothing);
    api.failNext['state'] = 2;
    for (var i = 0; i < 12; i++) {
      await tester.pump(const Duration(seconds: 1));
    }
    expect(find.text('Try again'), findsOneWidget);
    await tester.pumpWidget(const SizedBox());
  });

  testWidgets('waiting: a question answered with a tap, an approval allowed, a failed task retried', (tester) async {
    final api = await openApp(tester);
    await tester.tap(find.text('Waiting for you'));
    await settle(tester);
    expect(find.text('Questions and approvals'), findsOneWidget);
    expect(find.text('Which branch?'), findsOneWidget);
    expect(find.text('Run rm -rf build'), findsOneWidget);
    expect(find.text('Tasks that need you'), findsOneWidget);
    expect(find.text('Ship the release'), findsOneWidget);

    await tester.tap(find.text('main'));
    await settle(tester);
    expect(api.posts.last.$1, 'asks/ask-1/answer');
    expect(api.posts.last.$2, {
      'answers': [
        {'id': 'q1', 'selected': ['main']},
      ],
    });

    await tester.tap(find.text('Allow once'));
    await settle(tester);
    expect(api.posts.last.$1, 'asks/ask-2/answer');
    expect(api.posts.last.$2, {'outcome': 'allowed-once'});

    await tester.tap(find.byIcon(Icons.more_vert));
    await settle(tester);
    await tester.tap(find.text('Retry').last);
    await settle(tester);
    expect(api.posts.last.$1, 'tickets/tfail0001/retry');
    expect(find.text('Task started again.'), findsOneWidget);
    await tester.pumpWidget(const SizedBox());
  });

  test('a computer survives a round trip through storage, without its secrets', () async {
    const c = Computer(id: 'x', name: 'n', kind: ComputerKind.ssh, host: 'h', port: 2222, user: 'u', auth: SshAuth.password, dataFolder: '~/d', phonePort: 7900, fingerprint: 'SHA256:abc');
    final json = jsonEncode(c.toJson());
    expect(c.toJson().keys, isNot(anyOf(contains('privateKey'), contains('passphrase'), contains('password'), contains('token'))));
    final back = Computer.fromJson(jsonDecode(json))!;
    expect(back.toJson(), c.toJson());
  });

  testWidgets('a tapped notification opens its page; the icon badge is what Waiting shows', (tester) async {
    final push = FakePush();
    final api = await openApp(tester, push: push);
    api.gets['messages'] = sampleChat;
    await settle(tester);
    expect(push.badge, 3, reason: 'two questions of Forge and the failed task');
    expect(push.shown, 'c1', reason: 'replies from this computer are on screen: no pop-ups for them');
    // A bot's reply: its chat.
    push.tapped.add({'computer': 'c1', 'kind': 'message', 'bot': 'b1', 'msg': 'a2'});
    await settle(tester);
    expect(find.text('How do I run the tests?'), findsOneWidget);
    // A question: back to the tabs, on Waiting.
    push.tapped.add({'computer': 'c1', 'kind': 'ask', 'ask': 'ask-1', 'bot': 'b2'});
    await settle(tester);
    expect(find.text('How do I run the tests?'), findsNothing);
    expect(find.text('Which branch?'), findsOneWidget);
    // A computer this phone no longer has: nothing happens.
    push.tapped.add({'computer': 'gone', 'kind': 'message', 'bot': 'b1'});
    await settle(tester);
    expect(find.text('Which branch?'), findsOneWidget);
    await tester.pumpWidget(const SizedBox());
  });
}
