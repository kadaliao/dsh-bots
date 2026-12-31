import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../core/tasks.dart';
import '../l10n/app_localizations.dart';
import '../state/providers.dart';
import 'chat_widgets.dart';

/// A bot's question or approval, answered here (the panel's `AskCard`). One single-choice question is answered by a
/// tap on an option; several questions, or a multiple choice, are ticked and submitted; "own answer" takes words.
/// An approval is allowed once or rejected; a question the conversation alone can answer says so.
class AskCard extends ConsumerStatefulWidget {
  const AskCard({super.key, required this.ask, this.showTask = false});

  final Ask ask;

  /// Name the task it comes from, with a way to open it (the 待处理 tab).
  final bool showTask;

  @override
  ConsumerState<AskCard> createState() => _AskCardState();
}

class _AskCardState extends ConsumerState<AskCard> {
  final Map<String, AskPick> _picks = {};
  final Map<String, TextEditingController> _own = {};
  bool _busy = false;
  String _error = '';

  @override
  void dispose() {
    for (final c in _own.values) {
      c.dispose();
    }
    super.dispose();
  }

  Ask get ask => widget.ask;

  AskPick _pickOf(AskQuestion q) => _picks[q.id] ?? const AskPick();

  TextEditingController _ownOf(AskQuestion q) => _own.putIfAbsent(q.id, TextEditingController.new);

  Future<void> _post(Map<String, Object?> body) async {
    if (_busy) return;
    final l = AppLocalizations.of(context);
    setState(() {
      _busy = true;
      _error = '';
    });
    final reason = await ref.read(botsProvider.notifier).act('asks/${Uri.encodeComponent(ask.id)}/answer', body);
    if (!mounted) return;
    setState(() {
      _busy = false;
      if (reason != null) _error = reason.isNotEmpty ? reason : l.askFailed;
    });
  }

  void _choose(AskQuestion q, String label) {
    if (ask.quick) {
      _post({
        'answers': [
          {'id': q.id, 'selected': [label]},
        ],
      });
      return;
    }
    setState(() {
      _picks[q.id] = _pickOf(q).choose(q, label);
      if (!q.multiSelect) _ownOf(q).clear();
    });
  }

  void _submit() {
    final body = askAnswerBody(ask, _picks);
    if (body != null) _post(body);
  }

  void _sendOwn(AskQuestion q) {
    final text = _ownOf(q).text.trim();
    if (text.isEmpty) return;
    _post({
      'answers': [
        {'id': q.id, 'selected': const <String>[], 'custom': text},
      ],
    });
  }

