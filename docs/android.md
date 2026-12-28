# Build the Android app

## Install the tools, once

For Arch Linux. Together they're about 700 MB to download.

1. Java and Node.js.
   ```
   sudo pacman -S --needed jdk21-openjdk nodejs npm
   ```
2. Google's command-line tools.
   ```
   mkdir -p ~/Android/Sdk/cmdline-tools && cd ~/Android/Sdk/cmdline-tools
   curl -O https://dl.google.com/android/repository/commandlinetools-linux-17093898_latest.zip
   unzip commandlinetools-linux-17093898_latest.zip && mv cmdline-tools latest
   ```
3. The Android parts. Installing them means agreeing to [Google's SDK terms](https://developer.android.com/studio/terms). A warning that `sdkmanager` is deprecated is fine.
   ```
   ~/Android/Sdk/cmdline-tools/latest/bin/sdkmanager "platform-tools" "platforms;android-37.0" "build-tools;36.0.0"
   ```

## Build and install

Run this from the main folder:

```
apk/bangun.sh
```

This makes `Money-Tracker.apk` in the main folder, for Android 8 and newer. The first time it downloads about 700 MB, so use Wi-Fi. After that it takes a minute or two.

- **With a USB cable.** On the phone, turn on USB debugging in Developer options. Connect it and run `apk/bangun.sh --pasang`.
- **Without a cable.** Send the APK to the phone and open it. Android asks once if you allow installing from there.

After changing the app, run the same command again. The new version installs over the old one and keeps your data.

**Keep a copy of `apk/kunci/` somewhere safe.** It holds the key that signs the app. Without it a new version can't replace the installed one, and you'd have to back up, remove the app, and install it again.

During 2027 Android starts asking for a verified developer when you install an APK from outside a store. [Installing with a USB cable stays possible](https://developer.android.com/developer-verification/guides/faq) without that.
