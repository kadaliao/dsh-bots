import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../core/chat_logic.dart';
import '../core/display.dart';
import '../core/models.dart';
import '../core/timeline.dart';
import '../l10n/app_localizations.dart';
import '../state/chat_state.dart';
import '../state/providers.dart';
import 'asks.dart';
import 'avatar.dart';
import 'chat_widgets.dart';
import 'composer.dart';
import 'connect_error.dart';
import 'profile_page.dart';
import 'seek_list.dart';
import 'thread_page.dart';

/// Opens a bot's chat, or with [at] the chat at that message (what a search found).
void openChat(BuildContext context, String botId, {String at = ''}) {
  unawaited(Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => ChatPage(botId: botId, at: at))));
}

/// Opens a thread of a bot's chat; [quote] is the message of it the next reply answers.
void openThread(BuildContext context, String botId, String rootId, {Message? quote}) {
  unawaited(Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => ThreadPage(botId: botId, rootId: rootId, quote: quote))));
}

/// A line over a page while the link is down: connecting again, or why it failed with a retry.
class LinkBanner extends ConsumerWidget {
  const LinkBanner({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l = AppLocalizations.of(context);
    final cs = Theme.of(context).colorScheme;
    final conn = ref.watch(connectionProvider);
    if (!conn.isLoading && !conn.hasError) return const SizedBox.shrink();
    final failed = conn.hasError && !conn.isLoading;
    return Material(
      color: failed ? cs.errorContainer : cs.surfaceContainerHighest,
      child: InkWell(
        onTap: failed ? () => unawaited(ref.read(connectionProvider.notifier).reconnect()) : null,
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 8),
          child: Row(children: [
            if (!failed) const SizedBox(width: 14, height: 14, child: CircularProgressIndicator(strokeWidth: 2)) else Icon(Icons.error_outline, size: 16, color: cs.onErrorContainer),
            const SizedBox(width: 10),
            Expanded(
              child: Text(
                failed ? connectErrorText(l, conn.error!) : l.connecting,
                maxLines: 2,
                overflow: TextOverflow.ellipsis,
                style: TextStyle(fontSize: 12.5, color: failed ? cs.onErrorContainer : cs.onSurfaceVariant),
              ),
            ),
            if (failed) Text(l.retry, style: TextStyle(fontSize: 12.5, fontWeight: FontWeight.w700, color: cs.onErrorContainer)),
          ]),
        ),
      ),
    );
  }
}

/// A chat with one bot: what was said, oldest at the top, with threads folded under their messages, what bots say to
/// each other at the team's level, the bot at work at the end, its questions, and the composer.
class ChatPage extends ConsumerStatefulWidget {
  const ChatPage({super.key, required this.botId, this.at = ''});

  final String botId;

  /// The message to open at.
  final String at;

  @override
  ConsumerState<ChatPage> createState() => _ChatPageState();
}

class _ChatPageState extends ConsumerState<ChatPage> {
  final _text = TextEditingController();
  bool _topicBusy = false;

  /// The message a search went to, until the person goes back to the latest or says something.
  late String _found = widget.at;
  final _foundKey = GlobalKey();

  /// The latest message is on screen (a chat opens there, unless a search went further back).
  late bool _atEnd = widget.at.isEmpty;

  Timer? _seenSoon;

  /// In front of the person for a moment, with its latest message on screen: its replies are read.
  void _markSeen() => _seenSoon ??= Timer(const Duration(milliseconds: 400), () {
        _seenSoon = null;
        if (!mounted || !_atEnd || !ref.read(foregroundProvider) || ModalRoute.of(context)?.isCurrent == false) return;
        unawaited(ref.read(chatProvider(botId).notifier).markSeen());
      });

  void _toLatest() {
    if (_found.isEmpty) return;
    _found = '';
    _atEnd = true;
  }

  bool _onScroll(ScrollMetrics m, int depth) {
    if (depth != 0 || m.axis != Axis.vertical) return false;
    // The list grows upward: what is before its view is newer.
    final atEnd = m.extentBefore < 60;
    if (atEnd != _atEnd) {
      _atEnd = atEnd;
      if (atEnd) _markSeen();
    }
    return false;
  }

  @override
  void initState() {
    super.initState();
    if (_found.isNotEmpty) ref.read(chatProvider(botId).notifier).reach(_found);
  }

  @override
  void dispose() {
    _seenSoon?.cancel();
    _text.dispose();
    super.dispose();
  }

  String get botId => widget.botId;

  void _say(String text, {bool error = false}) {
    final cs = Theme.of(context).colorScheme;
    ScaffoldMessenger.maybeOf(context)?.showSnackBar(SnackBar(content: Text(text), backgroundColor: error ? cs.error : null));
  }

