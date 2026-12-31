import 'dart:async';
import 'dart:math';

import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../core/api.dart';
import '../core/chat_logic.dart';
import '../core/clock.dart';
import '../core/tasks.dart';
import '../core/timeline.dart';
import '../core/update.dart' show compareVersions;
import '../transport/link.dart';
import 'providers.dart';

/// Reading a page of the Host on and on: at once, again when the event stream says something changed there
/// ([wants]), on its own pace without the stream ([pollEvery]), and with the stream only while it waits on something
/// the stream does not tell ([watching], every [watchEvery]). Nothing in the background.
mixin Reading<T> on Notifier<T> {
  Link? _link;
  Timer? _tick;
  Timer? _soon;
  StreamSubscription<BusEvent>? _sub;
  bool _busy = false;
  bool _again = false;
  int _loadedAt = 0;

  Duration get pollEvery;
  Duration get watchEvery => const Duration(seconds: 10);
  bool get watching => false;
  bool wants(BusEvent e);
  Future<void> fetch(Link link);

  Link? get link => _link;

  /// Call from `build`.
  void startReading(Link? link) {
    _link = link;
    ref.onDispose(() {
      _tick?.cancel();
      _soon?.cancel();
      unawaited(_sub?.cancel());
      _link = null;
    });
    if (link == null) return;
    _sub = ref.read(busProvider).stream.listen((e) {
      if (wants(e)) reloadSoon();
    });
    _tick = Timer.periodic(const Duration(seconds: 1), (_) => _onTick());
    scheduleMicrotask(reload);
  }

  void _onTick() {
    if (!ref.mounted || !ref.read(foregroundProvider)) return;
    final streaming = ref.read(botsProvider).streaming;
    final every = streaming ? (watching ? watchEvery : null) : pollEvery;
    if (every != null && appNow().millisecondsSinceEpoch - _loadedAt >= every.inMilliseconds) unawaited(reload());
  }

  /// Read again in a moment (several events at once make one read).
  void reloadSoon() {
    _soon?.cancel();
    _soon = Timer(const Duration(milliseconds: 250), () => unawaited(reload()));
  }

  Future<void> reload() async {
    final link = _link;
    if (link == null || !ref.mounted) return;
    if (_busy) {
      _again = true;
      return;
    }
    _busy = true;
    _loadedAt = appNow().millisecondsSinceEpoch;
    try {
      await fetch(link);
    } finally {
      _busy = false;
      if (_again && ref.mounted && identical(link, _link)) {
        _again = false;
        unawaited(reload());
      }
    }
  }
}

/// The Bots that stops a bot in its chat (`turn/stop`) and searches the chats (`messages/search`).
const String kStopAndSearchSince = '0.39.0';

/// Whether the computer in use has them.
final stopAndSearchProvider = Provider<bool>((ref) {
  final link = ref.watch(currentLinkProvider);
  return link != null && compareVersions(link.hello.botsVersion, kStopAndSearchSince) >= 0;
});

/// The Bots whose cards take a message and tell their history (`needs/<ref>/message`, `needs/<ref>/history`).
const String kCardTalkSince = '0.26.0';

/// The Bots that is told which question of a task a message answers, or that it answers none. An earlier one takes every
/// message as the answer.
const String kAnswersSince = '0.43.0';

/// Whether what is sent to a task can be something else than the answer to what it asks.
final answersApartProvider = Provider<bool>((ref) {
  final link = ref.watch(currentLinkProvider);
  return link != null && compareVersions(link.hello.botsVersion, kAnswersSince) >= 0;
});

/// Whether the computer in use has them.
final cardTalkProvider = Provider<bool>((ref) {
  final link = ref.watch(currentLinkProvider);
  return link != null && compareVersions(link.hello.botsVersion, kCardTalkSince) >= 0;
});

/// The messages of the chats that hold every word asked for, newest first.
final chatSearchProvider = FutureProvider.autoDispose.family<ChatHits, String>((ref, q) async {
  final link = ref.watch(currentLinkProvider);
  if (link == null) throw const ApiException(ApiFailure.unreachable);
  try {
    return ChatHits.parse(await link.api.get('messages/search?q=${_enc(q)}')) ?? (throw const ApiException(ApiFailure.badResponse));
  } on ApiException catch (e) {
    reportCallFailure(ref, link, e);
    rethrow;
  }
});

