import 'dart:async';
import 'dart:convert';

import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:image_picker/image_picker.dart';
import 'package:material_ui/material_ui.dart';

import '../core/api.dart';
import '../core/chat_logic.dart';
import '../core/timeline.dart';
import '../l10n/app_localizations.dart';
import '../state/providers.dart';
import 'chat_widgets.dart';

/// At most this many images and file references a message carries (API.md: Images, File references).
const kMaxImages = 10;
const kMaxFiles = 10;

/// The image type of [bytes] by their first bytes, as the Host checks them: PNG, JPEG, WebP or GIF; null otherwise.
String? imageTypeOf(Uint8List bytes) {
  bool at(int i, List<int> sig) => bytes.length >= i + sig.length && [for (var k = 0; k < sig.length; k++) bytes[i + k] == sig[k]].every((x) => x);
  if (at(0, [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A])) return 'image/png';
  if (at(0, [0xFF, 0xD8, 0xFF])) return 'image/jpeg';
  if (at(0, [0x47, 0x49, 0x46, 0x38])) return 'image/gif';
  if (at(0, [0x52, 0x49, 0x46, 0x46]) && at(8, [0x57, 0x45, 0x42, 0x50])) return 'image/webp';
  return null;
}

/// The body of `POST images`.
Map<String, Object?> imageUploadBody(Uint8List bytes, String mediaType, String name) => {'mediaType': mediaType, 'data': base64Encode(bytes), if (name.isNotEmpty) 'name': name};

/// An image attached to the next message: uploaded as soon as it is picked (`POST images`), so the message only names it.
class _Attached {
  _Attached(this.key, this.bytes, this.name);

  final String key;
  final Uint8List bytes;
  final String name;

  /// 'uploading', 'ready' or 'error'.
  String status = 'uploading';
  ChatImage? image;
  String reason = '';
}

/// Sends what the composer holds: its words, the images uploaded, the files referenced. True when it went.
typedef ComposerSend = Future<bool> Function(String text, List<ChatImage> images, List<String> files);

/// The box at the bottom of a chat, a thread or a task: words, images from the photos or the camera, files of the
/// computer by their path, and the message being replied to above it.
class Composer extends ConsumerStatefulWidget {
  const Composer({
    super.key,
    required this.controller,
    required this.placeholder,
    required this.filesScope,
    required this.onSend,
    this.quote,
    this.onCancelQuote,
  });

  final TextEditingController controller;
  final String placeholder;

  /// What `GET files` searches: `bot=<id>` or `ticket=<id>`.
  final String filesScope;
  final ComposerSend onSend;
  final Message? quote;
  final VoidCallback? onCancelQuote;

  @override
  ConsumerState<Composer> createState() => _ComposerState();
}

class _ComposerState extends ConsumerState<Composer> {
  final List<_Attached> _images = [];
  final List<String> _files = [];
  int _keys = 0;
  bool _sending = false;

  @override
  void initState() {
    super.initState();
    widget.controller.addListener(_changed);
  }

  @override
  void didUpdateWidget(Composer old) {
    super.didUpdateWidget(old);
    if (!identical(old.controller, widget.controller)) {
      old.controller.removeListener(_changed);
      widget.controller.addListener(_changed);
    }
  }

  @override
  void dispose() {
    widget.controller.removeListener(_changed);
    super.dispose();
  }

  void _changed() => setState(() {});

  bool get _uploading => _images.any((i) => i.status == 'uploading');
  List<ChatImage> get _ready => [for (final i in _images) if (i.status == 'ready' && i.image != null) i.image!];
  bool get _canSend => !_sending && !_uploading && (widget.controller.text.trim().isNotEmpty || _ready.isNotEmpty || _files.isNotEmpty);

  void _say(String text) => ScaffoldMessenger.maybeOf(context)?.showSnackBar(SnackBar(content: Text(text)));

  Future<void> _send() async {
    if (!_canSend) return;
    final text = widget.controller.text.trim();
    final images = _ready;
    final files = [..._files];
    setState(() {
      _sending = true;
      widget.controller.clear();
      _images.clear();
      _files.clear();
    });
    try {
      await widget.onSend(text, images, files);
    } finally {
      if (mounted) setState(() => _sending = false);
    }
  }

