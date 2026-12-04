import 'dart:async';
import 'dart:convert';

import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../core/api.dart';
import '../core/computer.dart';
import '../core/models.dart';
import '../core/stores.dart';
import '../transport/link.dart';
import '../transport/ssh_link.dart';
import '../transport/tailscale_link.dart';
import '../push/push_state.dart';

final prefsProvider = Provider<Prefs>((ref) => PlatformPrefs());
final secretsProvider = Provider<Secrets>((ref) => PlatformSecrets());
final computerStoreProvider = Provider<ComputerStore>((ref) => ComputerStore(ref.watch(prefsProvider), ref.watch(secretsProvider)));

class ComputersNotifier extends AsyncNotifier<Computers> {
  ComputerStore get _store => ref.read(computerStoreProvider);

  @override
  Future<Computers> build() => ref.watch(computerStoreProvider).load();

  Future<Computers> _current() async => state.value ?? await future;

  Future<void> _set(Computers c) async {
    await _store.save(c);
    state = AsyncValue.data(c);
  }

  /// Adds [c] (or replaces the one with its id, in place) with its secrets, and makes it the one in use.
  Future<void> add(Computer c, {Map<String, String?> secrets = const {}}) async {
    for (final e in secrets.entries) {
      await _store.setSecret(c.id, e.key, e.value);
    }
    final now = await _current();
    final known = now.list.any((x) => x.id == c.id);
    await _set(Computers(known ? [for (final x in now.list) x.id == c.id ? c : x] : [...now.list, c], c.id));
  }

  Future<void> replace(Computer c) async {
    final now = await _current();
    await _set(Computers([for (final x in now.list) x.id == c.id ? c : x], now.activeId));
  }

  Future<void> remove(String id) async {
    final now = await _current();
    await ref.read(pushProvider.notifier).forget(id);
    await _store.forgetSecrets(id);
    final rest = now.list.where((x) => x.id != id).toList();
    await _set(Computers(rest, now.activeId == id ? (rest.firstOrNull?.id ?? '') : now.activeId));
  }

  Future<void> use(String id) async {
    final now = await _current();
    await _set(Computers(now.list, id));
  }
}

final computersProvider = AsyncNotifierProvider<ComputersNotifier, Computers>(ComputersNotifier.new);

/// Whether the app is in the foreground: polling and reconnecting happen only then.
class ForegroundNotifier extends Notifier<bool> {
  @override
  bool build() => true;

  void set(bool value) => state = value;
}

final foregroundProvider = NotifierProvider<ForegroundNotifier, bool>(ForegroundNotifier.new);

/// Opens a link to a computer, reading its secrets. Overridden in tests.
typedef Connector = Future<Link> Function(Computer c, ComputerStore store);

/// A computer's secrets, by name (`privateKey`, `passphrase`, `password`, `token`).
Future<Map<String, String?>> secretsOf(Computer c, ComputerStore store) async => {
      for (final w in ComputerStore.secretNames) w: await store.secret(c.id, w),
    };

/// Opens a link to [c] with the [secrets] given (a form's, before they are stored).
Future<Link> openLink(Computer c, Map<String, String?> secrets) async {
  String? s(String k) {
    final v = secrets[k];
    return v == null || v.isEmpty ? null : v;
  }

  if (c.kind == ComputerKind.tailscale) {
    final token = s('token');
    if (token == null) throw const ConnectError(ConnectStep.unauthorizedDevice);
    return TailscaleLink.connect(host: c.host, port: c.port, token: token);
  }
  return SshLink.connect(SshTarget(
    host: c.host,
    port: c.port,
    user: c.user,
    dataFolder: c.dataFolder,
    privateKeyPem: c.auth == SshAuth.password ? null : s('privateKey'),
    passphrase: c.auth == SshAuth.imported ? s('passphrase') : null,
    password: c.auth == SshAuth.password ? s('password') : null,
    knownFingerprint: c.fingerprint,
  ));
}

Future<Link> connectComputer(Computer c, ComputerStore store) async => openLink(c, await secretsOf(c, store));

final connectorProvider = Provider<Connector>((ref) => connectComputer);

/// Opens a link with a form's secrets, to check a computer before it is saved. Overridden in tests.
final linkOpenerProvider = Provider<Future<Link> Function(Computer, Map<String, String?>)>((ref) => openLink);

/// What makes a connection different: everything about the computer but the fingerprint it learns.
String? _connectionKey(Computers c) {
  final a = c.active;
  if (a == null) return null;
  return jsonEncode(a.toJson()..remove('fingerprint'));
}

/// The link to the computer in use; null when there is none. Errors are [ConnectError]s.
class ConnectionNotifier extends AsyncNotifier<Link?> {
  Link? _link;

