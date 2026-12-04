// Tasks and what waits for the person (API.md: Tasks, Routes, Questions and approvals).

import 'json.dart';
import 'models.dart';
import 'timeline.dart';

/// Stages that need the person, and those that are over (the panel's `NEEDS_YOU` and `FINISHED`).
const kNeedsYou = ['question', 'failed', 'stalled'];
const kFinished = ['done', 'stopped'];
const kReportStatuses = ['progress', 'done', 'blocked', 'question'];

/// `TicketRow`: a task in a list.
class TicketRow {
  const TicketRow({
    required this.id,
    required this.title,
    required this.botId,
    required this.stage,
    this.requesterBot = '',
    this.via = '',
    this.board = false,
    this.createdAt = 0,
    this.updatedAt = 0,
    this.lastReportStatus = '',
    this.lastReportPreview = '',
    this.activity,
    this.asking = false,
    this.askingApproval = false,
  });

  final String id;
  final String title;
  final String botId;

  /// `failed`, `question`, `stalled`, `queued`, `working`, `done` or `stopped`.
  final String stage;

  /// The bot that asked for it; empty when the person did (or handed it out from the board).
  final String requesterBot;
  final String via;
  final bool board;
  final int createdAt;
  final int updatedAt;
  final String lastReportStatus;
  final String lastReportPreview;
  final Activity? activity;

  /// Its conversation waits for the person's answer to a question (or approval).
  final bool asking;
  final bool askingApproval;

  bool get open => !kFinished.contains(stage);

  /// Retried from the panel: one that failed, got stuck or was stopped.
  bool get canRetry => const ['failed', 'stalled', 'stopped'].contains(stage);

  static TicketRow? parse(Object? v) {
    final m = jMap(v);
    final id = jStr(m['id']);
    if (id.isEmpty) return null;
    final r = jMap(m['requester']);
    final last = jMap(m['lastReport']);
    return TicketRow(
      id: id,
      title: jStr(m['title']),
      botId: jStr(m['botId']),
      stage: jStr(m['stage']),
      requesterBot: jTrue(m['board']) || r['kind'] == 'user' ? '' : jStr(r['botId']),
      via: jStr(m['via']),
      board: jTrue(m['board']),
      createdAt: jMs(m['createdAt']),
      updatedAt: jMs(m['updatedAt'] ?? m['createdAt']),
      lastReportStatus: jStr(last['status']),
      lastReportPreview: jStr(last['preview']),
      activity: Activity.parse(m['activity']),
      asking: jTrue(m['asking']),
      askingApproval: jTrue(m['askingApproval']),
    );
  }
}

class TaskReport {
  const TaskReport({required this.at, required this.status, required this.text, this.files = const []});

  final int at;
  final String status;
  final String text;
  final List<Delivered> files;
}

/// `TicketView`: one task, as its page shows it.
class TicketView {
  const TicketView({
    required this.row,
    this.text = '',
    this.reports = const [],
    this.error = '',
    this.ended = false,
    this.archived = false,
    this.sessionId = '',
    this.running = false,
    this.images = const [],
    this.files = const [],
  });

  final TicketRow row;
  final String text;

  /// Oldest first.
  final List<TaskReport> reports;
  final String error;
  final bool ended;
  final bool archived;
  final String sessionId;
  final bool running;
  final List<ChatImage> images;
  final List<FileRef> files;

  String get id => row.id;
  bool get open => row.open && !ended;

  static TicketView? parse(Object? v) {
    final row = TicketRow.parse(v);
    if (row == null) return null;
    final m = jMap(v);
    final reports = [
      for (final r in jList(m['reports']))
        if (r is Map) TaskReport(at: jMs(r['at']), status: jStr(r['status']), text: jStr(r['text']), files: Delivered.list(r['files'])),
    ]..sort((a, b) => a.at.compareTo(b.at));
    return TicketView(
      row: row,
      text: jStr(m['text']),
      reports: reports,
      error: jStr(m['error']),
      ended: m['ended'] is Map,
      archived: m['archivedAt'] != null || jTrue(m['archived']),
      sessionId: jStr(m['sessionId']),
      running: jTrue(m['running']),
      images: ChatImage.list(m['images']),
      files: FileRef.list(m['files']),
    );
  }
}

class AskOption {
  const AskOption(this.label, [this.description = '']);

  final String label;
  final String description;
}

