import 'dart:convert';

import 'dart:io';

import 'package:flutter/material.dart';
import 'package:speech_to_text/speech_to_text.dart' as stt;
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:image_picker/image_picker.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

import 'features/emergency_assistance/sos_service.dart';
import 'features/officer_voice_instructions.dart';
import 'features/demo_vehicle_lookup.dart';
import 'features/offline_sync/offline_drafts_screen.dart';

// Vehicle inspection history and record models (mirror backend schemas)
class VehicleInspectionRecord {
  VehicleInspectionRecord({
    this.inspectionId,
    this.referenceNumber,
    this.status,
    this.inspectionDate,
    this.checkpostName,
    this.checkpostCode,
    this.checkpostDistrict,
    this.officerName,
    this.officerBadgeReference,
    this.inspectionResult,
    this.officerRemarks,
    this.suspiciousClassification,
    this.reinspectionInstructions,
    this.submissionStatus,
    this.createdAt,
    this.vehicleMake,
    this.vehicleModel,
    this.vehicleCategory,
    this.locationSource,
  });

  final String? inspectionId;
  final String? referenceNumber;
  final String? status;
  final String? inspectionDate;
  final String? checkpostName;
  final String? checkpostCode;
  final String? checkpostDistrict;
  final String? officerName;
  final String? officerBadgeReference;
  final String? inspectionResult;
  final String? officerRemarks;
  final String? suspiciousClassification;
  final String? reinspectionInstructions;
  final String? submissionStatus;
  final String? createdAt;
  final String? vehicleMake;
  final String? vehicleModel;
  final String? vehicleCategory;
  final String? locationSource;
}

class VehicleInspectionHistory {
  VehicleInspectionHistory({
    required this.registrationNumber,
    this.vehicleMake,
    this.vehicleModel,
    this.vehicleCategory,
    this.totalInspections = 0,
    this.uniqueCheckposts = 0,
    this.mostRecentInspectionDate,
    this.latestInspectionResult,
    required this.records,
  });

  final String registrationNumber;
  final String? vehicleMake;
  final String? vehicleModel;
  final String? vehicleCategory;
  final int totalInspections;
  final int uniqueCheckposts;
  final DateTime? mostRecentInspectionDate;
  final String? latestInspectionResult;
  final List<VehicleInspectionRecord> records;
}

class _InspectionCard extends StatelessWidget {
  const _InspectionCard({
    required this.record,
    required this.index,
  });

  final VehicleInspectionRecord record;
  final int index;

  @override
  Widget build(BuildContext context) {
    final isEven = index % 2 == 0;
    final displayDate = record.inspectionDate != null
        ? '${record.inspectionDate!.split('-')[2]}/${record.inspectionDate!.split('-')[1]}/${record.inspectionDate!.split('-')[0]}'
        : DateTime.now().toString().split(' ').first;
    return Card(
      margin: const EdgeInsets.symmetric(vertical: 4),
      color: isEven ? Colors.white : const Color(0xFFF5F7FA),
      child: ExpansionTile(
        title: Row(
          children: [
            const Icon(Icons.remove_circle_outline, size: 20, color: Colors.grey),
            const SizedBox(width: 6),
            Expanded(
              child: Text(
                '$displayDate',
                style: const TextStyle(fontWeight: FontWeight.bold),
              ),
            ),
            Text(
              '${record.status}',
              style: TextStyle(
                fontSize: 12,
                color: _getStatusColor(record.status),
              ),
            ),
          ],
        ),
        children: [
          Padding(
            padding: const EdgeInsets.all(8),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    const Icon(Icons.location_on, size: 14, color: Colors.grey),
                    const SizedBox(width: 4),
                    Expanded(
                      child: Text(
                        '${record.checkpostName}',
                        style: const TextStyle(fontSize: 12),
                        overflow: TextOverflow.ellipsis,
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 4),
                Row(
                  children: [
                    const Icon(Icons.person, size: 14, color: Colors.grey),
                    const SizedBox(width: 4),
                    Text(
                      '${record.officerName}',
                      style: const TextStyle(fontSize: 12, color: Colors.grey),
                      overflow: TextOverflow.ellipsis,
                    ),
                  ],
                ),
                const SizedBox(height: 4),
                Row(
                  children: [
                    const Icon(Icons.comment, size: 14, color: Colors.grey),
                    const SizedBox(width: 4),
                    Expanded(
                      child: Text(
                        '${record.officerRemarks}',
                        style: const TextStyle(fontSize: 12, color: Colors.grey),
                        overflow: TextOverflow.ellipsis,
                      ),
                    ),
                  ],
                ),
                if (record.inspectionResult != null) ...[
                  const SizedBox(height: 4),
                  Row(
                    children: [
                      const Icon(Icons.check_circle, size: 14, color: Colors.green),
                      const SizedBox(width: 4),
                      Text(
                        'Result: ${record.inspectionResult!}',
                        style: const TextStyle(fontSize: 12, color: Colors.green),
                      ),
                    ],
                  ),
                ],
                if (record.suspiciousClassification != null) ...[
                  const SizedBox(height: 4),
                  Row(
                    children: [
                      Icon(Icons.warning, size: 14, color: Colors.orange),
                      const SizedBox(width: 4),
                      Text(
                        'Suspicious: ${record.suspiciousClassification!}',
                        style: const TextStyle(fontSize: 12, color: Colors.orange),
                      ),
                    ],
                  ),
                ],
                if (record.reinspectionInstructions != null) ...[
                  const SizedBox(height: 4),
                  Row(
                    children: [
                      Icon(Icons.repeat, size: 14, color: Colors.blue),
                      const SizedBox(width: 4),
                      Text(
                        'Reinspection: ${record.reinspectionInstructions!}',
                        style: const TextStyle(fontSize: 12, color: Colors.blue),
                      ),
                    ],
                  ),
                ],
              ],
            ),
          ),
        ],
      ),
    );
  }

  Color _getStatusColor(String? status) {
    if (status == null) return Colors.grey;
    switch (status.toLowerCase()) {
      case 'completed':
        return Colors.green;
      case 'submitted':
        return Colors.blue;
      case 'draft':
        return Colors.orange;
      case 'referred':
        return Colors.red;
      default:
        return Colors.grey;
    }
  }
}

const _supabaseUrl = String.fromEnvironment('SUPABASE_URL');
const _supabasePublishableKey = String.fromEnvironment(
  'SUPABASE_PUBLISHABLE_KEY',
);

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  if (_supabaseUrl.isNotEmpty && _supabasePublishableKey.isNotEmpty) {
    await Supabase.initialize(
      url: _supabaseUrl,
      publishableKey: _supabasePublishableKey,
    );
  }
  runApp(const CheckPostApp());
}

class CheckPostApp extends StatelessWidget {
  const CheckPostApp({super.key});

  static const obsidian = Color(0xFF20252C);
  static const slate = Color(0xFF414B57);
  static const antiqueGold = Color(0xFFB99A5B);
  static const warmIvory = Color(0xFFF2F0EA);
  static const champagne = Color(0xFFD8CBAF);

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'CHECKSETU',
      debugShowCheckedModeBanner: false,
      theme: ThemeData(
        useMaterial3: true,
        colorScheme: const ColorScheme.light(
          primary: obsidian,
          onPrimary: Colors.white,
          secondary: antiqueGold,
          onSecondary: obsidian,
          surface: Colors.white,
          onSurface: obsidian,
          error: Color(0xFFB3261E),
          onError: Colors.white,
          outline: slate,
        ),
        scaffoldBackgroundColor: warmIvory,
        appBarTheme: const AppBarTheme(
          backgroundColor: obsidian,
          foregroundColor: Colors.white,
          surfaceTintColor: Colors.transparent,
        ),
        cardTheme: CardThemeData(
          color: Colors.white,
          surfaceTintColor: Colors.transparent,
          elevation: 1,
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(12),
            side: const BorderSide(color: champagne),
          ),
        ),
        filledButtonTheme: FilledButtonThemeData(
          style: FilledButton.styleFrom(
            backgroundColor: obsidian,
            foregroundColor: Colors.white,
          ),
        ),
        inputDecorationTheme: InputDecorationTheme(
          filled: true,
          fillColor: Colors.white,
          border: OutlineInputBorder(
            borderRadius: BorderRadius.circular(8),
            borderSide: const BorderSide(color: champagne),
          ),
          enabledBorder: OutlineInputBorder(
            borderRadius: BorderRadius.circular(8),
            borderSide: const BorderSide(color: champagne),
          ),
          focusedBorder: OutlineInputBorder(
            borderRadius: BorderRadius.circular(8),
            borderSide: const BorderSide(color: antiqueGold, width: 2),
          ),
        ),
        dividerColor: champagne,
      ),
      home: const MobileAuthGate(),
    );
  }
}

