import 'dart:async';

import '../core/api.dart';
import '../core/discovery.dart';
import '../core/models.dart';
import '../core/pair_link.dart';
import 'link.dart';

/// Direct connection over a local network (or a router's Tailscale subnet route / custom endpoint),
/// encrypted with HTTPS and strictly pinned to the computer's self-signed certificate fingerprint.
class LanLink implements Link {
  LanLink._(this.api, this.hello, this.tlsFingerprint);

  @override
  final BotsApi api;
  @override
  final Hello hello;
  @override
  bool get isPaired => true;
  @override
  final String tlsFingerprint;
  final _closed = Completer<void>();

  @override
  Future<void> get done => _closed.future;

  @override
  bool get isClosed => _closed.isCompleted;

  @override
  Future<void> close() async {
    if (_closed.isCompleted) return;
    api.close();
    _closed.complete();
  }

  static Uri baseUrl(String host, int port) => Uri.parse('https://${hostPort(host, port)}');

  static Future<LanLink> connect({
    required String host,
    required int port,
    required String token,
    required String tlsFingerprint,
    BotsApi? api,
  }) async {
    if (!isValidCertFingerprint(tlsFingerprint)) {
      throw ConnectError(ConnectStep.certMismatch, {'expected': shortFingerprint(tlsFingerprint), 'actual': ''});
    }
    final a = api ?? HttpBotsApi(baseUrl: baseUrl(host, port), token: token, tlsFingerprint: tlsFingerprint);
    try {
      final hello = await a.hello();
      if (hello.apiVersion < kMinApiVersion) {
        throw ConnectError(ConnectStep.botsTooOld, {'have': '${hello.apiVersion}', 'need': '$kMinApiVersion'});
      }
      return LanLink._(a, hello, tlsFingerprint);
    } catch (e) {
      a.close();
      if (e is ApiException && e.failure == ApiFailure.unreachable) {
        throw ConnectError(ConnectStep.lanUnreachable, {'host': host, 'port': '$port'}, e);
      }
      throw linkFailure(e, paired: true, expectedCert: tlsFingerprint);
    }
  }
}
