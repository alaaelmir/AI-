# 17. Push notifications: Expo push service, Android first, generic lock-screen text

- **Status:** Proposed
- **Date:** 2027-01-01

## Context

Reminders reach a student only while the app is open. #118 asks for delivery when it is closed. Push
was left out of v1, and the app has only run as a web app; a native build has never been made or
tried.

From Expo's documentation, read on 2027-01-01
([setup](https://docs.expo.dev/push-notifications/push-notifications-setup/),
[sending](https://docs.expo.dev/push-notifications/sending-notifications/),
[FAQ](https://docs.expo.dev/push-notifications/faq/)):

- Expo Go does not support push since SDK 53, so testing needs a development build.
- Android needs a Firebase project (`google-services.json` and an FCM V1 service account key).
- iPhone credentials need a paid Apple Developer account.
- Sending is free: up to 100 messages a request and 600 a second.

## Decision

- **Android only** for the first version. iPhone waits for an Apple account, and web push is left out.
- New client packages, which the team has to agree to: `expo-notifications`, `expo-constants` and
  `expo-dev-client`.
- The app asks for permission only when the student turns "Phone notifications" on in Profile.
- Tokens go in a `push_tokens` table with row-level security. A token belongs to one account: it is
  moved on sign-in to another account and removed on sign-out.
- A `send-push` Edge Function, called on a schedule by the database (`pg_cron` with `pg_net`,
  authenticated with a secret), sends notifications not yet pushed, up to one hour old, and marks
  them. It removes a token that Expo reports as `DeviceNotRegistered`.
- The existing per-type switches (#117) apply, because a muted type is never stored.
- **The pushed text is generic**, such as "An exam is coming up". Course codes, titles and names stay
  in the app, so they do not pass through Expo and Google or show on a lock screen.

## Consequences

- Each developer who tests it needs an Android phone and the development build. The team also needs
  Expo and Firebase accounts; the Firebase key is a secret and is never committed.
- `pg_net` has to be enabled by hand, like `pg_cron`.
- A push can arrive up to one scheduling interval after the reminder is created.
- Delivery is not guaranteed, and receipts are not checked.
- Screens that work in a browser may need fixes to work on a phone.
