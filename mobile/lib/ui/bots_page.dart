import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../core/api.dart';
import '../core/display.dart';
import '../core/models.dart';
import '../l10n/app_localizations.dart';
import '../state/providers.dart';
import '../transport/link.dart';
import 'avatar.dart';
import 'chat_page.dart';
import 'manage_widgets.dart';
import 'search_page.dart';
import 'theme.dart';

/// The bots of the computer in use, grouped by team as in the panel's rail, with what each does now. A tap opens a
/// bot's chat.
class BotsPage extends ConsumerWidget {
  const BotsPage({super.key, required this.link});

  final Link link;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l = AppLocalizations.of(context);
    final view = ref.watch(botsProvider);
    final s = view.shown;
    if (s == null) return const Center(child: CircularProgressIndicator());
    final lang = Localizations.localeOf(context).languageCode == 'zh' ? 'zh' : 'en';
    final groups = groupByTeam(s);
    final children = <Widget>[if (s.bots.isNotEmpty) const _SearchBar()];
    if (s.bots.isEmpty) {
      children.add(Padding(padding: const EdgeInsets.all(32), child: Center(child: Text(l.noBots))));
    } else if (groups == null) {
      children.add(const SizedBox(height: 8));
      children.add(Group(indent: 76, children: [for (final b in s.bots) BotTile(bot: b, work: view.workOf(b), api: link.api)]));
    } else {
      for (final g in groups) {
        children.add(_GroupHeader(group: g, lang: lang));
        children.add(Group(indent: 76, children: [for (final b in g.bots) BotTile(bot: b, work: view.workOf(b), api: link.api)]));
      }
    }
    children.add(Padding(
      padding: const EdgeInsets.fromLTRB(16, 20, 16, 32),
      child: Text(
        l.botsVersion(link.hello.botsVersion.isNotEmpty ? link.hello.botsVersion : s.botsVersion, link.hello.hostName),
        textAlign: TextAlign.center,
        style: Theme.of(context).textTheme.bodySmall?.copyWith(color: Theme.of(context).colorScheme.outline),
      ),
    ));
    return RefreshIndicator(
      onRefresh: () => ref.read(botsProvider.notifier).refreshState(),
      child: ListView(physics: const AlwaysScrollableScrollPhysics(), children: children),
    );
  }
}

/// Opens the search of the bots and the chats.
class _SearchBar extends StatelessWidget {
  const _SearchBar();

  @override
  Widget build(BuildContext context) {
    final l = AppLocalizations.of(context);
    final cs = Theme.of(context).colorScheme;
    return Padding(
      padding: const EdgeInsets.fromLTRB(16, 8, 16, 2),
      child: Material(
        color: cs.surfaceContainerHighest,
        borderRadius: BorderRadius.circular(12),
        child: InkWell(
          key: const ValueKey('search'),
          borderRadius: BorderRadius.circular(12),
          onTap: () => unawaited(push<void>(context, const SearchPage())),
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 11),
            child: Row(children: [
              Icon(Icons.search_rounded, size: 20, color: cs.onSurfaceVariant),
              const SizedBox(width: 8),
              Expanded(child: Text(l.searchHint, maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(fontSize: 15, color: cs.onSurfaceVariant))),
            ]),
          ),
        ),
      ),
    );
  }
}

class _GroupHeader extends StatelessWidget {
  const _GroupHeader({required this.group, required this.lang});

  final BotGroup group;
  final String lang;

  @override
  Widget build(BuildContext context) {
    final l = AppLocalizations.of(context);
    final theme = Theme.of(context);
    final label = group.isDesk ? l.dispatcher : (group.isOther ? l.otherBots : (group.team?.name(lang) ?? group.id));
    final color = group.team == null ? null : colorOf(group.team!.color, theme.colorScheme.outline);
    return Padding(
      padding: const EdgeInsets.fromLTRB(32, 20, 24, 6),
      child: Row(
        children: [
          if (color != null) ...[
            Container(width: 8, height: 8, decoration: BoxDecoration(color: color, shape: BoxShape.circle)),
            const SizedBox(width: 8),
          ],
          Expanded(
            child: Text(label, style: TextStyle(fontSize: 13, fontWeight: FontWeight.w600, color: theme.colorScheme.onSurfaceVariant)),
          ),
        ],
      ),
    );
  }
}