  @override
  Widget build(BuildContext context) {
    final l = AppLocalizations.of(context);
    final cs = Theme.of(context).colorScheme;
    final warn = warnColor(context);
    final s = ref.watch(botsProvider.select((v) => v.state));
    final name = partyOf(l, s, ask.botId).name;
    final approval = ask.isApproval;
    final title = approval ? l.askApprovalTitle(name) : (ask.native ? l.askNativeTitle(name) : l.askTitle(name));
    final complete = ask.questions.every((q) => _pickOf(q).filled);
    final lang = langOf(context);
    final task = widget.showTask && ask.ticketId.isNotEmpty ? s?.attentionRows.where((r) => r.id == ask.ticketId).firstOrNull : null;
    return Card(
      margin: const EdgeInsets.symmetric(vertical: 5),
      elevation: 0,
      shape: RoundedRectangleBorder(side: BorderSide(color: warn.withValues(alpha: 0.55)), borderRadius: BorderRadius.circular(12)),
      child: Padding(
        padding: const EdgeInsets.fromLTRB(12, 10, 12, 12),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Row(children: [
              Icon(approval ? Icons.verified_user_outlined : Icons.help_outline, size: 16, color: warn),
              const SizedBox(width: 6),
              Expanded(child: Text(title, style: TextStyle(fontSize: 12.5, fontWeight: FontWeight.w600, color: warn))),
            ]),
            if (widget.showTask && ask.ticketId.isNotEmpty)
              Padding(
                padding: const EdgeInsets.only(top: 4),
                child: GestureDetector(
                  onTap: () => openTask(context, ask.ticketId),
                  child: Text(
                    l.askForTask(taskTitle(l, task?.title ?? '')),
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: TextStyle(fontSize: 12.5, color: cs.primary, fontWeight: FontWeight.w600),
                  ),
                ),
              ),
            for (final q in ask.questions) ...[
              const SizedBox(height: 8),
              if (q.header.isNotEmpty) Align(alignment: Alignment.centerLeft, child: Tag(q.header, color: cs.primary)),
              if (q.header.isNotEmpty) const SizedBox(height: 4),
              Text(approval ? ask.approvalText(lang, q) : q.question, style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 15)),
              if (approval && (ask.approvalTool ?? '').isNotEmpty)
                Padding(padding: const EdgeInsets.only(top: 2), child: Text(l.askApprovalTool(ask.approvalTool!), style: TextStyle(fontSize: 12, color: cs.onSurfaceVariant))),
              // What is about to run, and where: its words above may leave that out.
              if (approval && ask.approvalCall.isNotEmpty) _CallText(text: ask.approvalCall, folder: ask.approvalFolder),
              if (q.detail.isNotEmpty)
                Padding(
                  padding: const EdgeInsets.only(top: 4),
                  child: Folded(text: q.detail, lines: 6, child: MarkdownText(q.detail, style: TextStyle(fontSize: 13, color: cs.onSurfaceVariant))),
                ),
              if (!ask.native && q.multiSelect) Padding(padding: const EdgeInsets.only(top: 2), child: Text(l.askMulti, style: TextStyle(fontSize: 12, color: cs.outline))),
              if (!ask.native)
                for (final o in q.options) _option(context, q, o),
              if (!ask.native) _ownAnswer(context, q),
            ],
            if (ask.continued) Padding(padding: const EdgeInsets.only(top: 8), child: Text(l.askContinued(name), style: TextStyle(fontSize: 12, color: cs.onSurfaceVariant))),
            if (ask.native) ...[
              const SizedBox(height: 8),
              Text(!approval ? l.askNativeHint : ask.canAllowTask ? l.askApprovalTaskHint : l.askApprovalHint, style: TextStyle(fontSize: 12.5, color: cs.onSurfaceVariant)),
              if (approval)
                Padding(
                  padding: const EdgeInsets.only(top: 8),
                  child: Wrap(alignment: WrapAlignment.end, spacing: 8, runSpacing: 4, children: [
                    OutlinedButton(onPressed: _busy ? null : () => _post(approvalBody(allow: false)), child: Text(l.approvalReject)),
                    if (ask.canAllowTask) OutlinedButton(onPressed: _busy ? null : () => _post(approvalBody(allow: true, task: true)), child: Text(l.approvalAllowTask)),
                    FilledButton(onPressed: _busy ? null : () => _post(approvalBody(allow: true)), child: Text(l.approvalAllowOnce)),
                  ]),
                ),
            ],
            if (!ask.quick && !ask.native)
              Padding(
                padding: const EdgeInsets.only(top: 8),
                child: Align(alignment: Alignment.centerRight, child: FilledButton(onPressed: _busy || !complete ? null : _submit, child: Text(l.askSubmit))),
              ),
            if (_busy) const Padding(padding: EdgeInsets.only(top: 8), child: LinearProgressIndicator(minHeight: 2)),
            if (_error.isNotEmpty) Padding(padding: const EdgeInsets.only(top: 6), child: Text(_error, style: TextStyle(fontSize: 12.5, color: cs.error))),
          ],
        ),
      ),
    );
  }

  Widget _option(BuildContext context, AskQuestion q, AskOption o) => ChoiceTile(
        option: o,
        quick: ask.quick,
        multiSelect: q.multiSelect,
        on: !ask.quick && _pickOf(q).selected.contains(o.label),
        onTap: _busy ? null : () => _choose(q, o.label),
      );

  Widget _ownAnswer(BuildContext context, AskQuestion q) {
    final l = AppLocalizations.of(context);
    final hasOptions = q.options.isNotEmpty;
    final c = _ownOf(q);
    return Padding(
      padding: const EdgeInsets.only(top: 8),
      child: Row(children: [
        Expanded(
          child: TextField(
            controller: c,
            enabled: !_busy,
            minLines: 1,
            maxLines: 4,
            onChanged: (v) => setState(() => _picks[q.id] = _pickOf(q).typed(q, v)),
            onSubmitted: (_) => ask.quick ? _sendOwn(q) : _submit(),
            decoration: InputDecoration(hintText: hasOptions ? l.askOtherPlaceholder : l.askFreePlaceholder, isDense: true, border: const OutlineInputBorder()),
          ),
        ),
        if (ask.quick) ...[
          const SizedBox(width: 6),
          IconButton.filled(tooltip: l.send, onPressed: _busy || c.text.trim().isEmpty ? null : () => _sendOwn(q), icon: const Icon(Icons.arrow_upward)),
        ],
      ]),
    );
  }
}

