import 'dart:convert';
import 'dart:io';
import 'package:flutter/material.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

const _base = String.fromEnvironment('AI_SERVICE_URL');

class DemoVehicleLookup extends StatefulWidget {
  const DemoVehicleLookup({super.key, required this.onUseVehicle});
  final ValueChanged<String> onUseVehicle;
  @override
  State<DemoVehicleLookup> createState() => _DemoVehicleLookupState();
}

class _DemoVehicleLookupState extends State<DemoVehicleLookup> {
  final digits = TextEditingController();
  List<dynamic> matches = [];
  Map<String, dynamic>? vehicle;
  bool loading = false;
  String? message;

  @override
  void dispose() { digits.dispose(); super.dispose(); }

  Future<void> lookup([String? registration]) async {
    final suffix = digits.text.trim();
    if (!RegExp(r'^\d{4}$').hasMatch(suffix) || loading) return;
    final token = Supabase.instance.client.auth.currentSession?.accessToken;
    if (_base.isEmpty || token == null) {
      setState(() => message = 'Sign in and configure the API connection first.');
      return;
    }
    setState(() { loading = true; message = null; vehicle = null; });
    final client = HttpClient()..connectionTimeout = const Duration(seconds: 10);
    try {
      final uri = Uri.parse('$_base/api/v1/demo/vehicle-lookup').replace(
        queryParameters: {'suffix': suffix, if (registration != null) 'registration': registration});
      final request = await client.getUrl(uri);
      request.headers.set(HttpHeaders.authorizationHeader, 'Bearer $token');
      final response = await request.close().timeout(const Duration(seconds: 15));
      final body = await utf8.decoder.bind(response).join();
      if (response.statusCode != 200) throw const FormatException();
      final data = jsonDecode(body) as Map<String, dynamic>;
      if (!mounted) return;
      setState(() {
        if (registration == null) {
          matches = data['matches'] as List<dynamic>;
          if (matches.isEmpty) message = 'No matching demo vehicles.';
        } else {
          vehicle = data['vehicle'] as Map<String, dynamic>;
        }
      });
    } catch (_) {
      if (mounted) setState(() { matches = []; message = 'Demo lookup failed. Check the API connection and retry.'; });
    } finally {
      client.close(force: true);
      if (mounted) setState(() => loading = false);
    }
  }

  @override
  Widget build(BuildContext context) => Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
    Text('Vehicle Lookup (Demo)', style: Theme.of(context).textTheme.titleLarge),
    const Text('Fictional records only. Enter the last four digits.'),
    TextField(controller: digits, keyboardType: TextInputType.number, maxLength: 4,
      enabled: !loading, decoration: const InputDecoration(labelText: 'Last 4 digits'),
      onChanged: (_) => setState(() { matches = []; vehicle = null; message = null; })),
    FilledButton.icon(onPressed: loading ? null : () => lookup(),
      icon: const Icon(Icons.search), label: const Text('Find demo vehicle')),
    if (loading) const LinearProgressIndicator(),
    if (message != null) Text(message!),
    for (final match in matches)
      ListTile(title: Text(match['registration'] as String),
        subtitle: Text(match['type'] as String),
        onTap: loading ? null : () => lookup(match['registration'] as String)),
    if (vehicle != null) Card(child: Padding(padding: const EdgeInsets.all(12),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        const Text('Fictional demo record'),
        Text('Registration: ${vehicle!['registration']}'),
        Text('Owner: ${vehicle!['owner']}'),
        Text('Type: ${vehicle!['type']}'),
        Text('Model: ${vehicle!['model']}'),
        Text('Registration status: ${vehicle!['registration_status']}'),
        Text('Insurance: ${vehicle!['insurance_status']}'),
        Text('Fitness: ${vehicle!['fitness_status']}'),
        FilledButton(
          onPressed: () => widget.onUseVehicle(vehicle!['registration'] as String),
          child: const Text('Use in Inspection'),
        ),
      ]))),
  ]);
}
