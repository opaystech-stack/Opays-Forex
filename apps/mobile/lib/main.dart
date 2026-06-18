import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

void main() {
  runApp(const ProviderScope(child: OpaysBizApp()));
}

class OpaysBizApp extends StatelessWidget {
  const OpaysBizApp({super.key});

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'OpaysBiz',
      debugShowCheckedModeBanner: false,
      theme: ThemeData(
        useMaterial3: true,
        colorSchemeSeed: const Color(0xFF0F2A36),
      ),
      home: const _HomePlaceholder(),
    );
  }
}

class _HomePlaceholder extends StatelessWidget {
  const _HomePlaceholder();

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('OpaysBiz')),
      body: const Center(
        child: Padding(
          padding: EdgeInsets.all(24),
          child: Text(
            'OpaysBiz — socle mobile offline-first (Phase 3).\n'
            'Parlez. Vendez. Gérez.',
            textAlign: TextAlign.center,
          ),
        ),
      ),
    );
  }
}
