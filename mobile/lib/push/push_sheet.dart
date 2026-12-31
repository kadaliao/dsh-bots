import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../core/computer.dart';
import '../l10n/app_localizations.dart';
import '../state/manage_state.dart';
import '../state/providers.dart' hide openLink;
import '../ui/apps_page.dart';
import '../ui/chat_widgets.dart' show openLink;
import 'push.dart';
import 'push_state.dart';

const kPrivacyUrl = 'https://dshbots.cclsp.top/privacy';
const kGetuiPrivacyUrl = 'https://docs.getui.com/privacy/';
const kXiaomiPrivacyUrl = 'https://dev.mi.com/xiaomihyperos/documentation/detail?pId=1819';

/// A computer's notifications: on or off, which kinds, how it went, and a test.
Future<void> showPushSheet(BuildContext context, Computer c) =>
    showModalBottomSheet<void>(context: context, showDragHandle: true, isScrollControlled: true, builder: (_) => PushSheet(computer: c));

class PushSheet extends ConsumerStatefulWidget {
  const PushSheet({super.key, required this.computer});
  final Computer computer;

  @override
  ConsumerState<PushSheet> createState() => _PushSheetState();
}

class _PushSheetState extends ConsumerState<PushSheet> {
  bool _busy = false;
  String _test = '';

  String get _id => widget.computer.id;

  @override
  void initState() {
    super.initState();
    ref.read(pushProvider.notifier).load(_id);
  }

  Future<void> _run(Future<void> Function() f) async {
    setState(() => _busy = true);
    try {
      await f();
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  /// Has [channel] deliver; Getui only once the person has read what it collects and agreed. On a Xiaomi phone that
  /// goes for Xiaomi's push as well: together with Getui, or alone when they agreed to Getui before.
  Future<void> _pick(String channel) async {
    final via = ref.read(pushChannelsProvider).value ?? const PushChannels();
    final xiaomi = channel == 'getui' && via.xiaomi != null;
    if (channel == 'getui') {
      final l = AppLocalizations.of(context);
      final ok = await showDialog<bool>(
        context: context,
        builder: (ctx) => AlertDialog(
          title: Text(via.getui ? l.pushXiaomiTitle : l.pushGetuiTitle),
          content: SingleChildScrollView(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                if (!via.getui) Text(l.pushGetuiBody),
                if (!via.getui && xiaomi) const SizedBox(height: 20),
                if (xiaomi) Text(l.pushXiaomiBody),
                TextButton(onPressed: () => openLink(kPrivacyUrl), child: Text(l.pushPrivacy)),
                if (!via.getui) TextButton(onPressed: () => openLink(kGetuiPrivacyUrl), child: Text(l.pushGetuiPrivacy)),
                if (xiaomi) TextButton(onPressed: () => openLink(kXiaomiPrivacyUrl), child: Text(l.pushXiaomiPrivacy)),
              ],
            ),
          ),
          actions: [
            TextButton(onPressed: () => Navigator.pop(ctx, false), child: Text(l.cancel)),
            TextButton(key: const Key('push-getui-agree'), onPressed: () => Navigator.pop(ctx, true), child: Text(l.pushGetuiAgree)),
          ],
        ),
      );
      if (ok != true || !mounted) return;
    }
    setState(() => _test = '');
    await _run(() => ref.read(pushProvider.notifier).setChannel(channel, xiaomi: xiaomi));
  }

  String _outcome(AppLocalizations l, PushState s, PushChannels via) => switch (s.on ? s.outcome : 'off') {
    'on' => l.pushOn,
    'off' => l.pushOff,
    'later' => l.pushLater,
    'permission' => l.pushPermission,
    'token' => l.pushToken,
    'nogms' => via.offersGetui ? l.pushNoGmsGetui : l.pushNoGms,
    'nogetui' => l.pushRelayNoGetui,
    'relay' => l.pushRelay,
    'computer' => l.pushComputer,
    'unsupported' => l.pushUnsupported,
    'error' => l.pushError,
    _ => '',
  };

