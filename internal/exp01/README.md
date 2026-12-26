# GreenQuest Academic · Android presenter

This independent Gradle project contains only the fictional EXP01 presenter. It has no Expo route, native module, production build variant or connection to the GreenQuest account or assessment data. Use a trusted internal device. Never enter a production credential.

## Physical device verification · 26 December 2026

The presenter verified authenticated inference from a POCO running Android 11
and MIUI 12.5.6 to Render using `exp01-rf-research-v1`. For all six fictional
examples, the displayed Easy, Medium and Hard probabilities matched the local
model **to four decimal places**. The comparison covered only displayed values.
It did not measure predictive accuracy or establish full-precision agreement.

| Presenter check | Observed result |
|---|---|
| Incorrect token with Wi-Fi enabled | Prediction unavailable |
| Wi-Fi disabled | Prediction unavailable |
| App moved to background | Presenter token cleared |
| **End session** | App exited |
| App reopened | Neither the token nor the previous result returned |

This verifies the restricted academic demonstration. Personalized production
inference remains disabled and unapproved.

## Local build

Use JDK 21, Gradle 8.11.1 on PATH, Android SDK Platform 35, Build Tools 35.0.0 and platform-tools. Set JAVA_HOME and ANDROID_HOME to those installations. The project uses AGP 8.9.2 and no Gradle wrapper. Run from the repository so the test can check the original Python fixtures.

```bash
cd ~/Desktop/GQuest/Code/G-Quest-08B/internal/exp01
gradle testDebugUnitTest lintDebug assembleDebug
```

Dependency downloads may be needed on the first build. Tests use an in-memory fake HTTP transport. The non-debuggable internal APK uses a local debug signing key. Build outputs are ignored. No token is needed to build or launch.

## Install and launch

Use one authorized Android 9+ device or emulator with USB debugging enabled for installation. On the tested POCO, MIUI restricted direct USB installation without a SIM card. The presenter transferred the APK with `adb push` and installed it manually. To repeat from the build directory, run

```bash
adb devices
adb push build/outputs/apk/debug/GreenQuestAcademic-debug.apk /sdcard/Download/GreenQuestAcademic-debug.apk
```

Open **File Manager → Downloads** on the phone, tap **GreenQuestAcademic-debug.apk**, confirm installation and open **GreenQuest Academic**.

On devices that permit direct USB installation, use

```bash
adb devices
adb install -r build/outputs/apk/debug/GreenQuestAcademic-debug.apk
adb shell am start -n com.greenquest.exp01/.Presenter
```

If the signing key changes, uninstall only com.greenquest.exp01 before installing again. Never uninstall com.greenquest.nova. Launching the presenter sends nothing. No Metro server is required.

1. Select the fictional example and check the displayed minutes and existing habit.
2. On the authorized device, enter the current academic bearer token without the Bearer prefix in the masked field. Use a trusted keyboard. Do not use shell input, recording, a proxy or a shared clipboard.
3. Only when live testing is authorized, tap **Request prediction** once. Allow up to 90 seconds for a cold start. A failure shows unavailable and requires another explicit tap. Values display to four decimals and the highest unrounded probability determines the perceived difficulty.
4. Repeat manually for each approved example. **End session** clears the screen and exits. Backgrounding or leaving the activity cancels outstanding work and clears the token and result. Re-enter the token after returning. Rotate the presenter credential after the event.

The separate app never applies predictions to recommendations or awards. Its six cases illustrate model execution only.
