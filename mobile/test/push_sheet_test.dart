// The notifications sheet on a phone that cannot get them: Android without Google Play services.
import 'dart:async';

import 'package:dsh_bots/l10n/app_localizations.dart';
import 'package:dsh_bots/push/push.dart';
import 'package:dsh_bots/push/push_sheet.dart';
import 'package:dsh_bots/push/push_state.dart';
import 'package:dsh_bots/state/providers.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';

import 'support.dart';

/// An Android phone without Google Play services: no token can be had.
class NoGmsPush extends FakePush {
  @override
  String get platform => 'android';
  @override
  Future<String> permission() async => 'granted';
  @override
  Future<({String token, String env})?> token() async => via.getui ? null : throw const PushException('nogms');
}

void main() {
  testWidgets('a phone without Google services is told so, and offered Feishu', (tester) async {
    final api = await openApp(tester, push: NoGmsPush());
    api.gets['mobile/push'] = () => {'ok': true, 'relay': 'https://relay.test', 'vapid': 'BPub'};
    final container = ProviderScope.containerOf(tester.element(find.byType(Scaffold).first));
    await container.read(pushProvider.notifier).sync('c1', api);
    await settle(tester);
    final l = AppLocalizations.of(tester.element(find.byType(Scaffold).first));
    final c = (await container.read(computersProvider.future)).active!;
    unawaited(showPushSheet(tester.element(find.byType(Scaffold).first), c));
    await settle(tester);
    expect(find.text(l.pushNoGms), findsOneWidget);
    expect(find.text(l.pushUseFeishu), findsOneWidget);
  });

  testWidgets('with Getui in the build it is offered too, and starts only after the person agrees', (tester) async {
    final native = NoGmsPush()..via = const PushChannels(channel: 'fcm', available: ['fcm', 'getui']);
    final api = await openApp(tester, push: native);
    api.gets['mobile/push'] = () => {'ok': true, 'relay': 'https://relay.test', 'vapid': 'BPub'};
    final container = ProviderScope.containerOf(tester.element(find.byType(Scaffold).first));
    await container.read(pushProvider.notifier).sync('c1', api);
    await settle(tester);
    final l = AppLocalizations.of(tester.element(find.byType(Scaffold).first));
    final c = (await container.read(computersProvider.future)).active!;
    unawaited(showPushSheet(tester.element(find.byType(Scaffold).first), c));
    await settle(tester);
    expect(find.text(l.pushNoGmsGetui), findsOneWidget);
    expect(find.text(l.pushUseFeishu), findsOneWidget);
    // Not agreed: nothing starts.
    await tester.tap(find.byKey(const Key('push-use-getui')));
    await settle(tester);
    expect(find.text(l.pushGetuiBody), findsOneWidget);
    expect(find.text(l.pushGetuiPrivacy), findsOneWidget);
    expect(find.text(l.pushXiaomiBody), findsNothing);
    await tester.tap(find.text(l.cancel));
    await settle(tester);
    expect(native.via.channel, 'fcm');
    await tester.tap(find.byKey(const Key('push-use-getui')));
    await settle(tester);
    await tester.tap(find.byKey(const Key('push-getui-agree')));
    await settle(tester);
    expect(native.via.channel, 'getui');
    expect(find.byKey(const Key('push-use-getui')), findsNothing);
    // Back to Google, which needs no questions.
    await tester.ensureVisible(find.byKey(const Key('push-via-fcm')));
    await tester.tap(find.byKey(const Key('push-via-fcm')));
    await settle(tester);
    expect(native.via.channel, 'fcm');
  });

  /// The sheet of c1 on a Xiaomi phone; [via]: how it gets notifications.
  Future<(NoGmsPush, AppLocalizations)> onXiaomi(WidgetTester tester, PushChannels via) async {
    final native = NoGmsPush()..via = via;
    final api = await openApp(tester, push: native);
    api.gets['mobile/push'] = () => {'ok': true, 'relay': 'https://relay.test', 'vapid': 'BPub'};
    final container = ProviderScope.containerOf(tester.element(find.byType(Scaffold).first));
    await container.read(pushProvider.notifier).sync('c1', api);
    await settle(tester);
    final l = AppLocalizations.of(tester.element(find.byType(Scaffold).first));
    final c = (await container.read(computersProvider.future)).active!;
    unawaited(showPushSheet(tester.element(find.byType(Scaffold).first), c));
    await settle(tester);
    return (native, l);
  }

  testWidgets('on a Xiaomi phone, agreeing to Getui covers Xiaomi’s push too, which the dialog says', (tester) async {
    final (native, l) = await onXiaomi(tester, const PushChannels(channel: 'fcm', available: ['fcm', 'getui'], xiaomi: false));
    expect(find.byKey(const Key('push-use-xiaomi')), findsNothing);
    await tester.tap(find.byKey(const Key('push-use-getui')));
    await settle(tester);
    expect(find.text(l.pushGetuiBody), findsOneWidget);
    expect(find.text(l.pushXiaomiBody), findsOneWidget);
    expect(find.text(l.pushXiaomiPrivacy), findsOneWidget);
    await tester.ensureVisible(find.byKey(const Key('push-getui-agree')));
    await tester.tap(find.byKey(const Key('push-getui-agree')));
    await settle(tester);
    expect((native.via.channel, native.via.xiaomi), ('getui', true));
    expect(find.text(l.pushViaGetuiXiaomiHint), findsOneWidget);
    expect(find.byKey(const Key('push-use-xiaomi')), findsNothing);
  });

  testWidgets('who agreed to Getui before keeps it alone, until they agree to Xiaomi’s push', (tester) async {
    final (native, l) = await onXiaomi(tester, const PushChannels(channel: 'getui', available: ['fcm', 'getui'], xiaomi: false));
    expect(find.text(l.pushViaGetuiHint), findsOneWidget);
    await tester.ensureVisible(find.byKey(const Key('push-use-xiaomi')));
    await tester.tap(find.byKey(const Key('push-use-xiaomi')));
    await settle(tester);
    // Only what is new is asked.
    expect(find.text(l.pushXiaomiTitle), findsOneWidget);
    expect(find.text(l.pushXiaomiBody), findsOneWidget);
    expect(find.text(l.pushGetuiBody), findsNothing);
    await tester.tap(find.text(l.cancel));
    await settle(tester);
    expect((native.via.channel, native.via.xiaomi), ('getui', false));
    await tester.tap(find.byKey(const Key('push-use-xiaomi')));
    await settle(tester);
    await tester.tap(find.byKey(const Key('push-getui-agree')));
    await settle(tester);
    expect((native.via.channel, native.via.xiaomi), ('getui', true));
    expect(find.byKey(const Key('push-use-xiaomi')), findsNothing);
  });
}