  Future<void> _attach() async {
    final l = AppLocalizations.of(context);
    final choice = await showModalBottomSheet<String>(
      context: context,
      showDragHandle: true,
      builder: (sheet) => SafeArea(
        child: Column(mainAxisSize: MainAxisSize.min, children: [
          ListTile(leading: const Icon(Icons.photo_library_outlined), title: Text(l.attachPhotos), onTap: () => Navigator.pop(sheet, 'photos')),
          ListTile(leading: const Icon(Icons.photo_camera_outlined), title: Text(l.attachCamera), onTap: () => Navigator.pop(sheet, 'camera')),
          ListTile(
            leading: const Icon(Icons.description_outlined),
            title: Text(l.attachFile),
            subtitle: Text(l.attachFileHint),
            onTap: () => Navigator.pop(sheet, 'file'),
          ),
        ]),
      ),
    );
    if (!mounted || choice == null) return;
    if (choice == 'file') return _pickFile();
    await _pickImages(camera: choice == 'camera');
  }

  Future<void> _pickImages({required bool camera}) async {
    final l = AppLocalizations.of(context);
    final room = kMaxImages - _images.length;
    if (room <= 0) return _say(l.tooManyImages);
    final picker = ImagePicker();
    List<XFile> picked;
    try {
      // Re-encoded at a sane size: a photo of the phone's (HEIC, 48 MP) becomes a JPEG the Host takes.
      if (camera) {
        final x = await picker.pickImage(source: ImageSource.camera, maxWidth: 2560, maxHeight: 2560, imageQuality: 85);
        picked = x == null ? const [] : [x];
      } else if (room == 1) {
        final x = await picker.pickImage(source: ImageSource.gallery, maxWidth: 2560, maxHeight: 2560, imageQuality: 85);
        picked = x == null ? const [] : [x];
      } else {
        picked = await picker.pickMultiImage(maxWidth: 2560, maxHeight: 2560, imageQuality: 85, limit: room);
      }
    } on PlatformException catch (e) {
      if (mounted) _say(e.code.contains('camera') ? l.cameraDenied : l.photosDenied);
      return;
    }
    if (!mounted) return;
    if (picked.length > room) {
      _say(l.tooManyImages);
      picked = picked.take(room).toList();
    }
    for (final x in picked) {
      final bytes = await x.readAsBytes();
      if (!mounted) return;
      final a = _Attached('a${_keys++}', bytes, x.name);
      setState(() => _images.add(a));
      unawaited(_upload(a));
    }
  }

  Future<void> _upload(_Attached a) async {
    final l = AppLocalizations.of(context);
    final type = imageTypeOf(a.bytes);
    final api = ref.read(currentLinkProvider)?.api;
    void done(String status, {ChatImage? image, String reason = ''}) {
      if (!mounted) return;
      setState(() {
        a.status = status;
        a.image = image;
        a.reason = reason;
      });
    }

    if (type == null) return done('error', reason: l.imageUnsupported);
    if (api == null) return done('error', reason: l.imageFailed);
    try {
      final r = await api.post('images', imageUploadBody(a.bytes, type, a.name), timeout: const Duration(minutes: 3));
      final image = ChatImage.parse(r['image']);
      if (r['ok'] == true && image != null) return done('ready', image: image);
      done('error', reason: r['reason'] is String && (r['reason'] as String).isNotEmpty ? r['reason'] as String : l.imageFailed);
    } on ApiException {
      done('error', reason: l.imageFailed);
    }
  }

  Future<void> _pickFile() async {
    final l = AppLocalizations.of(context);
    if (_files.length >= kMaxFiles) return _say(l.tooManyFiles);
    final path = await showModalBottomSheet<String>(
      context: context,
      isScrollControlled: true,
      useSafeArea: true,
      showDragHandle: true,
      builder: (_) => FilePickerSheet(scope: widget.filesScope),
    );
    if (!mounted || path == null || _files.contains(path)) return;
    setState(() => _files.add(path));
  }

