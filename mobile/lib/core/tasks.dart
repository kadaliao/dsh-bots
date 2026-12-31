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
    this.triage = false,
    this.moot = false,
    this.parentId = '',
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

  /// It is blocked, failed or stuck, and the bot that handed it out (a sub-task's parent task) deals with that: not the person's.
  final bool triage;

  /// It is blocked, failed or stuck, but what it was for is over: nobody needs to deal with it.
  final bool moot;

  /// The task that handed it on, among a card's sub-tasks (`NeedView.subtasks`); empty in other lists.
  final String parentId;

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
      triage: jTrue(m['triage']),
      moot: jTrue(m['moot']),
      parentId: jStr(m['parentId']),
    );
  }
}

class TaskReport {
  const TaskReport({
    required this.at,
    required this.status,
    required this.text,
    this.files = const [],
    this.askKey,
    this.question = '',
    this.waiting = false,
    this.answered = false,
    this.options = const [],
    this.multiSelect = false,
    this.answeredAt = 0,
    this.answer,
  });

  final int at;
  final String status;
  final String text;
  final List<Delivered> files;

  /// The key it asks for.
  final AskKey? askKey;

  /// What a question asks, in a line; '' unless its bot named it. [text] starts with it.
  final String question;

  /// How a question stands (Bots 0.43): it waits for the person, or was answered. Neither when its task ended first.
  final bool waiting;
  final bool answered;

  /// The answers a question offers.
  final List<AskOption> options;
  final bool multiSelect;

  /// What answered it, and when (Bots 0.43); null for one answered before Bots kept that.
  final int answeredAt;
  final TaskAnswer? answer;

  /// [text] without the line it asks: the background.
  String get background {
    final t = text.trim();
    return question.isNotEmpty && t.startsWith(question) ? t.substring(question.length).trim() : t;
  }

  static TaskReport? parse(Object? v) {
    if (v is! Map) return null;
    final r = jMap(v);
    return TaskReport(
      at: jMs(r['at']),
      status: jStr(r['status']),
      text: jStr(r['text']),
      files: Delivered.list(r['files']),
      askKey: AskKey.parse(r['askKey']),
      question: jStr(r['question']).trim(),
      waiting: jTrue(r['waiting']),
      answered: jTrue(r['answered']),
      options: AskOption.list(r['options']),
      multiSelect: jTrue(r['multiSelect']),
      answeredAt: jMs(r['answeredAt']),
      answer: TaskAnswer.parse(r['answer']),
    );
  }

  TaskReport asWaiting() => TaskReport(at: at, status: status, text: text, files: files, askKey: askKey, question: question, waiting: true, options: options, multiSelect: multiSelect);
}

/// What answered a task's question: the person's words, or those of the bot that asked for the work.
class TaskAnswer {
  const TaskAnswer({this.botId = '', this.via = '', this.who = '', this.text = '', this.images = const [], this.files = const []});

  /// The bot that answered; '' for the person.
  final String botId;
  final String via;
  final String who;
  final String text;
  final List<ChatImage> images;
  final List<FileRef> files;

  static TaskAnswer? parse(Object? v) {
    if (v is! Map) return null;
    final m = jMap(v);
    return TaskAnswer(
      botId: m['by'] == 'bot' ? jStr(m['botId']) : '',
      via: jStr(m['via']),
      who: jStr(m['who']),
      text: jStr(m['text']),
      images: ChatImage.list(m['images']),
      files: FileRef.list(m['files']),
    );
  }
}

/// A model a task runs on, or may run on ([when]: what it is for).
class TaskModel {
  const TaskModel({required this.provider, required this.model, this.when = ''});

  final String provider;
  final String model;
  final String when;

  /// `provider::model`, as `tickets/<id>/retry` takes it.
  String get key => '$provider::$model';

  static TaskModel? parse(Object? v) {
    final m = jMap(v);
    final model = jStr(m['model']);
    return model.isEmpty ? null : TaskModel(provider: jStr(m['provider']), model: model, when: jStr(m['when']).trim());
  }
}

/// A task that went on with the bot's fallback model after its own failed.
class TaskFallback {
  const TaskFallback({required this.to, this.from = '', this.error = ''});

  final String to;

  /// The model that failed; '' for the bot's own.
  final String from;
  final String error;

