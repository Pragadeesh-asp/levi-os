# The Windows and Android apps

Both apps show the website in a window of their own. They need the internet, and a change to the website reaches them without a new download.

| | Windows | Android |
| --- | --- | --- |
| Code | `apps/windows` (Tauri, uses the Edge WebView2 that comes with Windows) | `apps/android` (plain Java, uses Android's own web view) |
| Needs | Windows 10 or 11, 64-bit | Android 8 or newer |
| Installs | for your Windows account only | from the APK file |
| Adds | its own window that remembers its size | two reminders, camera for receipts, downloads, shortcuts to My day and Money |

Only `https://levi-levelling.vercel.app` can open inside the apps. Every other link opens in your normal browser. Each app keeps its own sign-in, so you sign in once with your email and password.

## Permissions on Android

Nothing is asked when you install it. Notifications are asked for when you turn a reminder on, and location when you press "Use my location" in Places. Reminder times stay on the phone.

## Remove it

Uninstall it like any other app. Your records stay, because they are in your database and not in the app.

## Use your own copy

Change the address in `apps/windows/src/main.rs`, `apps/windows/ui/index.html`, `apps/windows/tauri.conf.json` and `SITE` in `apps/android/app/src/main/java/com/levi/leveling/MainActivity.java`, and the package name in the Android app.

## Make a release

1. Raise the version in `package.json`, `apps/windows/Cargo.toml`, `apps/windows/tauri.conf.json` and `apps/android/app/build.gradle.kts` (`versionCode` too).
2. Push. The workflow "Windows and Android apps" builds and tests both and keeps the files.
3. Sign the Android file on the owner's computer with `apksigner`. Its key is never in this repository, and Android accepts an update only when it is signed with the same key.
4. Publish both files with `SHA256SUMS.txt`.