  @override
  Widget build(BuildContext context) {
    final l = AppLocalizations.of(context);
    final cs = Theme.of(context).colorScheme;
    final s = ref.watch(botsProvider.select((v) => v.state));
    final quote = widget.quote;
    return Material(
      color: cs.surface,
      child: SafeArea(
        top: false,
        child: Container(
          decoration: BoxDecoration(border: Border(top: BorderSide(color: cs.outlineVariant.withValues(alpha: 0.6)))),
          padding: const EdgeInsets.fromLTRB(6, 6, 8, 6),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              if (quote != null)
                Padding(
                  padding: const EdgeInsets.fromLTRB(8, 0, 0, 6),
                  child: Row(children: [
                    Icon(Icons.reply, size: 16, color: cs.primary),
                    const SizedBox(width: 6),
                    Text(l.replyingTo(partyOf(l, s, quote.from).name), style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 12.5)),
                    const SizedBox(width: 6),
                    Expanded(child: Text(excerpt(quote.text, 80), maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(fontSize: 12.5, color: cs.onSurfaceVariant))),
                    IconButton(visualDensity: VisualDensity.compact, iconSize: 18, tooltip: l.cancelReply, icon: const Icon(Icons.close), onPressed: widget.onCancelQuote),
                  ]),
                ),
              if (_images.isNotEmpty || _files.isNotEmpty)
                SizedBox(
                  height: 64,
                  child: ListView(
                    scrollDirection: Axis.horizontal,
                    padding: const EdgeInsets.only(left: 6, bottom: 6),
                    children: [
                      for (final a in _images) _ImageThumb(a: a, onRemove: () => setState(() => _images.remove(a))),
                      for (final f in _files)
                        Padding(
                          padding: const EdgeInsets.only(right: 6),
                          child: InputChip(
                            avatar: const Icon(Icons.insert_drive_file_outlined, size: 16),
                            label: ConstrainedBox(constraints: const BoxConstraints(maxWidth: 180), child: Text(f.split('/').last, overflow: TextOverflow.ellipsis)),
                            tooltip: f,
                            onDeleted: () => setState(() => _files.remove(f)),
                          ),
                        ),
                    ],
                  ),
                ),
              Row(
                crossAxisAlignment: CrossAxisAlignment.end,
                children: [
                  IconButton(icon: const Icon(Icons.add_circle_outline), tooltip: l.attachPhotos, onPressed: _attach),
                  Expanded(
                    child: TextField(
                      key: const ValueKey('composer-field'),
                      controller: widget.controller,
                      minLines: 1,
                      maxLines: 6,
                      textCapitalization: TextCapitalization.sentences,
                      keyboardType: TextInputType.multiline,
                      decoration: InputDecoration(
                        hintText: widget.placeholder,
                        isDense: true,
                        filled: true,
                        fillColor: cs.surfaceContainerHighest.withValues(alpha: 0.6),
                        contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
                        border: OutlineInputBorder(borderRadius: BorderRadius.circular(20), borderSide: BorderSide.none),
                      ),
                    ),
                  ),
                  const SizedBox(width: 6),
                  IconButton.filled(
                    key: const ValueKey('composer-send'),
                    tooltip: l.send,
                    icon: _sending ? const SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2)) : const Icon(Icons.arrow_upward),
                    onPressed: _canSend ? _send : null,
                  ),
                ],
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _ImageThumb extends StatelessWidget {
  const _ImageThumb({required this.a, required this.onRemove});

  final _Attached a;
  final VoidCallback onRemove;

  @override
  Widget build(BuildContext context) {
    final l = AppLocalizations.of(context);
    final cs = Theme.of(context).colorScheme;
    return Padding(
      padding: const EdgeInsets.only(right: 8),
      child: Tooltip(
        message: a.status == 'error' ? a.reason : (a.status == 'uploading' ? l.uploading : a.name),
        child: Stack(
          clipBehavior: Clip.none,
          children: [
            ClipRRect(
              borderRadius: BorderRadius.circular(8),
              child: SizedBox(
                width: 56,
                height: 56,
                child: Stack(fit: StackFit.expand, children: [
                  Image.memory(a.bytes, fit: BoxFit.cover, cacheWidth: 168, errorBuilder: (_, _, _) => Container(color: cs.surfaceContainerHighest)),
                  if (a.status == 'uploading') Container(color: Colors.black38, alignment: Alignment.center, child: const SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white))),
                  if (a.status == 'error') Container(color: cs.error.withValues(alpha: 0.55), alignment: Alignment.center, child: const Icon(Icons.error_outline, color: Colors.white)),
                ]),
              ),
            ),
            Positioned(
              right: -6,
              top: -6,
              child: GestureDetector(
                onTap: onRemove,
                child: Semantics(
                  label: l.removeAttachment,
                  child: Container(
                    decoration: BoxDecoration(color: cs.inverseSurface, shape: BoxShape.circle),
                    padding: const EdgeInsets.all(2),
                    child: Icon(Icons.close, size: 13, color: cs.onInverseSurface),
                  ),
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

/// Searches the files of the conversation's folder on the computer (`GET files`), or a full path pasted in; returns
/// what `send` takes for the one picked.
class FilePickerSheet extends ConsumerStatefulWidget {
  const FilePickerSheet({super.key, required this.scope});

  final String scope;

  @override
  ConsumerState<FilePickerSheet> createState() => _FilePickerSheetState();
}

class _FilePickerSheetState extends ConsumerState<FilePickerSheet> {
  final _q = TextEditingController();
  Timer? _debounce;
  FilesAnswer? _answer;
  bool _failed = false;
  bool _busy = false;
  int _asked = 0;

  @override
  void initState() {
    super.initState();
    unawaited(_search());
  }

  @override
  void dispose() {
    _debounce?.cancel();
    _q.dispose();
    super.dispose();
  }

  void _changed(String _) {
    _debounce?.cancel();
    _debounce = Timer(const Duration(milliseconds: 300), () => unawaited(_search()));
  }

  Future<void> _search() async {
    final api = ref.read(currentLinkProvider)?.api;
    if (api == null) return setState(() => _failed = true);
    final n = ++_asked;
    setState(() => _busy = true);
    try {
      final a = FilesAnswer.parse(await api.get('files?${widget.scope}&q=${Uri.encodeQueryComponent(_q.text.trim())}'));
      if (!mounted || n != _asked) return;
      setState(() {
        _answer = a;
        _failed = a == null;
        _busy = false;
      });
    } on ApiException {
      if (!mounted || n != _asked) return;
      setState(() {
        _failed = true;
        _busy = false;
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final l = AppLocalizations.of(context);
    final cs = Theme.of(context).colorScheme;
    final a = _answer;
    return Padding(
      padding: EdgeInsets.only(bottom: MediaQuery.viewInsetsOf(context).bottom),
      child: SizedBox(
        height: MediaQuery.sizeOf(context).height * 0.75,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Padding(
              padding: const EdgeInsets.fromLTRB(16, 0, 16, 8),
              child: TextField(
                controller: _q,
                autofocus: true,
                autocorrect: false,
                onChanged: _changed,
                decoration: InputDecoration(
                  prefixIcon: const Icon(Icons.search),
                  hintText: l.filePickerSearch,
                  isDense: true,
                  border: const OutlineInputBorder(),
                  suffixIcon: _busy ? const Padding(padding: EdgeInsets.all(12), child: SizedBox(width: 16, height: 16, child: CircularProgressIndicator(strokeWidth: 2))) : null,
                ),
              ),
            ),
            if (a != null)
              Padding(
                padding: const EdgeInsets.fromLTRB(16, 0, 16, 6),
                child: Text(l.filePickerIn(a.root), maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(fontSize: 12, color: cs.outline)),
              ),
            Expanded(
              child: _failed
                  ? Center(child: Text(l.filePickerFailed, style: TextStyle(color: cs.error)))
                  : a == null
                      ? const Center(child: CircularProgressIndicator())
                      : a.files.isEmpty
                          ? Center(child: Text(l.filePickerEmpty, style: TextStyle(color: cs.outline)))
                          : ListView(
                              children: [
                                for (final f in a.files)
                                  ListTile(
                                    dense: true,
                                    leading: const Icon(Icons.insert_drive_file_outlined),
                                    title: Text(f.split('/').last, maxLines: 1, overflow: TextOverflow.ellipsis),
                                    subtitle: f.contains('/') ? Text(f, maxLines: 1, overflow: TextOverflow.ellipsis) : null,
                                    onTap: () => Navigator.pop(context, a.reference(f)),
                                  ),
                                if (a.truncated) Padding(padding: const EdgeInsets.all(16), child: Text(l.filePickerMore, textAlign: TextAlign.center, style: TextStyle(fontSize: 12.5, color: cs.outline))),
                              ],
                            ),
            ),
          ],
        ),
      ),
    );
  }
}
