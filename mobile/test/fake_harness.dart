import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'dart:math';
import 'dart:typed_data';

import 'package:dsh_bots/core/pair_link.dart';
import 'package:pointycastle/export.dart';

/// Generates a fresh ECDSA P-256 self-signed X.509 v3 certificate in memory for TLS pinning tests
/// (no hardcoded private keys in the repository and no external CLI required).
class TestSelfSignedCert {
  TestSelfSignedCert._({required this.certPem, required this.keyPem, required this.fingerprint});

  final String certPem;
  final String keyPem;
  final String fingerprint;

  static TestSelfSignedCert generate([String commonName = 'DSH Bots Test']) {
    final curve = ECDomainParameters('prime256v1');
    final r = Random.secure();
    final rng = FortunaRandom()..seed(KeyParameter(Uint8List.fromList(List.generate(32, (_) => r.nextInt(256)))));
    final gen = ECKeyGenerator()..init(ParametersWithRandom(ECKeyGeneratorParameters(curve), rng));
    final pair = gen.generateKeyPair();
    final priv = pair.privateKey;
    final pub = pair.publicKey;

    final dBytes = _bigBytes(priv.d!, 32);
    final pubBytes = pub.Q!.getEncoded(false);

    // PKCS#8 PrivateKeyInfo for ECDSA P-256
    final oidEcPubKey = _derOid('1.2.840.10045.2.1');
    final oidP256 = _derOid('1.2.840.10045.3.1.7');
    final ecPrivateKey = _derSeq([
      _derInt([1]),
      _derOctet(dBytes),
      _derContext(1, _derBitString(pubBytes)),
    ]);
    final pkcs8Der = _derSeq([
      _derInt([0]),
      _derSeq([oidEcPubKey, oidP256]),
      _derOctet(ecPrivateKey),
    ]);

    // X.509 v3 TBSCertificate
    final spki = _derSeq([
      _derSeq([oidEcPubKey, oidP256]),
      _derBitString(pubBytes),
    ]);
    final serial = Uint8List.fromList(List.generate(16, (_) => r.nextInt(256)));
    serial[0] = (serial[0] & 0x7f) == 0 ? 1 : (serial[0] & 0x7f);
    final sigAlg = _derSeq([_derOid('1.2.840.10045.4.3.2')]); // ecdsa-with-SHA256
    final name = _derSeq([
      _derSet([
        _derSeq([_derOid('2.5.4.3'), _derUtf8(commonName)]),
      ]),
    ]);
    final now = DateTime.now().toUtc();
    final validity = _derSeq([
      _derTime(now.subtract(const Duration(days: 1))),
      _derTime(now.add(const Duration(days: 365))),
    ]);
    final extensions = _derSeq([
      _derSeq([_derOid('2.5.29.19'), _derBool(true), _derOctet(_derSeq([]))]), // BasicConstraints CA:FALSE
      _derSeq([_derOid('2.5.29.15'), _derBool(true), _derOctet(_derBitString([0x80], 7))]), // digitalSignature
      _derSeq([_derOid('2.5.29.37'), _derOctet(_derSeq([_derOid('1.3.6.1.5.5.7.3.1')]))]), // serverAuth
      _derSeq([_derOid('2.5.29.17'), _derOctet(_derSeq([_derContext(2, ascii.encode('dsh-bots.local'), constructed: false)]))]),
    ]);
    final tbs = _derSeq([
      _derContext(0, _derInt([2])),
      _derInt(serial),
      sigAlg,
      name,
      validity,
      name,
      spki,
      _derContext(3, extensions),
    ]);

    final signer = ECDSASigner(SHA256Digest(), Mac('SHA-256/HMAC'))..init(true, PrivateKeyParameter<ECPrivateKey>(priv));
    final sig = signer.generateSignature(tbs) as ECSignature;
    final sigDer = _derSeq([_derInt(_bigToMinBytes(sig.r)), _derInt(_bigToMinBytes(sig.s))]);
    final certDer = _derSeq([tbs, sigAlg, _derBitString(sigDer)]);
    return TestSelfSignedCert._(
      certPem: _toPem('CERTIFICATE', certDer),
      keyPem: _toPem('PRIVATE KEY', pkcs8Der),
      fingerprint: certFingerprint(certDer),
    );
  }

