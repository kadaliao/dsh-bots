import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:http/http.dart' as http;
import 'package:http/io_client.dart';

import 'models.dart';

/// The route prefix of every Bots route.
const String kRoutePrefix = '/__dsh_bots/';

enum ApiFailure {
  /// 401: a wrong token, or a paired phone removed in the panel.
  unauthorized,

  /// 403: the request looked like a browser's, or the Host is not one the listener serves.
  forbidden,

  /// No connection, refused, timed out.
  unreachable,

  /// Another HTTP status, or an answer that is not JSON.
  badResponse,
}

class ApiException implements Exception {
  const ApiException(this.failure, [this.detail = '']);

  final ApiFailure failure;
  final String detail;

  @override
  String toString() => 'ApiException(${failure.name}${detail.isEmpty ? '' : ': $detail'})';
}

/// The Bots routes, whatever carries them (an SSH forward or Tailscale). Later screens only use this.
abstract class BotsApi {
  /// `http://host:port`, the root that `avatar.url` paths are relative to.
  Uri get baseUrl;

  /// Headers every request (images included) carries.
  Map<String, String> get headers;

  /// GET `/__dsh_bots/<path>` (query included), decoded JSON.
  Future<Object?> get(String path);

  /// POST JSON to `/__dsh_bots/<path>`; the answer, `{ ok, … }` or `{ ok: false, reason }`.
  Future<Map<String, Object?>> post(String path, Map<String, Object?> body);

  /// An absolute URL for a path from the root, such as an avatar's.
  Uri resolve(String rootPath) => baseUrl.resolve(rootPath);

  void close();
}

class HttpBotsApi extends BotsApi {
  HttpBotsApi({required this.baseUrl, String? token, http.Client? client, this.timeout = const Duration(seconds: 20)})
      : _token = token, // ignore: prefer_initializing_formals
        _client = client ?? _defaultClient();

  @override
  final Uri baseUrl;
  final String? _token;
  final http.Client _client;
  final Duration timeout;

  static http.Client _defaultClient() {
    final io = HttpClient()
      ..connectionTimeout = const Duration(seconds: 10)
      ..idleTimeout = const Duration(seconds: 15)
      // Never through a system proxy: the target is the SSH forward on this phone or a Tailscale address.
      ..findProxy = (_) => 'DIRECT';
    return IOClient(io);
  }

  @override
  Map<String, String> get headers => {if (_token != null) 'authorization': 'Bearer $_token'};

  Uri _url(String path) => baseUrl.resolve('$kRoutePrefix$path');

  @override
  Future<Object?> get(String path) => _send(() => _client.get(_url(path), headers: {...headers, 'accept': 'application/json'}));

  @override
  Future<Map<String, Object?>> post(String path, Map<String, Object?> body) async {
    final answer = await _send(() => _client.post(
          _url(path),
          headers: {...headers, 'accept': 'application/json', 'content-type': 'application/json'},
          body: jsonEncode(body),
        ));
    if (answer is Map) return answer.cast<String, Object?>();
    throw const ApiException(ApiFailure.badResponse, 'not an object');
  }

  Future<Object?> _send(Future<http.Response> Function() request) async {
    http.Response res;
    try {
      res = await request().timeout(timeout);
    } on TimeoutException {
      throw const ApiException(ApiFailure.unreachable, 'timed out');
    } on SocketException catch (e) {
      throw ApiException(ApiFailure.unreachable, e.message);
    } on http.ClientException catch (e) {
      throw ApiException(ApiFailure.unreachable, e.message);
    } on HttpException catch (e) {
      throw ApiException(ApiFailure.unreachable, e.message);
    }
    if (res.statusCode == 401) throw const ApiException(ApiFailure.unauthorized);
    if (res.statusCode == 403) throw const ApiException(ApiFailure.forbidden);
    Object? json;
    try {
      json = jsonDecode(utf8.decode(res.bodyBytes));
    } on FormatException {
      throw ApiException(ApiFailure.badResponse, 'HTTP ${res.statusCode}, not JSON');
    }
    if (res.statusCode >= 400 && !(json is Map && json['ok'] == false)) throw ApiException(ApiFailure.badResponse, 'HTTP ${res.statusCode}');
    return json;
  }

  @override
  void close() => _client.close();
}

/// Phone-API calls on top of [BotsApi].
extension PhoneRoutes on BotsApi {
  Future<Hello> hello() async {
    final h = Hello.parse(await get('mobile/hello'));
    if (h == null) throw const ApiException(ApiFailure.badResponse, 'mobile/hello');
    return h;
  }

  Future<BotsState> state() async => BotsState.parse(await get('state'));

  Future<LiveSnapshot?> activity() async => LiveSnapshot.parse(await get('activity'));
}

/// The answer to a pairing claim.
class ClaimResult {
  const ClaimResult.ok(this.token, this.deviceId) : reason = '';
  const ClaimResult.failed(this.reason)
      : token = '',
        deviceId = '';

  final String token;
  final String deviceId;

  /// `expired`, `invalid`, `too many tries`, or another reason from the computer.
  final String reason;

  bool get ok => token.isNotEmpty;
}

/// `POST mobile/claim { code, name }`, with no token: a pairing code for this phone's own token.
Future<ClaimResult> claimPairing(Uri baseUrl, {required String code, required String name, http.Client? client}) async {
  final api = HttpBotsApi(baseUrl: baseUrl, client: client);
  try {
    final r = await api.post('mobile/claim', {'code': code, 'name': name});
    final token = r['token'];
    if (r['ok'] == true && token is String && token.isNotEmpty) return ClaimResult.ok(token, r['deviceId'] is String ? r['deviceId'] as String : '');
    return ClaimResult.failed(r['reason'] is String ? r['reason'] as String : 'invalid');
  } finally {
    if (client == null) api.close();
  }
}