  static TaskFallback? parse(Object? v) {
    final m = jMap(v);
    final to = jStr(jMap(m['to'])['model']);
    return to.isEmpty ? null : TaskFallback(to: to, from: jStr(jMap(m['from'])['model']), error: jStr(m['error']));
  }
}

/// The SOP a task goes by, as it was when the task was opened.
class TaskSop {
  const TaskSop({required this.id, required this.name, required this.steps});

  final String id;
  final String name;
  final String steps;

  static TaskSop? parse(Object? v) {
    final m = jMap(v);
    final steps = jStr(m['steps']);
    return steps.trim().isEmpty ? null : TaskSop(id: jStr(m['id']), name: jStr(m['name']), steps: steps);
  }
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
    this.parentId = '',
    this.children = const [],
    this.need,
    this.threads = const [],
    this.runs = const [],
    this.usage = const TaskUsage(),
    this.via = '',
    this.who = '',
    this.runsOn,
    this.model,
    this.taskModels = const [],
    this.fallback,
    this.sop,
    this.toolsAllowed = false,
  });

  final TicketRow row;
  final String text;

  /// The model it runs on, and the one chosen for it (null: its bot's own); from Bots 0.48.
  final TaskModel? runsOn;
  final TaskModel? model;

  /// The models its bot's tasks may run on.
  final List<TaskModel> taskModels;
  final TaskFallback? fallback;
  final TaskSop? sop;

  /// The person allowed all its tool calls until it ends.
  final bool toolsAllowed;

  /// What a retry may run on: the model it has now is kept in the list when the bot no longer offers it.
  List<TaskModel> get retryModels {
    final seen = <String>{};
    return [
      for (final m in [if (model != null && !taskModels.any((t) => t.key == model!.key)) model!, ...taskModels])
        if (seen.add(m.key)) m,
    ];
  }

  /// The questions that wait for the person, oldest first.
  List<TaskReport> get waiting => [for (final r in reports) if (r.waiting) r];

  /// The task that opened it, when it is a sub-task.
  final String parentId;
  final List<String> children;

  /// The card it counts toward.
  final TaskNeed? need;
  final List<TaskThread> threads;

  /// Its turns, oldest first.
  final List<TaskRun> runs;

  /// Every call made for it (its memory summary included).
  final TaskUsage usage;

  /// Where it came from: a chat app (`telegram`, …), `schedule`, `github`; '' for the panel.
  final String via;
  final String who;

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
        ?TaskReport.parse(r),
    ]..sort((a, b) => a.at.compareTo(b.at));
    // Before Bots 0.43 a question did not say that it waits: the task did, while the question was its latest report.
    if (row.stage == 'question' && reports.isNotEmpty && reports.last.status == 'question' && !reports.last.answered && !reports.any((r) => r.waiting)) {
      reports.last = reports.last.asWaiting();
    }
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
      parentId: jStr(m['parentId']),
      children: [
        for (final c in jList(m['children']))
          if (c is String && c.isNotEmpty) c else if (jStr(jMap(c)['id']).isNotEmpty) jStr(jMap(c)['id']),
      ],
      need: TaskNeed.parse(m['need']),
      threads: [for (final t in jList(m['threads'])) ?TaskThread.parse(t)],
      runs: [for (final r in jList(m['runs'])) ?TaskRun.parse(r)],
      usage: TaskUsage.parse(m['usage'], jList(m['runs'])),
      via: jStr(jMap(m['origin'])['via']).isNotEmpty ? jStr(jMap(m['origin'])['via']) : jStr(m['via']),
      who: jStr(jMap(m['origin'])['who']),
      runsOn: TaskModel.parse(m['runsOn']),
      model: TaskModel.parse(m['model']),
      taskModels: [for (final x in jList(m['taskModels'])) ?TaskModel.parse(x)],
      fallback: TaskFallback.parse(m['fallback']),
      sop: TaskSop.parse(m['sop']),
      toolsAllowed: m['allowTools'] is Map && m['ended'] == null,
    );
  }
}

/// The card a task counts toward.
class TaskNeed {
  const TaskNeed({required this.id, this.title = '', this.ref = ''});

  final String id;
  final String title;
  final String ref;

  static TaskNeed? parse(Object? v) {
    final m = jMap(v);
    final id = jStr(m['id']);
    return id.isEmpty ? null : TaskNeed(id: id, title: jStr(m['title']), ref: jStr(m['ref']));
  }
}