  static Uint8List _bigBytes(BigInt n, int length) {
    final out = Uint8List(length);
    var v = n;
    for (var i = length - 1; i >= 0; i--) {
      out[i] = (v & BigInt.from(0xff)).toInt();
      v = v >> 8;
    }
    return out;
  }

  static List<int> _bigToMinBytes(BigInt n) {
    final hex = n.toRadixString(16);
    final padded = hex.length.isOdd ? '0$hex' : hex;
    return [for (var i = 0; i < padded.length; i += 2) int.parse(padded.substring(i, i + 2), radix: 16)];
  }

  static List<int> _derLen(int len) {
    if (len < 0x80) return [len];
    final bytes = <int>[];
    var n = len;
    while (n > 0) {
      bytes.insert(0, n & 0xff);
      n >>= 8;
    }
    return [0x80 | bytes.length, ...bytes];
  }

  static Uint8List _derTag(int tag, List<int> content) => Uint8List.fromList([tag, ..._derLen(content.length), ...content]);
  static Uint8List _derSeq(List<List<int>> items) => _derTag(0x30, [for (final x in items) ...x]);
  static Uint8List _derSet(List<List<int>> items) => _derTag(0x31, [for (final x in items) ...x]);
  static Uint8List _derOctet(List<int> b) => _derTag(0x04, b);
  static Uint8List _derUtf8(String s) => _derTag(0x0c, utf8.encode(s));
  static Uint8List _derBool(bool v) => _derTag(0x01, [v ? 0xff : 0x00]);
  static Uint8List _derBitString(List<int> b, [int unused = 0]) => _derTag(0x03, [unused, ...b]);
  static Uint8List _derContext(int num, List<int> content, {bool constructed = true}) => _derTag((constructed ? 0xa0 : 0x80) | num, content);

  static Uint8List _derInt(List<int> input) {
    var i = 0;
    while (i < input.length - 1 && input[i] == 0) {
      i++;
    }
    final trimmed = input.sublist(i);
    return _derTag(0x02, (trimmed.first & 0x80) != 0 ? [0, ...trimmed] : trimmed);
  }

  static Uint8List _derOid(String oid) {
    final p = oid.split('.').map(int.parse).toList();
    final out = <int>[p[0] * 40 + p[1]];
    for (var i = 2; i < p.length; i++) {
      var n = p[i];
      final tmp = <int>[n & 0x7f];
      while ((n >>= 7) > 0) {
        tmp.insert(0, (n & 0x7f) | 0x80);
      }
      out.addAll(tmp);
    }
    return _derTag(0x06, out);
  }

  static Uint8List _derTime(DateTime dt) {
    String pad(int n, [int w = 2]) => n.toString().padLeft(w, '0');
    final rest = '${pad(dt.month)}${pad(dt.day)}${pad(dt.hour)}${pad(dt.minute)}${pad(dt.second)}Z';
    if (dt.year >= 1950 && dt.year <= 2049) return _derTag(0x17, ascii.encode('${pad(dt.year % 100)}$rest'));
    return _derTag(0x18, ascii.encode('${pad(dt.year, 4)}$rest'));
  }

  static String _toPem(String label, Uint8List der) {
    final b64 = base64.encode(der);
    final lines = [for (var i = 0; i < b64.length; i += 64) b64.substring(i, i + 64 > b64.length ? b64.length : i + 64)];
    return '-----BEGIN $label-----\n${lines.join('\n')}\n-----END $label-----\n';
  }
}