class MobileAuthGate extends StatelessWidget {
  const MobileAuthGate({super.key});

  @override
  Widget build(BuildContext context) {
    if (_supabaseUrl.isEmpty || _supabasePublishableKey.isEmpty) {
      return const _MobileSetupRequired();
    }
    final client = Supabase.instance.client;
    return StreamBuilder<AuthState>(
      stream: client.auth.onAuthStateChange,
      builder: (context, snapshot) {
        final session = client.auth.currentSession;
        if (session == null) return const MobileSignInScreen();
        return FieldOfficerLanding(key: ValueKey(session.user.id));
      },
    );
  }
}

class _MobileSetupRequired extends StatelessWidget {
  const _MobileSetupRequired();

  @override
  Widget build(BuildContext context) => Scaffold(
    body: Center(
      child: ConstrainedBox(
        constraints: const BoxConstraints(maxWidth: 460),
        child: const Padding(
          padding: EdgeInsets.all(24),
          child: Card(
            child: Padding(
              padding: EdgeInsets.all(24),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Icon(Icons.lock_outline, size: 38),
                  SizedBox(height: 12),
                  Text(
                    'Officer sign-in setup required',
                    style: TextStyle(fontSize: 20, fontWeight: FontWeight.bold),
                  ),
                  SizedBox(height: 8),
                  Text(
                    'Run the mobile app with SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY using --dart-define-from-file. SOS stays unavailable until authenticated officer access is configured.',
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    ),
  );
}

class MobileSignInScreen extends StatefulWidget {
  const MobileSignInScreen({super.key});

  @override
  State<MobileSignInScreen> createState() => _MobileSignInScreenState();
}

class _MobileSignInScreenState extends State<MobileSignInScreen> {
  final _email = TextEditingController();
  final _password = TextEditingController();
  bool _submitting = false;
  String? _error;

  @override
  void dispose() {
    _email.dispose();
    _password.dispose();
    super.dispose();
  }

  Future<void> _signIn() async {
    setState(() {
      _submitting = true;
      _error = null;
    });
    try {
      await Supabase.instance.client.auth.signInWithPassword(
        email: _email.text.trim(),
        password: _password.text,
      );
    } on AuthException catch (error) {
      if (mounted) setState(() => _error = error.message);
    } catch (_) {
      if (mounted)
        setState(
          () => _error =
              'Could not sign in. Check your connection and try again.',
        );
    } finally {
      if (mounted) setState(() => _submitting = false);
    }
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    body: SafeArea(
      child: Center(
        child: SingleChildScrollView(
          padding: const EdgeInsets.all(20),
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 460),
            child: Card(
              child: Padding(
                padding: const EdgeInsets.all(24),
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Image.asset(
                      'assets/checksetu-logo.png',
                      width: 230,
                      height: 180,
                      fit: BoxFit.contain,
                    ),
                    Text(
                      'Officer sign in',
                      style: Theme.of(context).textTheme.headlineSmall
                          ?.copyWith(fontWeight: FontWeight.bold),
                    ),
                    const SizedBox(height: 6),
                    const Text('Authorized CHECKSETU personnel only'),
                    if (_error != null) ...[
                      const SizedBox(height: 16),
                      Text(
                        _error!,
                        style: TextStyle(
                          color: Theme.of(context).colorScheme.error,
                        ),
                      ),
                    ],
                    const SizedBox(height: 18),
                    TextField(
                      controller: _email,
                      keyboardType: TextInputType.emailAddress,
                      autofillHints: const [AutofillHints.username],
                      decoration: const InputDecoration(
                        labelText: 'Email address',
                      ),
                    ),
                    const SizedBox(height: 12),
                    TextField(
                      controller: _password,
                      obscureText: true,
                      autofillHints: const [AutofillHints.password],
                      onSubmitted: (_) => _signIn(),
                      decoration: const InputDecoration(labelText: 'Password'),
                    ),
                    const SizedBox(height: 18),
                    SizedBox(
                      width: double.infinity,
                      child: FilledButton(
                        onPressed: _submitting ? null : _signIn,
                        child: Text(
                          _submitting ? 'Signing in…' : 'Sign in securely',
                        ),
                      ),
                    ),
                  ],
                ),
              ),
            ),
          ),
        ),
      ),
    ),
  );
}

class FieldOfficerLanding extends StatefulWidget {
  const FieldOfficerLanding({super.key});

  @override
  State<FieldOfficerLanding> createState() => _FieldOfficerLandingState();
}

class _FieldOfficerLandingState extends State<FieldOfficerLanding> {
  final ImagePicker _picker = ImagePicker();
  final SOSService _sosService = const SOSService();
  final _registration = TextEditingController();
  final _driverId = TextEditingController();
  bool _suspicious = false;
  bool _showVoice = false;
  // Vehicle history search state
  bool _isSearching = false;
  String? _searchError;
  VehicleInspectionHistory? _vehicleHistory;

  // Offline drafts state
  bool _isOffline = false;
  bool _isSyncing = false;
  String? _offlineError;
  List<Map<String, dynamic>> _localDrafts = [];
  String? _filter;

  final _speech = stt.SpeechToText();

  Future<void> _startRecording() async {
    try {
      final ready = await _speech.initialize(onStatus: (status) {
        if (mounted && (status == 'done' || status == 'notListening')) {
          setState(() => _isListening = false);
        }
      }, onError: (_) {
        if (mounted) setState(() => _isListening = false);
      });
      if (!mounted) return;
      if (!ready) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Speech recognition is unavailable.')));
        return;
      }
      setState(() { _isListening = true; _recordedText = ''; _suggestions.clear(); _autoFillEnabled = false; });
      await _speech.listen(
        listenOptions: stt.SpeechListenOptions(localeId: _language, partialResults: true),
        onResult: (result) {
          if (mounted) setState(() => _recordedText = result.recognizedWords);
        },
      );
    } catch (_) {
      if (mounted) setState(() => _isListening = false);
    }
  }

  Future<void> _stopRecording() async {
    await _speech.stop();
    if (mounted) setState(() => _isListening = false);
  }

  void _reviewAutoFill() {
    final registration = RegExp(r'\b[A-Z]{2}\s*\d{2}\s*[A-Z]{1,3}\s*\d{4}\b', caseSensitive: false).firstMatch(_recordedText);
    setState(() {
      _suggestions.clear();
      if (registration != null) {
        _suggestions.add({'field': 'Vehicle registration', 'value': registration.group(0)!.toUpperCase()});
      }
      _autoFillEnabled = true;
    });
  }

  List<Widget> _buildSuggestionsList() => _suggestions.map<Widget>((s) =>
    Text("${s['field']}: ${s['value']}")).toList();

  void _applySuggestions() {
    final registration = _suggestions.firstWhere(
      (s) => s['field'] == 'Vehicle registration', orElse: () => null);
    if (registration != null) _registration.text = registration['value'] as String;
    setState(() { _suggestions.clear(); _autoFillEnabled = false; _showVoice = false; });
  }

