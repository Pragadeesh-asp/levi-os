plugins { id("com.android.application") }

android {
    namespace = "com.levi.leveling"
    compileSdk = 35

    defaultConfig {
        applicationId = "com.levi.leveling"
        minSdk = 26
        targetSdk = 35
        versionCode = 300
        versionName = "0.3.0"
    }
    // The published file is signed on the owner's computer; see docs/APPS.md. "debug" is for tests.
    buildTypes { release { isMinifyEnabled = false } }
    compileOptions { sourceCompatibility = JavaVersion.VERSION_17; targetCompatibility = JavaVersion.VERSION_17 }
}

dependencies { testImplementation("junit:junit:4.13.2") }
