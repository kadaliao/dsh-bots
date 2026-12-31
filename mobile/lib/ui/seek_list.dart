import 'package:material_ui/material_ui.dart';

import '../l10n/app_localizations.dart';

/// A chat's rows from the newest (index 0, at the bottom) up. With a [target], it opens at that row, however far back:
/// where the list built from its end does not reach it, the list is laid out from the target on, both ways, with a
/// button back to the latest ([onLatest], after which [target] is null).
class SeekList extends StatefulWidget {
  const SeekList({super.key, required this.count, required this.builder, required this.targetKey, this.target, this.onLatest, this.indexOf});

  final int count;
  final Widget Function(BuildContext context, int i) builder;

  /// The key [builder] gives the target's row.
  final GlobalKey targetKey;
  final int? target;

  /// Where the row with a key is now: a row keeps what is ticked or written in it as others come before it.
  final int? Function(Key key)? indexOf;
  final VoidCallback? onLatest;

  @override
  State<SeekList> createState() => _SeekListState();
}

class _SeekListState extends State<SeekList> {
  static const _padding = EdgeInsets.fromLTRB(12, 8, 12, 12);
  final _center = GlobalKey();
  bool _around = false;

  @override
  void initState() {
    super.initState();
    if (widget.target != null) _seek();
  }

  @override
  void didUpdateWidget(SeekList old) {
    super.didUpdateWidget(old);
    if (widget.target == null) {
      _around = false;
    } else if (old.target == null) {
      _seek();
    }
  }

  void _seek() => WidgetsBinding.instance.addPostFrameCallback((_) {
        if (!mounted || widget.target == null) return;
        final row = widget.targetKey.currentContext;
        if (row != null) {
          Scrollable.ensureVisible(row, alignment: 0.5);
        } else {
          setState(() => _around = true);
        }
      });

  /// [SeekList.indexOf] in a part of the list whose rows start at [from] and go on by [step].
  int? Function(Key key)? _find(int from, int step, int count) => widget.indexOf == null
      ? null
      : (key) {
          final i = widget.indexOf!(key);
          final at = i == null ? -1 : (i - from) * step;
          return at < 0 || at >= count ? null : at;
        };

  @override
  Widget build(BuildContext context) {
    final target = widget.target;
    if (!_around || target == null || target >= widget.count) {
      return ListView.builder(reverse: true, padding: _padding, itemCount: widget.count, findChildIndexCallback: _find(0, 1, widget.count), itemBuilder: widget.builder);
    }
    final side = EdgeInsets.only(left: _padding.left, right: _padding.right);
    return Stack(children: [
      CustomScrollView(
        reverse: true,
        center: _center,
        anchor: 0.45,
        slivers: [
          // Under the target, growing down: the row right after it first.
          SliverPadding(
            padding: side.copyWith(bottom: _padding.bottom),
            sliver: SliverList.builder(itemCount: target, findChildIndexCallback: _find(target - 1, -1, target), itemBuilder: (context, i) => widget.builder(context, target - 1 - i)),
          ),
          SliverPadding(
            key: _center,
            padding: side.copyWith(top: _padding.top),
            sliver: SliverList.builder(itemCount: widget.count - target, findChildIndexCallback: _find(target, 1, widget.count - target), itemBuilder: (context, i) => widget.builder(context, target + i)),
          ),
        ],
      ),
      Positioned(
        right: 14,
        bottom: 14,
        child: FloatingActionButton.small(
          heroTag: null,
          tooltip: AppLocalizations.of(context).toLatest,
          onPressed: widget.onLatest,
          child: const Icon(Icons.arrow_downward_rounded),
        ),
      ),
    ]);
  }
}