  @override
  Widget build(BuildContext context) {
    final l = AppLocalizations.of(context);
    final theme = Theme.of(context);
    final s = ref.watch(pushProvider)[_id] ?? const PushState();
    final push = ref.read(pushProvider.notifier);
    final connected = ref.watch(computersProvider).value?.active?.id == _id && ref.watch(connectionProvider).value != null;
    final kindNames = {'asks': l.pushKindAsks, 'tasks': l.pushKindTasks, 'messages': l.pushKindMessages};
    final via = ref.watch(pushChannelsProvider).value ?? const PushChannels();
    final outcome = _outcome(l, s, via);
    return SafeArea(
      child: SingleChildScrollView(
        padding: const EdgeInsets.only(bottom: 16),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Padding(
              padding: const EdgeInsets.fromLTRB(24, 0, 24, 8),
              child: Text('${l.notifications} · ${widget.computer.name}', style: theme.textTheme.titleMedium),
            ),
            SwitchListTile(
              key: const Key('push-on'),
              title: Text(l.pushReceive),
              subtitle: outcome.isEmpty ? null : Text(outcome),
              value: s.on,
              onChanged: _busy ? null : (v) => _run(() => push.setOn(_id, v)),
            ),
            if (s.on && s.outcome == 'nogms' && via.offersGetui)
              Padding(
                padding: const EdgeInsets.symmetric(horizontal: 16),
                child: Align(
                  alignment: Alignment.centerLeft,
                  child: TextButton(key: const Key('push-use-getui'), onPressed: _busy ? null : () => _pick('getui'), child: Text(l.pushUseGetui)),
                ),
              ),
            // Feishu reaches the phones FCM cannot: once Bots is connected to it, questions and reports go there.
            if (s.on && s.outcome == 'nogms' && connected)
              Padding(
                padding: const EdgeInsets.symmetric(horizontal: 16),
                child: Align(
                  alignment: Alignment.centerLeft,
                  child: TextButton(
                    onPressed: () {
                      final app = ref.read(teamAppsProvider).where((a) => a.template == 'feishu-chat').firstOrNull;
                      unawaited(Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => app == null ? const AppEditPage(template: 'feishu-chat') : AppEditPage(appId: app.id))));
                    },
                    child: Text(l.pushUseFeishu),
                  ),
                ),
              ),
            if (s.on && s.outcome == 'permission')
              Padding(
                padding: const EdgeInsets.symmetric(horizontal: 16),
                child: Align(alignment: Alignment.centerLeft, child: TextButton(onPressed: push.openSettings, child: Text(l.pushOpenSettings))),
              ),
            if (s.on) ...[
              for (final k in kPushKinds)
                CheckboxListTile(
                  key: Key('push-kind-$k'),
                  title: Text(kindNames[k] ?? k),
                  value: s.kinds.contains(k),
                  onChanged: _busy
                      ? null
                      : (v) {
                          final next = [for (final x in kPushKinds) if (x == k ? v == true : s.kinds.contains(x)) x];
                          _run(() => push.setKinds(_id, next));
                        },
                ),
              Padding(
                padding: const EdgeInsets.fromLTRB(24, 4, 24, 8),
                child: Text(l.pushKindsHint, style: theme.textTheme.bodySmall?.copyWith(color: theme.colorScheme.onSurfaceVariant)),
              ),
              if (via.offersGetui && via.available.length > 1) ...[
                Padding(
                  padding: const EdgeInsets.fromLTRB(24, 8, 24, 0),
                  child: Text(l.pushVia, style: theme.textTheme.titleSmall),
                ),
                RadioGroup<String>(
                  groupValue: via.channel,
                  onChanged: (v) {
                    if (v != null && v != via.channel && !_busy) unawaited(_pick(v));
                  },
                  child: Column(
                    children: [
                      RadioListTile<String>(key: const Key('push-via-fcm'), value: 'fcm', title: Text(l.pushViaFcm), subtitle: Text(l.pushViaFcmHint)),
                      RadioListTile<String>(key: const Key('push-via-getui'), value: 'getui', title: Text(l.pushViaGetui), subtitle: Text(via.xiaomi == true ? l.pushViaGetuiXiaomiHint : l.pushViaGetuiHint)),
                    ],
                  ),
                ),
              ],
              if (via.getui && via.xiaomi == false) ...[
                Padding(
                  padding: const EdgeInsets.fromLTRB(24, 8, 24, 0),
                  child: Text(l.pushXiaomiHint, style: theme.textTheme.bodySmall?.copyWith(color: theme.colorScheme.onSurfaceVariant)),
                ),
                Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 16),
                  child: Align(
                    alignment: Alignment.centerLeft,
                    child: TextButton(key: const Key('push-use-xiaomi'), onPressed: _busy ? null : () => _pick('getui'), child: Text(l.pushUseXiaomi)),
                  ),
                ),
              ],
              if (s.outcome == 'on' && connected)
                ListTile(
                  leading: const Icon(Icons.notifications_active_outlined),
                  title: Text(l.pushTest),
                  subtitle: _test.isEmpty ? null : Text(_test),
                  enabled: !_busy,
                  onTap: () => _run(() async {
                    final ok = await push.test(_id);
                    if (mounted) setState(() => _test = ok ? l.pushTestSent : l.pushTestFailed);
                  }),
                ),
            ],
          ],
        ),
      ),
    );
  }
}
