# Monify test apps

These Windows and Android apps are **for the owner's own testing only**. They open Monify running on your PC, not the public site. Do not share or publish them. First, the legal questions in [FEATURE_PLAN.md](../FEATURE_PLAN.md) need answers, and the apps need proper signing.

## Get the apps

GitHub builds them when app files change on `feature/price-checks-and-reports`. In the private repository, open **Actions > Build test apps**, choose the latest successful run, and download the files under **Artifacts**. GitHub deletes them after 14 days. `SHA256SUMS.txt` lets you check that the files were not changed after they were built.

## Start Monify on your PC

Stop any other Monify server that uses the same database. In PowerShell, go to the main project folder and run:

```powershell
npm run build
$env:MONIFY_HOST = '127.0.0.1'
$env:PORT = 8793
node --env-file=.env --import tsx server/index.ts
```

`MONIFY_HOST` keeps the server off your Wi-Fi network. Keep this window open while you use either app.

## Windows

Run `Monify-test-windows-portable.exe` to try the app without installing it, or use `Monify-test-windows-setup.exe` to install it for your Windows account. Both need Microsoft Edge WebView2, which most Windows 10 and 11 PCs already have. The installer can download it if needed.

The apps are not signed, so Windows may show a warning. Only run files you downloaded from your own private repository.

The window cannot open other websites, so outside links will not work.

## Android

1. Turn on USB debugging on your phone, connect it to your PC, and approve the PC on your phone.
2. Install the app, then link the phone to Monify on your PC:

   ```powershell
   adb install Monify-test-android.apk
   adb reverse tcp:8793 tcp:8793
   ```

3. Open **Monify Test**. Run the `adb reverse` command again each time you reconnect the phone.

Unencrypted connections are allowed only to `127.0.0.1`, and Android backups are off. Each build uses a new temporary signing key. Before installing a newer build, uninstall the old one with `adb uninstall app.monify.test`.

When you finish testing, disconnect the phone and turn off USB debugging.
