import 'dart:async';
import 'dart:io';

import 'package:dartssh2/dartssh2.dart';

/// Opens one forwarded connection to the computer's phone port (an SSH `direct-tcpip` channel).
typedef Dial = Future<SSHSocket> Function();

/// A port on this phone's 127.0.0.1: every connection to it is carried to the computer through its own forwarded
/// channel, so the rest of the app uses a plain HTTP client (and `Image.network`) against `http://127.0.0.1:<port>`.
class LocalForwarder {
  LocalForwarder._(this._server, this._dial);

  static Future<LocalForwarder> start(Dial dial) async {
    final server = await ServerSocket.bind(InternetAddress.loopbackIPv4, 0);
    final f = LocalForwarder._(server, dial);
    server.listen(f._accept, onError: (Object _) {});
    return f;
  }

  final ServerSocket _server;
  final Dial _dial;
  final Set<Socket> _sockets = {};
  final Set<SSHSocket> _channels = {};
  bool _closed = false;

  /// Why the latest forwarded channel could not be opened (an [SSHChannelOpenError], say), for the error shown.
  Object? lastError;

  int get port => _server.port;

  Future<void> _accept(Socket socket) async {
    if (_closed) {
      socket.destroy();
      return;
    }
    _sockets.add(socket);
    unawaited(socket.done.then((_) {}, onError: (Object _) {}).whenComplete(() => _sockets.remove(socket)));
    SSHSocket channel;
    try {
      channel = await _dial();
    } catch (e) {
      lastError = e;
      socket.destroy();
      return;
    }
    if (_closed) {
      channel.destroy();
      socket.destroy();
      return;
    }
    lastError = null;
    _channels.add(channel);
    unawaited(channel.done.then((_) {}, onError: (Object _) {}).whenComplete(() => _channels.remove(channel)));
    // Computer → phone.
    channel.stream.listen(
      (data) {
        try {
          socket.add(data);
        } catch (_) {
          channel.destroy();
        }
      },
      onError: (Object _) => socket.destroy(),
      onDone: () => socket.close().then((_) {}, onError: (Object _) {}),
      cancelOnError: true,
    );
    // Phone → computer.
    socket.listen(
      (data) {
        try {
          channel.sink.add(data);
        } catch (_) {
          socket.destroy();
        }
      },
      onError: (Object _) => channel.destroy(),
      onDone: () => channel.sink.close().then((_) {}, onError: (Object _) {}),
      cancelOnError: true,
    );
  }

  Future<void> close() async {
    _closed = true;
    await _server.close();
    for (final s in [..._sockets]) {
      s.destroy();
    }
    for (final c in [..._channels]) {
      c.destroy();
    }
  }
}
