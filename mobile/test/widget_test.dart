import 'dart:async';
import 'dart:convert';

import 'package:dsh_bots/core/api.dart';
import 'package:dsh_bots/core/computer.dart';
import 'package:dsh_bots/core/models.dart';
import 'package:dsh_bots/core/stores.dart';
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

  @override
  Uri get baseUrl => Uri.parse('http://127.0.0.1:1');

  @override
  Map<String, String> get headers => const {'authorization': 'Bearer t'};

  @override
  Future<Object?> get(String path) async {
    calls.add(path);
    if (path == 'state') return state;
    if (path == 'activity') return {'ok': true, 'bots': {}, 'taskActivity': {}};
    throw const ApiException(ApiFailure.badResponse, 'no such route');
  }

  @override
  Future<Map<String, Object?>> post(String path, Map<String, Object?> body) async => {'ok': true};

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
      'asks': [{}, {}],
      'attention': [{}],
    };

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
    // Waiting: 2 asks + 1 task, on the tab.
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

  test('a computer survives a round trip through storage, without its secrets', () async {
    const c = Computer(id: 'x', name: 'n', kind: ComputerKind.ssh, host: 'h', port: 2222, user: 'u', auth: SshAuth.password, dataFolder: '~/d', phonePort: 7900, fingerprint: 'SHA256:abc');
    final json = jsonEncode(c.toJson());
    expect(c.toJson().keys, isNot(anyOf(contains('privateKey'), contains('passphrase'), contains('password'), contains('token'))));
    final back = Computer.fromJson(jsonDecode(json))!;
    expect(back.toJson(), c.toJson());
  });
}
