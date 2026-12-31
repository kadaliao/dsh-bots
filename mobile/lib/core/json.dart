// Lenient reading of the Host's JSON: an unknown or missing field reads as empty, never as an error.

String jStr(Object? v) => v is String ? v : '';
int jInt(Object? v) => v is int ? v : (v is num && v.isFinite ? v.toInt() : 0);
bool jTrue(Object? v) => v == true;
Map<String, Object?> jMap(Object? v) => v is Map ? v.cast<String, Object?>() : const {};
List<Object?> jList(Object? v) => v is List ? v : const [];
List<String> jStrings(Object? v) => [for (final x in jList(v)) if (x is String) x];

/// A time the Host sends as ms (or an ISO string, in old rows), as ms; 0 when unreadable.
int jMs(Object? v) {
  if (v is num && v.isFinite) return v.toInt();
  if (v is String && v.isNotEmpty) return DateTime.tryParse(v)?.millisecondsSinceEpoch ?? int.tryParse(v) ?? 0;
  return 0;
}

/// Words by language (`{ en, zh }`).
Map<String, String> jWords(Object? v) => {for (final e in jMap(v).entries) if (e.value is String) e.key: e.value as String};

/// [words] in [lang], else in English, else [or].
String wordsIn(Map<String, String> words, String lang, String or) {
  final own = words[lang] ?? '';
  final en = words['en'] ?? '';
  return own.isNotEmpty ? own : (en.isNotEmpty ? en : or);
}
