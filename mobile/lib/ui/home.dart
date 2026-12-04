import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../l10n/app_localizations.dart';
import '../push/push_state.dart';
import '../state/providers.dart';
import 'bots_page.dart';
import 'chat_page.dart';
import 'computers_page.dart';
import 'connect_error.dart';
import 'task_page.dart';
import 'waiting_tab.dart';

const String kAppVersion = '0.1.0';

/// Four tabs as the plan has them: Chat (the bots, then a chat), Waiting (questions and tasks that need the person),
/// the board (phase 2) and More.
class HomeShell extends ConsumerStatefulWidget {
  const HomeShell({super.key});

  @override
  ConsumerState<HomeShell> createState() => _HomeShellState();
}

class _HomeShellState extends ConsumerState<HomeShell> {
  int _tab = 0;
  StreamSubscription<Map<String, String>>? _taps;

  @override
  void initState() {
    super.initState();
    _taps = ref.read(nativePushProvider)?.taps().listen(_opened);
  }

  @override
  void dispose() {
    _taps?.cancel();
    super.dispose();
  }

  /// A tapped notification: its computer becomes the one in use, then its page opens over the tabs.
  Future<void> _opened(Map<String, String> route) async {
    final computers = ref.read(computersProvider.notifier);
    final id = route['computer'] ?? '';
    final known = (await ref.read(computersProvider.future)).list.any((c) => c.id == id);
    if (!known || !mounted) return;
    if (ref.read(computersProvider).value?.activeId != id) await computers.use(id);
    final target = PushTarget.of(route);
    if (!mounted || target == null) return;
    Navigator.of(context).popUntil((r) => r.isFirst);
    switch (target) {
      case WaitingTarget():
        setState(() => _tab = 1);
      case TaskTarget(:final ticketId):
        setState(() => _tab = 1);
        unawaited(Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => TaskPage(ticketId: ticketId))));
      case ChatTarget(:final botId):
        setState(() => _tab = 0);
        openChat(context, botId);
    }
  }

  @override
  Widget build(BuildContext context) {
    final l = AppLocalizations.of(context);
    final computers = ref.watch(computersProvider);
    final active = computers.value?.active;
    if (computers.isLoading && active == null) return const Scaffold(body: Center(child: CircularProgressIndicator()));
    if (active == null) return const WelcomePage();
    final waiting = ref.watch(botsProvider.select((v) => v.state?.waiting ?? 0));
    // The app icon shows what Waiting does; notifications set it while the app is closed.
    ref.listen(botsProvider.select((v) => v.state?.waiting), (_, n) {
      if (n != null) unawaited(ref.read(nativePushProvider)?.setBadge(n).catchError((_) {}));
    });
    return Scaffold(
      appBar: AppBar(
        title: InkWell(
          onTap: () => openComputers(context),
          borderRadius: BorderRadius.circular(8),
          child: Padding(
            padding: const EdgeInsets.symmetric(vertical: 4, horizontal: 2),
            child: Row(
              mainAxisSize: MainAxisSize.min,
              children: [Flexible(child: Text(active.name, overflow: TextOverflow.ellipsis)), const Icon(Icons.expand_more)],
            ),
          ),
        ),
      ),
      body: IndexedStack(
        index: _tab,
        children: [
          const ChatTab(),
          const ConnectedTab(child: WaitingTab()),
          _Later(title: l.tabBoard),
          const MoreTab(),
        ],
      ),
      bottomNavigationBar: NavigationBar(
        selectedIndex: _tab,
        onDestinationSelected: (i) => setState(() => _tab = i),
        destinations: [
          NavigationDestination(icon: const Icon(Icons.chat_bubble_outline), selectedIcon: const Icon(Icons.chat_bubble), label: l.tabChat),
          NavigationDestination(
            icon: Badge(isLabelVisible: waiting > 0, label: Text('$waiting'), child: const Icon(Icons.inbox_outlined)),
            selectedIcon: Badge(isLabelVisible: waiting > 0, label: Text('$waiting'), child: const Icon(Icons.inbox)),
            label: l.tabWaiting,
          ),
          NavigationDestination(icon: const Icon(Icons.view_kanban_outlined), selectedIcon: const Icon(Icons.view_kanban), label: l.tabBoard),
          NavigationDestination(icon: const Icon(Icons.more_horiz), label: l.tabMore),
        ],
      ),
    );
  }
}

/// The bot list, or where connecting stands.
class ChatTab extends ConsumerWidget {
  const ChatTab({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final link = ref.watch(currentLinkProvider);
    return ConnectedTab(child: link == null ? const SizedBox.shrink() : BotsPage(link: link));
  }
}

/// A tab that needs the link: where connecting stands until it is up, or why it failed with a retry.
class ConnectedTab extends ConsumerWidget {
  const ConnectedTab({super.key, required this.child});

  final Widget child;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l = AppLocalizations.of(context);
    final conn = ref.watch(connectionProvider);
    if (conn.hasError && !conn.isLoading) {
      return ConnectErrorView(error: conn.error!, onRetry: () => ref.read(connectionProvider.notifier).reconnect());
    }
    if (conn.isLoading || conn.value == null) {
      return Center(
        child: Column(mainAxisSize: MainAxisSize.min, children: [const CircularProgressIndicator(), const SizedBox(height: 16), Text(l.connecting)]),
      );
    }
    return child;
  }
}

class _Later extends StatelessWidget {
  const _Later({required this.title});

  final String title;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Center(
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          Text(title, style: theme.textTheme.titleMedium),
          const SizedBox(height: 8),
          Text(AppLocalizations.of(context).comingSoon, style: theme.textTheme.bodyMedium?.copyWith(color: theme.colorScheme.outline)),
        ],
      ),
    );
  }
}

class MoreTab extends StatelessWidget {
  const MoreTab({super.key});

  @override
  Widget build(BuildContext context) {
    final l = AppLocalizations.of(context);
    return ListView(
      children: [
        ListTile(leading: const Icon(Icons.computer), title: Text(l.computers), trailing: const Icon(Icons.chevron_right), onTap: () => openComputers(context)),
        const Divider(),
        Padding(
          padding: const EdgeInsets.all(16),
          child: Text(l.appVersion(kAppVersion), style: Theme.of(context).textTheme.bodySmall?.copyWith(color: Theme.of(context).colorScheme.outline)),
        ),
      ],
    );
  }
}

/// First start: no computer yet.
class WelcomePage extends StatelessWidget {
  const WelcomePage({super.key});

  @override
  Widget build(BuildContext context) {
    final l = AppLocalizations.of(context);
    return Scaffold(
      appBar: AppBar(title: Text(l.appTitle)),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          Text(l.noComputers, style: Theme.of(context).textTheme.bodyLarge),
          const SizedBox(height: 16),
          ...addComputerChoices(context),
        ],
      ),
    );
  }
}
