# Contx Desktop

The Windows x64 setup executable includes the app runtime, compiler, native modules, and built-in SQLite storage. On a fresh PC, run the installer and sign in online to download an exam. The app saves the attempt and its submission queue in your Windows app-data directory.

Run the installed `ContxDesktop.exe --contx-check-setup` to check the compiler, native modules, and selected exam storage before starting an exam.

### Development on Windows x64

From the repository root, install dependencies and prepare the native files for this checkout.

```powershell
npm install
npm run setup:dev --workspace student-desktop
npm run dev --workspace student-desktop
```

Keep your development Supabase settings in `apps/student-desktop/.env`. `setup:dev` downloads and verifies the portable WinLibs compiler when it is missing, and builds the keyboard hook if needed. Building the hook requires Python and Visual Studio Build Tools with the **Desktop development with C++** workload. The Cont/x installer is only needed for the packaged app.

If GitHub downloads are blocked on your network, get the [pinned WinLibs archive](https://github.com/brechtsanders/winlibs_mingw/releases/download/16.1.0posix-14.0.0-ucrt-r3/winlibs-x86_64-posix-seh-gcc-16.1.0-mingw-w64ucrt-14.0.0-r3.7z) on a connection that allows it and run `npm run setup:dev --workspace student-desktop -- "C:\path\to\winlibs.7z"`.

### Fully offline grading

After the initial online sign-in and exam download, answering, visible test runs, all-test code checks, deductions and final grading run on the device without a network connection. The result is saved locally and sync retries when a connection returns. Sync uploads the local grade; no grading worker, Docker or Supabase service-role key is required.

The main process downloads the complete grading package using the student's authenticated session. Answer keys, hidden tests and internal grading state are encrypted at rest with Electron safeStorage (Windows DPAPI). Run Tests executes and displays visible cases only. Run Code executes and displays results for all cases, including hidden cases, by design. The raw private grading package stays in the main process. Protected storage must be available before an exam can start. Keep the attempt on the same device and OS account until it is synced.

Fully offline grading requires private grading material on the student's device. OS encryption and main-process isolation reduce accidental exposure; a determined user controlling that account or modifying the application can extract material or forge a grade. Sync validates ownership, question membership, point bounds and totals, and pins downloaded point values for later rescaling; it does not independently verify execution or prove the grade's authenticity.

### Storage selection

The installed app reads optional settings from `offline-mysql.env` in its user-data directory. Development uses the project's `.env.local`. `CONTX_OFFLINE_STORAGE` accepts the following values.

- `auto` (default) uses the existing local MySQL connection when credentials are configured. On a fresh device it creates the built-in SQLite database.
- `embedded` uses SQLite, including on devices with MySQL settings.
- `mysql` requires the existing local MySQL database and its `CONTX_MYSQL_USER` and `CONTX_MYSQL_PASSWORD`. The optional `CONTX_MYSQL_DATABASE` and `CONTX_MYSQL_PORT` default to `contx_offline` and `3306`.

Complete and sync any active attempt before changing storage modes. If a configured MySQL connection fails, restore that connection to access attempts stored there.

## React + TypeScript + Vite

This template provides a minimal setup to get React working in Vite with HMR and some ESLint rules.

Currently, two official plugins are available:

- [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react/README.md) uses [Babel](https://babeljs.io/) for Fast Refresh
- [@vitejs/plugin-react-swc](https://github.com/vitejs/vite-plugin-react-swc) uses [SWC](https://swc.rs/) for Fast Refresh

## Expanding the ESLint configuration

If you are developing a production application, we recommend updating the configuration to enable type aware lint rules:

- Configure the top-level `parserOptions` property like this:

```js
export default {
  // other rules...
  parserOptions: {
    ecmaVersion: 'latest',
    sourceType: 'module',
    project: ['./tsconfig.json', './tsconfig.node.json'],
    tsconfigRootDir: __dirname,
  },
}
```

- Replace `plugin:@typescript-eslint/recommended` to `plugin:@typescript-eslint/recommended-type-checked` or `plugin:@typescript-eslint/strict-type-checked`
- Optionally add `plugin:@typescript-eslint/stylistic-type-checked`
- Install [eslint-plugin-react](https://github.com/jsx-eslint/eslint-plugin-react) and add `plugin:react/recommended` & `plugin:react/jsx-runtime` to the `extends` list