/// One answer a question offers: tapped to answer at once ([quick]), or ticked.
class ChoiceTile extends StatelessWidget {
  const ChoiceTile({super.key, required this.option, required this.quick, required this.multiSelect, required this.on, required this.onTap});

  final AskOption option;
  final bool quick;
  final bool multiSelect;
  final bool on;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final cs = Theme.of(context).colorScheme;
    return Padding(
      padding: const EdgeInsets.only(top: 6),
      child: Material(
        color: on ? cs.primary.withValues(alpha: 0.08) : cs.surfaceContainerLow,
        shape: RoundedRectangleBorder(side: BorderSide(color: on ? cs.primary : cs.outlineVariant), borderRadius: BorderRadius.circular(10)),
        clipBehavior: Clip.antiAlias,
        child: InkWell(
          onTap: onTap,
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 9),
            child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
              if (!quick) ...[
                Icon(
                  multiSelect ? (on ? Icons.check_box : Icons.check_box_outline_blank) : (on ? Icons.radio_button_checked : Icons.radio_button_unchecked),
                  size: 18,
                  color: on ? cs.primary : cs.outline,
                ),
                const SizedBox(width: 8),
              ],
              Expanded(
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text(option.label, style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 14)),
                  if (option.description.isNotEmpty) Text(option.description, style: TextStyle(fontSize: 12.5, color: cs.onSurfaceVariant)),
                ]),
              ),
            ]),
          ),
        ),
      ),
    );
  }
}

/// The command an approval is about, as it would run: read whole (it scrolls when long), with its folder under it.
class _CallText extends StatefulWidget {
  const _CallText({required this.text, required this.folder});

  final String text;
  final String folder;

  @override
  State<_CallText> createState() => _CallTextState();
}

class _CallTextState extends State<_CallText> {
  final _scroll = ScrollController();

  @override
  void dispose() {
    _scroll.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final cs = theme.colorScheme;
    return Padding(
      padding: const EdgeInsets.only(top: 6),
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Container(
          constraints: const BoxConstraints(maxHeight: 160),
          decoration: BoxDecoration(color: cs.surfaceContainerHighest, borderRadius: BorderRadius.circular(8)),
          // The bar shows that a long one goes on.
          child: Scrollbar(
            controller: _scroll,
            thumbVisibility: true,
            child: SingleChildScrollView(
              controller: _scroll,
              padding: const EdgeInsets.fromLTRB(10, 7, 10, 7),
              child: Text(widget.text, style: TextStyle(fontFamily: theme.platform == TargetPlatform.iOS ? 'Menlo' : 'monospace', fontSize: 12.5, height: 1.5, color: cs.onSurface)),
            ),
          ),
        ),
        if (widget.folder.isNotEmpty)
          Padding(padding: const EdgeInsets.only(top: 3), child: Text(AppLocalizations.of(context).approvalFolder(widget.folder), style: TextStyle(fontSize: 12, color: cs.outline))),
      ]),
    );
  }
}

/// The questions waiting in one conversation, above its composer.
class AskCards extends ConsumerWidget {
  const AskCards({super.key, required this.sessionId});

  final String sessionId;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final asks = ref.watch(botsProvider.select((v) => v.state?.asksIn(sessionId) ?? const <Ask>[]));
    if (asks.isEmpty) return const SizedBox.shrink();
    return ConstrainedBox(
      constraints: BoxConstraints(maxHeight: MediaQuery.sizeOf(context).height * 0.45),
      child: SingleChildScrollView(
        padding: const EdgeInsets.symmetric(horizontal: 10),
        child: Column(children: [for (final a in asks) AskCard(key: ValueKey(a.id), ask: a)]),
      ),
    );
  }
}
