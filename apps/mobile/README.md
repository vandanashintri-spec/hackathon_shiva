# Flutter Mobile Application

This directory contains the Flutter application for Field Officers.

It will manage authentication, assigned checkposts, vehicle inspections, documents, location capture, offline drafts, synchronization, and officer-confirmed AI assistance.

Dependencies are managed independently through `pubspec.yaml`. Do not add implementation code or install dependencies as part of initial project setup.

## Local client configuration

Provide only the Supabase project URL and publishable key at build/run time; never use a service-role key. Copy `env.local.json.example` to the ignored local `env.local.json` file in this directory and launch/build with Flutter's `--dart-define-from-file=env.local.json` option. Set `AI_SERVICE_URL` to the reachable FastAPI base URL. Android emulator builds can use `http://10.0.2.2:8000`; a physical phone needs the computer's LAN address and FastAPI must allow that network. Read values in Dart with `String.fromEnvironment`; do not commit real local configuration.

If Firebase is added, use the FlutterFire CLI to configure the app targets and generate `lib/firebase_options.dart`. Firebase client configuration is not a service-account credential, but API keys should still be restricted in the provider console. Never put a Firebase service-account JSON file or other server credential in the Flutter app.

## Emergency assistance prototype

The SOS action requires an authenticated Supabase Field Officer and an active assigned checkpost. The mobile app stores unconfirmed requests in encrypted device storage and reuses the same request id on retry. A server-confirmed alert is shown as received by CheckSetu only; receiver updates are visible in the web **Alerts & Notifications** screen through authenticated 10-second dashboard polling. This hackathon flow does not contact police dispatch, send SMS, or use Firebase push notifications.
