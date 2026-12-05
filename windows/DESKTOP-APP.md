# Windows desktop app

Two ways to get the .exe:

1. **On your PC (easiest):** install Node.js LTS from https://nodejs.org, then double-click **BUILD-WINDOWS-APP.bat** in this folder. After a few minutes the `dist` folder opens with:
   - `Lanka Factory ERP Setup x.x.x.exe` — installer (Start-menu + desktop icon, uninstaller)
   - `Lanka Factory ERP x.x.x.exe` — portable, runs from a USB stick
2. **On GitHub:** push the project, open **Actions → Build Windows app → Run workflow**; download the .exe from the finished run.

The whole system is built into the app (works offline, same data choices: this computer or Firebase cloud). Menus, F-keys, tray icon, print / save as PDF, automatic backups on exit (File → Backups) are included.
