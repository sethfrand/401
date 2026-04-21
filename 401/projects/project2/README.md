# Natural Language Terminal CLI

Deterministic natural-language planning plus runtime safety controls for deletion workflows.

Safety defaults:
- Sandbox mode is the default (simulation only, no destructive filesystem changes).
- Live mode is opt-in with `--live` and requires explicit confirmation.

## Prerequisites

- Node.js `>=20`
  - Check: `node --version`

## Run Locally

Install and run from the project root:

```bash
npm install
npm test
npm run start -- "delete files larger than 1GB in downloads"
npm run start -- "delete files larger than 500MB in ~/Documents"
```

Equivalent direct command:

```bash
node src/index.js "delete files larger than 1GB in downloads"
node src/index.js "delete files larger than 2GB in desktop"
```

## Sandbox vs Live Mode

Sandbox (default, safe testing):

```bash
node src/index.js "delete files larger than 1GB in downloads"
node src/index.js "delete files larger than 1GB in /tmp"
```

Explicit sandbox flag (same behavior):

```bash
node src/index.js --sandbox "delete files larger than 1GB in downloads"
```

Live mode (real execution, confirmation required):

```bash
node src/index.js --live "delete files larger than 1GB in downloads"
node src/index.js --live "delete files larger than 500MB in ~/Documents"
```

What to expect:
- Sandbox mode never performs deletions.
- Sandbox mode prints which files would be deleted.
- Sandbox mode preview uses indexed file lists. In live mode, those indices can be used with `save`.
- Live mode executes only after explicit typed confirmation plus final bulk `yes/No`.
- Live mode bulk confirmation supports `save 1,3,5` to exclude listed files before deleting.
- If no files match, execution reports that and skips deletion.
- Arbitrary user-provided shell is not executed.
- Supported target aliases include `downloads`, `documents`, and `desktop`.

### Live Mode Bulk Confirmation Syntax

After the live-mode file list is shown:
- Type `yes` to delete all currently listed files.
- Type `save 1,3,5` to exclude those 1-based list indices from deletion, then confirm again.
- Type `no`, press Enter, or type `cancel` to abort with no changes.

## Prompt Quoting Tips

Use quotes around natural language prompts so your shell passes the full text as one argument.

macOS/Linux (zsh/bash):

```bash
node src/index.js "delete files larger than 1GB in downloads"
node src/index.js 'delete files larger than 1GB in downloads'
```

PowerShell:

```powershell
node .\src\index.js "delete files larger than 1GB in downloads"
node .\src\index.js 'delete files larger than 1GB in downloads'
```

cmd.exe (prefer double quotes):

```cmd
node src\index.js "delete files larger than 1GB in downloads"
```

## CLI Integration Into Workflows

### macOS/Linux (zsh/bash)

Temporary usage in current shell session:

```bash
alias nlterm='node /absolute/path/to/project2/src/index.js'
nlterm "delete files larger than 1GB in downloads"
nlterm --live "delete files larger than 1GB in downloads"
```

Persistent alias (add to `~/.zshrc` or `~/.bashrc`):

```bash
echo "alias nlterm='node /absolute/path/to/project2/src/index.js'" >> ~/.zshrc
# or ~/.bashrc
source ~/.zshrc
```

Persistent function (supports all flags/args):

```bash
nlterm() {
  node /absolute/path/to/project2/src/index.js "$@"
}
```

### Windows PowerShell

Temporary function in current session:

```powershell
function nlterm { node C:\absolute\path\to\project2\src\index.js @Args }
nlterm "delete files larger than 1GB in downloads"
nlterm --live "delete files larger than 1GB in downloads"
```

Persistent function (PowerShell profile):

```powershell
if (!(Test-Path $PROFILE)) { New-Item -ItemType File -Path $PROFILE -Force }
Add-Content $PROFILE "function nlterm { node C:\absolute\path\to\project2\src\index.js @Args }"
. $PROFILE
```

Optional wrapper script for PowerShell (if preferred):

```powershell
Set-Content -Path C:\Tools\nlterm.ps1 -Value 'node C:\absolute\path\to\project2\src\index.js @Args'
# usage
powershell -ExecutionPolicy Bypass -File C:\Tools\nlterm.ps1 "delete files larger than 1GB in downloads"
```

### Windows cmd.exe (concise option)

Temporary command:

```cmd
doskey nlterm=node C:\absolute\path\to\project2\src\index.js $*
```

Persistent wrapper `.cmd` file (`C:\Tools\nlterm.cmd`):

```cmd
@echo off
node C:\absolute\path\to\project2\src\index.js %*
```

Then call:

```cmd
nlterm "delete files larger than 1GB in downloads"
nlterm --live "delete files larger than 1GB in downloads"
```
