import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';
import 'package:material_ui/material_ui.dart';

import '../core/tasks.dart';
import '../core/timeline.dart';
import '../l10n/app_localizations.dart';
import '../state/chat_state.dart';
import '../state/providers.dart';
import 'asks.dart';
import 'avatar.dart';
import 'board_widgets.dart';
import 'chat_page.dart';
import 'chat_widgets.dart';
import 'composer.dart';
import 'questions.dart';
import 'waiting_tab.dart';

/// One task: its title and stage, its bot and who asked, the model it runs on, what it does now, the questions it waits
/// on, what was asked, the SOP it goes by, its reports with the files handed over, what can be done to it, and a box to
/// answer a question or add to it.
class TaskPage extends ConsumerStatefulWidget {
  const TaskPage({super.key, required this.ticketId});

  final String ticketId;

  @override
  ConsumerState<TaskPage> createState() => _TaskPageState();
}

class _TaskPageState extends ConsumerState<TaskPage> {
  static const _unsettled = -1;

  final _text = TextEditingController();
  final _box = FocusNode();

  /// The question the message box answers (its `at`); null: what is sent only adds to the task.
  int? _answering = _unsettled;
  bool _sending = false;

  /// The model picked for a retry (`''`: the bot's own); null: the one the task has.
  String? _retryOn;

  @override
  void dispose() {
    _text.dispose();
    _box.dispose();
    super.dispose();
  }

  /// As in the panel: the only question is taken by itself, of several the person picks. Once taken it stays while they
  /// write, whatever is reported meanwhile; one answered elsewhere leaves the box to the task, not to the next question.
  void _settle(List<TaskReport> waiting) {
    if (_sending) return;
    final only = waiting.length == 1 ? waiting.first.at : _unsettled;
    if (_answering == _unsettled) {
      _answering = only;
      return;
    }
    final over = _answering == null ? waiting.isEmpty : !waiting.any((r) => r.at == _answering);
    if (over && _text.text.trim().isEmpty) _answering = only;
  }

  Future<bool> _send(String text, List<ChatImage> images, List<String> files, String botName, {required int? answers}) async {
    final l = AppLocalizations.of(context);
    _sending = true;
    final reason = await ref.read(ticketProvider(widget.ticketId).notifier).message(text, answers: answers, images: images, files: files);
    _sending = false;
    if (!mounted) return reason == null;
    if (reason == null && answers != null && _answering == answers) {
      // Words still in the box were for this one: they do not become the answer to the next.
      setState(() => _answering = _text.text.trim().isEmpty ? _unsettled : null);
    }
    ScaffoldMessenger.maybeOf(context)?.showSnackBar(SnackBar(
      content: Text(reason == null ? l.taskMessageSent(botName) : (reason.isNotEmpty ? reason : l.sendFailed)),
      backgroundColor: reason == null ? null : Theme.of(context).colorScheme.error,
    ));
    return reason == null;
  }

