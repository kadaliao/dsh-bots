import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../core/tasks.dart';
import '../core/timeline.dart';
import '../l10n/app_localizations.dart';
import '../state/providers.dart';
import 'asks.dart';
import 'chat_widgets.dart';
import 'key_card.dart';

/// A question of a task that waits for the person (the panel's `WaitingQuestion`): what is asked, the background after
/// it, and the ways to answer. A single choice answers at a tap; several are ticked and submitted; Answer has the
/// message box answer this one ([on]).
class WaitingQuestion extends StatefulWidget {
  const WaitingQuestion({super.key, required this.report, required this.botId, required this.on, required this.onPick, required this.onAnswer});

  final TaskReport report;
  final String botId;

  /// The message box answers this one.
  final bool on;
  final VoidCallback onPick;

  /// Sends an answer at once; true when it went.
  final Future<bool> Function(String text) onAnswer;

  @override
  State<WaitingQuestion> createState() => _WaitingQuestionState();
}

class _WaitingQuestionState extends State<WaitingQuestion> {
  final Set<String> _picked = {};
  bool _busy = false;

  Future<void> _send(String text) async {
    if (_busy) return;
    setState(() => _busy = true);
    await widget.onAnswer(text);
    if (mounted) setState(() => _busy = false);
  }

  void _choose(String label) {
    if (!widget.report.multiSelect) {
      unawaited(_send(label));
      return;
    }
    setState(() => _picked.contains(label) ? _picked.remove(label) : _picked.add(label));
  }

  @override
  Widget build(BuildContext context) {
    final l = AppLocalizations.of(context);
    final cs = Theme.of(context).colorScheme;
    final warn = warnColor(context);
    final r = widget.report;
    final asked = r.question;
    final rest = r.background;
    return Container(
      margin: const EdgeInsets.only(bottom: 10),
      padding: const EdgeInsets.fromLTRB(12, 8, 12, 12),
      decoration: BoxDecoration(
        color: warn.withValues(alpha: 0.07),
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: warn.withValues(alpha: widget.on ? 0.8 : 0.4)),
      ),
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Row(children: [
          Icon(Icons.help_outline, size: 15, color: warn),
          const SizedBox(width: 6),
          Expanded(child: Text(fmtAgo(context, r.at), style: TextStyle(fontSize: 12.5, color: cs.outline))),
          Semantics(
            selected: widget.on,
            child: widget.on
                ? OutlinedButton(style: const ButtonStyle(visualDensity: VisualDensity.compact), onPressed: widget.onPick, child: Text(l.taskAnswer))
                : FilledButton(style: const ButtonStyle(visualDensity: VisualDensity.compact), onPressed: widget.onPick, child: Text(l.taskAnswer)),
          ),
        ]),
        if (asked.isNotEmpty) Text(asked, style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w600, height: 1.4)),
        if (rest.isNotEmpty)
          Padding(
            padding: const EdgeInsets.only(top: 2),
            child: Folded(
              text: rest,
              lines: 6,
              child: MarkdownText(rest, style: asked.isEmpty ? const TextStyle(fontSize: 14.5) : TextStyle(fontSize: 13.5, color: cs.onSurfaceVariant)),
            ),
          ),
        if (r.options.isNotEmpty && r.multiSelect) Padding(padding: const EdgeInsets.only(top: 6), child: Text(l.askMulti, style: TextStyle(fontSize: 12, color: cs.outline))),
        for (final o in r.options)
          ChoiceTile(option: o, quick: !r.multiSelect, multiSelect: r.multiSelect, on: _picked.contains(o.label), onTap: _busy ? null : () => _choose(o.label)),
        if (r.options.isNotEmpty && r.multiSelect)
          Padding(
            padding: const EdgeInsets.only(top: 8),
            child: Align(
              alignment: Alignment.centerRight,
              child: FilledButton(
                onPressed: _busy || _picked.isEmpty ? null : () => unawaited(_send([for (final o in r.options) if (_picked.contains(o.label)) o.label].join(', '))),
                child: Text(l.askSubmit),
              ),
            ),
          ),
        if (r.askKey != null) KeyCard(ask: r.askKey!, botId: widget.botId, at: r.at, onTell: widget.onAnswer),
        if (_busy) const Padding(padding: EdgeInsets.only(top: 8), child: LinearProgressIndicator(minHeight: 2)),
      ]),
    );
  }
}