/// A chat thread a task is subscribed to.
class TaskThread {
  const TaskThread({required this.key, this.kind = '', this.label = ''});

  final String key;
  final String kind;
  final String label;

  static TaskThread? parse(Object? v) {
    if (v is String && v.isNotEmpty) return TaskThread(key: v);
    final m = jMap(v);
    final key = jStr(m['key']);
    return key.isEmpty ? null : TaskThread(key: key, kind: jStr(m['kind']), label: jStr(m['label']));
  }
}

/// Costs by currency (`{ USD: 0.12 }`).
Map<String, double> costOf(Object? v) => {
      for (final e in jMap(v).entries)
        if (e.value is num) e.key: (e.value as num).toDouble(),
    };

/// One turn of a task's conversation.
class TaskRun {
  const TaskRun({required this.id, this.trigger = '', this.title = '', this.start = 0, this.end = 0, this.status = '', this.tokens = 0, this.calls = 0, this.cost = const {}});

  final String id;
  final String trigger;
  final String title;
  final int start;
  final int end;
  final String status;
  final int tokens;
  final int calls;
  final Map<String, double> cost;

  static TaskRun? parse(Object? v) {
    if (v is! Map) return null;
    final m = jMap(v);
    return TaskRun(
      id: jStr(m['id']),
      trigger: jStr(m['trigger']),
      title: jStr(m['title']),
      start: jMs(m['start']),
      end: jMs(m['end']),
      status: jStr(m['status']),
      tokens: jInt(m['tokens']),
      calls: jInt(m['calls']),
      cost: costOf(m['cost']),
    );
  }
}

/// What a task cost: the Host's totals, else its runs' sum.
class TaskUsage {
  const TaskUsage({this.tokens = 0, this.calls = 0, this.cost = const {}});

  final int tokens;
  final int calls;
  final Map<String, double> cost;

  bool get none => tokens == 0 && calls == 0;

  static TaskUsage parse(Object? total, List<Object?> runs) {
    if (total is Map) return TaskUsage(tokens: jInt(total['tokens']), calls: jInt(total['calls']), cost: costOf(total['cost']));
    final rs = [for (final r in runs) ?TaskRun.parse(r)];
    final cost = <String, double>{};
    for (final r in rs) {
      r.cost.forEach((c, x) => cost[c] = (cost[c] ?? 0) + x);
    }
    return TaskUsage(tokens: rs.fold(0, (n, r) => n + r.tokens), calls: rs.fold(0, (n, r) => n + r.calls), cost: cost);
  }
}

class AskOption {
  const AskOption(this.label, [this.description = '']);

  final String label;
  final String description;

  static List<AskOption> list(Object? v) => [
        for (final o in jList(v))
          if (o is Map && jStr(o['label']).trim().isNotEmpty) AskOption(jStr(o['label']), jStr(o['description'])),
      ];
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
    this.approvalCall = '',
    this.approvalFolder = '',
    this.canAllowTask = false,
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

  /// The command it wants to run, secrets taken out, and the folder it runs in; '' for another tool.
  final String approvalCall;
  final String approvalFolder;

  /// Its task's tools can all be allowed until the task ends (Bots 0.51).
  final bool canAllowTask;

  bool get isApproval => approvalTool != null;

  /// Can be answered with options and words here: not a native question.
  bool get answerable => !native;

  /// One single-choice question: a tap on an option answers it.
  bool get quick => !native && questions.length == 1 && !questions.first.multiSelect;

  /// The approval in [lang], else English, else the question.
  String approvalText(String lang, AskQuestion q) => wordsIn(approvalDisplay, lang, q.question);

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
            options: AskOption.list(q['options']),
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
      approvalDisplay: jWords(approval?['display']),
      approvalCall: jStr(jMap(approval?['call'])['text']).trim(),
      approvalFolder: jStr(jMap(approval?['call'])['folder']),
      canAllowTask: jTrue(approval?['canTask']),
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

/// The body of `POST asks/<id>/answer` for an approval; [task]: nothing of its task is asked about until the task ends.
Map<String, Object?> approvalBody({required bool allow, bool task = false}) => {'outcome': allow ? 'allowed-once' : 'rejected', if (allow && task) 'task': true};