/// A stand-in for the plugin's phone port that checks what the contract says it checks: a Bearer token, no browser
/// headers, a Host that is the address it listens on (or loopback / configured override). It records every request.
class FakeHarness {
  FakeHarness._(this._server, this.token, {this.tlsFingerprint = '', this.via = 'local', Set<String> extraHosts = const {}})
      : _extraHosts = extraHosts; // ignore: prefer_initializing_formals

  static Future<FakeHarness> start({String token = 'tok', String bindHost = '127.0.0.1'}) async {
    final server = await HttpServer.bind(bindHost, 0);
    final h = FakeHarness._(server, token);
    server.listen(h._handle);
    return h;
  }

  static Future<FakeHarness> startTls({
    String token = 'tok',
    String bindHost = '127.0.0.1',
    String commonName = 'DSH Bots Test',
    Set<String> extraHosts = const {},
  }) async {
    final cert = TestSelfSignedCert.generate(commonName);
    final ctx = SecurityContext()
      ..useCertificateChainBytes(utf8.encode(cert.certPem))
      ..usePrivateKeyBytes(utf8.encode(cert.keyPem));
    final server = await HttpServer.bindSecure(bindHost, 0, ctx);
    final h = FakeHarness._(server, token, tlsFingerprint: cert.fingerprint, via: 'lan', extraHosts: extraHosts);
    server.listen(h._handle);
    return h;
  }

  final HttpServer _server;
  String token;
  final String tlsFingerprint;
  final String via;
  final Set<String> _extraHosts;
  final List<HttpRequest> requests = [];
  final List<Map<String, String>> seenHeaders = [];
  final Map<String, String> claimCodes = {'good': 'device-token'};
  int apiVersion = 1;

  /// Answer every request as a refused browser request would be.
  bool forbidAll = false;

  /// Close this many next connections without an answer, as a kept-alive connection closed under a request.
  int dropNext = 0;
  Map<String, Object?> state = {
    'bots': [
      {'id': 'b1', 'name': 'Atlas', 'handle': 'atlas', 'role': 'primary', 'avatar': {'kind': 'initials', 'color': '#4d6bfe'}, 'status': 'idle', 'asking': 0},
      {'id': 'b2', 'name': 'Forge', 'handle': 'forge', 'role': 'bot', 'team': 'opc', 'avatar': {'kind': 'image', 'url': '/__dsh_bots/avatar/b2?v=1', 'color': '#00aa88'}, 'status': 'running', 'activity': {'kind': 'tool', 'tool': 'bash', 'detail': 'npm test'}, 'asking': 2},
      {'id': 'b3', 'name': 'Compass', 'handle': 'ops', 'role': 'bot', 'team': 'opc', 'lead': true, 'avatar': {'kind': 'initials', 'color': '#aa5500'}, 'status': 'idle'},
    ],
    'primaryId': 'b1',
    'teams': [
      {'id': 'opc', 'name': {'en': 'One-person company', 'zh': '一人公司'}, 'color': '#aa5500', 'members': ['b3', 'b2'], 'lead': 'b3'},
    ],
    'version': 7,
    'botsVersion': '0.24.0',
    'asks': [
      {'id': 'ask-1', 'botId': 'b2', 'sessionId': 's2', 'questions': [{'id': 'q1', 'question': 'Which branch?'}]},
      {'id': 'ask-2', 'botId': 'b2', 'sessionId': 's2', 'native': true, 'approval': {'tool': 'bash'}, 'questions': [{'id': 'c1', 'question': 'Run it?'}]},
    ],
    'attention': [
      {'id': 't1', 'title': 'Fix CI', 'botId': 'b2', 'stage': 'failed'},
    ],
    'taskActivity': {},
  };
  Map<String, Object?> activity = {'ok': true, 'at': 1, 'bots': {}, 'taskActivity': {}};

  /// Answer `events` with 404, as a Bots before 0.24 does.
  bool eventsMissing = false;
  final List<HttpResponse> _streams = [];

