import 'dart:async';
import 'dart:io';
import 'dart:typed_data';

import 'package:dartssh2/dartssh2.dart';
import 'package:dsh_bots/core/api.dart';
import 'package:dsh_bots/transport/link.dart';
import 'package:dsh_bots/transport/local_forward.dart';
import 'package:dsh_bots/transport/ssh_link.dart';
import 'package:dsh_bots/transport/tailscale_link.dart';
import 'package:flutter_test/flutter_test.dart';

import 'fake_harness.dart';

/// A forwarded channel stood in for by a plain TCP connection to the fake phone port.
class SocketChannel extends SSHSocket {
  SocketChannel(this._s);

  final Socket _s;

  @override
  Stream<Uint8List> get stream => _s;

  @override
  StreamSink<List<int>> get sink => _s;

  @override
  Future<void> get done => _s.done;

  @override
  Future<void> close() => _s.close();

  @override
  void destroy() => _s.destroy();
}

void main() {
  late FakeHarness harness;
  setUp(() async => harness = await FakeHarness.start());
  tearDown(() => harness.close());

  group('HttpBotsApi', () {
    test('sends the token and never a browser header', () async {
      final api = HttpBotsApi(baseUrl: harness.url, token: 'tok');
      final hello = await api.hello();
      expect(hello.apiVersion, 1);
      expect(hello.hostName, 'mac-mini');
      final s = await api.state();
      expect(s.bots.map((b) => b.handle), ['atlas', 'forge', 'ops']);
      expect(s.asks, 2);
      expect(s.attention, 1);
      for (final h in harness.seenHeaders) {
        expect(h['authorization'], 'Bearer tok');
        expect(h.containsKey('origin'), isFalse);
        expect(h.containsKey('sec-fetch-site'), isFalse);
      }
      final r = await api.post('save', {'bot': {'name': 'x'}});
      expect(r['ok'], isTrue);
      expect(r['type'], startsWith('application/json'));
      expect(r['echo'], {'bot': {'name': 'x'}});
      api.close();
    });

    test('401 and 403 are told apart', () async {
      final wrong = HttpBotsApi(baseUrl: harness.url, token: 'nope');
      await expectLater(wrong.get('state'), throwsA(isA<ApiException>().having((e) => e.failure, 'failure', ApiFailure.unauthorized)));
      wrong.close();
      harness.forbidAll = true;
      final api = HttpBotsApi(baseUrl: harness.url, token: 'tok');
      await expectLater(api.get('state'), throwsA(isA<ApiException>().having((e) => e.failure, 'failure', ApiFailure.forbidden)));
      api.close();
    });

    test('nothing listening is unreachable', () async {
      final port = harness.port;
      await harness.close();
      final api = HttpBotsApi(baseUrl: Uri.parse('http://127.0.0.1:$port'), token: 'tok');
      await expectLater(api.get('state'), throwsA(isA<ApiException>().having((e) => e.failure, 'failure', ApiFailure.unreachable)));
      api.close();
      harness = await FakeHarness.start(); // for tearDown
    });

    test('a pairing claim carries no token', () async {
      final ok = await claimPairing(harness.url, code: 'good', name: 'iPhone');
      expect(ok.ok, isTrue);
      expect(ok.token, 'device-token');
      expect(ok.deviceId, 'dev-1');
      expect(harness.seenHeaders.last.containsKey('authorization'), isFalse);
      expect((await claimPairing(harness.url, code: 'good', name: 'iPhone')).reason, 'invalid', reason: 'a code is used once');
      expect((await claimPairing(harness.url, code: 'old', name: 'iPhone')).reason, 'expired');
    });
  });

  group('LocalForwarder', () {
    test('carries each HTTP connection through its own channel', () async {
      var dials = 0;
      final fwd = await LocalForwarder.start(() async {
        dials++;
        return SocketChannel(await Socket.connect(InternetAddress.loopbackIPv4, harness.port));
      });
      final api = HttpBotsApi(baseUrl: Uri.parse('http://127.0.0.1:${fwd.port}'), token: 'tok');
      final s = await api.state();
      expect(s.bots, hasLength(3));
      // Several at once, each a connection of its own.
      final many = await Future.wait([for (var i = 0; i < 5; i++) api.get('activity')]);
      expect(many, everyElement(isA<Map<String, Object?>>()));
      expect(dials, greaterThanOrEqualTo(1));
      // The plugin sees a loopback Host (the phone's own forward port), which it accepts.
      expect(harness.seenHeaders.first['host'], '127.0.0.1:${fwd.port}');
      api.close();
      await fwd.close();
    });

    test('a channel that cannot open leaves its reason for the error shown', () async {
      final fwd = await LocalForwarder.start(() async => throw SSHChannelOpenError(1, 'administratively prohibited: open failed'));
      final api = HttpBotsApi(baseUrl: Uri.parse('http://127.0.0.1:${fwd.port}'), token: 'tok', timeout: const Duration(seconds: 5));
      await expectLater(api.get('state'), throwsA(isA<ApiException>().having((e) => e.failure, 'failure', ApiFailure.unreachable)));
      expect(forwardFailure(fwd.lastError, 7878).step, ConnectStep.forwardProhibited);
      api.close();
      await fwd.close();
    });

    test('closing it ends open connections', () async {
      final fwd = await LocalForwarder.start(() async => SocketChannel(await Socket.connect(InternetAddress.loopbackIPv4, harness.port)));
      final port = fwd.port;
      await fwd.close();
      await expectLater(Socket.connect(InternetAddress.loopbackIPv4, port), throwsA(isA<SocketException>()));
    });
  });

  group('TailscaleLink', () {
    test('connects with the device token', () async {
      harness.token = 'device-token';
      final link = await TailscaleLink.connect(host: '127.0.0.1', port: harness.port, token: 'device-token');
      expect(link.hello.botsVersion, '0.24.0');
      expect(link.isClosed, isFalse);
      await link.close();
      expect(link.isClosed, isTrue);
    });

    test('a removed phone is told to pair again', () async {
      await expectLater(
        TailscaleLink.connect(host: '127.0.0.1', port: harness.port, token: 'revoked'),
        throwsA(isA<ConnectError>().having((e) => e.step, 'step', ConnectStep.unauthorizedDevice)),
      );
    });

    test('an old Bots is told to update', () async {
      harness.apiVersion = 0;
      await expectLater(
        TailscaleLink.connect(host: '127.0.0.1', port: harness.port, token: 'tok'),
        throwsA(isA<ConnectError>().having((e) => e.step, 'step', ConnectStep.botsTooOld)),
      );
    });

    test('an address nobody answers on', () async {
      final port = harness.port;
      await harness.close();
      await expectLater(
        TailscaleLink.connect(host: '127.0.0.1', port: port, token: 'tok'),
        throwsA(isA<ConnectError>().having((e) => e.step, 'step', ConnectStep.tailscaleUnreachable).having((e) => e.args['port'], 'port', '$port')),
      );
      harness = await FakeHarness.start();
    });
  });

  group('SshLink', () {
    test('a host nobody answers on is unreachable', () async {
      final free = await ServerSocket.bind(InternetAddress.loopbackIPv4, 0);
      final port = free.port;
      await free.close();
      await expectLater(
        SshLink.connect(SshTarget(host: '127.0.0.1', port: port, user: 'me', password: 'x')),
        throwsA(isA<ConnectError>().having((e) => e.step, 'step', ConnectStep.sshUnreachable)),
      );
    });
  });
}
