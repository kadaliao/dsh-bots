import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../core/board.dart';
import '../l10n/app_localizations.dart';
import '../state/board_state.dart';
import '../state/providers.dart';
import 'chat_page.dart';
import 'chat_widgets.dart';
import 'questions.dart';

/// Everything said about a card, as a chat: the person's words on the right, each task handed out for it, and every
/// report of those tasks. It opens at the latest; a task opens from its line.
class CardHistoryPage extends ConsumerWidget {
  const CardHistoryPage({super.key, required this.id, required this.label});

  /// The card's id, and its reference and title.
  final String id;
  final String label;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l = AppLocalizations.of(context);
    final cs = Theme.of(context).colorScheme;
    final data = ref.watch(needHistoryProvider(id));
    final items = data.items;
    final paper = cs.surfaceContainerLowest;
    return Scaffold(
      backgroundColor: paper,
      appBar: AppBar(
        backgroundColor: paper,
        shape: Border(bottom: BorderSide(color: cs.outlineVariant, width: 0.5)),
        title: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(l.needHistory, style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w600)),
          Text(label, maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(fontSize: 12, color: cs.outline)),
        ]),
      ),
      body: Column(children: [
        const LinkBanner(),
        Expanded(
          child: items == null
              ? Center(child: data.failed ? Text(l.needHistoryFailed) : const CircularProgressIndicator())
              : items.isEmpty
                  ? Center(child: Text(l.needHistoryEmpty, style: TextStyle(color: cs.outline)))
                  : ListView.builder(
                      reverse: true,
                      padding: const EdgeInsets.fromLTRB(14, 10, 14, 24),
                      itemCount: items.length,
                      itemBuilder: (context, i) => Padding(padding: const EdgeInsets.symmetric(vertical: 7), child: _HistoryRow(items[items.length - 1 - i])),
                    ),
        ),
      ]),
    );
  }
}

class _HistoryRow extends ConsumerWidget {
  const _HistoryRow(this.item);

  final HistoryItem item;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l = AppLocalizations.of(context);
    final cs = Theme.of(context).colorScheme;
    final s = ref.watch(botsProvider.select((v) => v.state));
    final faint = TextStyle(fontSize: 12, color: cs.outline);
    final when = fmtAgo(context, item.at);
    switch (item) {
      case final HistoryAsk x:
        // The Host writes "the user" for the person at the computer.
        final who = x.via == 'board' || x.who.trim().toLowerCase() == 'the user' ? '' : x.who.trim();
        final from = x.via.isEmpty || x.via == 'panel' ? '' : (who.isEmpty ? channelName(l, x.via) : l.viaChannel(channelName(l, x.via), who));
        return Column(crossAxisAlignment: CrossAxisAlignment.end, children: [
          Text([if (from.isNotEmpty) from, when].join(' · '), style: faint),
          const SizedBox(height: 3),
          SaidBubble(text: x.text, quotes: x.questions),
        ]);
      case final HistoryTask x:
        final line = Expanded(child: Divider(color: cs.outlineVariant, height: 1));
        return Row(children: [
          line,
          Flexible(
            flex: 6,
            child: InkWell(
              borderRadius: BorderRadius.circular(8),
              onTap: () => openTask(context, x.ticket),
              child: Padding(
                padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 6),
                child: Row(mainAxisSize: MainAxisSize.min, children: [
                  PartyAvatar(party: partyOf(l, s, x.botId), size: 16),
                  const SizedBox(width: 6),
                  Flexible(
                    child: Text(l.needHistoryTask(partyOf(l, s, x.botId).name, taskTitle(l, x.title)), maxLines: 2, overflow: TextOverflow.ellipsis, style: TextStyle(fontSize: 12.5, color: cs.primary)),
                  ),
                ]),
              ),
            ),
          ),
          line,
        ]);
      case final HistoryReport x:
        return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Wrap(spacing: 6, runSpacing: 2, crossAxisAlignment: WrapCrossAlignment.center, children: [
            PartyAvatar(party: partyOf(l, s, x.botId), size: 18),
            Text(partyOf(l, s, x.botId).name, style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w600)),
            ReportChip(x.status),
            Text(when, style: faint),
            if (x.ticket.isNotEmpty)
              InkWell(
                onTap: () => openTask(context, x.ticket),
                child: Padding(padding: const EdgeInsets.symmetric(vertical: 4), child: Text(l.cardOpenTask, style: TextStyle(fontSize: 12, color: cs.primary, fontWeight: FontWeight.w600))),
              ),
          ]),
          const SizedBox(height: 4),
          if (x.text.trim().isNotEmpty) Folded(text: x.text, lines: 10, child: MarkdownText(x.text, style: const TextStyle(fontSize: 14.5))),
          DeliveredCards(files: x.files),
        ]);
    }
  }
}
