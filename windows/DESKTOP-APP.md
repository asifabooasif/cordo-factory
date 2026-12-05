# Windows desktop app — build it on GitHub (no software needed on your PC)

The repository that hosts the site (asifabooasif/cordo-factory) also builds the Windows app.

## Once
1. The repository must contain the folders **windows/** and **.github/workflows/** from the zip
   (upload the whole zip content; `.github` is a normal folder on Windows — drag it in too).
   If the web upload skips `.github`: *Add file → Create new file*, name `.github/workflows/windows.yml`,
   paste the content of that file from the zip, *Commit changes*.
2. Repository → **Actions** tab → if asked, press **I understand my workflows, go ahead and enable them**.

## Build (every time you want a new .exe)
3. **Actions → Build Windows app → Run workflow → Run workflow** (green button).
4. Wait 5–8 minutes until the run shows a green tick ✔.
5. Open the run → section **Artifacts** → **Lanka-Factory-ERP-Windows** → downloads a zip with:
   - `Lanka Factory ERP Setup 3.x.x.exe` → installer (desktop + Start-menu icon, uninstall)
   - `Lanka Factory ERP 3.x.x.exe` → portable, runs from a USB stick without installing

## Release with automatic updates (recommended for the client)
6. Repository → **Releases → Draft a new release** → *Choose a tag* → type `v3.6.1` (same as the version) →
   **Create new tag** → title "Lanka Factory ERP 3.6.1" → **Publish release**.
7. The workflow starts by itself and attaches the .exe files to that release.
   Give the client the release link. Installed apps check this page and update themselves
   when you publish the next release (always raise the version: v3.6.2, v3.7.0 …).

## Built-in or online?
- Default: the whole system is **built into the app** (works without internet in "This computer" mode;
  cloud mode syncs with Firebase cordo-factory).
- Optional: Settings → Secrets and variables → Actions → Variables → **APP_URL** =
  `https://asifabooasif.github.io/cordo-factory/` → the app opens the website instead (always the newest
  version without a new .exe, but needs internet).

## Windows "protected your PC" message
Unsigned apps show a blue SmartScreen box the first time: **More info → Run anyway**.
A code-signing certificate (paid) removes it.

## Build on your own PC instead
Install Node.js LTS (nodejs.org) → double-click `windows/BUILD-WINDOWS-APP.bat` → the `dist` folder opens.