  void _discardSuggestions() => setState(() { _suggestions.clear(); _autoFillEnabled = false; });

  @override
  void dispose() {
    _speech.cancel();
    _registration.dispose();
    _driverId.dispose();
    super.dispose();
  }

  Widget _driverDetails() {
    final post = _selectedCheckpostId;
    final inspection = post == null ? null : _activeInspectionId(post);
    final officer = Supabase.instance.client.auth.currentUser?.id;
    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      Text('Driver Details', style: Theme.of(context).textTheme.titleLarge),
      const SizedBox(height: 12),
      // Vehicle registration with search functionality
      Row(
        children: [
          Expanded(
            child: TextField(controller: _registration, onChanged: (_) => setState(() => _showVoice = false),
              decoration: const InputDecoration(labelText: 'Vehicle registration')),
          ),
          const SizedBox(width: 8),
          FilledButton.icon(
            onPressed: _isSearching ? null : _searchVehicleHistory,
            icon: _isSearching
                ? const SizedBox(
                    width: 18, height: 18,
                    child: CircularProgressIndicator(strokeWidth: 2),
                  )
                : const Icon(Icons.search),
            label: const Text('Search'),
            style: FilledButton.styleFrom(
              minimumSize: const Size(80, 36),
            ),
          ),
        ],
      ),
      const SizedBox(height: 8),
      if (_searchError != null) Text(_searchError!, style: const TextStyle(color: Colors.red)),
      TextField(controller: _driverId, onChanged: (_) => setState(() => _showVoice = false),
        decoration: const InputDecoration(labelText: 'Driver record reference')),
      CheckboxListTile(contentPadding: EdgeInsets.zero, title: const Text('Requires further inspection'),
        value: _suspicious, onChanged: (value) => setState(() {
          _suspicious = value ?? false;
          _showVoice = false;
        })),
      if (_suspicious) ...[
        if (inspection == null || officer == null)
          const Text('Select an assigned checkpost with an active inspection first.')
        else if (!_showVoice)
          FilledButton.icon(
            onPressed: _registration.text.trim().isEmpty || _driverId.text.trim().isEmpty
              ? null : () => setState(() => _showVoice = true),
            icon: const Icon(Icons.mic), label: const Text('Add voice instructions'))
        else
          OfficerVoiceInstructions(key: ValueKey(inspection),
            inspectionId: inspection, registration: _registration.text.trim(),
            driverId: _driverId.text.trim(), officerId: officer, checkpostId: post!),
      ],
      // Save as Draft button for offline mode
      if (_capturedPhoto != null || _suspicious) ...[
        const SizedBox(height: 8),
        FilledButton(
          onPressed: _sendingEmergencyAlert ? null : _saveInspectionDraft,
          child: const Text('Save as Draft'),
        ),
      ],
      // Vehicle history search results section
      if (_vehicleHistory != null) _buildVehicleHistorySection(),
    ]);
  }

  Widget _buildVehicleHistorySection() {
    final history = _vehicleHistory;
    if (history == null) return const SizedBox.shrink();
    return Card(
      color: const Color(0xFFE8F4FD), // Ice blue background
      margin: const EdgeInsets.only(top: 8),
      child: Padding(
        padding: const EdgeInsets.all(12),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Icon(Icons.history, color: Theme.of(context).colorScheme.primary),
                const SizedBox(width: 6),
                Text(
                  'Vehicle Inspection History',
                  style: Theme.of(context).textTheme.titleMedium
                      ?.copyWith(fontWeight: FontWeight.bold),
                ),
              ],
            ),
            const SizedBox(height: 8),
            // Vehicle details summary
            if (history.vehicleMake != null || history.vehicleModel != null || history.vehicleCategory != null) ...[
              Text(
                'Vehicle: ${history.registrationNumber}',
                style: Theme.of(context).textTheme.bodyLarge?.copyWith(fontWeight: FontWeight.w500),
              ),
              if (history.vehicleMake != null) ...[
                Text('Make: ${history.vehicleMake}', style: const TextStyle(fontSize: 12)),
              ],
              if (history.vehicleModel != null) ...[
                Text('Model: ${history.vehicleModel}', style: const TextStyle(fontSize: 12)),
              ],
              if (history.vehicleCategory != null) ...[
                Text('Category: ${history.vehicleCategory}', style: const TextStyle(fontSize: 12)),
              ],
              const SizedBox(height: 6),
            ],
            // History summary
            Text(
              'Total inspections: ${history.totalInspections} | Checkposts: ${history.uniqueCheckposts}',
              style: const TextStyle(fontSize: 12, color: Colors.grey),
            ),
            if (history.mostRecentInspectionDate != null) ...[
              Text(
                'Most recent: ${_formatDate(history.mostRecentInspectionDate!)}',
                style: const TextStyle(fontSize: 12, color: Colors.grey),
              ),
            ],
            if (history.latestInspectionResult != null) ...[
              Text(
                'Latest result: ${history.latestInspectionResult}',
                style: const TextStyle(fontSize: 12, color: Colors.grey),
              ),
            ],
            const Divider(height: 24),
            // Inspection records list
            if (history.records.isNotEmpty) ...[
              Text(
                'Inspection Records (newest first)',
                style: Theme.of(context).textTheme.bodySmall?.copyWith(fontWeight: FontWeight.bold),
              ),
              const SizedBox(height: 6),
              ...List.generate(history.records.length, (index) {
                final record = history.records[index];
                return _InspectionCard(record: record, index: index);
              }),
            ] else ...[
              const Text('No previous inspection records found.'),
            ],
          ],
        ),
      ),
    );
  }

  String _formatDate(DateTime date) {
    return '${date.day}/${date.month}/${date.year}';
  }

  XFile? _capturedPhoto;
  bool _openingCamera = false;
  bool _loadingEmergencyContext = true;
  bool _sendingEmergencyAlert = false;
  EmergencyContext? _emergencyContext;
  List<PendingEmergencyAlert> _pendingAlerts = const [];
  String? _selectedCheckpostId;
  String? _emergencyError;
  String? _emergencyNotice;

  // AI Voice Assist state
  bool _isListening = false;
  bool _isProcessing = false;
  String _recordedText = '';
  String _language = 'en-IN'; // 'en-IN' or 'kn-IN'
  final List<dynamic> _suggestions = [];
  bool _autoFillEnabled = false;

  @override
  void initState() {
    super.initState();
    _loadEmergencyContext();
  }

  Future<void> _loadEmergencyContext() async {
    final userId = Supabase.instance.client.auth.currentUser?.id;
    final token = Supabase.instance.client.auth.currentSession?.accessToken;
    try {
      if (token == null || userId == null)
        throw const HttpException(
          'Your sign-in session is not available. Sign in again.',
        );
      final pending = (await _sosService.loadPending())
          .where((alert) => alert.officerId == userId)
          .toList();
      final context = await _sosService.loadContext(token, userId);
      if (!mounted) return;
      setState(() {
        _pendingAlerts = pending;
        _emergencyContext = context;
        _selectedCheckpostId = context.assignments.length == 1
            ? context.assignments.first.id
            : null;
        _loadingEmergencyContext = false;
        _emergencyError = context.assignments.isEmpty
            ? 'No active checkpost assignment was returned for this account.'
            : null;
      });
    } catch (error) {
      if (!mounted) return;
      setState(() {
        _pendingAlerts = [];
        _loadingEmergencyContext = false;
        _emergencyError = error.toString().replaceFirst('Exception: ', '');
      });
    }
  }

  String? _activeInspectionId(String checkpostId) {
    for (final inspection in _emergencyContext?.activeInspections ?? const []) {
      if (inspection['checkpost_id'] == checkpostId)
        return inspection['id'] as String?;
    }
    return null;
  }

  Future<VehicleInspectionHistory?> _searchVehicleHistory() async {
    final registration = _registration.text.trim().toUpperCase();
    if (registration.isEmpty || _isSearching) return null;

    setState(() {
      _isSearching = true;
      _searchError = null;
      _vehicleHistory = null; // Clear previous results
    });

    try {
      final userId = Supabase.instance.client.auth.currentUser?.id;
      final token = Supabase.instance.client.auth.currentSession?.accessToken;
      if (token == null || userId == null) {
        throw const HttpException('User not authenticated.');
      }

      // Call the Supabase RPC function directly
      final result = await Supabase.instance.client
          .rpc('get_vehicle_inspection_history', params: {
        'p_registration_number': registration,
      });

      // The RPC returns a list since it's a table-returning function
      if (result is List && result.isNotEmpty) {
        final rows = result;

        // Compute summary and build records
        final seenCheckposts = <String>{};
        int totalInspections = 0;
        DateTime? mostRecentDate;
        String? latestResult;
        final List<VehicleInspectionRecord> recordList = [];

        for (final row in rows) {
          final r = Map<String, dynamic>.from(row);
          totalInspections++;

          final cp = r['checkpost'] as Map<String, dynamic>? ?? {};
          final checkpostCode = cp['code'] as String?;
          if (checkpostCode != null) {
            seenCheckposts.add(checkpostCode);
          }

          final inspectionDate = r['inspection_date'];
          if (inspectionDate != null) {
            final parsed = _parseDateTime(inspectionDate);
            if (parsed != null &&
                (mostRecentDate == null || parsed.isAfter(mostRecentDate))) {
              mostRecentDate = parsed;
            }
          }

          final resultVal = r['inspection_result'];
          if (resultVal != null && latestResult == null) {
            latestResult = resultVal as String?;
          }

          recordList.add(VehicleInspectionRecord(
            inspectionId: r['inspection_id'] as String?,
            referenceNumber: r['reference_number'] as String?,
            status: r['status'] as String?,
            inspectionDate: _parseDate(inspectionDate),
            checkpostName: r['checkpost_name'] as String?,
            checkpostCode: checkpostCode,
            checkpostDistrict: r['checkpost_district'] as String?,
            officerName: r['officer_name'] as String?,
            officerBadgeReference: r['officer_badge_reference'] as String?,
            inspectionResult: r['inspection_result'] as String?,
            officerRemarks: r['officer_remarks'] as String?,
            suspiciousClassification: r['suspicious_classification'] as String?,
            reinspectionInstructions: r['reinspection_instructions'] as String?,
            submissionStatus: r['submission_status'] as String?,
            createdAt: _parseDate(r['created_at']),
            vehicleMake: r['vehicle_make'] as String?,
            vehicleModel: r['vehicle_model'] as String?,
            vehicleCategory: r['vehicle_category'] as String?,
            locationSource: r['location_source'] as String?,
          ));
        }

        final uniqueCheckposts = seenCheckposts.length;
        // Use first record's values for vehicle make/model/category summary
        final firstRecord = recordList.isNotEmpty ? recordList.first : VehicleInspectionRecord();
        final vehicleMake = firstRecord.vehicleMake;
        final vehicleModel = firstRecord.vehicleModel;
        final vehicleCategory = firstRecord.vehicleCategory;

        final history = VehicleInspectionHistory(
          registrationNumber: registration,
          vehicleMake: vehicleMake,
          vehicleModel: vehicleModel,
          vehicleCategory: vehicleCategory,
          totalInspections: totalInspections,
          uniqueCheckposts: uniqueCheckposts,
          mostRecentInspectionDate: mostRecentDate,
          latestInspectionResult: latestResult,
          records: recordList,
        );

        setState(() {
          _vehicleHistory = history;
        });

        return history;
      }

      // No records found - clear history
      setState(() {
        _vehicleHistory = null;
      });
      return null;
    } catch (error) {
      if (mounted) setState(() {
        _searchError = 'Search failed: ${error.toString()}';
        _vehicleHistory = null;
      });
      return null;
    } finally {
      if (mounted) setState(() => _isSearching = false);
    }
  }

  Future<void> _requestEmergencyAssistance() async {
    final checkpostId = _selectedCheckpostId;
    if (checkpostId == null || _sendingEmergencyAlert) return;
    final assignment = _emergencyContext!.assignments.firstWhere(
      (item) => item.id == checkpostId,
    );
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: const Text('Request emergency assistance?'),
        content: Text(
          'This will create an officer safety alert for ${assignment.name}, routed to ${assignment.stationName}. The hackathon build uses dashboard demo notifications only and does not contact real police dispatch.',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context, false),
            child: const Text('Cancel'),
          ),
          FilledButton.icon(
            style: FilledButton.styleFrom(
              backgroundColor: const Color(0xFFD92D20),
            ),
            onPressed: () => Navigator.pop(context, true),
            icon: const Icon(Icons.sos),
            label: const Text('Send SOS'),
          ),
        ],
      ),
    );
    if (confirmed != true || !mounted) return;

    setState(() {
      _sendingEmergencyAlert = true;
      _emergencyError = null;
      _emergencyNotice = null;
    });
    try {
      final token = Supabase.instance.client.auth.currentSession?.accessToken;
      final userId = Supabase.instance.client.auth.currentUser?.id;
      if (token == null || userId == null)
        throw const HttpException(
          'Your sign-in session expired. Sign in again.',
        );
      final alert = await _sosService.prepareAlert(
        officerId: userId,
        checkpostId: checkpostId,
        inspectionId: _activeInspectionId(checkpostId),
      );
      final result = await _sosService.send(alert, token, userId);
      if (!mounted) return;
      setState(() {
        _pendingAlerts = [];
        _emergencyNotice =
            'Server received ${result['reference_number']}. Station dashboard demo polling is enabled; no real police dispatch was contacted.';
      });
    } catch (error) {
      final currentId = Supabase.instance.client.auth.currentUser?.id;
      final pending = (await _sosService.loadPending())
          .where((alert) => alert.officerId == currentId)
          .toList();
      if (!mounted) return;
      setState(() {
        _pendingAlerts = pending;
        _emergencyError =
            'Not confirmed as delivered. It is saved securely on this device for retry. ${error.toString().replaceFirst('Exception: ', '')}';
      });
    } finally {
      if (mounted) setState(() => _sendingEmergencyAlert = false);
    }
  }

  Future<void> _retryEmergencyAlert(PendingEmergencyAlert alert) async {
    final token = Supabase.instance.client.auth.currentSession?.accessToken;
    final userId = Supabase.instance.client.auth.currentUser?.id;
    if (token == null || userId == null || _sendingEmergencyAlert) return;
    setState(() {
      _sendingEmergencyAlert = true;
      _emergencyError = null;
      _emergencyNotice = null;
    });
    try {
      final result = await _sosService.send(alert, token, userId);
      if (!mounted) return;
      setState(() {
        _pendingAlerts = _pendingAlerts
            .where((item) => item.requestId != alert.requestId)
            .toList();
        _emergencyNotice =
            'Server received ${result['reference_number']}. Station dashboard demo polling is enabled; no real police dispatch was contacted.';
      });
    } catch (error) {
      if (!mounted) return;
      setState(
        () => _emergencyError =
            'Still not confirmed as delivered. The same alert id will be reused safely on retry. ${error.toString().replaceFirst('Exception: ', '')}',
      );
    } finally {
      if (mounted) setState(() => _sendingEmergencyAlert = false);
    }
  }

  Future<void> _signOut() async => Supabase.instance.client.auth.signOut();

  Future<void> _saveInspectionDraft() async {
    final officer = Supabase.instance.client.auth.currentUser?.id;
    if (officer == null || _sendingEmergencyAlert) return;

    setState(() {
      _sendingEmergencyAlert = true;
      _offlineError = null;
    });

    try {
      // Create a draft inspection record locally
      final draft = {
        'id': DateTime.now().millisecondsSinceEpoch.toString(),
        'registration': _registration.text.trim().toUpperCase(),
        'driverId': _driverId.text.trim(),
        'checkpostId': _selectedCheckpostId ?? '',
        'officerId': officer,
        'inspectionDate': DateTime.now().toIso8601String(),
        'status': 'draft',
        'photoPath': _capturedPhoto?.path,
        'voiceInstructions': '',
        'syncStatus': 'pending',
        'createdAt': DateTime.now().toIso8601String(),
      };

      // Save to local storage
      final storage = FlutterSecureStorage();
      final draftsJson = await storage.read(key: 'offline_drafts_$officer') ?? '[]';
      final List<Map<String, dynamic>> drafts = List<Map<String, dynamic>>.from(jsonDecode(draftsJson));
      drafts.add(draft);
      await storage.write(key: 'offline_drafts_$officer', value: jsonEncode(drafts));

      // Load and display updated drafts
      await _loadLocalDrafts();

      if (!mounted) return;
      setState(() {});
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Inspection saved as draft locally.')),
      );
    } catch (error) {
      if (mounted) setState(() {
        _offlineError = 'Failed to save draft: ${error.toString()}';
      });
    } finally {
      if (mounted) setState(() => _sendingEmergencyAlert = false);
    }
  }

  Future<void> _loadLocalDrafts() async {
    final officer = Supabase.instance.client.auth.currentUser?.id;
    if (officer == null) return;

    final storage = FlutterSecureStorage();
    final draftsJson = await storage.read(key: 'offline_drafts_$officer');
    if (draftsJson != null && draftsJson.isNotEmpty) {
      setState(() {
        _localDrafts = List<Map<String, dynamic>>.from(jsonDecode(draftsJson));
      });
    } else {
      setState(() {
        _localDrafts = [];
      });
    }
  }

  Future<void> _syncDrafts() async {
    if (_isSyncing) return;
    for (final draft in List<Map<String, dynamic>>.from(_localDrafts)) {
      if (draft['syncStatus'] == 'pending' || draft['syncStatus'] == 'failed') {
        await _retrySyncDraft(draft);
      }
    }
  }

  Future<void> _takePhoto() async {

    setState(() => _openingCamera = true);
    try {
      final photo = await _picker.pickImage(
        source: ImageSource.camera,
        preferredCameraDevice: CameraDevice.rear,
        imageQuality: 88,
        maxWidth: 2560,
      );
      if (!mounted) return;
      if (photo != null) setState(() => _capturedPhoto = photo);
    } catch (error) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Could not open the camera: $error')),
      );
    } finally {
      if (mounted) setState(() => _openingCamera = false);
    }
  }

  void _removePhoto() => setState(() => _capturedPhoto = null);

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: Row(
          children: [
            Image.asset(
              'assets/checksetu-logo.png',
              width: 72,
              height: 44,
              fit: BoxFit.contain,
            ),
            const SizedBox(width: 10),
            const Expanded(child: Text('CHECKSETU')),
          ],
        ),
        actions: [
        IconButton(
          tooltip: 'Sign out',
          onPressed: _signOut,
          icon: const Icon(Icons.logout),
        ),
        IconButton(
          tooltip: 'Offline Drafts',
          onPressed: _isSyncing ? null : _openOfflineDrafts,
          icon: Icon(_isOffline ? Icons.cloud_off : Icons.folder_open),
        ),
      ],
      ),
      body: SafeArea(
        child: SingleChildScrollView(
          padding: const EdgeInsets.all(20),
          child: Padding(
            padding: const EdgeInsets.all(24),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  _emergencyContext?.officerName ?? 'Field Officer',
                  style: Theme.of(context).textTheme.labelLarge?.copyWith(
                    color: Theme.of(context).colorScheme.primary,
                    fontWeight: FontWeight.bold,
                  ),
                ),
                const SizedBox(height: 2),
                // Offline mode indicator
                if (_isOffline) ...[
                  Container(
                    padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                    decoration: BoxDecoration(
                      color: const Color(0xFFFFAD40),
                      borderRadius: BorderRadius.circular(12),
                    ),
                    child: Row(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        const Icon(Icons.wifi_off, color: Colors.white, size: 16),
                        const SizedBox(width: 4),
                        const Text(
                          'Offline Mode',
                          style: TextStyle(color: Colors.white, fontSize: 12),
                        ),
                      ],
                    ),
                  ),
                ] else ...[
                  const Icon(Icons.wifi, color: Colors.green, size: 16),
                ],
                const SizedBox(height: 6),
                Text(
                  'Officer dashboard',
                  style: Theme.of(context).textTheme.headlineMedium,
                ),
                const SizedBox(height: 16),
                // Offline Drafts Summary Cards
                if (_localDrafts.isNotEmpty || _isSyncing) ...[
                  Card(
                    color: Color(0xFFE8F4FD), // Ice blue background
                    margin: const EdgeInsets.only(bottom: 12),
                    child: Padding(
                      padding: const EdgeInsets.all(12),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          // Summary stats row
                          Row(
                            children: [
                              _buildDraftSummaryCard(
                                'Total Drafts',
                                _localDrafts.length,
                                Color(0xFF142B4A),
                              ),
                              const SizedBox(width: 8),
                              _buildDraftSummaryCard(
                                'Pending Sync',
                                _localDrafts.where((d) => d['syncStatus'] == 'pending').length,
                                Color(0xFFF57C00),
                              ),
                            ],
                          ),
                          const SizedBox(height: 8),
                          // Filter chips
                          SingleChildScrollView(
                            scrollDirection: Axis.horizontal,
                            child: Row(
                              children: [
                                _FilterChip(
                                  label: 'All Drafts',
                                  isSelected: _filter == null,
                                  onSelected: (selected) => setState(() => _filter = null),
                                ),
                                const SizedBox(width: 4),
                                _FilterChip(
                                  label: 'Pending',
                                  isSelected: _filter == 'pending',
                                  onSelected: (selected) => setState(() => _filter = 'pending'),
                                ),
                                const SizedBox(width: 4),
                                _FilterChip(
                                  label: 'Synced',
                                  isSelected: _filter == 'synced',
                                  onSelected: (selected) => setState(() => _filter = 'synced'),
                                ),
                                const SizedBox(width: 4),
                                _FilterChip(
                                  label: 'Failed',
                                  isSelected: _filter == 'failed',
                                  onSelected: (selected) => setState(() => _filter = 'failed'),
                                ),
                              ],
                            ),
                          ),
                          const SizedBox(height: 8),
                          // Draft list
                          ..._buildDraftCards(),
                        ],
                      ),
                    ),
                  ),
                  const SizedBox(height: 16),
                  // Sync action buttons
                  if (_isSyncing) ...[
                    const Padding(
                      padding: EdgeInsets.symmetric(vertical: 8),
                      child: Row(
                        children: [
                          SizedBox(
                            width: 20, height: 20,
                            child: CircularProgressIndicator(strokeWidth: 2),
                          ),
                          SizedBox(width: 8),
                          Text('Syncing to server…'),
                        ],
                      ),
                    ),
                  ] else if (_offlineError != null) ...[
                    Padding(
                      padding: const EdgeInsets.symmetric(vertical: 8),
                      child: Row(
                        children: [
                          Icon(Icons.error, color: Color(0xFFB3261E), size: 20),
                          SizedBox(width: 8),
                          Expanded(
                            child: Text(
                              _offlineError!,
                              style: TextStyle(color: Color(0xFFB3261E), fontSize: 12),
                            ),
                          ),
                        ],
                      ),
                    ),
                  ] else ...[
                    Row(
                      children: [
                        TextButton.icon(
                          onPressed: _isSyncing ? null : _syncDrafts,
                          icon: Icon(Icons.sync, size: 18),
                          label: const Text('Sync Now'),
                        ),
                        const Spacer(),
                        OutlinedButton.icon(
                          onPressed: () => {},
                          icon: Icon(Icons.delete, size: 18),
                          label: const Text('Clear All'),
                        ),
                      ],
                    ),
                  ],
                ] else ...[
                  const Text(
                    'No offline drafts available. Perform an inspection and save as draft to see them here.',
                    style: TextStyle(color: Colors.grey),
                  ),
                ],
                // AI Voice Assist section
                if (_isListening || _isProcessing || _suggestions.isNotEmpty || _autoFillEnabled) ...[
                  Card(
                    color: Color(0xFFE8F4FD),
                    margin: const EdgeInsets.only(bottom: 8),
                    child: Padding(
                      padding: const EdgeInsets.all(8),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          // Recording/processing indicator
                          if (_isListening) ...[
                            ListTile(
                              leading: Icon(Icons.mic, color: Color(0xFF142B4A)),
                              title: Text('Listening ($_language)...'),
                              trailing: IconButton(
                                icon: Icon(Icons.stop, color: Color(0xFFB3261E)),
                                onPressed: _stopRecording,
                                tooltip: 'Stop Recording',
                              ),
                            )
                          ] else if (_isProcessing) ...[
                            ListTile(
                              leading: Icon(Icons.mic, color: Color(0xFF142B4A)),
                              title: Text('Processing...'),
                              trailing: SizedBox(
                                width: 14, height: 14,
                                child: CircularProgressIndicator(strokeWidth: 2),
                              ),
                            )
                          ] else if (_autoFillEnabled) ...[
                            ListTile(
                              leading: Icon(Icons.auto_delete, color: Color(0xFF142B4A)),
                              title: Text('Auto-Fill Enabled - Review fields below'),
                            )
                          ] else ...[
                            ListTile(
                              leading: Icon(Icons.mic, color: Color(0xFF142B4A)),
                              title: Text('Auto-Fill Suggestions'),
                            ),
                          ],
                          // Recorded transcript
                          if (_recordedText.isNotEmpty) ...[
                            Padding(
                              padding: const EdgeInsets.only(top: 4),
                              child: Text(
                                'Transcript: $_recordedText',
                                style: TextStyle(fontSize: 12, color: Color(0xFF142B4A)),
                              ),
                            ),
                          ],
                          // Suggestions list
                          if (_suggestions.isNotEmpty) ...[
                            ..._buildSuggestionsList(),
                          ] else ...[
                            const Padding(
                              padding: EdgeInsets.only(top: 4),
                              child: Text(
                                'No suggestions yet. Speak now.',
                                style: TextStyle(fontSize: 12, color: Colors.grey),
                              ),
                            ),
                          ],
                          // Action buttons
                          Padding(
                            padding: const EdgeInsets.only(top: 8),
                            child: Wrap(
                              spacing: 8,
                              children: [
                                if (_suggestions.isNotEmpty) ...[
                                  FilledButton(
                                    onPressed: _isProcessing ? null : _applySuggestions,
                                    child: const Text('Apply Suggested Fields'),
                                  ),
                                  OutlinedButton(
                                    onPressed: _isProcessing ? null : _discardSuggestions,
                                    child: const Text('Discard Suggestions'),
                                  ),
                                ] else ...[
                                  FilledButton(
                                    onPressed: _isProcessing ? null : _reviewAutoFill,
                                    child: const Text('Review Auto-Fill'),
                                  ),
                                ],
                                if (_recordedText.isNotEmpty)...[
                                  OutlinedButton(
                                    onPressed: _isProcessing ? null : () => setState(() => _recordedText = ''),
                                    child: const Text('Clear'),
                                  ),
                                ],
                              ],
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),
                  ] else ...[
                    // Quick voice assist button when not active
                    Tooltip(
                      message: 'Tap to start AI Voice Assist',
                      child: FilledButton.icon(
                        onPressed: _isProcessing ? null : _startRecording,
                        icon: Icon(_isListening ? Icons.stop : Icons.mic),
                        label: Text(_isListening ? 'Listening' : 'AI Voice Assist'),
                      ),
                    ),
                  ],
                const SizedBox(height: 16),
                _buildEmergencyPanel(),
                const SizedBox(height: 16),
                Card(
                  child: Padding(
                    padding: const EdgeInsets.all(20),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          'Field Operations',
                          style: Theme.of(context).textTheme.titleLarge,
                        ),
                        const SizedBox(height: 8),
                        DemoVehicleLookup(onUseVehicle: (registration) {
                          setState(() {
                            _registration.text = registration;
                            _showVoice = false;
                          });
                          ScaffoldMessenger.of(context).showSnackBar(
                            const SnackBar(content: Text('Registration added to Driver Details.')),
                          );
                        }),
                        const SizedBox(height: 16),
                        _driverDetails(),
                      ],
                    ),
                  ),
                ),
                const SizedBox(height: 16),
                Card(
                  child: Padding(
                    padding: const EdgeInsets.all(20),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          'Inspection evidence',
                          style: Theme.of(context).textTheme.titleLarge,
                        ),
                        const SizedBox(height: 8),
                        const Text(
                          'Use the phone camera to capture a photo for an inspection.',
                        ),
                        const SizedBox(height: 14),
                        FilledButton.icon(
                          onPressed: _openingCamera ? null : _takePhoto,
                          icon: _openingCamera
                              ? const SizedBox(
                                  width: 18,
                                  height: 18,
                                  child: CircularProgressIndicator(
                                    strokeWidth: 2,
                                  ),
                                )
                              : const Icon(Icons.camera_alt_outlined),
                          label: Text(
                            _openingCamera ? 'Opening camera…' : 'Take photo',
                          ),
                        ),
                        if (_capturedPhoto != null) ...[
                          const SizedBox(height: 14),
                          ClipRRect(
                            borderRadius: BorderRadius.circular(12),
                            child: Image.file(
                              File(_capturedPhoto!.path),
                              height: 260,
                              width: double.infinity,
                              fit: BoxFit.cover,
                            ),
                          ),
                          const SizedBox(height: 8),
                          Text(
                            'Photo captured: ${_capturedPhoto!.name}',
                            style: Theme.of(context).textTheme.bodySmall,
                          ),
                          Align(
                            alignment: Alignment.centerRight,
                            child: TextButton.icon(
                              onPressed: _removePhoto,
                              icon: const Icon(Icons.delete_outline),
                              label: const Text('Remove photo'),
                            ),
                          ),
                        ],
                      ],
                    ),
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }

  DateTime? _parseDateTime(dynamic value) {
    if (value == null) return null;
    if (value is DateTime) return value;
    if (value is String) {
      try {
        return DateTime.parse(value);
      } catch (_) {
        return null;
      }
    }
    return null;
  }

  String? _parseDate(dynamic value) {
    if (value == null) return null;
    if (value is String) {
      final parsed = DateTime.parse(value);
      return '${parsed.year}-${parsed.month.toString().padLeft(2, '0')}-${parsed.day.toString().padLeft(2, '0')}';
    }
    if (value is DateTime) {
      return '${value.year}-${value.month.toString().padLeft(2, '0')}-${value.day.toString().padLeft(2, '0')}';
    }
    return null;
  }

  _FilterChip({
    required String label,
    required bool isSelected,
    required ValueChanged<bool> onSelected,
  }) => FilterChip(
    label: Text(label),
    selected: isSelected,
    onSelected: onSelected,
    selectedColor: Color(0xFF142B4A),
    backgroundColor: Color(0xFFE8F4FD),
    checkmarkColor: Color(0xFF142B4A),
  );

  Widget _buildDraftSummaryCard(String label, int count, Color color) => Card(
    color: color,
    margin: const EdgeInsets.all(4),
    child: Padding(
      padding: const EdgeInsets.all(8),
      child: Text(
        '$label: $count',
        style: const TextStyle(color: Colors.white, fontWeight: FontWeight.bold, fontSize: 16),
      ),
    ),
  );

  List<Widget> _buildDraftCards() {
    var filtered = _localDrafts;
    if (_filter != null) {
      final filterValue = _filter!;
      if (filterValue == 'pending') {
        filtered = _localDrafts.where((d) => d['syncStatus'] == 'pending').toList();
      } else if (filterValue == 'synced') {
        filtered = _localDrafts.where((d) => d['syncStatus'] == 'synced').toList();
      } else if (filterValue == 'failed') {
        filtered = _localDrafts.where((d) => d['syncStatus'] == 'failed').toList();
      }
    }
    if (filtered.isEmpty) return const [
      Text(
        'No drafts match the filter.',
        style: TextStyle(color: Colors.grey),
      )
    ];
    return filtered.map((draft) => _buildDraftCard(draft)).toList();
  }

  Widget _buildDraftCard(Map<String, dynamic> draft) {
    final syncStatus = draft['syncStatus'] ?? 'pending';
    final isSyncing = syncStatus == 'pending';
    final isSynced = syncStatus == 'synced';
    final isFailed = syncStatus == 'failed';
    final color = isFailed
        ? Color(0xFFB3261E)
        : isSynced
            ? Color(0xFF1B5E20)
            : Color(0xFFF57C00);
    final statusText = isFailed ? 'Failed' : isSynced ? 'Synced' : 'Pending';
    return Card(
      color: Color(0xFFE8F4FD),
      margin: const EdgeInsets.only(bottom: 8),
      child: Padding(
        padding: const EdgeInsets.all(8),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        'Vehicle: ${draft['registration'] ?? 'Unknown'}',
                        style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 12),
                      ),
                      Text(
                        'Checkpost: ${draft['checkpostId'] ?? ''}',
                        style: TextStyle(fontSize: 10, color: Colors.grey[600]),
                      ),
                      Text(
                        'Date: ${draft['inspectionDate'] ?? ''}',
                        style: TextStyle(fontSize: 10, color: Colors.grey[600]),
                      ),
                    ],
                  ),
                ),
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                  decoration: BoxDecoration(
                    color: color.withValues(alpha: 0.2),
                    borderRadius: BorderRadius.circular(8),
                    border: Border.all(color: color, width: 1),
                  ),
                  child: Text(
                    statusText,
                    style: TextStyle(color: color, fontSize: 10, fontWeight: FontWeight.bold),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 6),
            Row(
              children: [
                const Icon(Icons.remove_circle_outline, size: 16, color: Colors.grey),
                const SizedBox(width: 4),
                Text(
                  'Inspection ID: ${draft['id'] ?? ''}',
                  style: TextStyle(fontSize: 10, color: Colors.grey[700]),
                ),
              ],
            ),
            if (isSyncing) ...[
              const Padding(
                padding: EdgeInsets.only(top: 4),
                child: Row(
                  children: [
                    SizedBox(
                      width: 14, height: 14,
                      child: CircularProgressIndicator(strokeWidth: 2),
                    ),
                    SizedBox(width: 4),
                    Text('Syncing…'),
                  ],
                ),
              ),
            ],
            Wrap(
              spacing: 8,
              children: [
                TextButton.icon(
                  onPressed: isSyncing ? null : () => _viewDraft(draft),
                  icon: const Icon(Icons.visibility, size: 14),
                  label: const Text('View', style: TextStyle(fontSize: 10)),
                ),
                if (!isSynced) ...[
                  TextButton.icon(
                    onPressed: isSyncing ? null : () => _editDraft(draft),
                    icon: const Icon(Icons.edit, size: 14),
                    label: const Text('Edit', style: TextStyle(fontSize: 10)),
                  ),
                ],
                if (!isSynced) ...[
                  TextButton.icon(
                    onPressed: isSyncing ? null : () => _deleteDraft(draft),
                    icon: const Icon(Icons.delete, size: 14),
                    label: const Text('Delete', style: TextStyle(fontSize: 10)),
                  ),
                ],
                if (!isSynced) ...[
                  TextButton.icon(
                    onPressed: isSyncing ? null : () => _retrySyncDraft(draft),
                    icon: const Icon(Icons.sync, size: 14),
                    label: const Text('Retry', style: TextStyle(fontSize: 10)),
                  ),
                ],
              ],
            ),
          ],
        ),
      ),
    );
  }

  Future<void> _openOfflineDrafts() async {
    await _loadLocalDrafts();
    if (!mounted) return;
    await Navigator.of(context).push(MaterialPageRoute<void>(builder: (context) {
      return StatefulBuilder(builder: (context, refresh) {
        DraftListItem itemFor(Map<String, dynamic> d) => DraftListItem(
          id: d['id'].toString(),
          registration: d['registration']?.toString() ?? 'Unknown',
          checkpost: d['checkpostName']?.toString() ?? d['checkpostId']?.toString() ?? '',
          updatedAt: DateTime.tryParse(d['createdAt']?.toString() ?? '') ?? DateTime.now(),
          status: switch (d['syncStatus']) {
            'synced' => DraftSyncStatus.synced,
            'failed' || 'needs_review' => DraftSyncStatus.failed,
            _ => DraftSyncStatus.pending,
          },
        );
        Map<String, dynamic> record(DraftListItem item) =>
          _localDrafts.firstWhere((d) => d['id'].toString() == item.id);
        Future<void> refreshAfter(Future<void> action) async {
          await action;
          if (!mounted) return;
          await _loadLocalDrafts();
          if (context.mounted) {
            refresh(() {});
            if (_offlineError != null) {
              ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(_offlineError!)));
            }
          }
        }
        return OfflineDraftsScreen(
          items: _localDrafts.map(itemFor).toList(),
          onView: (item) => refreshAfter(_viewDraft(record(item))),
          onEdit: (item) => refreshAfter(_editDraft(record(item))),
          onDelete: (item) => refreshAfter(_deleteDraft(record(item))),
          onRetry: (item) => refreshAfter(_retrySyncDraft(record(item))),
          onSyncNow: () => refreshAfter(_syncDrafts()),
        );
      });
    }));
  }

  Future<void> _viewDraft(Map<String, dynamic> draft) async {
    await showDialog<void>(context: context, builder: (dialog) => AlertDialog(
      title: const Text('Inspection draft'),
      content: SingleChildScrollView(child: Text(
        'Vehicle: ${draft['registration'] ?? ''}\n'
        'Category: ${draft['category'] ?? ''}\n'
        'Driver reference: ${draft['driverId'] ?? ''}\n'
        'Checkpost: ${draft['checkpostId'] ?? ''}\n'
        'Status: ${draft['syncStatus'] ?? 'pending'}\n'
        'Server ID: ${draft['serverId'] ?? 'Not synced'}')),
      actions: [TextButton(onPressed: () => Navigator.pop(dialog), child: const Text('Close'))],
    ));
  }

  Future<void> _persistDrafts() async {
    final officer = Supabase.instance.client.auth.currentUser?.id;
    if (officer == null) throw StateError('Sign in required');
    await const FlutterSecureStorage().write(
      key: 'offline_drafts_$officer', value: jsonEncode(_localDrafts));
  }

  Future<void> _editDraft(Map<String, dynamic> draft) async {
    if (draft['syncStatus'] == 'synced' || draft['syncStatus'] == 'needs_review') return;
    final registration = TextEditingController(text: draft['registration']?.toString());
    final category = TextEditingController(text: draft['category']?.toString());
    final accepted = await showDialog<bool>(context: context, builder: (dialog) => AlertDialog(
      title: const Text('Edit draft'),
      content: Column(mainAxisSize: MainAxisSize.min, children: [
        TextField(controller: registration, decoration: const InputDecoration(labelText: 'Registration')),
        TextField(controller: category, decoration: const InputDecoration(labelText: 'Vehicle category')),
      ]),
      actions: [
        TextButton(onPressed: () => Navigator.pop(dialog, false), child: const Text('Cancel')),
        FilledButton(onPressed: () => Navigator.pop(dialog, true), child: const Text('Save')),
      ],
    ));
    if (accepted == true && mounted) {
      draft['registration'] = registration.text.trim().toUpperCase();
      draft['category'] = category.text.trim();
      draft['updatedAt'] = DateTime.now().toUtc().toIso8601String();
      await _persistDrafts();
    }
    registration.dispose();
    category.dispose();
  }

  Future<void> _deleteDraft(Map<String, dynamic> draft) async {
    final confirmed = await showDialog<bool>(context: context, builder: (dialog) => AlertDialog(
      title: const Text('Delete local draft?'),
      content: const Text('This removes the local copy. It does not delete server records.'),
      actions: [
        TextButton(onPressed: () => Navigator.pop(dialog, false), child: const Text('Cancel')),
        TextButton(onPressed: () => Navigator.pop(dialog, true), child: const Text('Delete')),
      ],
    ));
    if (confirmed != true || !mounted) return;
    _localDrafts.removeWhere((d) => d['id'] == draft['id']);
    await _persistDrafts();
  }

  Future<void> _retrySyncDraft(Map<String, dynamic> draft) async {
    if (_isSyncing || draft['syncStatus'] == 'synced') return;
    if (draft['syncStatus'] == 'needs_review') {
      _offlineError = 'Check the server for this draft before retrying.';
      return;
    }
    final base = const String.fromEnvironment('AI_SERVICE_URL');
    final token = Supabase.instance.client.auth.currentSession?.accessToken;
    final category = draft['category']?.toString().trim() ?? '';
    final registration = draft['registration']?.toString().trim() ?? '';
    final post = draft['checkpostId']?.toString() ?? '';
    if (base.isEmpty || token == null || category.isEmpty || registration.length < 3 || post.isEmpty) {
      if (mounted) setState(() => _offlineError = 'Configure the API and complete the registration, category and checkpost first.');
      return;
    }
    if ((draft['photoPath']?.toString().isNotEmpty ?? false) ||
        (draft['voiceInstructions']?.toString().isNotEmpty ?? false) ||
        (draft['driverId']?.toString().isNotEmpty ?? false)) {
      if (mounted) setState(() => _offlineError = 'This draft contains extra data. Its upload mapping is still required; the local copy was kept.');
      return;
    }
    setState(() { _isSyncing = true; _offlineError = null; });
    final client = HttpClient();
    try {
      // Persist uncertainty before sending so a restart cannot blindly repeat a create.
      draft['syncStatus'] = 'needs_review';
      await _persistDrafts();
      final request = await client.postUrl(Uri.parse('$base/api/v1/inspections'));
      request.headers.contentType = ContentType.json;
      request.headers.set(HttpHeaders.authorizationHeader, 'Bearer $token');
      request.write(jsonEncode({'checkpost_id': post, 'registration_number': registration,
        'vehicle_category': category}));
      final response = await request.close().timeout(const Duration(seconds: 20));
      final body = await utf8.decoder.bind(response).join();
      if (response.statusCode == 201) {
        final result = jsonDecode(body) as Map<String, dynamic>;
        draft['serverId'] = result['inspection_id'];
        draft['syncStatus'] = 'synced';
      } else if (response.statusCode >= 400 && response.statusCode < 500) {
        draft['syncStatus'] = 'failed';
        _offlineError = 'Server rejected the draft (HTTP ${response.statusCode}).';
      } else {
        _offlineError = 'Server receipt is uncertain. Check the server before retrying.';
      }
      await _persistDrafts();
    } catch (_) {
      _offlineError = 'Sync was not confirmed. Check the server before retrying.';
    } finally {
      client.close(force: true);
      if (mounted) setState(() => _isSyncing = false);
    }
  }

  Widget _buildEmergencyPanel() {
    final assignments =
        _emergencyContext?.assignments ?? const <EmergencyAssignment>[];
    final canRequest =
        !_loadingEmergencyContext &&
        assignments.isNotEmpty &&
        _selectedCheckpostId != null &&
        _pendingAlerts.isEmpty;
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(18),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                const Icon(Icons.sos, color: Color(0xFFD92D20)),
                const SizedBox(width: 8),
                Expanded(
                  child: Text(
                    'Emergency police assistance',
                    style: Theme.of(context).textTheme.titleLarge
                        ?.copyWith(fontWeight: FontWeight.bold),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 5),
            const Text(
              'SOS creates an authenticated officer-safety alert for the assigned station.',
            ),
            if (_loadingEmergencyContext) ...[
              const SizedBox(height: 14),
              const LinearProgressIndicator(),
              const SizedBox(height: 5),
              const Text('Verifying officer assignment…'),
            ] else if (assignments.length > 1) ...[
              const SizedBox(height: 12),
              DropdownButtonFormField<String>(
                initialValue: _selectedCheckpostId,
                decoration: const InputDecoration(
                  labelText: 'Assigned checkpost',
                ),
                hint: const Text('Select your current assignment'),
                items: assignments
                    .map(
                      (item) => DropdownMenuItem(
                        value: item.id,
                        child: Text(
                          '${item.name} · ${item.stationName}',
                          overflow: TextOverflow.ellipsis,
                        ),
                      ),
                    )
                    .toList(),
                onChanged: _sendingEmergencyAlert
                    ? null
                    : (value) => setState(() => _selectedCheckpostId = value),
              ),
            ] else if (assignments.length == 1) ...[
              const SizedBox(height: 8),
              Text(
                'Assigned: ${assignments.first.name} · ${assignments.first.stationName}',
                style: Theme.of(context).textTheme.bodySmall,
              ),
            ],
            const SizedBox(height: 14),
            SizedBox(
              width: double.infinity,
              child: FilledButton.icon(
                style: FilledButton.styleFrom(
                  backgroundColor: const Color(0xFFD92D20),
                  foregroundColor: Colors.white,
                  minimumSize: const Size.fromHeight(54),
                ),
                onPressed: canRequest && !_sendingEmergencyAlert
                    ? _requestEmergencyAssistance
                    : null,
                icon: _sendingEmergencyAlert
                    ? const SizedBox(
                        width: 18,
                        height: 18,
                        child: CircularProgressIndicator(
                          color: Colors.white,
                          strokeWidth: 2,
                        ),
                      )
                    : const Icon(Icons.sos),
                label: Text(
                  _sendingEmergencyAlert
                      ? 'Sending SOS…'
                      : 'Request Emergency Assistance',
                  style: const TextStyle(fontWeight: FontWeight.bold),
                ),
              ),
            ),
            if (_emergencyError != null) ...[
              const SizedBox(height: 10),
              Text(
                _emergencyError!,
                style: TextStyle(color: Theme.of(context).colorScheme.error),
              ),
            ],
            if (_emergencyNotice != null) ...[
              const SizedBox(height: 10),
              Text(
                _emergencyNotice!,
                style: const TextStyle(color: Color(0xFF256B43)),
              ),
            ],
            if (_pendingAlerts.isNotEmpty) ...[
              const SizedBox(height: 12),
              for (final alert in _pendingAlerts)
                ListTile(
                  contentPadding: EdgeInsets.zero,
                  leading: const Icon(
                    Icons.cloud_off,
                    color: Color(0xFFD92D20),
                  ),
                  title: const Text('SOS not delivered'),
                  subtitle: const Text(
                    'Stored securely; retry keeps the same alert id.',
                  ),
                  trailing: TextButton(
                    onPressed: _sendingEmergencyAlert
                        ? null
                        : () => _retryEmergencyAlert(alert),
                    child: const Text('Retry'),
                  ),
                ),
            ],
            const SizedBox(height: 8),
            Text(
              'Demo notification delivery uses the authorized dashboard poll. It does not contact real police dispatch.',
              style: Theme.of(context).textTheme.bodySmall,
            ),
          ],
        ),
      ),
    );
  }
}
