import java.util.Properties

// The upload key for Google Play, when android/key.properties names it (storeFile, storePassword, keyAlias,
// keyPassword; never committed). Without it, release builds are signed with the debug key.
val uploadKey = Properties().apply {
    rootProject.file("key.properties").takeIf { it.exists() }?.inputStream()?.use { load(it) }
}

// The Getui app (`appId=…`), when android/getui.properties names it (not committed). Without it, the app offers no Getui.
// `xiaomiAppId=…` and `xiaomiAppKey=…` add Xiaomi's push for Xiaomi phones; without both, the app does not offer that.
val getui = Properties().apply {
    rootProject.file("getui.properties").takeIf { it.exists() }?.inputStream()?.use { load(it) }
}

plugins {
    id("com.android.application")
    // The Flutter Gradle Plugin must be applied after the Android and Kotlin Gradle plugins.
    id("dev.flutter.flutter-gradle-plugin")
}

android {
    namespace = "com.kadaliao.dshbots"
    compileSdk = flutter.compileSdkVersion
    ndkVersion = flutter.ndkVersion

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    defaultConfig {
        applicationId = "com.kadaliao.dshbots"
        // You can update the following values to match your application needs.
        // For more information, see: https://flutter.dev/to/review-gradle-config.
        minSdk = 26
        targetSdk = flutter.targetSdkVersion
        // Uses the version code from pubspec.yaml. When using split APKs, 1000 * ABI_VERSION
        // is added automatically by Flutter. (https://developer.android.com/studio/build/configure-apk-splits#configure-APK-versions)
        // You can force using the value of versionCode by specifying the `-P force-version-code-ignoring-abi=true`
        // flag during build.
        versionCode = flutter.versionCode
        versionName = flutter.versionName
        manifestPlaceholders["GETUI_APPID"] = getui.getProperty("appId", "").trim()
        // Where Getui's Xiaomi adapter looks for them, and would register the phone with Xiaomi by itself. Left empty:
        // GetuiPushService does that, once the person has agreed to it.
        manifestPlaceholders["XIAOMI_APP_ID"] = ""
        manifestPlaceholders["XIAOMI_APP_KEY"] = ""
        manifestPlaceholders["XIAOMI_ID"] = getui.getProperty("xiaomiAppId", "").trim()
        manifestPlaceholders["XIAOMI_KEY"] = getui.getProperty("xiaomiAppKey", "").trim()
    }

    signingConfigs {
        if (!uploadKey.isEmpty) {
            create("upload") {
                storeFile = rootProject.file(uploadKey.getProperty("storeFile"))
                storePassword = uploadKey.getProperty("storePassword")
                keyAlias = uploadKey.getProperty("keyAlias")
                keyPassword = uploadKey.getProperty("keyPassword")
            }
        }
    }

    // Lint's release check crashes inside image_picker_android (a NoSuchMethodError in lint's own Java parser),
    // which fails every release build; the app's own code is checked by `flutter analyze`.
    lint {
        checkReleaseBuilds = false
    }

    buildTypes {
        release {
            signingConfig = signingConfigs.getByName(if (uploadKey.isEmpty) "debug" else "upload")
        }
    }
}

kotlin {
    compilerOptions {
        jvmTarget = org.jetbrains.kotlin.gradle.dsl.JvmTarget.JVM_17
    }
}

flutter {
    source = "../.."
}

dependencies {
    // Notifications (PushService.kt): FCM delivers what the relay passes on; the app decrypts and shows it.
    // Firebase starts only when res/values/firebase.xml names a project.
    implementation(platform("com.google.firebase:firebase-bom:35.2.0"))
    implementation("com.google.firebase:firebase-messaging")
    // For phones without Google services (GetuiPush.kt): off until the person picks it and agrees. Left out: ZXID, a
    // device identifier for advertising that the SDK brings along and push does not need.
    implementation("com.getui:gtsdk:3.3.18.0") { exclude(group = "com.zxid.sdk") }
    implementation("com.getui:gtc:3.3.5.0")
    // Xiaomi's push SDK (7.12.4) and Getui's adapter for it: Xiaomi phones, while the app is not running.
    implementation("com.getui.opt:xmp:3.3.9")
    implementation("androidx.core:core-ktx:1.18.0")
    testImplementation("junit:junit:4.13.2")
}
