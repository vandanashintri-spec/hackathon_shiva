import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'dart:math';

import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:geolocator/geolocator.dart';

const _apiBaseUrl = String.fromEnvironment('AI_SERVICE_URL');
const _pendingStorageKey = 'checksetu_pending_sos_alerts';

class EmergencyAssignment {
  const EmergencyAssignment({
    required this.id,
    required this.name,
    required this.stationName,
  });

  final String id;
  final String name;
  final String stationName;

  factory EmergencyAssignment.fromJson(Map<String, dynamic> json) {
    final station = json['station'] as Map<String, dynamic>? ?? const {};
    return EmergencyAssignment(
      id: json['id'] as String,
      name: json['name'] as String? ?? 'Assigned checkpost',
      stationName: station['name'] as String? ?? 'Assigned police station',
    );
  }
}

class EmergencyContext {
  const EmergencyContext({
    required this.officerId,
    required this.officerName,
    required this.badgeId,
    required this.assignments,
    required this.activeInspections,
  });

  final String officerId;
  final String officerName;
  final String? badgeId;
  final List<EmergencyAssignment> assignments;
  final List<Map<String, dynamic>> activeInspections;

  factory EmergencyContext.fromJson(Map<String, dynamic> json) {
    final officer = json['officer'] as Map<String, dynamic>? ?? const {};
    return EmergencyContext(
      officerId: officer['id'] as String? ?? '',
      officerName: officer['name'] as String? ?? 'Authenticated officer',
      badgeId: officer['badge_id'] as String?,
      assignments: (json['assigned_checkposts'] as List<dynamic>? ?? const [])
          .whereType<Map<String, dynamic>>()
          .map(EmergencyAssignment.fromJson)
          .toList(),
      activeInspections:
          (json['active_inspections'] as List<dynamic>? ?? const [])
              .whereType<Map<String, dynamic>>()
              .toList(),
    );
  }
}

class PendingEmergencyAlert {
  const PendingEmergencyAlert({
    required this.requestId,
    required this.officerId,
    required this.checkpostId,
    required this.createdAt,
    this.inspectionId,
    this.latitude,
    this.longitude,
  });

  final String requestId;
  final String officerId;
  final String checkpostId;
  final String? inspectionId;
  final DateTime createdAt;
  final double? latitude;
  final double? longitude;

  Map<String, dynamic> toJson() => {
    'request_id': requestId,
    'officer_id': officerId,
    'checkpost_id': checkpostId,
    'inspection_id': inspectionId,
    'created_at': createdAt.toIso8601String(),
    'latitude': latitude,
    'longitude': longitude,
  };

  factory PendingEmergencyAlert.fromJson(Map<String, dynamic> json) =>
      PendingEmergencyAlert(
        requestId: json['request_id'] as String,
        officerId: json['officer_id'] as String,
        checkpostId: json['checkpost_id'] as String,
        inspectionId: json['inspection_id'] as String?,
        createdAt: DateTime.parse(json['created_at'] as String),
        latitude: (json['latitude'] as num?)?.toDouble(),
        longitude: (json['longitude'] as num?)?.toDouble(),
      );
}

class SOSService {
  const SOSService();

  static const _storage = FlutterSecureStorage();

  bool get isConfigured => _apiBaseUrl.trim().isNotEmpty;

  Future<Map<String, dynamic>> _request(
    String method,
    String path,
    String accessToken, {
    Map<String, dynamic>? body,
  }) async {
    if (!isConfigured) {
      throw const HttpException(
        'FastAPI is not configured for the mobile app.',
      );
    }
    final client = HttpClient()..connectionTimeout = const Duration(seconds: 8);
    try {
      final uri = Uri.parse(
        '${_apiBaseUrl.replaceFirst(RegExp(r'/+$'), '')}/api/v1$path',
      );
      final request = await client
          .openUrl(method, uri)
          .timeout(const Duration(seconds: 10));
      request.headers
        ..set(HttpHeaders.authorizationHeader, 'Bearer $accessToken')
        ..set(HttpHeaders.acceptHeader, 'application/json');
      if (body != null) {
        request.headers.contentType = ContentType.json;
        request.write(jsonEncode(body));
      }
      final response = await request.close().timeout(
        const Duration(seconds: 12),
      );
      final responseText = await utf8.decoder
          .bind(response)
          .join()
          .timeout(const Duration(seconds: 12));
      if (response.statusCode < 200 || response.statusCode >= 300) {
        String detail = 'The server did not accept the request.';
        try {
          detail =
              (jsonDecode(responseText) as Map<String, dynamic>)['detail']
                  as String? ??
              detail;
        } catch (_) {}
        throw HttpException(detail, uri: uri);
      }
      final decoded = jsonDecode(responseText);
      if (decoded is Map<String, dynamic>) return decoded;
      throw const HttpException('The server response was not valid JSON.');
    } finally {
      client.close(force: true);
    }
  }