/// The chat poll's pace without the event stream (the panel's `CHAT_POLL_MS`).
const chatPoll = Duration(seconds: 3);

String _enc(String s) => Uri.encodeQueryComponent(s);

/// What a list of messages looks like, to skip a re-render when nothing changed.
String _signature(List<Message> items, Map<String, ThreadSummary> threads) {
  final b = StringBuffer();
  for (final m in items) {
    b
      ..write(m.id)
      ..write(m.pending ? '~' : '')
      ..write(m.movedTo.isNotEmpty ? '>${m.movedTo}' : '')
      ..write(m.request != null ? '@${m.request!.id}' : '')
      ..write(m.stopped ? '!' : '')
      ..write(m.unread ? '*' : '')
      ..write(m.askKey != null || m.options.isNotEmpty ? '?${m.answered}' : '')
      ..write(':${m.text.length}:${m.delivered.where((d) => d.missing).length}:${m.error.isNotEmpty},');
  }
  for (final e in threads.entries) {
    final t = e.value;
    b.write('|${e.key}:${t.count}:${t.lastAt}:${t.unread}:${t.running}:${t.answering}:${t.tickets.map((r) => '${r.id}${r.stage}${r.asking}${r.triage}').join()}');
  }
  return b.toString();
}

class ChatData {
  const ChatData({this.listed, this.threads = const {}, this.failed = false, this.local = const [], this.sig = ''});

  /// What the Host listed; null until it answers.
  final List<Message>? listed;
  final Map<String, ThreadSummary> threads;
  final bool failed;

  /// Messages sent from here: shown at once, then the Host's copy; a failed one stays to be sent again.
  final List<Message> local;
  final String sig;

  List<Message>? get items => listed == null ? null : mergeLocal(listed!, local);

  ChatData copyWith({List<Message>? listed, Map<String, ThreadSummary>? threads, bool? failed, List<Message>? local, String? sig}) =>
      ChatData(listed: listed ?? this.listed, threads: threads ?? this.threads, failed: failed ?? this.failed, local: local ?? this.local, sig: sig ?? this.sig);
}

class SendResult {
  const SendResult({required this.ok, this.topic = '', this.reason = '', this.toTask = false, this.over = false});

  final bool ok;

  /// It went to the task itself, so the chat may not show it.
  final bool toTask;

  /// Not sent: what it answers no longer waits.
  final bool over;

  /// The thread it went into, '' for the chat.
  final String topic;
  final String reason;
}

/// One bot's chat, as it was said, and what is being sent to it from here.
class ChatNotifier extends Notifier<ChatData> with Reading<ChatData> {
  ChatNotifier(this.botId);

  final String botId;

  /// The message a search went to: the chat is listed back to it.
  String _at = '';

  /// The reply the Host was last told is read.
  String _seen = '';

  @override
  ChatData build() {
    _seen = '';
    startReading(ref.watch(currentLinkProvider));
    return const ChatData();
  }

  @override
  Duration get pollEvery => chatPoll;

  @override
  bool get watching => (_threadsBusy && !ref.read(botsProvider.notifier).tellsAnswering) || _pending;

  bool get _threadsBusy => state.threads.values.any((t) => t.running || t.answering);
  bool get _pending => (state.listed?.any((m) => m.pending) ?? false) || state.local.any((m) => !m.failed);

  /// A question answered elsewhere changes its task, and says nothing in the chat.
  bool get _asks => state.listed?.any((m) => m.offers) ?? false;

  @override
  bool wants(BusEvent e) =>
      (e is MessageEvent && e.bots.contains(botId)) || (e is AnsweringEvent && e.botId == botId) || (e is StateEvent && (_threadsBusy || _pending || _asks));

  @override
  Future<void> fetch(Link link) async {
    try {
      final page = MessagesPage.parse(await link.api.get('messages?limit=200&bot=${_enc(botId)}${_at.isEmpty ? '' : '&at=${_enc(_at)}'}'));
      if (!ref.mounted || !identical(link, this.link)) return;
      if (page == null) {
        state = state.copyWith(failed: true);
        return;
      }
      final sig = _signature(page.items, page.threads);
      // Unchanged: nothing to show anew. A chat with nothing in it yet has the empty signature it started with, and is
      // listed all the same.
      if (sig == state.sig && !state.failed && state.listed != null) return;
      state = state.copyWith(listed: page.items, threads: page.threads, failed: false, local: _withoutListed(page.items), sig: sig);
    } on ApiException catch (e) {
      reportCallFailure(ref, link, e);
      if (ref.mounted) state = state.copyWith(failed: true);
    }
  }