/// One bot: avatar with its status, name (and the lead tag), handle, what it does now, unread replies and questions waiting. Working on a
/// task or answering in a thread counts as working, as in the panel's list.
class BotTile extends StatelessWidget {
  const BotTile({super.key, required this.bot, required this.api, this.work = const BotWork()});

  final Bot bot;
  final BotsApi api;
  final BotWork work;

  @override
  Widget build(BuildContext context) {
    final l = AppLocalizations.of(context);
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;
    final running = work.running || bot.running;
    final statusColor = switch (bot.status) {
      _ when running => Colors.green,
      'offline' => scheme.outline,
      _ => scheme.outlineVariant,
    };
    final statusText = switch (bot.status) {
      _ when running => l.statusRunning,
      'offline' => l.statusOffline,
      _ => l.statusIdle,
    };
    final activity = work.activity ?? bot.activity;
    final line = activity != null
        ? activityLine(l, activity)
        : work.thread
            ? l.threadRunning
            : running
                ? l.statusRunning
                : bot.avatarPending
                    ? l.avatarDrawing
                    : (bot.bio.isNotEmpty ? bot.bio : statusText);
    final lineStyle = TextStyle(fontSize: 13.5, color: running ? scheme.primary : scheme.onSurfaceVariant);
    return ListTile(
      onTap: () => openChat(context, bot.id),
      contentPadding: const EdgeInsets.only(left: 16, right: 12),
      minVerticalPadding: 12,
      horizontalTitleGap: 14,
      leading: Stack(
        clipBehavior: Clip.none,
        children: [
          BotAvatarView(bot: bot, api: api, size: 46),
          Positioned(
            right: -1,
            bottom: -1,
            child: Semantics(
              label: statusText,
              child: Container(
                width: 13,
                height: 13,
                decoration: BoxDecoration(color: statusColor, shape: BoxShape.circle, border: Border.all(color: scheme.surfaceContainerLowest, width: 2.5)),
              ),
            ),
          ),
        ],
      ),
      title: Row(
        children: [
          Flexible(child: Text(bot.name.isNotEmpty ? bot.name : '@${bot.handle}', overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w600))),
          if (bot.lead) ...[
            const SizedBox(width: 6),
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 5, vertical: 1),
              decoration: BoxDecoration(color: scheme.primaryContainer, borderRadius: BorderRadius.circular(99)),
              child: Text(l.teamLead, style: theme.textTheme.labelSmall?.copyWith(color: scheme.onPrimaryContainer, fontWeight: FontWeight.w600)),
            ),
          ],
          const SizedBox(width: 6),
          Flexible(
            child: Text('@${bot.handle}', overflow: TextOverflow.ellipsis, style: theme.textTheme.bodySmall?.copyWith(color: scheme.outline)),
          ),
        ],
      ),
      subtitle: Padding(
        padding: const EdgeInsets.only(top: 2),
        child: Row(children: [
          // Work on a task: the task's sign first, as the panel's list has it.
          if (work.task != null) ...[
            Icon(Icons.task_alt_rounded, size: 14, color: lineStyle.color, semanticLabel: work.task!.title),
            const SizedBox(width: 4),
          ],
          Flexible(child: Text(line, maxLines: 1, overflow: TextOverflow.ellipsis, style: lineStyle)),
        ]),
      ),
      // Unread in the brand's colour, questions in red, as the panel tells them apart.
      trailing: bot.asking > 0 || bot.unread > 0
          ? Row(mainAxisSize: MainAxisSize.min, spacing: 6, children: [
              if (bot.unread > 0)
                Tooltip(
                  message: l.chatUnread(bot.unread),
                  child: Badge.count(key: ValueKey('unread-${bot.id}'), count: bot.unread, backgroundColor: scheme.primary, textColor: scheme.onPrimary),
                ),
              if (bot.asking > 0)
                Tooltip(
                  message: l.askingBadge(bot.asking),
                  child: Badge.count(count: bot.asking, backgroundColor: scheme.error),
                ),
            ])
          : Icon(Icons.chevron_right_rounded, color: scheme.outlineVariant),
    );
  }
}
