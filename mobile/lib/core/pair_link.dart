import 'dart:convert';
import 'dart:typed_data';

import 'package:pointycastle/digests/sha256.dart';

/// A pairing link from the panel (Settings → Phone), shown as a QR code:
/// - Tailscale direct (HTTP over Tailscale): `dshbots://pair?h=<ip>&p=<port>&c=<code>&n=<computer name>`
/// - Local network direct (HTTPS with pinned TLS certificate):
///   `dshbots://pair?h=<host>&p=<port>&c=<code>&fp=<cert-sha256-b64url>&n=<computer name>`
class PairLink {
  const PairLink({required this.host, required this.port, required this.code, required this.name, this.tlsFingerprint = ''});

  /// The computer's address: an IPv4/IPv6 literal (no brackets), or a hostname when [isLan] is true.
  final String host;
  final int port;

  /// The one-time code, valid for 5 minutes.
  final String code;

  /// The computer's name, to label it on this phone.
  final String name;

  /// SHA-256 fingerprint (43-char base64url, unpadded) of the computer's self-signed TLS certificate for LAN direct.
  /// Empty for plain Tailscale direct links.
  final String tlsFingerprint;

  /// Whether this pairing link uses LAN direct over HTTPS with a pinned certificate.
  bool get isLan => tlsFingerprint.isNotEmpty;

  /// Reads a pasted or scanned link; null when it is not one.
  static PairLink? parse(String text) {
    final uri = Uri.tryParse(text.trim());
    if (uri == null || uri.scheme != 'dshbots' || uri.host != 'pair') return null;
    final q = uri.queryParameters;
    var host = (q['h'] ?? '').trim();
    if (host.startsWith('[') && host.endsWith(']')) host = host.substring(1, host.length - 1);
    final port = int.tryParse(q['p'] ?? '');
    final code = (q['c'] ?? '').trim();
    final fp = (q['fp'] ?? '').trim();
    if (fp.isNotEmpty && !isValidCertFingerprint(fp)) return null;
    final hostOk = fp.isNotEmpty ? (isIpLiteral(host) || isHostname(host)) : isIpLiteral(host);
    if (host.isEmpty || !hostOk || port == null || port < 1 || port > 65535 || code.isEmpty) return null;
    final cleanHost = (host.endsWith('.') ? host.substring(0, host.length - 1) : host).toLowerCase();
    final name = (q['n'] ?? '').trim();
    return PairLink(host: cleanHost, port: port, code: code, name: name.isEmpty ? cleanHost : name, tlsFingerprint: fp);
  }
}

/// Whether [fp] is a 43-character unpadded base64url SHA-256 certificate fingerprint.
bool isValidCertFingerprint(String fp) => RegExp(r'^[A-Za-z0-9_-]{43}$').hasMatch(fp);

/// Whether [host] is an IPv4 or IPv6 literal.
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

/// Whether [host] is a syntactically valid DNS hostname (no scheme, path, whitespace, or all-numeric fake IPv4).
bool isHostname(String host) {
  final clean = host.endsWith('.') ? host.substring(0, host.length - 1) : host;
  if (clean.isEmpty || clean.length > 253) return false;
  final labels = clean.split('.');
  if (labels.every((l) => RegExp(r'^\d+$').hasMatch(l))) return false;
  final labelRe = RegExp(r'^[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?$');
  return labels.every((l) => l.isNotEmpty && l.length <= 63 && labelRe.hasMatch(l));
}

/// `host:port` with an IPv6 literal in brackets, for URLs.
String hostPort(String host, int port) => host.contains(':') ? '[$host]:$port' : '$host:$port';

/// SHA-256 fingerprint of raw X.509 certificate DER bytes, base64url without padding (43 characters).
String certFingerprint(Uint8List der) {
  final digest = SHA256Digest().process(der);
  return base64Url.encode(digest).replaceAll('=', '');
}

/// Constant-time string comparison for certificate fingerprints.
bool constantTimeEquals(String a, String b) {
  if (a.length != b.length) return false;
  var diff = 0;
  for (var i = 0; i < a.length; i++) {
    diff |= a.codeUnitAt(i) ^ b.codeUnitAt(i);
  }
  return diff == 0;
}

/// Compact prefix of a certificate fingerprint for display in UI and error messages.
String shortFingerprint(String fp) => fp.length <= 16 ? fp : '${fp.substring(0, 16)}…';
