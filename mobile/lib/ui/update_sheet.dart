// Android in-app update sheet: shows the new version and its release notes, asks for consent (Update / Later / Skip
// this version), tracks download progress with cancellation, guides the user through "Install unknown apps" permission,
// and triggers the Android package installer (with Retry and Open releases page on failure).
import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../core/update.dart';
import '../l10n/app_localizations.dart';
import '../state/update_state.dart';
import 'chat_widgets.dart';
import 'theme.dart';

bool _updateSheetOpen = false;

/// Opens the Android update bottom sheet unless one is already shown.
Future<void> showUpdateSheet(BuildContext context) async {
  if (_updateSheetOpen || !context.mounted) return;
  _updateSheetOpen = true;
  try {
    await showModalBottomSheet<void>(
      context: context,
      showDragHandle: true,
      isScrollControlled: true,
      builder: (_) => const UpdateSheet(),
    );
  } finally {
    _updateSheetOpen = false;
  }
}

/// Formats a byte count cleanly (`84.5 MB`, `512 KB`, `800 B`).
String formatUpdateBytes(int bytes) {
  if (bytes < 1024) return '$bytes B';
  if (bytes < 1024 * 1024) return '${(bytes / 1024).toStringAsFixed(0)} KB';
  return '${(bytes / (1024 * 1024)).toStringAsFixed(1)} MB';
}

/// User-facing localized error description for an [UpdateException].
String updateErrorMessage(AppLocalizations l, UpdateException? error) {
  if (error == null) return l.actionFailed;
  return switch (error.kind) {
    UpdateErrorKind.network => l.updateErrNetwork,
    UpdateErrorKind.rateLimited => l.updateErrRateLimit,
    UpdateErrorKind.checksum => l.updateErrChecksum,
    UpdateErrorKind.storage => l.updateErrStorage,
    UpdateErrorKind.install => l.updateErrInstall,
    UpdateErrorKind.badResponse => error.detail.isEmpty ? l.actionFailed : l.updateErrOther(error.detail),
    UpdateErrorKind.cancelled => l.cancel,
  };
}

class UpdateSheet extends ConsumerStatefulWidget {
  const UpdateSheet({super.key});

  @override
  ConsumerState<UpdateSheet> createState() => _UpdateSheetState();
}

class _UpdateSheetState extends ConsumerState<UpdateSheet> {
  @override
  void dispose() {
    _updateSheetOpen = false;
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final l = AppLocalizations.of(context);
    final theme = Theme.of(context);
    final cs = theme.colorScheme;
    final view = ref.watch(updateProvider);
    final currentVersion = ref.watch(appVersionProvider);
    final notifier = ref.read(updateProvider.notifier);
    final offer = view.offer;

    if (offer == null) {
      return SafeArea(
        child: Padding(
          padding: const EdgeInsets.fromLTRB(24, 0, 24, 24),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Text(view.phase == UpdatePhase.error ? updateErrorMessage(l, view.error) : l.updateUpToDate(currentVersion), style: theme.textTheme.bodyMedium),
              const SizedBox(height: 16),
              FilledButton(onPressed: () => Navigator.of(context).pop(), child: Text(l.close)),
            ],
          ),
        ),
      );
    }

    final meta = [
      l.updateVersions(currentVersion, offer.version),
      if (offer.size > 0) formatUpdateBytes(offer.size),
    ].join(' · ');

    return SafeArea(
      child: Padding(
        padding: const EdgeInsets.fromLTRB(20, 0, 20, 20),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text(l.updateAvailableTitle(offer.version), style: theme.textTheme.titleLarge),
            const SizedBox(height: 4),
            Text(meta, style: theme.textTheme.bodySmall?.copyWith(color: cs.onSurfaceVariant)),
            if (view.phase == UpdatePhase.available && offer.notes.isNotEmpty) ...[
              const SizedBox(height: 14),
              Container(
                decoration: BoxDecoration(
                  color: cs.surfaceContainerLow,
                  borderRadius: BorderRadius.circular(kRadius),
                  border: Border.all(color: cs.outlineVariant),
                ),
                constraints: BoxConstraints(maxHeight: MediaQuery.sizeOf(context).height * 0.36),
                child: SingleChildScrollView(
                  padding: const EdgeInsets.all(14),
                  child: MarkdownText(offer.notes),
                ),
              ),
            ],
            const SizedBox(height: 18),
            switch (view.phase) {
              UpdatePhase.downloading => _DownloadingBody(view: view, onCancel: notifier.cancelDownload),
              UpdatePhase.needsPermission => _PermissionBody(
                  onOpenSettings: () => unawaited(notifier.openInstallSettings()),
                  onCancel: () => Navigator.of(context).pop(),
                ),
              UpdatePhase.readyToInstall => _ReadyToInstallBody(
                  onInstall: () => unawaited(notifier.retryInstall()),
                  onClose: () => Navigator.of(context).pop(),
                ),
              UpdatePhase.error => _ErrorBody(
                  message: updateErrorMessage(l, view.error),
                  onRetry: () => unawaited(view.error?.kind == UpdateErrorKind.install ? notifier.retryInstall() : notifier.startUpdate()),
                  onOpenReleases: () => unawaited(openLink(offer.releaseUrl)),
                  onClose: () => Navigator.of(context).pop(),
                ),
              _ => _AvailableActions(
                  onUpdate: () => unawaited(notifier.startUpdate()),
                  onLater: () async {
                    await notifier.later();
                    if (context.mounted) Navigator.of(context).pop();
                  },
                  onSkip: () async {
                    await notifier.skip();
                    if (context.mounted) Navigator.of(context).pop();
                  },
                ),
            },
          ],
        ),
      ),
    );
  }
}