  Future<void> _newTopic(Bot bot) async {
    final l = AppLocalizations.of(context);
    setState(() => _topicBusy = true);
    final reason = await ref.read(chatProvider(botId).notifier).newTopic();
    if (!mounted) return;
    setState(() => _topicBusy = false);
    if (reason == null) {
      _say(l.newTopicDone(bot.displayName));
    } else {
      _say(reason.isNotEmpty ? reason : l.actionFailed, error: true);
    }
  }

  Future<bool> _send(String text, List<ChatImage> images, List<String> files, {String replyTo = ''}) async {
    final l = AppLocalizations.of(context);
    setState(_toLatest);
    final r = await ref.read(chatProvider(botId).notifier).send(text, replyTo: replyTo, images: images, files: files);
    if (!r.ok && mounted) _say(r.reason.isNotEmpty ? r.reason : l.sendFailed, error: true);
    return r.ok;
  }

  Future<bool> _answer(Message m, String text) async {
    // A key asked for in the main chat is answered there, not in a thread of its own.
    if (m.askKey != null && m.ticket.isEmpty && threadOf(m).isEmpty) return _send(text, const [], const []);
    final r = await ref.read(chatProvider(botId).notifier).answer(m, text);
    if (mounted) sayAnswered(context, r, partyOf(AppLocalizations.of(context), ref.read(botsProvider).state, m.from).name);
    return r.ok;
  }

  /// Reply on a message: its thread opens, answering it (a message inside a thread: that thread, quoting it).
  void _reply(Message m) {
    final root = threadOf(m);
    openThread(context, botId, root.isNotEmpty ? root : m.id, quote: root.isNotEmpty && root != m.id ? m : null);
  }