  /// Lists the chat back to the message [id], however old (what a search found), from now on.
  void reach(String id) {
    if (_at == id) return;
    _at = id;
    // Before the first read, that one asks for it.
    if (_loadedAt > 0) unawaited(reload());
  }

  List<Message> _withoutListed(List<Message> list) {
    final ids = {for (final m in list) m.id};
    return [for (final m in state.local) if (m.failed || !ids.contains(m.id)) m];
  }

  /// The Host listed these (the chat, or a thread of it): its copies take over from what was sent from here.
  void dropListed(List<Message> list) {
    if (!ref.mounted || !state.local.any((m) => !m.failed)) return;
    final next = _withoutListed(list);
    if (next.length != state.local.length) state = state.copyWith(local: next);
  }

  /// Sends [text] to the chat, or with [replyTo] into a thread ([root]: the thread's root, when known). It shows at
  /// once as queued, the Host's copy replaces it, and a failure stays with a way to send it again.
  Future<SendResult> send(String text, {String replyTo = '', String root = '', List<ChatImage> images = const [], List<String> files = const [], String again = ''}) async {
    final link = this.link;
    final now = appNow().millisecondsSinceEpoch;
    final id = again.isNotEmpty ? again : 'local-${now.toRadixString(36)}${Random().nextInt(1 << 20).toRadixString(36)}';
    final index = threadIndex(state.items ?? const [], state.threads);
    final target = replyTo.isNotEmpty ? index.byId[replyTo] : null;
    final topic = replyTo.isEmpty ? '' : (root.isNotEmpty ? root : (target == null ? replyTo : (threadOf(target).isNotEmpty ? threadOf(target) : target.id)));
    final row = Message(
      id: id,
      local: true,
      pending: true,
      from: 'user',
      to: botId,
      chat: botId,
      kind: 'user',
      text: text,
      at: now,
      topic: topic,
      replyTo: replyTo.isNotEmpty && replyTo != topic ? replyTo : '',
      quote: target == null ? null : Quote(id: target.id, from: target.from, text: target.text, who: target.who),
      images: images,
      files: [for (final f in files) FileRef(name: f)],
    );
    state = state.copyWith(local: [...state.local.where((m) => m.id != id), row]);
    if (link == null) return _sendFailed(id, topic, '');
    try {
      final r = await link.api.post('send', {
        'to': botId,
        'text': text,
        if (replyTo.isNotEmpty) 'replyTo': replyTo,
        if (images.isNotEmpty) 'images': [for (final i in images) i.id],
        if (files.isNotEmpty) 'files': files,
      });
      if (!ref.mounted) return const SendResult(ok: false);
      if (r['ok'] == true) {
        final raw = r['message'];
        final msg = Message.parse(raw);
        state = state.copyWith(local: [
          for (final m in state.local)
            if (m.id != id)
              m
            else if (msg != null)
              msg.copyWith(pending: raw is Map && raw['pending'] == false ? false : true, chat: msg.chat.isEmpty ? botId : msg.chat),
        ]);
        unawaited(reload());
        unawaited(ref.read(botsProvider.notifier).refreshState());
        return SendResult(ok: true, topic: msg != null && msg.topic.isNotEmpty ? msg.topic : topic);
      }
      return _sendFailed(id, topic, r['reason'] is String ? r['reason'] as String : '');
    } on ApiException catch (e) {
      reportCallFailure(ref, link, e);
      return _sendFailed(id, topic, '');
    }
  }

