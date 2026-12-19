# bridge-zerene-stack — context for Claude

## Goal
An Adobe Bridge extension: from the current Bridge folder, convert the images to TIFFs with Photoshop,
run **Zerene Stacker** (PMax + DMap, 16-bit LZW TIFF) through its Batch API, with the user answering its DMap threshold dialog, save the two
outputs in the stack folder, and keep Zerene's project as `zerene-project` (so the `zerene` TIFF folder is kept too). Written in TypeScript. Owner:
Benson Margulies. This repo was split out of `~/work/bridge-load-align` (the sibling project that does
Load Files into Layers + Auto-Align + Auto-Blend inside Photoshop); that repo no longer has any Zerene
code. The README is written for the Zerene Systems people, so keep it accurate and neutral.

## Background decisions
- Bridge cannot host UXP, so this is an **ExtendScript startup script**, compiled with `tsc` to ES5
  (TS 5.9 no longer offers ES3) into one file, `dist/ZereneStack.jsx`. Conventions copied from
  `~/work/c41`: pnpm, `"type": "module"`, tab-indented `package.json`, MIT LICENSE, README ending in
  an "AI usage" section. No vite/vitest.
- Git commits end with `Co-Authored-By: Claude <noreply@anthropic.com>` (no model name; the model in use changes). Commit only when
  Benson asks.
- Zerene runs through its **documented Batch API**, not by reverse engineering. Its jar is
  ProGuard-obfuscated (engine and most GUI classes are `a`, `b`, `aa`...; only `MainFrame` and
  `ComputerConfiguration` keep names). We read class-name/string constants only to find preference key
  names; we did not decompile, and a licence check is advisable before going further. Benson wants to
  show this repo to the Zerene people.
- Startup time of Zerene (a JVM) cannot be avoided: there is no socket, single-instance check or
  watched folder. Tested: `open -a /Applications/ZereneStacker.app <folder>` while it runs starts a
  second JVM instead of forwarding. Decided to give up on reducing startup time.

