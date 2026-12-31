import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../core/board.dart';
import '../core/models.dart';
import '../l10n/app_localizations.dart';
import '../state/board_state.dart';
import '../state/providers.dart';
import 'chat_widgets.dart';

/// Why [row]'s SOP keeps it from starting; '' when nothing does.
String sopProblem(AppLocalizations l, NeedRow row) {
  final sop = row.sop;
  if (sop == null || !row.startable) return '';
  return switch (sop.problem) {
    'gone' => l.needSopGone(sop.name),
    'noLead' => l.needSopNoLead(sop.name),
    _ => '',
  };
}

/// The SOP a card is done by: the teams' own, grouped by team, or none. One of a team without a lead cannot be chosen.
/// Nothing is shown where no team has one.
class SopField extends ConsumerWidget {
  const SopField({super.key, required this.value, required this.onChanged, this.chosen});

  /// Its id, '' for none.
  final String value;
  final ValueChanged<String>? onChanged;

  /// The one a card has already: deleted since, it still shows as the one chosen.
  final CardSop? chosen;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l = AppLocalizations.of(context);
    final cs = Theme.of(context).colorScheme;
    final sops = ref.watch(sopsProvider).value ?? const <Sop>[];
    final s = ref.watch(botsProvider.select((v) => v.shown));
    final groups = [
      for (final t in s?.teams ?? const <TeamView>[])
        if (sops.any((x) => x.team == t.id)) (t, [for (final x in sops) if (x.team == t.id) x]),
    ];
    if (groups.isEmpty && chosen == null) return const SizedBox.shrink();
    final names = {for (final (_, own) in groups) for (final x in own) x.id: x.name};
    final keep = chosen != null && !names.containsKey(chosen!.id) ? chosen : null;
    // What the field shows of each row: the same without the team's indent.
    final rows = <(String value, String label, bool enabled, bool heading)>[
      ('', l.cardSopNone, true, false),
      if (keep != null) (keep.id, keep.name, false, false),
      for (final (t, own) in groups) ...[
        if (groups.length > 1) ('team:${t.id}', t.name(langOf(context)), false, true),
        for (final x in own) (x.id, t.lead.isEmpty ? l.cardSopNoLead(x.name) : x.name, t.lead.isNotEmpty, false),
      ],
    ];
    final picked = sops.where((x) => x.id == value).firstOrNull;
    final lead = s?.bot(s.teams.where((t) => t.id == picked?.team).firstOrNull?.lead ?? '');
    final help = [if (picked != null && picked.when.isNotEmpty) picked.when, if (lead != null) l.cardSopHint(lead.displayName)].join('\n');
    return InputDecorator(
      decoration: InputDecoration(
        labelText: l.cardSop,
        helperText: help.isEmpty ? null : help,
        helperMaxLines: 6,
        border: const OutlineInputBorder(),
        contentPadding: const EdgeInsets.fromLTRB(12, 4, 8, 4),
      ),
      child: DropdownButtonHideUnderline(
        child: DropdownButton<String>(
          key: const ValueKey('sop'),
          isExpanded: true,
          value: rows.any((r) => r.$1 == value) ? value : '',
          onChanged: onChanged == null ? null : (v) => onChanged!(v ?? ''),
          selectedItemBuilder: (_) => [for (final r in rows) Align(alignment: Alignment.centerLeft, child: Text(r.$2, overflow: TextOverflow.ellipsis))],
          items: [
            for (final (v, label, enabled, heading) in rows)
              DropdownMenuItem(
                value: v,
                enabled: enabled,
                child: Padding(
                  padding: EdgeInsets.only(left: groups.length > 1 && !heading && v.isNotEmpty ? 14 : 0),
                  child: Text(
                    label,
                    overflow: TextOverflow.ellipsis,
                    style: heading ? TextStyle(fontSize: 13, fontWeight: FontWeight.w600, color: cs.onSurfaceVariant) : (enabled ? null : TextStyle(color: cs.outline)),
                  ),
                ),
              ),
          ],
        ),
      ),
    );
  }
}