  @override
  Widget build(BuildContext context) {
    final l = AppLocalizations.of(context);
    final cs = Theme.of(context).colorScheme;
    final data = ref.watch(ticketProvider(widget.ticketId));
    final s = ref.watch(botsProvider.select((v) => v.shown));
    final api = ref.watch(currentLinkProvider)?.api;
    final v = data.view;
    if (v == null) {
      return Scaffold(
        appBar: AppBar(title: Text(l.taskTitle)),
        body: Column(children: [
          const LinkBanner(),
          Expanded(child: Center(child: data.loaded && data.failed ? Padding(padding: const EdgeInsets.all(24), child: Text(l.taskMissing, textAlign: TextAlign.center)) : const CircularProgressIndicator())),
        ]),
      );
    }
    final row = v.row;
    final bot = s?.bot(row.botId);
    final name = bot?.displayName ?? row.botId;
    final live = v.open ? (s?.taskLive[row.id]?.activity ?? row.activity) : null;
    final requester = row.requesterBot.isEmpty ? (row.via == 'hook' ? l.askedBy(channelName(l, row.via)) : l.askedByYou) : l.askedBy(s?.bot(row.requesterBot)?.displayName ?? row.requesterBot);
    final faint = TextStyle(fontSize: 12.5, color: cs.outline);
    final waiting = v.archived ? const <TaskReport>[] : v.waiting;
    _settle(waiting);
    final target = waiting.where((r) => r.at == _answering).firstOrNull;
    final fallback = v.fallback;
    final retryModels = row.canRetry ? v.retryModels : const <TaskModel>[];
    Widget section(String title) => Padding(
          padding: const EdgeInsets.only(top: 20, bottom: 8),
          child: Text(title, style: Theme.of(context).textTheme.titleSmall?.copyWith(color: cs.onSurfaceVariant)),
        );
    return Scaffold(
      appBar: AppBar(title: Text(l.taskTitle)),
      body: Column(children: [
        const LinkBanner(),
        Expanded(
          child: RefreshIndicator(
            onRefresh: () => ref.read(ticketProvider(widget.ticketId).notifier).reload(),
            child: ListView(
              padding: const EdgeInsets.fromLTRB(16, 8, 16, 24),
              children: [
                Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Expanded(child: Text(taskTitle(l, row.title), style: const TextStyle(fontSize: 19, fontWeight: FontWeight.w700))),
                  const SizedBox(width: 8),
                  Padding(padding: const EdgeInsets.only(top: 4), child: TaskChip(row)),
                ]),
                const SizedBox(height: 6),
                Wrap(crossAxisAlignment: WrapCrossAlignment.center, spacing: 6, runSpacing: 4, children: [
                  if (bot != null) BotAvatarView(bot: bot, api: api, size: 18),
                  GestureDetector(
                    onTap: bot == null ? null : () => openChat(context, bot.id),
                    child: Text(name, style: TextStyle(fontSize: 13, fontWeight: FontWeight.w600, color: cs.onSurface)),
                  ),
                  Text('·', style: faint),
                  Text(requester, style: faint),
                  Text('·', style: faint),
                  Text(l.taskStarted(fmtAgo(context, row.createdAt)), style: faint),
                  if (v.via.isNotEmpty) ...[Text('·', style: faint), Text(channelName(l, v.via), style: faint)],
                ]),
                if (fallback != null)
                  Padding(
                    padding: const EdgeInsets.only(top: 6),
                    child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      Text('${l.taskModel} · ${l.taskFallback(fallback.to, fallback.from.isEmpty ? l.fallbackOwn : fallback.from)}', style: faint.copyWith(color: warnColor(context))),
                      if (fallback.error.isNotEmpty) Text(fallback.error, maxLines: 3, overflow: TextOverflow.ellipsis, style: faint),
                    ]),
                  )
                else if (v.runsOn != null)
                  Padding(
                    padding: const EdgeInsets.only(top: 6),
                    child: Text('${l.taskModel} · ${v.model?.key == v.runsOn!.key ? l.taskModelChosen(v.runsOn!.model) : v.runsOn!.model}', style: faint),
                  ),
                if (v.toolsAllowed)
                  Wrap(crossAxisAlignment: WrapCrossAlignment.center, spacing: 4, children: [
                    Text(l.taskToolsAllowed, style: faint),
                    TextButton(onPressed: () => runTaskAction(context, ref, row, 'ask-again'), child: Text(l.approvalAskAgain)),
                  ]),
                // The card it counts toward.
                if (v.need != null)
                  Padding(
                    padding: const EdgeInsets.only(top: 8),
                    child: ActionChip(
                      avatar: const Icon(Icons.track_changes, size: 16),
                      label: Text('${l.taskOfCard} · ${v.need!.ref.isNotEmpty ? '${v.need!.ref} ' : ''}${v.need!.title}', overflow: TextOverflow.ellipsis),
                      onPressed: () => openCard(context, v.need!.id),
                    ),
                  ),
                const SizedBox(height: 10),
                if (retryModels.isNotEmpty)
                  Padding(
                    padding: const EdgeInsets.only(top: 6, bottom: 10),
                    child: InputDecorator(
                      decoration: InputDecoration(labelText: l.taskModelRetry, border: const OutlineInputBorder(), isDense: true, contentPadding: const EdgeInsets.fromLTRB(12, 4, 8, 4)),
                      child: DropdownButtonHideUnderline(
                        child: DropdownButton<String>(
                          key: const ValueKey('retry-model'),
                          isExpanded: true,
                          value: [for (final m in retryModels) m.key].contains(_retryOn ?? v.model?.key) ? _retryOn ?? v.model?.key : '',
                          items: [
                            DropdownMenuItem(value: '', child: Text(l.taskModelOwn)),
                            for (final m in retryModels) DropdownMenuItem(value: m.key, child: Text(m.when.isEmpty ? m.model : '${m.model} · ${m.when}', overflow: TextOverflow.ellipsis)),
                          ],
                          onChanged: (x) => setState(() => _retryOn = x == (v.model?.key ?? '') ? null : x),
                        ),
                      ),
                    ),
                  ),
                Wrap(spacing: 8, runSpacing: 6, children: [
                  if (row.canRetry) FilledButton.tonalIcon(onPressed: () => unawaited(runTaskAction(context, ref, row, 'retry', body: {'model': ?_retryOn}).then((_) {
                        if (mounted) setState(() => _retryOn = null);
                      })), icon: const Icon(Icons.refresh, size: 18), label: Text(l.taskRetry)),
                  if (v.open) OutlinedButton.icon(onPressed: () => unawaited(runTaskAction(context, ref, row, 'close')), icon: const Icon(Icons.check, size: 18), label: Text(l.taskClose)),
                  if (v.open)
                    OutlinedButton.icon(
                      style: OutlinedButton.styleFrom(foregroundColor: cs.error),
                      onPressed: () => unawaited(runTaskAction(context, ref, row, 'stop')),
                      icon: const Icon(Icons.stop_circle_outlined, size: 18),
                      label: Text(l.taskStop),
                    ),
                  // Its conversation is Harness's, on the computer: say so.
                  TextButton.icon(
                    onPressed: () => ScaffoldMessenger.maybeOf(context)?.showSnackBar(SnackBar(content: Text(v.sessionId.isEmpty ? l.taskNoConversation : l.openConversationPhone))),
                    icon: const Icon(Icons.forum_outlined, size: 18),
                    label: Text(l.openConversation),
                  ),
                ]),
                if (live != null) WorkingRow(bot: bot, activity: live),
                if (row.stage == 'failed' && v.error.isNotEmpty)
                  Container(
                    margin: const EdgeInsets.only(top: 12),
                    padding: const EdgeInsets.all(10),
                    decoration: BoxDecoration(color: cs.errorContainer.withValues(alpha: 0.5), borderRadius: BorderRadius.circular(10), border: Border.all(color: cs.error.withValues(alpha: 0.4))),
                    child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      Icon(Icons.error_outline, size: 16, color: cs.error),
                      const SizedBox(width: 8),
                      Expanded(child: Text(v.error, style: const TextStyle(fontSize: 13))),
                    ]),
                  ),
                if (waiting.isNotEmpty) ...[
                  section(l.taskWaiting),
                  for (final r in waiting)
                    WaitingQuestion(
                      key: ValueKey('question-${r.at}'),
                      report: r,
                      botId: row.botId,
                      on: identical(r, target),
                      onPick: () {
                        // What the last one said would cover the box for a while yet.
                        ScaffoldMessenger.maybeOf(context)?.hideCurrentSnackBar();
                        setState(() => _answering = r.at);
                        _box.requestFocus();
                      },
                      onAnswer: (text) => _send(text, const [], const [], name, answers: r.at),
                    ),
                ],
                if (v.text.trim().isNotEmpty) ...[
                  section(l.taskAsked),
                  Folded(text: v.text, lines: 8, child: MarkdownText(v.text, style: const TextStyle(fontSize: 14))),
                  if (v.images.isNotEmpty) Padding(padding: const EdgeInsets.only(top: 6), child: ChatImages(images: v.images, max: 120)),
                  if (v.files.isNotEmpty) Padding(padding: const EdgeInsets.only(top: 6), child: FileChips(files: v.files)),
                ],
                if (v.sop != null) ...[
                  section(l.needSop(v.sop!.name)),
                  Text(l.taskSopHint, style: faint),
                  const SizedBox(height: 4),
                  Folded(text: v.sop!.steps, lines: 6, child: MarkdownText(v.sop!.steps, style: const TextStyle(fontSize: 14))),
                ],
                section(l.taskReports),
                if (v.reports.isEmpty) Text(l.taskNoReports(name), style: faint),
                for (final (i, (:n, item: r)) in newestFirst(v.reports, (r) => r.at).indexed)
                  Padding(
                    key: ValueKey('report-${r.at}-$n'),
                    padding: const EdgeInsets.only(bottom: 14),
                    child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      Wrap(spacing: 6, runSpacing: 4, crossAxisAlignment: WrapCrossAlignment.center, children: [
                        ReportChip(r.status),
                        // A question left without an answer when the task ended has neither.
                        if (r.waiting) Tag(l.stageQuestion, color: warnColor(context)) else if (r.answered && r.status == 'question') Tag(l.questionAnswered, color: okColor(context)),
                        Text(fmtClock(context, r.at), style: faint),
                        Text(fmtAgo(context, r.at), style: faint),
                      ]),
                      const SizedBox(height: 4),
                      Container(
                        width: double.infinity,
                        padding: const EdgeInsets.fromLTRB(12, 8, 12, 8),
                        decoration: BoxDecoration(color: cs.surfaceContainerLow, borderRadius: BorderRadius.circular(12), border: Border.all(color: r.waiting ? warnColor(context).withValues(alpha: 0.45) : cs.outlineVariant.withValues(alpha: 0.6))),
                        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                          if (r.question.isNotEmpty) Text(r.question, style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w600, height: 1.45)),
                          if (r.background.isNotEmpty || r.question.isEmpty) Folded(text: r.background, lines: 14, open: i == 0, child: MarkdownText(r.background, style: const TextStyle(fontSize: 14))),
                        ]),
                      ),
                      DeliveredCards(files: r.files),
                      QuestionAnswer(report: r),
                    ]),
                  ),
                if (v.parentId.isNotEmpty || v.children.isNotEmpty) ...[
                  section(l.taskRelated),
                  if (v.parentId.isNotEmpty) ...[Text(l.taskParent, style: faint), const SizedBox(height: 4), TaskCard(id: v.parentId), const SizedBox(height: 10)],
                  if (v.children.isNotEmpty) ...[
                    Text(l.taskChildren(v.children.length), style: faint),
                    const SizedBox(height: 4),
                    for (final c in v.children) Padding(padding: const EdgeInsets.only(bottom: 6), child: TaskCard(id: c)),
                  ],
                ],
                section(l.taskUsage),
                if (v.usage.none && v.runs.isEmpty)
                  Text(l.taskNoUsage, style: faint)
                else
                  Wrap(spacing: 10, runSpacing: 10, children: [
                    _Tile(label: l.tileRuns, value: '${v.runs.length}'),
                    _Tile(label: l.tileTokens, value: NumberFormat.compact(locale: langOf(context)).format(v.usage.tokens)),
                    _Tile(label: l.tileCalls, value: '${v.usage.calls}'),
                    if (v.usage.cost.isNotEmpty) _Tile(label: l.tileCost, value: fmtCost(v.usage.cost)),
                  ]),
              ],
            ),
          ),
        ),
        if (v.sessionId.isNotEmpty) AskCards(sessionId: v.sessionId),
        if (v.archived)
          SafeArea(top: false, child: Padding(padding: const EdgeInsets.all(14), child: Text(l.taskArchived, style: faint)))
        else
          Composer(
            controller: _text,
            focusNode: _box,
            placeholder: target != null ? l.taskAnswerPlaceholder(name) : l.taskMessagePlaceholder,
            filesScope: 'ticket=${Uri.encodeQueryComponent(widget.ticketId)}',
            hint: waiting.length > 1 && target == null ? l.taskAnswerChoose(waiting.length) : '',
            quote: target == null
                ? null
                : Message(id: 'question-${target.at}', from: row.botId, to: 'user', kind: 'report', at: target.at, text: target.question.isNotEmpty ? target.question : target.text),
            quoteLabel: l.taskAnswering,
            cancelLabel: l.taskAnswerCancel,
            // An earlier Bots would take it as the answer all the same.
            onCancelQuote: ref.watch(answersApartProvider) ? () => setState(() => _answering = null) : null,
            keepRefused: true,
            onSend: (text, images, files) => _send(text, images, files, name, answers: target?.at),
          ),
      ]),
    );
  }
}

/// Costs by currency, as `$0.12 + ¥0.85`.
String fmtCost(Map<String, double> cost) => cost.entries.map((e) {
      final sign = switch (e.key) {
        'USD' => r'$',
        'CNY' => '¥',
        _ => '${e.key} ',
      };
      final digits = e.value >= 1 ? 2 : (e.value >= 0.01 ? 3 : 4);
      return '$sign${e.value.toStringAsFixed(digits)}';
    }).join(' + ');

class _Tile extends StatelessWidget {
  const _Tile({required this.label, required this.value});

  final String label;
  final String value;

  @override
  Widget build(BuildContext context) {
    final cs = Theme.of(context).colorScheme;
    return Container(
      constraints: const BoxConstraints(minWidth: 96),
      padding: const EdgeInsets.fromLTRB(12, 8, 12, 8),
      decoration: BoxDecoration(color: cs.surfaceContainerLow, borderRadius: BorderRadius.circular(10), border: Border.all(color: cs.outlineVariant.withValues(alpha: 0.6))),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text(label, style: TextStyle(fontSize: 11.5, color: cs.outline)),
        const SizedBox(height: 2),
        Text(value, style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w700)),
      ]),
    );
  }
}