  @override
  Future<Link?> build() async {
    final key = await ref.watch(computersProvider.selectAsync(_connectionKey));
    ref.onDispose(() {
      final l = _link;
      _link = null;
      unawaited(l?.close());
    });
    if (key == null) return null;
    final c = (await ref.read(computersProvider.future)).active!;
    final link = await ref.read(connectorProvider)(c, ref.read(computerStoreProvider));
    if (!ref.mounted) {
      unawaited(link.close());
      return null;
    }
    _link = link;
    // Notifications from this computer (lib/push): registered and subscribed after each connection.
    unawaited(ref.read(pushProvider.notifier).sync(c.id, link.api));
    // Trust on first use: remember the host key seen the first time.
    if (link is SshLink && c.fingerprint.isEmpty && link.fingerprint.isNotEmpty) {
      unawaited(ref.read(computersProvider.notifier).replace(c.copyWith(fingerprint: link.fingerprint)));
    }
    unawaited(link.done.then((_) {
      if (ref.mounted && identical(_link, link)) failed(const ConnectError(ConnectStep.dropped));
    }));
    return link;
  }

  /// A request on [link] failed in a way that ends it (a failure of a link already replaced is ignored).
  void failed(ConnectError e, {Link? link}) {
    if (!ref.mounted || (link != null && !identical(link, _link))) return;
    final l = _link;
    _link = null;
    unawaited(l?.close());
    state = AsyncValue.error(e, StackTrace.current);
  }

  Future<void> reconnect() async {
    ref.invalidateSelf();
    try {
      await future;
    } catch (_) {
      // Shown by whoever watches.
    }
  }

  /// Back in the foreground: connect again if the link dropped or failed.
  void ensureAlive() {
    if (state.isLoading) return;
    if (state.hasError || (_link != null && _link!.isClosed)) unawaited(reconnect());
  }
}

final connectionProvider = AsyncNotifierProvider<ConnectionNotifier, Link?>(ConnectionNotifier.new);

/// The bots of the computer in use, kept fresh as the panel does: `state` every 5 s, `activity` every 1.5 s while
/// something runs, and `state` again when a bot starts or stops, a task stops or an avatar is drawn.
class BotsView {
  const BotsView({this.state, this.live});

  final BotsState? state;
  final LiveSnapshot? live;

  BotsState? get shown => state?.withLive(live);
}

const statePoll = Duration(seconds: 5);
const livePoll = Duration(milliseconds: 1500);

class BotsNotifier extends Notifier<BotsView> {
  Timer? _stateTimer;
  Timer? _liveTimer;
  Link? _for;
  BotsView _last = const BotsView();
  bool _stateInflight = false;
  bool _liveInflight = false;
  int _failures = 0;

  @override
  BotsView build() {
    final conn = ref.watch(connectionProvider);
    // Not while connecting again or failed: the old link's value lingers then.
    final link = conn.isLoading || conn.hasError ? null : conn.value;
    final foreground = ref.watch(foregroundProvider);
    ref.onDispose(_stop);
    if (!identical(link, _for)) {
      _for = link;
      _last = const BotsView();
      _failures = 0;
    }
    if (link == null) return _last;
    if (foreground) {
      _stateTimer = Timer.periodic(statePoll, (_) => refreshState());
      _liveTimer = Timer.periodic(livePoll, (_) {
        if (_last.live?.busy ?? _last.state?.busy ?? false) unawaited(refreshLive());
      });
      scheduleMicrotask(() => refreshState());
    }
    return _last;
  }

  void _stop() {
    _stateTimer?.cancel();
    _liveTimer?.cancel();
    _stateTimer = null;
    _liveTimer = null;
  }

  void _emit(BotsView v) {
    _last = v;
    if (ref.mounted) state = v;
  }

  void _fail(Link link, Object e) {
    if (!identical(link, _for)) return;
    final err = linkFailure(e, paired: link is TailscaleLink);
    // A blip on a Tailscale link is forgiven once; a refused token, never.
    _failures++;
    if (err.step == ConnectStep.dropped && link is TailscaleLink && _failures < 2) return;
    ref.read(connectionProvider.notifier).failed(err, link: link);
  }

  Future<void> refreshState() async {
    final link = _for;
    if (link == null || _stateInflight) return;
    _stateInflight = true;
    try {
      final s = await link.api.state();
      if (!identical(link, _for)) return;
      _failures = 0;
      // The full state carries the live part too: a newer state replaces an older activity answer.
      _emit(BotsView(state: s));
    } on ApiException catch (e) {
      _fail(link, e);
    } finally {
      _stateInflight = false;
    }
  }

  Future<void> refreshLive() async {
    final link = _for;
    if (link == null || _liveInflight) return;
    _liveInflight = true;
    try {
      final live = await link.api.activity();
      if (live == null || !identical(link, _for)) return;
      _failures = 0;
      final before = _last.live ?? _liveOf(_last.state);
      _emit(BotsView(state: _last.state, live: live));
      if (before != null && live.endsSomethingOf(before)) unawaited(refreshState());
    } on ApiException catch (e) {
      _fail(link, e);
    } finally {
      _liveInflight = false;
    }
  }

  static LiveSnapshot? _liveOf(BotsState? s) => s == null
      ? null
      : LiveSnapshot(bots: {for (final b in s.bots) b.id: LiveBot(status: b.status, activity: b.activity, avatarPending: b.avatarPending)}, tasks: const {});
}

final botsProvider = NotifierProvider<BotsNotifier, BotsView>(BotsNotifier.new);