/// Words said to a bot, on the right as in a chat: the person's, or [bot]'s in grey.
class SaidBubble extends StatelessWidget {
  const SaidBubble({super.key, required this.text, this.bot = false, this.quotes = const []});

  final String text;
  final bool bot;

  /// The questions these words answered.
  final List<Quote> quotes;

  @override
  Widget build(BuildContext context) {
    final cs = Theme.of(context).colorScheme;
    const r = Radius.circular(16);
    return ConstrainedBox(
      constraints: BoxConstraints(maxWidth: MediaQuery.sizeOf(context).width * 0.78),
      child: Container(
        padding: const EdgeInsets.fromLTRB(12, 8, 12, 8),
        decoration: BoxDecoration(
          color: bot ? cs.surfaceContainerHigh : cs.primary,
          borderRadius: const BorderRadius.only(topLeft: r, topRight: r, bottomLeft: r, bottomRight: Radius.circular(4)),
        ),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisSize: MainAxisSize.min, children: [
          for (final q in quotes) Padding(padding: const EdgeInsets.only(bottom: 5), child: QuoteLine(quote: q, light: !bot)),
          if (bot)
            Folded(text: text, lines: 10, child: MarkdownText(text, style: const TextStyle(fontSize: 14)))
          else
            Folded(text: text, lines: 10, toggleColor: cs.onPrimary, child: Text(text, style: TextStyle(color: cs.onPrimary, fontSize: 14.5, height: 1.4))),
        ]),
      ),
    );
  }
}

/// What answered a question of a task, under it among the reports: the person's words, or those of the bot that asked
/// for the work.
class QuestionAnswer extends ConsumerWidget {
  const QuestionAnswer({super.key, required this.report});

  final TaskReport report;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final a = report.answer;
    if (a == null) return const SizedBox.shrink();
    final l = AppLocalizations.of(context);
    final cs = Theme.of(context).colorScheme;
    final s = ref.watch(botsProvider.select((v) => v.state));
    final bot = a.botId.isNotEmpty;
    // The Host writes "the user" for the person at the computer.
    final who = bot ? partyOf(l, s, a.botId).name : (a.who.trim().toLowerCase() == 'the user' ? '' : a.who.trim());
    final faint = TextStyle(fontSize: 12, color: cs.outline);
    return Padding(
      padding: const EdgeInsets.only(top: 8),
      child: Align(
        alignment: Alignment.centerRight,
        child: Column(crossAxisAlignment: CrossAxisAlignment.end, mainAxisSize: MainAxisSize.min, children: [
          Wrap(spacing: 6, crossAxisAlignment: WrapCrossAlignment.center, alignment: WrapAlignment.end, children: [
            if (bot) PartyAvatar(party: partyOf(l, s, a.botId), size: 16),
            Text(who.isEmpty ? l.answerYours : l.answerOf(who), style: faint.copyWith(fontWeight: FontWeight.w600)),
            if (a.via.isNotEmpty && a.via != 'panel') Text(channelName(l, a.via), style: faint),
            if (report.answeredAt > 0) Text(fmtClock(context, report.answeredAt), style: faint),
          ]),
          const SizedBox(height: 4),
          if (a.text.trim().isNotEmpty) SaidBubble(text: a.text, bot: bot),
          if (a.images.isNotEmpty) Padding(padding: const EdgeInsets.only(top: 4), child: ChatImages(images: a.images, max: 120, alignEnd: true)),
          if (a.files.isNotEmpty) Padding(padding: const EdgeInsets.only(top: 4), child: FileChips(files: a.files, alignEnd: true)),
        ]),
      ),
    );
  }
}
