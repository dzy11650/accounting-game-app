# 会计小当家 · 安卓版（Capacitor）

本项目是一个 React + Vite 的会计教学 App。安卓版通过 **Capacitor** 把现有的 Web 应用
包装成原生安卓 App，**核心代码零改动复用**，安卓工程已生成在 `android/` 目录。
CI 统一使用 Node 22 / JDK 21 / Android SDK 36（见 `.github/workflows/build-android.yml` 与 `release.yml`）。

## 本机环境（已配置）

| 组件 | 路径 / 版本 |
| --- | --- |
| JDK 21（Capacitor 8 要求） | 建议路径 `C:\Program Files\Microsoft\jdk-21`，并设置 `JAVA_HOME` 用户变量 |
| Android SDK | `C:\Users\jacking\Android\Sdk`（已设 `ANDROID_HOME` / `ANDROID_SDK_ROOT`） |
| cmdline-tools | `...\Sdk\cmdline-tools\latest` |
| platform-tools | `...\Sdk\platform-tools`（adb 已加入 PATH） |
| 已装包 | `platform-tools`、`platforms;android-36`、`build-tools;36.0.0` |
| 签名 keystore（可选） | 自备并妥善保管，勿提交仓库；当前 `build.gradle` 未启用 `signingConfigs` |

> 构建用 Gradle 8.14.3 已替换为**腾讯云镜像**（`gradle-wrapper.properties` 中
> `distributionUrl=https://mirrors.cloud.tencent.com/gradle/gradle-8.14.3-all.zip`），
> 避免直连 services.gradle.org 超时。

## 环境安装步骤（供在其他机器复现）

1. 安装 JDK 21（Capacitor 8 要求，如 `choco install microsoft-openjdk21 -y`，需管理员）
2. 设置 `JAVA_HOME` 指向 JDK 根目录，并把 `%JAVA_HOME%\bin` 加入 PATH
3. 下载 Android command-line tools 解压到 `<Sdk>\cmdline-tools\latest`
4. 用 `sdkmanager` 安装：`platform-tools`、`platforms;android-36`、`build-tools;36.0.0`
5. （可选，仅自行启用签名时需要）生成签名 keystore：`keytool -genkeypair -v -keystore <keystore> -keyalg RSA -keysize 2048 -validity 10000 -alias accounting`（不要将 keystore 或密码提交进仓库）

## 构建 APK

> ⚠️ 当前 `android/app/build.gradle` **未启用 `signingConfigs`**，`assembleRelease` 产出未签名包（`app-release-unsigned.apk`）。
> 如需签名发布，请自行在 `build.gradle` 中从环境变量读取 keystore 路径/别名/密码（不要硬编码或提交密码），
> 并在 `buildTypes.release` 中设置 `signingConfig`；仓库与 CI 默认不保存 keystore。

```bash
# 设置本机环境变量（keystore 相关变量仅在自行启用签名后使用）
$env:JAVA_HOME="C:\Program Files\Microsoft\jdk-21"
$env:ANDROID_HOME="C:\Users\jacking\Android\Sdk"
# 如自行启用签名，请通过环境变量或 CI secret 注入，不要写进仓库：
# $env:ANDROID_KEYSTORE_PATH="C:\path\to\your-release.keystore"
# $env:ANDROID_KEYSTORE_PASSWORD="<from-env-or-secret>"
# $env:ANDROID_KEY_ALIAS="<alias>"
# $env:ANDROID_KEY_PASSWORD="<from-env-or-secret>"

cd android
.\gradlew.bat assembleRelease
```

当前产物：`android\app\build\outputs\apk\release\app-release-unsigned.apk`（未签名；需自行签名后分发）。
CI 与 Release Draft 仅执行 `assembleDebug` 并附带 `app-debug.apk`，仅供内测，不用于正式分发。

## 开发流程（更新 Web 内容后）

```bash
npm run android:build     # = vite build + cap sync android
cd android
.\gradlew.bat assembleRelease   # 当前产出未签名包
```

## 用 Android Studio 打开

```bash
npm run android:open      # 用 Android Studio 打开 android/ 工程
```

## 目录说明

```
android/                 Capacitor 生成的安卓原生工程（用 Android Studio 打开）
capacitor.config.json    Capacitor 配置
dist/                    vite build 产物，已被拷贝进 android 工程的 assets
```