  /// Event streams open now.
  int get streams => _streams.length;

  /// Sends an event to every open stream.
  Future<void> emit(String event, Object data) async {
    for (final r in [..._streams]) {
      r.write('event: $event\ndata: ${jsonEncode(data)}\n\n');
      await r.flush();
    }
  }

  /// Ends every open stream (the plugin stopping).
  Future<void> endStreams() async {
    for (final r in [..._streams]) {
      _streams.remove(r);
      await r.close();
    }
  }

  int get port => _server.port;
  Uri get url => Uri.parse('${tlsFingerprint.isEmpty ? 'http' : 'https'}://127.0.0.1:$port');

  Future<void> close() async {
    for (final r in [..._streams]) {
      _streams.remove(r);
      unawaited(r.close().then((_) {}, onError: (Object _) {}));
    }
    await _server.close(force: true);
  }

  Future<void> _handle(HttpRequest req) async {
    requests.add(req);
    final headers = <String, String>{};
    req.headers.forEach((k, v) => headers[k] = v.join(','));
    seenHeaders.add(headers);
    final res = req.response;
    if (dropNext > 0) {
      dropNext--;
      (await res.detachSocket(writeHeaders: false)).destroy();
      return;
    }
    Future<void> send(int status, Object body) async {
      res.statusCode = status;
      res.headers.contentType = ContentType.json;
      res.write(jsonEncode(body));
      await res.close();
    }

    if (forbidAll || headers.containsKey('origin') || headers.containsKey('sec-fetch-site')) return send(403, {'ok': false, 'reason': 'forbidden'});
    final host = (headers['host'] ?? '').replaceAll(RegExp(r':\d+$'), '').toLowerCase();
    if (!['127.0.0.1', 'localhost', '[::1]', _server.address.address.toLowerCase(), ..._extraHosts].contains(host)) {
      return send(403, {'ok': false, 'reason': 'forbidden'});
    }
    final path = req.uri.path;
    if (path == '/__dsh_bots/mobile/claim' && req.method == 'POST') {
      final body = jsonDecode(await utf8.decoder.bind(req).join()) as Map;
      final t = claimCodes.remove(body['code']);
      if (body['code'] == 'old') return send(200, {'ok': false, 'reason': 'expired'});
      if (t == null) return send(200, {'ok': false, 'reason': 'invalid'});
      token = t;
      return send(200, {'ok': true, 'token': t, 'deviceId': 'dev-1'});
    }
    if (headers['authorization'] != 'Bearer $token') return send(401, {'ok': false, 'reason': 'unauthorized'});
    switch (path) {
      case '/__dsh_bots/mobile/hello':
        return send(200, {'ok': true, 'apiVersion': apiVersion, 'botsVersion': '0.24.0', 'host': {'name': 'mac-mini', 'os': 'darwin'}, 'via': via});
      case '/__dsh_bots/state':
        return send(200, state);
      case '/__dsh_bots/activity':
        return send(200, activity);
      case '/__dsh_bots/events':
        if (eventsMissing) return send(404, {'ok': false, 'reason': 'no such route'});
        res.statusCode = 200;
        res.headers.contentType = ContentType('text', 'event-stream', charset: 'utf-8');
        res.bufferOutput = false;
        res.write('event: hello\ndata: ${jsonEncode({'at': 1, 'botsVersion': '0.24.0'})}\n\n');
        await res.flush();
        _streams.add(res);
        unawaited(res.done.then((_) {}, onError: (Object _) {}).whenComplete(() => _streams.remove(res)));
        return;
      case '/__dsh_bots/save':
        final body = jsonDecode(await utf8.decoder.bind(req).join());
        return send(200, {'ok': true, 'echo': body, 'type': headers['content-type']});
      default:
        return send(404, {'ok': false, 'reason': 'no such route'});
    }
  }
}
