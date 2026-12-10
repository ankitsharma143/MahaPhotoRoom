# MAHA PHOTO STUDIO
**Brand:** MAHA INDUSTRIES  
**Tagline:** Professional Photo Editing & AI Creative Studio

## 1. Architecture Overview
MAHA PHOTO STUDIO is built as an **offline-first HTML5 Canvas 2D Progressive Web Application (PWA)** with zero external CDN dependencies and zero mandatory login.

- **Web & Mobile Browser:** Runs natively as a responsive PWA (`index.html`, `manifest.json`, `sw.js`) with IndexedDB local project persistence.
- **Android Packaging (Honest Hybrid Architecture):** Uses **Capacitor (`capacitor.config.json`)** to wrap the offline web studio into a signed Android APK/AAB with hardware-accelerated WebView, touchscreen pointer gestures, and single-hand bottom navigation. *(It is a Capacitor hybrid app, not a separate native Kotlin/Android Studio UI rewrite.)*
- **Windows Desktop Packaging:** Uses **Electron (`electron/main.js`, `package.json`)** to package the exact same codebase into an offline Windows `.exe` installer and portable executable.

## 2. Folder Structure
```text
maha-photo-studio/
├── index.html                  # Main entry shell (all 10 studio screens + export modal)
├── manifest.json               # PWA install manifest
├── sw.js                       # Offline-first Service Worker
├── package.json                # Web, Electron (Windows), Capacitor (Android), and Test scripts
├── capacitor.config.json       # Android hybrid wrapper configuration
├── electron/
│   ├── main.js                 # Windows Electron main window
│   └── preload.js              # Isolated desktop bridge
├── src/
│   ├── css/studio.css          # Dark studio theme & responsive desktop/mobile layouts
│   └── js/
│       ├── icons.js            # Crisp inline SVG vector icon set (zero emoji)
│       ├── engine.js           # Non-destructive pixel engine (Curves, Levels, 6-Band HSL, 3-Way Grading, Perspective)
│       ├── ai-modules.js       # On-device algorithmic AI engine + Remove.bg / Stability AI / Custom REST adapters
│       ├── templates.js        # Background Studio, Product Photography (Amazon/Flipkart), Social Media templates
│       ├── layers.js           # Multi-layer compositor, masks, blend modes, curved text, shapes, stickers, borders
│       ├── storage.js          # IndexedDB project persistence, autosave, copy/paste styles
│       └── ui.js               # Controller for all 10 screens, pointer tools, batch processing, export
├── assets/
│   ├── product-headphones.jpg  # Studio product sample
│   ├── portrait-studio.jpg     # Editorial portrait sample
│   └── bg-travertine.jpg       # Luxury travertine podium backdrop
├── tests/
│   └── engine.test.js          # Automated Node.js test suite for pixel math, curves, HSL, serialization & AI
├── README.md                   # Architecture, setup, deployment & API guide
└── TESTING_REPORT.md           # Automated verification & bug-fix report
```

## 3. Local Installation & Running (Web)
1. Ensure Node.js 18+ is installed.
2. Run a local static server from the project root:
   ```bash
   npm start
   ```
3. Open `http://localhost:8080` in Chrome, Edge, or Safari. You can also open the standalone bundled `maha-photo-studio.html` directly in any modern browser without a server.

## 4. Windows Desktop Deployment (Electron `.exe`)
1. Install dependencies:
   ```bash
   npm install
   ```
2. Preview in Electron:
   ```bash
   npm run electron:dev
   ```
3. Build Windows NSIS Installer & Portable `.exe`:
   ```bash
   npm run build:win
   ```
   Output installers are generated in `dist/`.

## 5. Android Deployment (Capacitor APK / AAB)
1. Install Node.js 18+, Java JDK 17+, and Android Studio (SDK 34+).
2. Install packages and initialize Android platform:
   ```bash
   npm install
   npx cap add android
   npm run android:sync
   npm run android:open
   ```
3. In Android Studio, select **Build > Build Bundle(s) / APK(s)** to produce a release `.apk` or Play Store `.aab`.

## 6. AI API Configuration (Optional Cloud Upgrades)
All core tools—including **Studio Background Removal (edge-seeded color segmentation)**, **Object Removal (boundary-diffusion inpaint)**, **Smart Wand Selection**, **Auto Enhance**, **2x Super-Detail Upscale**, **Skin Smoothing**, **Portrait Enhance**, **Image Restoration**, **Shadow Generation**, **Studio Lighting**, and **Edge-Extended Outpainting**—run **100% locally offline**.

To activate **Cloud Neural AI** for complex multi-subject cutouts or generative text-to-image:
1. Open **Settings > AI API Configuration** inside MAHA PHOTO STUDIO.
2. Enter your API keys (stored only in your device's local storage):
   - **Remove.bg API Key:** Used for `POST https://api.remove.bg/v1.0/removebg` (complex background removal).
   - **Stability AI API Key:** Used for `POST https://api.stability.ai/v2beta/stable-image/generate/core` (generative AI image creation).
   - **Custom REST AI Endpoint + Bearer Token:** Connects to your own self-hosted Replicate, ComfyUI, or FastAPI diffusion backend.
3. Without an API key, cloud-only generative features clearly display **API Key Required** and never fabricate fake AI outputs.


## 7. GitHub Auto-Build (Automatic APK + EXE) & Live `index.html` Auto-Update
This repository includes `.github/workflows/build-release.yml` so you never have to build `.apk` or `.exe` manually on your PC:

1. **Create a GitHub repository** (e.g., `maha-photo-studio`) and upload/push all files from this folder to the `main` branch:
   ```bash
   git init
   git add .
   git commit -m "Initial MahaPhotoRoom studio release"
   git branch -M main
   git remote add origin https://github.com/<YOUR_USERNAME>/<YOUR_REPO>.git
   git push -u origin main
   ```
2. **Enable GitHub Pages (One-Time Setup):**
   - Open your repository on GitHub → **Settings** → **Pages**.
   - Under **Build and deployment > Source**, select **GitHub Actions**.
3. **Automatic APK & EXE Build:**
   - Every push to `main` automatically runs:
     - `deploy-web-live`: Runs unit tests, stamps a fresh `version.json` & `sw.js` cache ID, and publishes to GitHub Pages.
     - `build-windows-exe`: Builds Windows NSIS Installer & Portable `.exe` with the custom `assets/icon.ico` logo.
     - `build-android-apk`: Builds `MahaPhotoRoom-Android.apk` with the custom `assets/icon-512.png` launcher icon.
     - `publish-release`: Publishes both `MahaPhotoRoom-Android.apk` and the Windows `.exe` under your repository's **Releases** tab!
4. **Automatic App Updates When You Edit `index.html`:**
   - The built Android APK (`capacitor.config.json` `server.url`) and Windows EXE (`electron/app-config.json` `liveUrl`) automatically point to your live GitHub Pages URL while keeping `sw.js` Network-First offline caching and local `index.html` fallback.
   - Next time you edit `index.html` (or any file in `src/`) and push to `main`, GitHub Pages updates in ~30 seconds, and every already-installed Android APK, Windows EXE, and PWA automatically loads the updated app on next open without reinstalling!
