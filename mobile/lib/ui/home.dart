import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../l10n/app_localizations.dart';
import '../state/providers.dart';
import 'bots_page.dart';
import 'computers_page.dart';
import 'connect_error.dart';

const String kAppVersion = '0.1.0';

/// Four tabs as the plan has them; only Chat (the bot list) is built in phase 0.
class HomeShell extends ConsumerStatefulWidget {
  const HomeShell({super.key});

  @override
  ConsumerState<HomeShell> createState() => _HomeShellState();
}

class _HomeShellState extends ConsumerState<HomeShell> {
  int _tab = 0;

  @override
  Widget build(BuildContext context) {
    final l = AppLocalizations.of(context);
    final computers = ref.watch(computersProvider);
    final active = computers.value?.active;
    if (computers.isLoading && active == null) return const Scaffold(body: Center(child: CircularProgressIndicator()));
    if (active == null) return const WelcomePage();
    final shown = ref.watch(botsProvider).shown;
    final waiting = (shown?.asks ?? 0) + (shown?.attention ?? 0);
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
          _Later(title: l.tabWaiting),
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
    final l = AppLocalizations.of(context);
    final conn = ref.watch(connectionProvider);
    if (conn.hasError && !conn.isLoading) {
      return ConnectErrorView(error: conn.error!, onRetry: () => ref.read(connectionProvider.notifier).reconnect());
    }
    final link = conn.value;
    if (conn.isLoading || link == null) {
      return Center(
        child: Column(mainAxisSize: MainAxisSize.min, children: [const CircularProgressIndicator(), const SizedBox(height: 16), Text(l.connecting)]),
      );
    }
    return BotsPage(link: link);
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