class AskQuestion {
  const AskQuestion({required this.id, required this.question, this.header = '', this.detail = '', this.options = const [], this.multiSelect = false});

  final String id;
  final String question;
  final String header;
  final String detail;
  final List<AskOption> options;
  final bool multiSelect;
}

/// A question or an approval waiting in a bot's conversation (`state.asks`).
class Ask {
  const Ask({
    required this.id,
    required this.botId,
    required this.sessionId,
    required this.questions,
    this.ticketId = '',
    this.at = 0,
    this.native = false,
    this.continued = false,
    this.approvalTool,
    this.approvalDisplay = const {},
  });

  final String id;
  final String botId;
  final String sessionId;
  final String ticketId;
  final int at;

  /// Answered in the conversation only (an approval aside, which is decided here too).
  final bool native;

  /// It timed out and the bot went on; an answer still reaches it.
  final bool continued;
  final List<AskQuestion> questions;

  /// The tool waiting for approval; null for questions.
  final String? approvalTool;

  /// The approval's words by language (`displayReason`).
  final Map<String, String> approvalDisplay;

  bool get isApproval => approvalTool != null;

  /// Can be answered with options and words here: not a native question.
  bool get answerable => !native;

  /// One single-choice question: a tap on an option answers it.
  bool get quick => !native && questions.length == 1 && !questions.first.multiSelect;

  /// The approval in [lang], else English, else the question.
  String approvalText(String lang, AskQuestion q) {
    final t = approvalDisplay[lang] ?? '';
    if (t.isNotEmpty) return t;
    final en = approvalDisplay['en'] ?? '';
    return en.isNotEmpty ? en : q.question;
  }

  static Ask? parse(Object? v) {
    final m = jMap(v);
    final id = jStr(m['id']);
    if (id.isEmpty || m['questions'] is! List) return null;
    final questions = <AskQuestion>[
      for (final q in jList(m['questions']))
        if (q is Map && q['id'] is String)
          AskQuestion(
            id: q['id'] as String,
            question: jStr(q['question']),
            header: jStr(q['header']),
            detail: jStr(q['detail']),
            multiSelect: jTrue(q['multiSelect']),
            options: [
              for (final o in jList(q['options']))
                if (o is Map && o['label'] is String) AskOption(o['label'] as String, jStr(o['description'])),
            ],
          ),
    ];
    final approval = m['approval'] is Map ? jMap(m['approval']) : null;
    return Ask(
      id: id,
      botId: jStr(m['botId']),
      sessionId: jStr(m['sessionId']),
      ticketId: jStr(m['ticketId']),
      at: jMs(m['at']),
      native: jTrue(m['native']),
      continued: jTrue(m['continued']),
      questions: questions,
      approvalTool: approval == null ? null : jStr(approval['tool']),
      approvalDisplay: {for (final e in jMap(approval?['display']).entries) if (e.value is String) e.key: e.value as String},
    );
  }
}

/// What the person picked for one question: options, and words of their own.
class AskPick {
  const AskPick({this.selected = const [], this.custom = ''});

  final List<String> selected;
  final String custom;

  bool get filled => selected.isNotEmpty || custom.trim().isNotEmpty;

  /// [label] chosen: toggled in a multiple choice, the only one in a single choice (which drops own words).
  AskPick choose(AskQuestion q, String label) => q.multiSelect
      ? AskPick(selected: selected.contains(label) ? [...selected.where((x) => x != label)] : [...selected, label], custom: custom)
      : AskPick(selected: [label]);

  /// Own words typed: in a single choice they replace the option picked.
  AskPick typed(AskQuestion q, String text) => AskPick(selected: q.multiSelect ? selected : const [], custom: text);
}

/// The body of `POST asks/<id>/answer` for questions: one item per question, `{ id, selected, custom? }`. Null while one
/// is unanswered (the Host refuses that).
Map<String, Object?>? askAnswerBody(Ask ask, Map<String, AskPick> picks) {
  final answers = <Map<String, Object?>>[];
  for (final q in ask.questions) {
    final p = picks[q.id] ?? const AskPick();
    if (!p.filled) return null;
    final custom = p.custom.trim();
    answers.add({'id': q.id, 'selected': p.selected, if (custom.isNotEmpty) 'custom': custom});
  }
  return {'answers': answers};
}

/// The body of `POST asks/<id>/answer` for an approval.
Map<String, Object?> approvalBody({required bool allow}) => {'outcome': allow ? 'allowed-once' : 'rejected'};