  /// Answers what [m] asks. An older Host (up to 0.50) takes a message of a chat as the answer to every question its
  /// task has waiting: with others there, it goes to the task and names this one. With this one settled already it is
  /// not sent.
  Future<SendResult> answer(Message m, String text, {String root = ''}) async {
    final link = this.link;
    if (link != null && m.ticket.isNotEmpty && ref.read(answersApartProvider)) {
      final task = 'tickets/${Uri.encodeComponent(m.ticket)}';
      try {
        final now = TicketView.parse(await link.api.get(task));
        if (!ref.mounted) return const SendResult(ok: false);
        final waiting = now?.waiting;
        final shown = now == null ? null : questionShown(m, now.reports);
        final asked = shown != null && shown.waiting ? shown : null;
        // A key filled in is told also after a bot answered for the person: only its question then is not there.
        if (waiting != null && asked == null && (m.askKey == null || waiting.isNotEmpty)) {
          unawaited(reload());
          return const SendResult(ok: false, over: true);
        }
        if (asked != null && waiting!.length > 1) {
          final r = await link.api.post('$task/message', {'text': text, 'answers': asked.at});
          if (!ref.mounted) return const SendResult(ok: false);
          unawaited(reload());
          if (r['ok'] != true) return SendResult(ok: false, reason: r['reason'] is String ? r['reason'] as String : '');
          unawaited(ref.read(botsProvider.notifier).refreshState());
          return const SendResult(ok: true, toTask: true);
        }
      } on ApiException catch (e) {
        reportCallFailure(ref, link, e);
        return const SendResult(ok: false);
      }
    }
    return send(text, replyTo: m.id, root: root);
  }

  SendResult _sendFailed(String id, String topic, String reason) {
    if (ref.mounted) state = state.copyWith(local: [for (final m in state.local) m.id == id ? m.copyWith(pending: false, failed: true) : m]);
    return SendResult(ok: false, topic: topic, reason: reason);
  }

  /// The end of the chat is on screen: its replies are read, on every device (`messages/seen`, once per reply).
  Future<void> markSeen() async {
    final link = this.link;
    final id = state.listed?.where((m) => m.unread).lastOrNull?.id ?? '';
    if (link == null || id.isEmpty || id == _seen) return;
    _seen = id;
    try {
      final r = await link.api.post('messages/seen', {'bot': botId, 'id': id});
      if (!ref.mounted || !identical(link, this.link) || r['ok'] != true) return;
      unawaited(reload());
      unawaited(ref.read(botsProvider.notifier).refreshState());
    } on ApiException catch (e) {
      // Told again at the next read.
      if (_seen == id) _seen = '';
      if (ref.mounted) reportCallFailure(ref, link, e);
    }
  }

  /// Sends a message that failed again, as it was.
  Future<SendResult> retry(Message m) {
    final root = threadOf(m);
    return send(m.text, replyTo: root.isEmpty ? '' : (m.replyTo.isNotEmpty ? m.replyTo : root), root: root, again: m.id, images: m.images, files: [for (final f in m.files) f.name]);
  }

  /// `topic/new`: the bot starts a fresh conversation. Null when it did, else why not.
  Future<String?> newTopic() async {
    final link = this.link;
    if (link == null) return '';
    try {
      final r = await link.api.post('topic/new', {'id': botId});
      if (r['ok'] == true) {
        unawaited(reload());
        unawaited(ref.read(botsProvider.notifier).refreshState());
        return null;
      }
      return r['reason'] is String ? r['reason'] as String : '';
    } on ApiException catch (e) {
      reportCallFailure(ref, link, e);
      return '';
    }
  }
}

final chatProvider = NotifierProvider.autoDispose.family<ChatNotifier, ChatData, String>(ChatNotifier.new);

class ThreadData {
  const ThreadData({this.listed, this.summary, this.failed = false});

  /// The root and its replies as the Host lists them; null until it answers.
  final List<Message>? listed;
  final ThreadSummary? summary;
  final bool failed;
}

/// One thread of a bot's chat: its root and replies (`messages?topic=`), and telling the Host they have been read.
class ThreadNotifier extends Notifier<ThreadData> with Reading<ThreadData> {
  ThreadNotifier(this.key);

  final (String, String) key;
  String get botId => key.$1;
  String get rootId => key.$2;
  String _seenKey = '';

  @override
  ThreadData build() {
    startReading(ref.watch(currentLinkProvider));
    return const ThreadData();
  }

  @override
  Duration get pollEvery => chatPoll;

  @override
  bool get watching => (_answering && !ref.read(botsProvider.notifier).tellsAnswering) || _pending;

