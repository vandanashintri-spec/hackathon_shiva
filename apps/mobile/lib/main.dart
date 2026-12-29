import 'dart:io';

import 'package:flutter/material.dart';
import 'package:image_picker/image_picker.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

import 'features/emergency_assistance/sos_service.dart';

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
  XFile? _capturedPhoto;
  bool _openingCamera = false;
  bool _loadingEmergencyContext = true;
  bool _sendingEmergencyAlert = false;
  EmergencyContext? _emergencyContext;
  List<PendingEmergencyAlert> _pendingAlerts = const [];
  String? _selectedCheckpostId;
  String? _emergencyError;
  String? _emergencyNotice;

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
                const SizedBox(height: 8),
                Text(
                  'Officer dashboard',
                  style: Theme.of(context).textTheme.headlineMedium,
                ),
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
                        const Text(
                          'Vehicle inspection and checkpost workspaces will be '
                          'available for authorized Field Officers.',
                        ),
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