  @override
  Widget build(BuildContext context) {
    final l = AppLocalizations.of(context);
    final cs = Theme.of(context).colorScheme;
    final view = ref.watch(botsProvider);
    final s = view.shown;
    final bot = s?.bot(botId);
    final chat = ref.watch(chatProvider(botId));
    final items = chat.items;
    // Built again when the app, or this page, comes back to the front.
    final front = ref.watch(foregroundProvider) && (ModalRoute.of(context)?.isCurrent ?? true);
    if (front && (chat.listed?.any((m) => m.unread) ?? false)) _markSeen();
    final index = threadIndex(items ?? const [], chat.threads);
    final rows = items == null ? const <ChatRow>[] : chatRows(items, fold: index, quoteOf: (m, prev) => chatQuote(m, prev, index));
    final running = bot?.running ?? false;
    final work = chatWork(index, botId, s?.taskLive.keys.toSet() ?? const {});
    final working = running || work.answering || work.ownTask.isNotEmpty;
    final actions = RowActions(
      onReply: _reply,
      onQuoteTap: (m) => openThread(context, botId, threadOf(m).isNotEmpty ? threadOf(m) : m.id),
      onRetry: (m) => unawaited(ref.read(chatProvider(botId).notifier).retry(m)),
      onAnswer: _answer,
    );
    final api = ref.watch(currentLinkProvider)?.api;
    Widget body;
    if (items == null) {
      body = chat.failed
          ? Center(
              child: Column(mainAxisSize: MainAxisSize.min, children: [
                Text(l.chatFailed),
                const SizedBox(height: 8),
                TextButton(onPressed: () => unawaited(ref.read(chatProvider(botId).notifier).reload()), child: Text(l.retry)),
              ]),
            )
          : const Center(child: CircularProgressIndicator());
    } else if (rows.isEmpty && !working) {
      body = bot == null ? const SizedBox.shrink() : _ChatEmpty(bot: bot, primary: bot.isDispatcher || bot.id == s?.primaryId, onPick: (t) => _text.text = t);
    } else {
      final extra = working ? 1 : 0;
      final at = _found.isEmpty ? -1 : rows.indexWhere((r) => r is MessageRow && r.m.id == _found);
      final list = SeekList(
        count: rows.length + extra,
        target: at < 0 ? null : rows.length - 1 - at + extra,
        targetKey: _foundKey,
        onLatest: () => setState(_toLatest),
        indexOf: (key) {
          final i = rows.indexWhere((r) => chatRowKey(r) == key);
          return i < 0 ? null : rows.length - 1 - i + extra;
        },
        builder: (context, i) {
          if (working && i == 0) {
            return WorkingRow(
              key: const ValueKey('working'),
              bot: bot,
              activity: running ? bot?.activity : s?.taskLive[work.ownTask]?.activity,
              stop: running
                  ? (bot: botId, topic: '')
                  : work.ownTask.isEmpty
                      ? (bot: botId, topic: work.answeringRoot)
                      : null,
            );
          }
          final r = rows[rows.length - 1 - (i - extra)];
          final found = r is MessageRow && r.m.id == _found;
          return ChatRowView(
            key: found ? _foundKey : chatRowKey(r),
            row: r,
            botId: botId,
            actions: actions,
            found: found,
            onOpenThread: (root) => openThread(context, botId, root),
          );
        },
      );
      body = NotificationListener<ScrollMetricsNotification>(
        onNotification: (n) => _onScroll(n.metrics, n.depth),
        child: NotificationListener<ScrollNotification>(onNotification: (n) => _onScroll(n.metrics, n.depth), child: list),
      );
    }
    // What the header says it does: working on a task or in a thread counts, as in the list.
    final botWork = bot == null ? const BotWork() : view.workOf(bot);
    // A chat reads on white, as messages do.
    final paper = Theme.of(context).colorScheme.surfaceContainerLowest;
    return Scaffold(
      backgroundColor: paper,
      appBar: AppBar(
        backgroundColor: paper,
        shape: Border(bottom: BorderSide(color: Theme.of(context).colorScheme.outlineVariant, width: 0.5)),
        titleSpacing: 0,
        title: bot == null
            ? null
            // Tapping who it is opens the bot's profile, as a chat app's header does.
            : InkWell(
                key: const ValueKey('chat-header'),
                borderRadius: BorderRadius.circular(10),
                onTap: () => openProfile(context, bot.id),
                child: Padding(
                  padding: const EdgeInsets.symmetric(vertical: 4),
                  child: Row(children: [
                    BotAvatarView(bot: bot, api: api, size: 34),
                    const SizedBox(width: 10),
                    Expanded(
                      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                        Text(bot.displayName, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w600)),
                        Text(
                          switch (botWork) {
                            BotWork(:final activity?) => activityLine(l, activity),
                            BotWork(thread: true) => l.threadRunning,
                            BotWork(running: true) => l.statusRunning,
                            _ => '@${bot.handle}',
                          },
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: TextStyle(fontSize: 12, color: botWork.running ? cs.primary : cs.outline),
                        ),
                      ]),
                    ),
                  ]),
                ),
              ),
        actions: [
          IconButton(
            tooltip: l.newTopic,
            icon: _topicBusy ? const SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2)) : const Icon(Icons.add_comment_outlined),
            onPressed: bot == null || running || _topicBusy || bot.sessionId.isEmpty ? null : () => unawaited(_newTopic(bot)),
          ),
        ],
      ),
      body: Column(children: [
        const LinkBanner(),
        Expanded(child: body),
        if (bot != null) AskCards(sessionId: bot.sessionId),
        Composer(
          controller: _text,
          placeholder: l.composer(bot?.handle ?? ''),
          filesScope: 'bot=${Uri.encodeQueryComponent(botId)}',
          onSend: _send,
        ),
      ]),
    );
  }
}

/// A first chat: the bot's bio and three opening messages to start from.
class _ChatEmpty extends ConsumerWidget {
  const _ChatEmpty({required this.bot, required this.primary, required this.onPick});

  final Bot bot;
  final bool primary;
  final void Function(String text) onPick;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l = AppLocalizations.of(context);
    final cs = Theme.of(context).colorScheme;
    final picks = primary ? [l.suggestP1, l.suggestP2, l.suggestP3] : [l.suggestB1, l.suggestB2, l.suggestB3];
    return ListView(
      padding: const EdgeInsets.fromLTRB(20, 40, 20, 20),
      children: [
        Center(child: BotAvatarView(bot: bot, api: ref.watch(currentLinkProvider)?.api, size: 56)),
        const SizedBox(height: 12),
        Text(l.chatEmptyTitle(bot.displayName), textAlign: TextAlign.center, style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 16)),
        const SizedBox(height: 6),
        Text(bot.bio.isNotEmpty ? bot.bio : l.chatEmptyBody, textAlign: TextAlign.center, style: TextStyle(fontSize: 13.5, color: cs.onSurfaceVariant, height: 1.5)),
        const SizedBox(height: 16),
        for (final p in picks)
          Padding(
            padding: const EdgeInsets.only(bottom: 8),
            child: OutlinedButton(
              style: OutlinedButton.styleFrom(alignment: Alignment.centerLeft, padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12)),
              onPressed: () => onPick(p),
              child: Text(p, style: const TextStyle(fontSize: 13.5)),
            ),
          ),
      ],
    );
  }
}