class _AvailableActions extends StatelessWidget {
  const _AvailableActions({required this.onUpdate, required this.onLater, required this.onSkip});

  final VoidCallback onUpdate;
  final VoidCallback onLater;
  final VoidCallback onSkip;

  @override
  Widget build(BuildContext context) {
    final l = AppLocalizations.of(context);
    final cs = Theme.of(context).colorScheme;
    return Column(
      mainAxisSize: MainAxisSize.min,
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        FilledButton(key: const ValueKey('update-now'), onPressed: onUpdate, child: Text(l.updateNow)),
        const SizedBox(height: 8),
        Row(
          children: [
            Expanded(
              child: OutlinedButton(key: const ValueKey('update-later'), onPressed: onLater, child: Text(l.later)),
            ),
            const SizedBox(width: 10),
            Expanded(
              child: TextButton(
                key: const ValueKey('update-skip'),
                style: TextButton.styleFrom(foregroundColor: cs.onSurfaceVariant),
                onPressed: onSkip,
                child: Text(l.updateSkip),
              ),
            ),
          ],
        ),
      ],
    );
  }
}

class _DownloadingBody extends StatelessWidget {
  const _DownloadingBody({required this.view, required this.onCancel});

  final UpdateView view;
  final VoidCallback onCancel;

  @override
  Widget build(BuildContext context) {
    final l = AppLocalizations.of(context);
    final cs = Theme.of(context).colorScheme;
    final p = view.progress;
    final label = p != null
        ? l.updateDownloading((p * 100).round(), formatUpdateBytes(view.received), formatUpdateBytes(view.total))
        : l.updateDownloadingUnknown(formatUpdateBytes(view.received));
    return Column(
      mainAxisSize: MainAxisSize.min,
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        ClipRRect(
          borderRadius: BorderRadius.circular(99),
          child: LinearProgressIndicator(value: p, minHeight: 6),
        ),
        const SizedBox(height: 10),
        Text(label, style: Theme.of(context).textTheme.bodySmall?.copyWith(color: cs.onSurfaceVariant)),
        const SizedBox(height: 14),
        OutlinedButton(key: const ValueKey('update-cancel'), onPressed: onCancel, child: Text(l.cancel)),
      ],
    );
  }
}

class _PermissionBody extends StatelessWidget {
  const _PermissionBody({required this.onOpenSettings, required this.onCancel});

  final VoidCallback onOpenSettings;
  final VoidCallback onCancel;

  @override
  Widget build(BuildContext context) {
    final l = AppLocalizations.of(context);
    final cs = Theme.of(context).colorScheme;
    return Column(
      mainAxisSize: MainAxisSize.min,
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Container(
          padding: const EdgeInsets.all(14),
          decoration: BoxDecoration(color: cs.primaryContainer.withValues(alpha: 0.55), borderRadius: BorderRadius.circular(kRadius)),
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Icon(Icons.security_rounded, size: 20, color: cs.onPrimaryContainer),
              const SizedBox(width: 10),
              Expanded(child: Text(l.updatePermissionNeeded, style: TextStyle(fontSize: 13.5, height: 1.45, color: cs.onPrimaryContainer))),
            ],
          ),
        ),
        const SizedBox(height: 16),
        FilledButton(key: const ValueKey('update-settings'), onPressed: onOpenSettings, child: Text(l.pushOpenSettings)),
        const SizedBox(height: 8),
        TextButton(key: const ValueKey('update-permission-cancel'), onPressed: onCancel, child: Text(l.cancel)),
      ],
    );
  }
}

class _ReadyToInstallBody extends StatelessWidget {
  const _ReadyToInstallBody({required this.onInstall, required this.onClose});

  final VoidCallback onInstall;
  final VoidCallback onClose;

  @override
  Widget build(BuildContext context) {
    final l = AppLocalizations.of(context);
    final cs = Theme.of(context).colorScheme;
    return Column(
      mainAxisSize: MainAxisSize.min,
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Text(l.updateReadyToInstall, style: Theme.of(context).textTheme.bodyMedium?.copyWith(color: cs.onSurfaceVariant)),
        const SizedBox(height: 16),
        FilledButton(key: const ValueKey('update-install'), onPressed: onInstall, child: Text(l.updateInstall)),
        const SizedBox(height: 8),
        TextButton(onPressed: onClose, child: Text(l.close)),
      ],
    );
  }
}

class _ErrorBody extends StatelessWidget {
  const _ErrorBody({required this.message, required this.onRetry, required this.onOpenReleases, required this.onClose});

  final String message;
  final VoidCallback onRetry;
  final VoidCallback onOpenReleases;
  final VoidCallback onClose;

  @override
  Widget build(BuildContext context) {
    final l = AppLocalizations.of(context);
    final cs = Theme.of(context).colorScheme;
    return Column(
      mainAxisSize: MainAxisSize.min,
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Container(
          padding: const EdgeInsets.all(14),
          decoration: BoxDecoration(color: cs.errorContainer, borderRadius: BorderRadius.circular(kRadius)),
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Icon(Icons.error_outline_rounded, size: 20, color: cs.onErrorContainer),
              const SizedBox(width: 10),
              Expanded(child: Text(message, style: TextStyle(fontSize: 13.5, height: 1.45, color: cs.onErrorContainer))),
            ],
          ),
        ),
        const SizedBox(height: 16),
        FilledButton(key: const ValueKey('update-retry'), onPressed: onRetry, child: Text(l.retry)),
        const SizedBox(height: 8),
        Row(
          children: [
            Expanded(
              child: OutlinedButton(key: const ValueKey('update-releases'), onPressed: onOpenReleases, child: Text(l.updateOpenReleases)),
            ),
            const SizedBox(width: 10),
            TextButton(onPressed: onClose, child: Text(l.close)),
          ],
        ),
      ],
    );
  }
}
