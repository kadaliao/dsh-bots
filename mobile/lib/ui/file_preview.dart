import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';
import 'package:share_plus/share_plus.dart';

import '../l10n/app_localizations.dart';
import 'chat_widgets.dart';

/// How the app shows a file: Markdown, text and pictures on a page of its own; anything else (PDF, Office, video, …)
/// in the system's viewer: Quick Look inside the app on iOS, the app that opens that type on Android.
enum PreviewKind { markdown, text, image, system }

const _markdown = {'md', 'markdown', 'mdown', 'mkd'};
const _images = {'png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp'};
const _text = {
  'txt', 'text', 'log', 'json', 'jsonl', 'ndjson', 'yaml', 'yml', 'toml', 'ini', 'conf', 'cfg', 'env', 'properties',
  'xml', 'plist', 'csv', 'tsv', 'srt', 'vtt', 'tex', 'rst', 'org', 'adoc',
  'js', 'mjs', 'cjs', 'jsx', 'ts', 'tsx', 'vue', 'svelte', 'css', 'scss', 'less', 'py', 'rb', 'go', 'rs', 'java', 'kt',
  'kts', 'gradle', 'swift', 'dart', 'c', 'h', 'cc', 'cpp', 'hpp', 'm', 'mm', 'cs', 'php', 'lua', 'r', 'pl', 'sql',
  'sh', 'bash', 'zsh', 'fish', 'ps1', 'bat', 'diff', 'patch', 'graphql', 'proto',
};
const _textNames = {'dockerfile', 'makefile', 'license', 'readme', 'changelog', 'procfile', 'gemfile'};

/// Bigger than this, text is the system viewer's: a page of the app would be slow to lay it out.
const int previewTextLimit = 2 * 1024 * 1024;

/// Bigger than this, Markdown shows as its text.
const int previewMarkdownLimit = 512 * 1024;

String _extOf(String name) {
  final n = name.toLowerCase();
  final dot = n.lastIndexOf('.');
  return dot <= 0 ? '' : n.substring(dot + 1);
}

/// What the app does with a file named [name], by its name alone; null when the name does not say (no known
/// extension): then its bytes do ([previewKindOfBytes]).
PreviewKind? previewKindOfName(String name, {required bool ios}) {
  final ext = _extOf(name);
  if (_markdown.contains(ext)) return PreviewKind.markdown;
  if (_images.contains(ext)) return PreviewKind.image;
  // Quick Look shows a table; Android has no viewer of its own for it.
  if ((ext == 'csv' || ext == 'tsv') && ios) return PreviewKind.system;
  if (_text.contains(ext)) return PreviewKind.text;
  if (ext.isEmpty && _textNames.contains(name.toLowerCase())) return PreviewKind.text;
  if (ext.isEmpty) return null;
  return PreviewKind.system;
}

/// Text when the first bytes are UTF-8 with no NUL in them, else the system viewer's.
PreviewKind previewKindOfBytes(List<int> head) {
  if (head.contains(0)) return PreviewKind.system;
  // A character cut at the end of the sample (up to 3 of its bytes) is not a reason to call it binary.
  for (var cut = 0; cut < 4 && cut < head.length; cut++) {
    try {
      utf8.decode(head.sublist(0, head.length - cut));
      return PreviewKind.text;
    } on FormatException {
      // Try without one more byte at the end.
    }
  }
  return PreviewKind.system;
}

Future<PreviewKind> previewKindOf(File file, String name, {required bool ios}) async {
  var kind = previewKindOfName(name, ios: ios);
  if (kind == null) {
    final raf = await file.open();
    try {
      kind = previewKindOfBytes(await raf.read(8192));
    } finally {
      await raf.close();
    }
  }
  if (kind == PreviewKind.text || kind == PreviewKind.markdown) {
    final size = await file.length();
    if (size > previewTextLimit) return PreviewKind.system;
    if (kind == PreviewKind.markdown && size > previewMarkdownLimit) return PreviewKind.text;
  }
  return kind;
}

const _channel = MethodChannel('dshbots/files');

/// Shows [file] (named [name]) on this phone: a page of the app for Markdown, text and pictures, the system's viewer
/// for the rest; the share sheet when nothing here can show it. [origin]: where the share sheet points (iPad).
Future<void> previewFile(BuildContext context, File file, {required String name, Rect? origin}) async {
  final ios = Theme.of(context).platform == TargetPlatform.iOS;
  final kind = await previewKindOf(file, name, ios: ios);
  if (!context.mounted) return;
  if (kind != PreviewKind.system) {
    await Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => FilePreviewPage(file: file, name: name, kind: kind)));
    return;
  }
  var shown = false;
  try {
    shown = await _channel.invokeMethod<bool>('preview', {'path': file.path, 'name': name}) ?? false;
  } on PlatformException {
    shown = false;
  } on MissingPluginException {
    shown = false;
  }
  if (!shown) await shareFile(file, origin: origin);
}