  bool get _answering => (state.summary?.running ?? false) || (state.summary?.answering ?? false);
  bool get _pending => state.listed?.any((m) => m.pending) ?? false;

  @override
  bool wants(BusEvent e) =>
      (e is MessageEvent && e.inThread(rootId)) || (e is AnsweringEvent && e.botId == botId && e.root == rootId) || (e is StateEvent && (_answering || _pending || (state.listed?.any((m) => m.offers) ?? false)));

  @override
  Future<void> fetch(Link link) async {
    try {
      final page = MessagesPage.parse(await link.api.get('messages?limit=500&bot=${_enc(botId)}&topic=${_enc(rootId)}'));
      if (!ref.mounted || !identical(link, this.link)) return;
      if (page == null) {
        state = ThreadData(listed: state.listed, summary: state.summary, failed: true);
        return;
      }
      state = ThreadData(listed: page.items, summary: page.threads[rootId]);
      ref.read(chatProvider(botId).notifier).dropListed(page.items);
    } on ApiException catch (e) {
      reportCallFailure(ref, link, e);
      if (ref.mounted) state = ThreadData(listed: state.listed, summary: state.summary, failed: true);
    }
  }

  /// Open, on screen and loaded: its new replies are read (once per state of the thread).
  Future<void> markSeen() async {
    final s = state.summary;
    final link = this.link;
    if (link == null || s == null || s.unread <= 0) return;
    final key = '${s.lastAt}:${s.unread}';
    if (key == _seenKey) return;
    _seenKey = key;
    try {
      await link.api.post('threads/seen', {'bot': botId, 'root': rootId});
      if (!ref.mounted) return;
      unawaited(reload());
      unawaited(ref.read(chatProvider(botId).notifier).reload());
    } on ApiException catch (e) {
      reportCallFailure(ref, link, e);
    }
  }
}

final threadProvider = NotifierProvider.autoDispose.family<ThreadNotifier, ThreadData, (String, String)>(ThreadNotifier.new);

class TicketData {
  const TicketData({this.view, this.failed = false, this.loaded = false});

  final TicketView? view;
  final bool failed;
  final bool loaded;
}

/// One task (`tickets/<id>`): read again when the state changes, and what the person can do to it.
class TicketNotifier extends Notifier<TicketData> with Reading<TicketData> {
  TicketNotifier(this.id);

  final String id;

  @override
  TicketData build() {
    startReading(ref.watch(currentLinkProvider));
    return const TicketData();
  }

  @override
  Duration get pollEvery => const Duration(seconds: 5);

  @override
  bool wants(BusEvent e) => e is StateEvent;

  @override
  Future<void> fetch(Link link) async {
    try {
      final v = TicketView.parse(await link.api.get('tickets/${Uri.encodeComponent(id)}'));
      if (!ref.mounted || !identical(link, this.link)) return;
      state = TicketData(view: v ?? state.view, failed: v == null, loaded: true);
    } on ApiException catch (e) {
      reportCallFailure(ref, link, e);
      if (ref.mounted) state = TicketData(view: state.view, failed: true, loaded: true);
    }
  }

  /// The person's message into the task's conversation. [answers]: the question it answers (its `at`); null only adds
  /// to the task, and what it asked goes on waiting. Bots before 0.43 takes any message as the answer.
  Future<String?> message(String text, {int? answers, List<ChatImage> images = const [], List<String> files = const []}) =>
      _post('message', {'text': text, 'answers': answers, if (images.isNotEmpty) 'images': [for (final i in images) i.id], if (files.isNotEmpty) 'files': files});

  Future<String?> _post(String action, Map<String, Object?> body) async {
    final link = this.link;
    if (link == null) return '';
    try {
      final r = await link.api.post('tickets/${Uri.encodeComponent(id)}/$action', body);
      if (!ref.mounted) return null;
      if (r['ok'] == false) return r['reason'] is String ? r['reason'] as String : '';
      final v = TicketView.parse(r);
      if (v != null) state = TicketData(view: v, loaded: true);
      unawaited(reload());
      unawaited(ref.read(botsProvider.notifier).refreshState());
      return null;
    } on ApiException catch (e) {
      reportCallFailure(ref, link, e);
      return '';
    }
  }
}

final ticketProvider = NotifierProvider.autoDispose.family<TicketNotifier, TicketData, String>(TicketNotifier.new);
