# Windows desktop app

GitHub builds the Windows app by itself — no software is needed on your PC.

## How a new version reaches the client
1. Upload the changed files (every update contains `windows/package.json` with a new version number).
2. GitHub → **Actions** → "Build Windows app" starts by itself (5–8 minutes, green ✔).
3. **Releases** then has `Lanka Factory ERP x.y.z` with:
   - `Lanka-Factory-ERP-Setup-x.y.z.exe` → give this to new clients (installs, desktop icon, updates itself)
   - `Lanka-Factory-ERP-Portable-x.y.z.exe` → runs without installing (no automatic update)
   - `…exe.blockmap` and `latest.yml` → used by the automatic update, never delete them
4. Installed apps find the new version at start or within 4 hours and ask **Restart now / Later**.

Link for clients (always the newest): https://github.com/asifabooasif/cordo-factory/releases/latest

Build by hand at any time: Actions → Build Windows app → Run workflow.

## Settings that must stay
- Settings → Actions → General → Workflow permissions → **Read and write permissions**.
- The repository stays **Public** (needed for GitHub Pages and for the updates).

## Windows "protected your PC"
Unsigned apps show a blue SmartScreen box the first time: **More info → Run anyway**.

## Build on your own PC instead
Install Node.js LTS (nodejs.org) → double-click `windows/BUILD-WINDOWS-APP.bat` → the `dist` folder opens.