Future<void> shareFile(File file, {Rect? origin}) => SharePlus.instance.share(ShareParams(files: [XFile(file.path)], sharePositionOrigin: origin));

/// A handed-over file the app shows itself: Markdown as it reads, text and code as they are, a picture to zoom. The
/// share button saves it or sends it on.
class FilePreviewPage extends StatefulWidget {
  const FilePreviewPage({super.key, required this.file, required this.name, required this.kind});

  final File file;
  final String name;
  final PreviewKind kind;

  @override
  State<FilePreviewPage> createState() => _FilePreviewPageState();
}

class _FilePreviewPageState extends State<FilePreviewPage> {
  late final Future<String>? _text = widget.kind == PreviewKind.image
      ? null
      : widget.file.readAsBytes().then((b) => utf8.decode(b, allowMalformed: true));
  final _shareKey = GlobalKey();

  Rect? _origin() {
    final box = _shareKey.currentContext?.findRenderObject() as RenderBox?;
    return box == null ? null : box.localToGlobal(Offset.zero) & box.size;
  }

  @override
  Widget build(BuildContext context) {
    final l = AppLocalizations.of(context);
    final cs = Theme.of(context).colorScheme;
    final dark = widget.kind == PreviewKind.image;
    return Scaffold(
      backgroundColor: dark ? Colors.black : cs.surfaceContainerLowest,
      appBar: AppBar(
        backgroundColor: dark ? Colors.black : cs.surfaceContainerLowest,
        foregroundColor: dark ? Colors.white : null,
        title: Text(widget.name, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w600)),
        actions: [
          IconButton(
            key: _shareKey,
            tooltip: l.deliveredShare,
            icon: Icon(Theme.of(context).platform == TargetPlatform.iOS ? Icons.ios_share : Icons.share_outlined),
            onPressed: () => unawaited(shareFile(widget.file, origin: _origin())),
          ),
        ],
      ),
      body: switch (widget.kind) {
        PreviewKind.image => InteractiveViewer(
            maxScale: 6,
            child: Center(
              child: Image.file(
                widget.file,
                fit: BoxFit.contain,
                errorBuilder: (_, _, _) => const Icon(Icons.broken_image_outlined, color: Colors.white54, size: 48),
              ),
            ),
          ),
        _ => FutureBuilder<String>(
            future: _text,
            builder: (context, snap) {
              if (snap.hasError) return Center(child: Text(l.deliveredSaveFailed));
              final text = snap.data;
              if (text == null) return const Center(child: CircularProgressIndicator());
              return widget.kind == PreviewKind.markdown ? _MarkdownBody(text: text) : _TextBody(text: text);
            },
          ),
      },
    );
  }
}

class _MarkdownBody extends StatelessWidget {
  const _MarkdownBody({required this.text});

  final String text;

  @override
  Widget build(BuildContext context) => SelectionArea(
        child: ListView(
          padding: const EdgeInsets.fromLTRB(18, 12, 18, 32),
          children: [MarkdownText(text, style: Theme.of(context).textTheme.bodyLarge?.copyWith(fontSize: 15.5))],
        ),
      );
}

/// Text and code as they are, in a fixed-width face, laid out a few hundred lines at a time.
class _TextBody extends StatelessWidget {
  const _TextBody({required this.text});

  final String text;

  static const _linesPerPart = 200;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final lines = const LineSplitter().convert(text);
    final parts = <String>[
      for (var i = 0; i < lines.length; i += _linesPerPart) lines.sublist(i, i + _linesPerPart > lines.length ? lines.length : i + _linesPerPart).join('\n'),
    ];
    final style = TextStyle(
      fontFamily: theme.platform == TargetPlatform.iOS ? 'Menlo' : 'monospace',
      fontSize: 12.5,
      height: 1.45,
      color: theme.colorScheme.onSurface,
    );
    return SelectionArea(
      child: ListView.builder(
        padding: const EdgeInsets.fromLTRB(14, 10, 14, 32),
        itemCount: parts.length,
        itemBuilder: (context, i) => Text(parts[i], style: style),
      ),
    );
  }
}