## Layout
- `src/main.ts` — everything. Pieces:
  - `convertToTiffSide(paths, tiffDir)` runs **inside Photoshop**. It is stringified with `toString()`
    and sent via BridgeTalk, so it must be self-contained: no outer-scope references, no helpers, no
    regexes, nothing TS down-levels with a helper (no spread / for-of). Photoshop globals are aliased
    as `any` with `@ts-ignore`. No `globalThis`. Opens each file with dialogs off, saves LZW TIFF.
    Reimplements Image Processor's open/save/close, because `Image Processor.jsx` has no headless entry
    point (dialog-driven).
  - `convertFolderAndAutoStack()` (Bridge side): lists `app.document.presentationPath`, filters image
    extensions, skips Zerene outputs (`ZS` token), converts into `<folder>/zerene` (since 2026-12-19; was a
    unique `TIFF-<stamp>`; an existing one gets Replace / Use as-is / Cancel via `askExistingFolder`), sends
    the conversion to Photoshop, and in `onResult` calls `autoStackInZerene`.
  - `autoStackInZerene(stackDir, tiffDir, stamp)`: writes batch XML + a `/bin/sh` runner into
    `Folder.temp` and starts the runner detached (`... &`). The runner launches Zerene using
    `~/Library/Preferences/ZereneStacker/zerenstk.launchcmd` (Zerene rewrites it on every normal
    launch) plus `-noSplashScreen -leaveLastBatchProjectOpen -batchScript` (not `-runMinimized`, so the
    DMap threshold dialog is visible; no `-exitOnBatchScriptCompletion` since 2026-12-19, Benson wants Zerene
    left open on the project), then, once the user quits Zerene, moves
    the `ZS PMax`/`ZS DMap` tifs into the stack folder, posts a notification, and logs to
    `~/Library/Logs/BridgeZereneStack.log`. Since 2026-12-18 the batch uses code 102 and the runner moves the
    project to `<stack>/zerene-project` (`moveProjectLines`); the zerene dir is kept (Benson's choice) because the
    `.zsj` refers to its source frames by absolute path. Tested: 102 still saves the project with
    `-exitOnBatchScriptCompletion`.
  - `cropFunctionLines()` defines the shell function `zs_crop FRAME TARGET`, which copies a frame's Camera Raw crop
    (`crs:CropLeft`..., fractions of the raw default crop, before orientation) onto a TIFF, turned upright by the frame's Orientation
    (1, 3, 6, 8; for 6: left = 1 - bottom, right = 1 - top, top = left, bottom = right). Only when the output
    is exactly the frames' DefaultCropSize turned upright, so a crop Photoshop/Camera Raw already applied is not
    applied twice. Needed because the capture app (`~/work/macro-capture-for-sony`) records a 4x5 crop in the
    sidecar, the importer copies it into each DNG, and dng-to-tiff (the DNG SDK renderer) and Zerene ignore it.
    Checked on stack-085 (A7 III, Orientation 6, 6000x4000 frames, 4000x6000 output). Auto-stack applies it to
    the PMax/DMap outputs. The two selection commands apply it to each intermediate TIFF (`cropTiffsLines`)
    instead, because Zerene's EXIF propagation (`exiftool -tagsFromFile <first source> -all:all`) then carries
    XMP-crs onto whatever the user saves (verified by replaying its exiftool arguments).
  - `convertToTiffs(files, tiffDir, settings, onDone)` picks the converter. With `dngConverter` set
    (sibling project `~/work/dng-to-tiff`; generic in the README because not everyone has it) and all
    frames DNG, `startDngConverter` runs it detached and `pollDngConverter` watches for a `.done` file
    via `app.scheduleTask`. Any failure removes its TIFFs and falls back to `convertWithPhotoshop` for
    the whole set, so a stack never mixes renderers.
  - `trimFolderTiffsToZereneFolder()` (film scans, already TIFF, sizes differ by a few pixels from the
    scanner's auto-crop, e.g. VueScan): reads sizes with `sips` (`pixelSizes`), copies frames already at
    the minimum width x height into `<folder>/zerene`, and has Photoshop (`trimToSizeSide`, via
    `runInPhotoshop`) centered-crop the rest with `resizeCanvas`. Outputs are always `<stem>.tif`
    (Photoshop forces `.tif`), so stems must be unique. More than 2% size spread asks first.
    Then `dmapInteractiveInZerene` runs a DMap-only batch (`zereneBatchXml(dir, [2])`) with
    `-leaveLastBatchProjectOpen` and no `-exitOnBatchScriptCompletion`, so Zerene stays open on the project.
    Benson ran it on real scans (2026-12-17): DMap saved, Zerene stayed open on the project.
    The batch uses `ProjectDispositionCode 102` (found by trial: save new projects in the source folder, as
    `<source>/ZSProject/ZSProject.zsj`; 103, 104, 100, 1-3, 201 save nothing). A designated-folder code
    (`<ProjectsDesignatedFolder value=.../>` exists in the jar) was not found. After Zerene exits the runner
    moves it to `<scan folder>/zerene-project` and renames the `.zsj`; a renamed project opens and saves
    normally (tested). A batch with `<Tasks length="0">` crashes Zerene's parser (index out of bounds), so
    a separate "create project" launch is not possible. `clearOldProject` offers to trash an earlier
    `zerene-project` / `<dir>/ZSProject` before any project-saving run (Zerene stops on an existing name).
  - `openSelectionInZerene()` converts the selection into `<folder>/zerene`, then `dmapInteractiveInZerene` with
    the crop/description lines as `before` (Benson chose an interactive DMap over a plain launch, 2026-12-18,
    so a project gets saved). "Use as-is" with non-frame files in `zerene/` falls back to
    `launchZereneOnFrames` (plain launch, no project): tested that a `<Source>` must be a folder (file sources:
    the batch ran nothing) and that a folder source loads `ZS` outputs as frames.
  - `zereneTaskXml(code)`, `shq`, `xmlEsc`, `writeTextFile`.
- `src/globals.d.ts` — minimal ambient types for Bridge/BridgeTalk/File/Folder.
- `scripts/install.mjs` — copies `dist/ZereneStack.jsx` to every
  `~/Library/Application Support/Adobe/Bridge*/Startup Scripts/`.
- `.claude/settings.local.json` (untracked) allows quitting/opening Bridge 2027 via osascript/open.

## Zerene facts (verified)
- Batch API doc: https://www.zerenesystems.com/cms/stacker/docs/batchapi. Flags: `-batchScript`,
  `-exitOnBatchScriptCompletion`, `-runMinimized`, `-noSplashScreen`; the Java launch command must be
  used directly (not the app launcher, which returns immediately).
- Batch XML: `ZereneStackerBatchScript/BatchQueue/Batches/Batch` with `<Sources><Source value="/dir"/>`,
  `ProjectDispositionCode 101`, and `<Tasks>` of `<Task>` with `OutputImageDispositionCode 2` (save in
  source folder), `<Preferences>`, `TaskIndicatorCode`. **Code 1 = PMax, 2 = DMap** (2 found by trial;
  confirmed by output names). Both tasks in one batch work (~1 min for 4 frames of 6336x9504).
- Task preferences that work: `SaveImage.FileType=tif`, `SaveImage.BitsPerColor=16`,
  `SaveImage.CompressionType=LZW` (Zerene's log shows "LZW selected", 48 pixel bits). They are not
  persisted to `zerenstk.cfg`.
- A DMap task shows Zerene's "Set contrast threshold" dialog. This is intentional: Benson decided on
  2026-11-23 that a fixed threshold is wrong, so do not set `DepthMapControl.UseFixedContrastThresholdPercentile`.
- Zerene output names: `<yyyy-mm-dd-hh.mm.ss> ZS PMax.tif` / `... ZS DMap.tif`. A stack folder looks
  like `~/Bridge/New/<date>/stack-NNN/` holding DNGs (Benson's older stacks used a `TIFF` subfolder).
- Zerene logs: `~/Library/Preferences/ZereneStacker/LastNormalLog.txt`, written only on exit.
- `/Applications/Adobe Acrobat DC/ZereneStacker.app` is a stray second copy; `open -a ZereneStacker`
  can pick it. Always use `/Applications/ZereneStacker.app`.

## ExtendScript pitfalls (all hit for real)
- `File.write` uses **CR line endings by default** on macOS: set `f.lineFeed = "Unix"` for shell
  scripts. This made the first runner silently do nothing (sh read one long line, output was
  discarded). Hence the runner now logs.
- Bridge `File.name`/`Folder.name` are **URL-encoded** (`%20`): `decodeURI` before testing names.
- **Regexes inside a function sent to Photoshop as text get mangled**; use string methods there.
- `app.system()` returns the exit status (x256), not output; shell env has the user's `HOME`/`PATH`.
- Non-ASCII in menu labels gets mangled; keep the `.jsx` ASCII. Items go in a submenu by its bare id
  (`at the end of zereneMenu`); `Tools/zereneMenu` silently falls back to the top of Tools.
- `new File(path)` decodes `%XX`, so a literal `%20` in a path is corrupted: use `encodeURI(path)`.
- Exceptions in a BridgeTalk `onResult` handler can vanish silently; wrap in try/catch + `alert`.

## Testing / debugging without clicking the menu
- Photoshop 2027 and Bridge 2027 are the installed versions (the `Adobe Photoshop 2026` folder is an
  empty shell). Use an AppleScript *file*: `tell application "Adobe Photoshop 2027" to do javascript
  (read POSIX file "x.jsx")`. Bridge has no AppleScript `do javascript`.
- To run code **inside Bridge**: send it from Photoshop with BridgeTalk
  (`BridgeTalk.getSpecifier("bridge")`, `bt.send(20)` is synchronous, result in `onResult`). Global
  functions from the startup script (e.g. `autoStackInZerene`) are callable that way. Caveat: `\n`
  escapes in the probe text arrive literally; use `String.fromCharCode(10)`.
- The tool shell cannot list Bridge's temp folder (`.../T/TemporaryItems`, EPERM); read it from inside
  Bridge instead.
- Batch Zerene by hand: `CMD=$(cat ~/Library/Preferences/ZereneStacker/zerenstk.launchcmd)` then
  `sh -c "$CMD -noSplashScreen -exitOnBatchScriptCompletion -batchScript x.xml </dev/null
  >/dev/null 2>&1"`. The DMap dialog waits for a person and appears on Benson's screen, so always use a
  timeout when testing. Check whether the user's own Zerene is running first (`pgrep -f stacker.gui.MainFrame`)
  and never kill it.
- Restart Bridge after `pnpm run install-ext`: quit via
  `osascript -e 'tell application "Adobe Bridge 2027" to quit'`, then `open -a "Adobe Bridge 2027"`.

## Commands
- `pnpm install`, `pnpm run build`, `pnpm run install-ext` (build + install), then restart Bridge.
- `pnpm run lint`: tsc, ESLint (ES3 API rules), an ES3 parse of the build, and ShellCheck/xmllint on the
  generated scripts (needs `brew install shellcheck`).
- Use: open a stack folder in Bridge, then Tools > Zerene Stacker > "Convert Folder to TIFF + Auto-Stack
  (PMax + DMap)".

## Status
- Works end to end on Benson's real DNG stacks. Batch runs leave the DMap threshold to Zerene's dialog.
- Possible later: batch several stack folders into one Zerene launch (one JVM startup for many
  stacks); a Windows port; saved Zerene batch scripts instead of the generated XML.
- Leftover `TIFF-20261115-*` test folders in `~/Bridge/New/2026-11-14/stack-021` are safe for Benson
  to delete; do not delete them for him.
- Bridge still uses ExtendScript; Photoshop's ExtendScript/BridgeTalk support may be deprecated in
  favor of UXP over time — check before relying long-term.