  Future<EmergencyContext> loadContext(
    String accessToken,
    String expectedOfficerId,
  ) async {
    try {
      final context = EmergencyContext.fromJson(
        await _request('GET', '/emergency-alerts/context', accessToken),
      );
      if (context.officerId != expectedOfficerId)
        throw const HttpException(
          'The backend officer does not match the signed-in account.',
        );
      await _storage.write(
        key: 'checksetu_sos_context_$expectedOfficerId',
        value: jsonEncode({
          'officer': {
            'id': context.officerId,
            'name': context.officerName,
            'badge_id': context.badgeId,
          },
          'assigned_checkposts': context.assignments
              .map(
                (item) => {
                  'id': item.id,
                  'name': item.name,
                  'station': {'name': item.stationName},
                },
              )
              .toList(),
          'active_inspections': context.activeInspections,
        }),
      );
      return context;
    } catch (error) {
      final cached = await _storage.read(
        key: 'checksetu_sos_context_$expectedOfficerId',
      );
      if (cached == null) rethrow;
      final context = EmergencyContext.fromJson(
        jsonDecode(cached) as Map<String, dynamic>,
      );
      if (context.officerId != expectedOfficerId) rethrow;
      return context;
    }
  }

  Future<List<PendingEmergencyAlert>> loadPending() async {
    final saved = await _storage.read(key: _pendingStorageKey);
    if (saved == null || saved.isEmpty) return const [];
    try {
      return (jsonDecode(saved) as List<dynamic>)
          .whereType<Map<String, dynamic>>()
          .map(PendingEmergencyAlert.fromJson)
          .toList();
    } catch (_) {
      return const [];
    }
  }

  Future<void> _savePending(List<PendingEmergencyAlert> alerts) async {
    await _storage.write(
      key: _pendingStorageKey,
      value: jsonEncode(alerts.map((alert) => alert.toJson()).toList()),
    );
  }

  Future<void> queue(PendingEmergencyAlert alert) async {
    final existing = await loadPending();
    if (existing.any((item) => item.requestId == alert.requestId)) return;
    await _savePending([...existing, alert]);
  }

  Future<void> removePending(String requestId) async {
    final remaining = (await loadPending())
        .where((item) => item.requestId != requestId)
        .toList();
    await _savePending(remaining);
  }

  Future<PendingEmergencyAlert> prepareAlert({
    required String officerId,
    required String checkpostId,
    String? inspectionId,
  }) async {
    double? latitude;
    double? longitude;
    try {
      if (await Geolocator.isLocationServiceEnabled()) {
        var permission = await Geolocator.checkPermission();
        if (permission == LocationPermission.denied)
          permission = await Geolocator.requestPermission();
        if (permission != LocationPermission.denied &&
            permission != LocationPermission.deniedForever) {
          final position = await Geolocator.getCurrentPosition(
            locationSettings: const LocationSettings(
              accuracy: LocationAccuracy.high,
              timeLimit: Duration(seconds: 8),
            ),
          );
          latitude = position.latitude;
          longitude = position.longitude;
        }
      }
    } catch (_) {
      // The API uses the assigned checkpost coordinates when device GPS is unavailable.
    }
    return PendingEmergencyAlert(
      requestId: _newRequestId(),
      officerId: officerId,
      checkpostId: checkpostId,
      inspectionId: inspectionId,
      createdAt: DateTime.now().toUtc(),
      latitude: latitude,
      longitude: longitude,
    );
  }

  Future<Map<String, dynamic>> send(
    PendingEmergencyAlert alert,
    String accessToken,
    String officerId,
  ) async {
    if (alert.officerId != officerId)
      throw const HttpException(
        'This queued SOS belongs to a different signed-in officer.',
      );
    // Persist before transmission so an ambiguous timeout can be retried with the same idempotency key.
    await queue(alert);
    final response = await _request(
      'POST',
      '/emergency-alerts',
      accessToken,
      body: {
        'client_request_id': alert.requestId,
        'checkpost_id': alert.checkpostId,
        'inspection_id': alert.inspectionId,
        'latitude': alert.latitude,
        'longitude': alert.longitude,
        'emergency_type': 'officer_safety',
      },
    );
    await removePending(alert.requestId);
    return response;
  }

  String _newRequestId() {
    final bytes = List<int>.generate(16, (_) => Random.secure().nextInt(256));
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    final hex = bytes
        .map((byte) => byte.toRadixString(16).padLeft(2, '0'))
        .join();
    return '${hex.substring(0, 8)}-${hex.substring(8, 12)}-${hex.substring(12, 16)}-${hex.substring(16, 20)}-${hex.substring(20)}';
  }
}
