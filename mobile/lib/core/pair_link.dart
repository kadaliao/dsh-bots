/// A pairing link from the panel (Settings → Phone), shown as a QR code:
/// `dshbots://pair?h=<ip>&p=<port>&c=<code>&n=<computer name>`.
class PairLink {
  const PairLink({required this.host, required this.port, required this.code, required this.name});

  /// The computer's Tailscale address: an IPv4 or IPv6 literal (no brackets).
  final String host;
  final int port;

  /// The one-time code, valid for 5 minutes.
  final String code;

  /// The computer's name, to label it on this phone.
  final String name;

  /// Reads a pasted or scanned link; null when it is not one.
  static PairLink? parse(String text) {
    final uri = Uri.tryParse(text.trim());
    if (uri == null || uri.scheme != 'dshbots' || uri.host != 'pair') return null;
    final q = uri.queryParameters;
    var host = (q['h'] ?? '').trim();
    if (host.startsWith('[') && host.endsWith(']')) host = host.substring(1, host.length - 1);
    final port = int.tryParse(q['p'] ?? '');
    final code = (q['c'] ?? '').trim();
    if (host.isEmpty || !isIpLiteral(host) || port == null || port < 1 || port > 65535 || code.isEmpty) return null;
    final name = (q['n'] ?? '').trim();
    return PairLink(host: host, port: port, code: code, name: name.isEmpty ? host : name);
  }
}

/// Whether [host] is an IPv4 or IPv6 literal (the Tailscale listener only answers to its IP).
bool isIpLiteral(String host) {
  final v4 = RegExp(r'^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$').firstMatch(host);
  if (v4 != null) return [1, 2, 3, 4].every((i) => int.parse(v4.group(i)!) <= 255);
  if (!host.contains(':')) return false;
  try {
    Uri.parseIPv6Address(host);
    return true;
  } on FormatException {
    return false;
  }
}

/// `host:port` with an IPv6 literal in brackets, for URLs.
String hostPort(String host, int port) => host.contains(':') ? '[$host]:$port' : '$host:$port';
