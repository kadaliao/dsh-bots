// The version the More tab shows is the app's own.
import 'dart:io';

import 'package:dsh_bots/ui/home.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('kAppVersion is the version in pubspec.yaml', () {
    final line = File('pubspec.yaml').readAsLinesSync().firstWhere((l) => l.startsWith('version:'));
    expect(kAppVersion, line.substring('version:'.length).trim().split('+').first);
  });
}
