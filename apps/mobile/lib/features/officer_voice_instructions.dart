import 'dart:async';
import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:speech_to_text/speech_to_text.dart' as stt;

/// Inline widget for the current inspection. Saving creates a local draft.
class OfficerVoiceInstructions extends StatefulWidget {
  const OfficerVoiceInstructions({
    super.key,
    required this.inspectionId,
    required this.registration,
    required this.driverId,
    required this.officerId,
    required this.checkpostId,
  });
  final String inspectionId, registration, driverId, officerId, checkpostId;

  @override
  State<OfficerVoiceInstructions> createState() => _OfficerVoiceInstructionsState();
}

class _OfficerVoiceInstructionsState extends State<OfficerVoiceInstructions> {
  final speech = stt.SpeechToText();
  final text = TextEditingController();
  final storage = const FlutterSecureStorage();
  final clock = Stopwatch();
  Timer? timer;
  bool listening = false, busy = false;
  String language = 'Device default';
  String? notice;
  int seconds = 0;
  int selection = 0;

  static const _pendingStorageKey = 'checksetu_voice_instructions_pending';

  @override
  void initState() {
    super.initState();
    _loadPendingVoiceInstruction();
  }

  @override
  void dispose() {
    selection++;
    timer?.cancel();
    speech.cancel();
    text.dispose();
    super.dispose();
  }

  // Load any pending voice instructions from local storage
  Future<void> _loadPendingVoiceInstruction() async {
    final saved = await storage.read(key: _pendingStorageKey);
    if (saved != null && saved.isNotEmpty) {
      final record = jsonDecode(saved) as Map<String, dynamic>;
      // Check if this is for the current inspection
      if (record['inspection_id'] == widget.inspectionId) {
        setState(() {
          final instrText = record['instruction_text'] as String? ?? '';
          text.value = TextEditingValue(
            text: instrText,
            selection: TextSelection.collapsed(offset: instrText.length),
          );
          notice = 'Loaded previous voice instruction (offline draft).';
        });
      }
    }
  }

  // Save voice instruction locally
  Future<void> _saveInstruction() async {
    if (listening || busy || text.text.trim().isEmpty) return;
    setState(() { busy = true; notice = null; });
    try {
      final record = {
        'inspection_id': widget.inspectionId,
        'vehicle_registration': widget.registration,
        'driver_id': widget.driverId,
        'officer_id': widget.officerId,
        'checkpost_id': widget.checkpostId,
        'instruction_text': text.text.trim(),
        'recorded_at': DateTime.now().toUtc().toIso8601String(),
        'language': language,
        'status': 'saved',
      };
      final key = 'voice_draft_${widget.officerId}_${widget.inspectionId}';
      await storage.write(key: key, value: jsonEncode(record));
      if (mounted) setState(() => notice = 'Instruction saved locally.');
    } catch (_) {
      if (mounted) setState(() => notice = 'Could not save the instruction.');
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  Future<void> start() async {
    if (busy || listening) return;
    final attempt = ++selection;
    setState(() { busy = true; notice = null; });
    try {
      final available = await speech.initialize(
        onStatus: (status) {
          if (!mounted || attempt != selection) return;
          if (status == 'done' || status == 'notListening') finish();
        },
        onError: (error) {
          if (!mounted || attempt != selection) return;
          finish();
          setState(() => notice = 'Speech recognition stopped: ${error.errorMsg}');
        },
      );
      if (!mounted || attempt != selection) return;
      if (!available) {
        setState(() => notice = 'Speech recognition is unavailable.');
        return;
      }
      final locale = await speech.systemLocale();
      if (!mounted || attempt != selection) return;
      language = locale?.localeId ?? 'Device default';
      clock..reset()..start();
      timer?.cancel();
      timer = Timer.periodic(const Duration(seconds: 1), (_) {
        if (mounted) setState(() => seconds = clock.elapsed.inSeconds);
      });
      setState(() { listening = true; seconds = 0; });
      await speech.listen(
        listenOptions: stt.SpeechListenOptions(partialResults: true, localeId: locale?.localeId),
        onResult: (result) {
          if (!mounted || attempt != selection) return;
          text.value = TextEditingValue(
            text: result.recognizedWords,
            selection: TextSelection.collapsed(offset: result.recognizedWords.length),
          );
        },
      );
    } catch (error) {
      if (mounted) {
        finish();
        setState(() => notice = 'Could not start recording.');
      }
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  void finish() {
    clock.stop();
    timer?.cancel();
    if (mounted) setState(() { listening = false; seconds = clock.elapsed.inSeconds; });
  }

  Future<void> stop() async {
    await speech.stop();
    finish();
  }

  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.start,
    children: [
      Text(
        'Officer\'s Voice Instructions',
        style: Theme.of(context).textTheme.titleLarge,
      ),
      const SizedBox(height: 4),
      Row(
        children: [
          const Text('Recording duration: '),
          Text(
            '${(seconds ~/ 60).toString().padLeft(2, '0')}:${(seconds % 60).toString().padLeft(2, '0')}',
            style: const TextStyle(fontSize: 12),
          ),
        ],
      ),
      Wrap(spacing: 8, children: [
        FilledButton.icon(
          onPressed: busy || listening ? null : start,
          icon: const Icon(Icons.mic),
          label: const Text('Start Recording'),
        ),
        OutlinedButton.icon(
          onPressed: listening ? () => stop() : null,
          icon: const Icon(Icons.stop),
          label: const Text('Stop'),
        ),
      ]),
      const SizedBox(height: 12),
      TextField(
        controller: text,
        maxLines: 4,
        enabled: !listening,
        decoration: InputDecoration(
          labelText: 'Editable instructions',
          hintText: 'Speak or enter the officer\'s instructions',
        ),
      ),
      Text('Language: $language'),
      if (notice != null) ...[
        const SizedBox(height: 6),
        Text(
          notice!,
          style: const TextStyle(fontSize: 12),
        ),
      ],
      Wrap(spacing: 8, children: [
        TextButton(
          onPressed: busy || listening ? null : () {
            text.clear();
            start();
          },
          child: const Text('Record Again'),
        ),
        FilledButton(
          onPressed: busy || listening ? null : _saveInstruction,
          child: const Text('Save Instructions'),
        ),
      ]),
    ],
  );
}