// Bridge startup script: adds a Tools > Zerene Stacker submenu.
// Converts the current Bridge folder to TIFFs with Photoshop, runs Zerene Stacker via its
// documented Batch API (PMax + DMap, 16-bit LZW TIFF), and saves the outputs in the folder.

/**
 * Runs INSIDE PHOTOSHOP (self-contained: it is stringified with toString() and sent via BridgeTalk,
 * so no outer-scope references, no helpers, nothing TypeScript down-levels with a helper). Converts each file to a
 * TIFF in tiffDir, the same thing Image Processor's "Save as TIFF" does, but with
 * no dialog. Returns the converted TIFF paths (one per line, then an optional "WARN:" block), or "ERR:..." if nothing could be converted.
 */
function convertToTiffSide(paths: string[], tiffDir: string): string {
  const A: any = app, DM: any = DialogModes, F: any = File, Fo: any = Folder;
  const TSO: any = TiffSaveOptions, SO: any = SaveOptions, IC: any = TIFFEncoding;
  const oldDialogs = A.displayDialogs;
  A.displayDialogs = DM.NO;
  const failed: string[] = [];
  const done: string[] = [];
  const saved: { [k: string]: boolean } = {};
  try {
    // encodeURI: the File/Folder constructors decode %XX, which would corrupt a literal "%20" in a path.
    // Bridge creates tiffDir first: Folder.create() here decodes again and would make a stray folder.
    if (!new Fo(encodeURI(tiffDir)).exists) { return "ERR:Output folder is missing: " + tiffDir; }
    for (let i = 0; i < paths.length; i++) {
      let doc: any = null;
      try {
        const src = new F(encodeURI(paths[i]));
        // File.name is URL-encoded; avoid regex here (this function is sent as text).
        const nm = decodeURI(src.name);
        const dot = nm.lastIndexOf(".");
        const base = dot > 0 ? nm.substring(0, dot) : nm;
        // a.dng and a.tif would both become a.tif; never let one frame silently overwrite another.
        if (saved["k" + base.toLowerCase()]) {
          failed.push(paths[i] + " (same name as a frame already converted)");
          continue;
        }
        // open() on a file that is already open returns that document, and the close below would discard its edits.
        let alreadyOpen = false;
        for (let j = 0; j < A.documents.length; j++) {
          try {
            if (A.documents[j].fullName.fsName.toLowerCase() === src.fsName.toLowerCase()) { alreadyOpen = true; break; }
          } catch (e3) { /* a never-saved document has no path */ }
        }
        if (alreadyOpen) {
          failed.push(paths[i] + " (open in Photoshop; close it and retry)");
          continue;
        }
        doc = A.open(src);
        const opts = new TSO();
        opts.imageCompression = IC.TIFFLZW;
        opts.layers = false;
        opts.embedColorProfile = true;
        const dest = tiffDir + "/" + base + ".tif";
        doc.saveAs(new F(encodeURI(dest)), opts, true);
        saved["k" + base.toLowerCase()] = true;
        done.push(dest);
      } catch (e) {
        failed.push(paths[i] + " (" + e + ")");
      } finally {
        // Also on a failed save, so a bad frame does not leave a full-size document open.
        if (doc) { try { doc.close(SO.DONOTSAVECHANGES); } catch (e2) { /* already closed */ } }
      }
    }
  } finally {
    A.displayDialogs = oldDialogs;
  }
  if (done.length === 0) { return "ERR:" + failed.join("\n"); }
  // Converted TIFF paths, one per line, then an optional WARN: block.
  return done.join("\n") + (failed.length ? "\nWARN:" + failed.join("\n") : "");
}

/**
 * Runs INSIDE PHOTOSHOP (same rules as convertToTiffSide). Trims each TIFF to width x height pixels,
 * equally from both sides (a centered canvas crop), and saves it under the same name in outDir as an
 * LZW TIFF. Returns the saved paths, one per line, then an optional "WARN:" block, or "ERR:...".
 */
function trimToSizeSide(paths: string[], outDir: string, width: number, height: number): string {
  const A: any = app, DM: any = DialogModes, F: any = File, Fo: any = Folder, U: any = Units;
  const TSO: any = TiffSaveOptions, SO: any = SaveOptions, IC: any = TIFFEncoding, AP: any = AnchorPosition;
  const oldDialogs = A.displayDialogs;
  const oldUnits = A.preferences.rulerUnits;
  A.displayDialogs = DM.NO;
  // resizeCanvas takes plain numbers in ruler units.
  A.preferences.rulerUnits = U.PIXELS;
  const failed: string[] = [];
  const done: string[] = [];
  try {
    if (!new Fo(encodeURI(outDir)).exists) { return "ERR:Output folder is missing: " + outDir; }
    for (let i = 0; i < paths.length; i++) {
      let doc: any = null;
      try {
        const src = new F(encodeURI(paths[i]));
        let alreadyOpen = false;
        for (let j = 0; j < A.documents.length; j++) {
          try {
            if (A.documents[j].fullName.fsName.toLowerCase() === src.fsName.toLowerCase()) { alreadyOpen = true; break; }
          } catch (e3) { /* a never-saved document has no path */ }
        }
        if (alreadyOpen) {
          failed.push(paths[i] + " (open in Photoshop; close it and retry)");
          continue;
        }
        doc = A.open(src);
        const w = Number(doc.width.as("px")), h = Number(doc.height.as("px"));
        if (w < width || h < height) {
          failed.push(paths[i] + " (" + w + "x" + h + " in Photoshop, smaller than " + width + "x" + height + ")");
          continue;
        }
        doc.resizeCanvas(width, height, AP.MIDDLECENTER);
        const opts = new TSO();
        opts.imageCompression = IC.TIFFLZW;
        opts.layers = false;
        opts.embedColorProfile = true;
        // Photoshop saves with a .tif extension whatever we ask; the Bridge side checks that stems are unique.
        const nm = decodeURI(src.name);
        const dot = nm.lastIndexOf(".");
        const dest = outDir + "/" + (dot > 0 ? nm.substring(0, dot) : nm) + ".tif";
        doc.saveAs(new F(encodeURI(dest)), opts, true);
        done.push(dest);
      } catch (e) {
        failed.push(paths[i] + " (" + e + ")");
      } finally {
        if (doc) { try { doc.close(SO.DONOTSAVECHANGES); } catch (e2) { /* already closed */ } }
      }
    }
  } finally {
    A.preferences.rulerUnits = oldUnits;
    A.displayDialogs = oldDialogs;
  }
  if (done.length === 0) { return "ERR:" + failed.join("\n"); }
  return done.join("\n") + (failed.length ? "\nWARN:" + failed.join("\n") : "");
}

// Zerene output names look like "2026-11-14-16.38.46 ZS PMax.tif" / "... ZS DMap.tif" / "ZS-OutputImage...".
const ZERENE_OUTPUT = /(^|[ _-])ZS[ _-]/;

const IMAGE_EXT = /\.(dng|cr2|cr3|crw|nef|nrw|arw|orf|raf|rw2|pef|srw|3fr|iiq|tif|tiff|jpg|jpeg|psd|png)$/i;

/** Quote a string for /bin/sh. */
function shq(v: string): string { return "'" + v.replace(/'/g, "'\\''") + "'"; }

/** Escape a string for use inside an XML attribute. */
function xmlEsc(v: string): string {
  return v.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/** File/Folder for a literal path. The constructors decode %XX, so a literal "%" must be encoded first. */
function fileAt(path: string): File { return new File(encodeURI(path)); }
function folderAt(path: string): Folder { return new Folder(encodeURI(path)); }

// Shell lines that send a script's output to the log, starting a new log past 10 MB (keeps one old log).
const LOG_SETUP =
  'L="$HOME/Library/Logs/BridgeZereneStack.log"; ' +
  'if [ -f "$L" ] && [ "$(wc -c <"$L")" -gt 10485760 ]; then mv -f "$L" "$L.1"; fi; exec >>"$L" 2>&1';

function writeTextFile(path: string, text: string): void {
  const f = new File(path);
  f.encoding = "UTF-8";
  // ExtendScript writes Mac (CR) line endings by default, which breaks /bin/sh scripts.
  f.lineFeed = "Unix";
  if (!f.open("w")) { throw new Error("Cannot write " + path); }
  f.write(text);
  f.close();
}

interface Settings {
  askEachTime: boolean;
  addDescription: boolean;
  /** Optional external DNG-to-TIFF executable. Empty means convert with Photoshop. */
  dngConverter: string;
  /** Optional .dcp camera profile passed to the converter with -dcp. */
  dngProfile: string;
}

const SETTINGS_PATH = "~/Library/Application Support/Adobe/BridgeZereneStack.json";

/** Encode a string as a JSON string literal. */
function jsonStr(v: string): string { return '"' + v.replace(/\\/g, "\\\\").replace(/"/g, '\\"') + '"'; }

/** Read a top-level string value from the settings text ("" if absent). */
function readJsonStr(text: string, key: string): string {
  const m = new RegExp('"' + key + '"\\s*:\\s*"((?:[^"\\\\]|\\\\.)*)"').exec(text);
  return m ? m[1].replace(/\\(.)/g, "$1") : "";
}

function trimStr(v: string): string { return v.replace(/^\s+|\s+$/g, ""); }

function loadSettings(): Settings {
  const s: Settings = {
    askEachTime: true, addDescription: true, dngConverter: "", dngProfile: ""
  };
  try {
    const f = new File(SETTINGS_PATH);
    f.encoding = "UTF-8";  // saveSettings writes UTF-8; the default would garble non-ASCII paths
    if (f.exists && f.open("r")) {
      const text = f.read();
      f.close();
      const a = /"askEachTime"\s*:\s*(true|false)/.exec(text);
      if (a) { s.askEachTime = a[1] === "true"; }
      const d = /"addDescription"\s*:\s*(true|false)/.exec(text);
      if (d) { s.addDescription = d[1] === "true"; }
      s.dngConverter = readJsonStr(text, "dngConverter");
      s.dngProfile = readJsonStr(text, "dngProfile");
    }
  } catch (e) { /* fall back to defaults */ }
  return s;
}

function saveSettings(s: Settings): void {
  writeTextFile(SETTINGS_PATH,
    '{\n  "askEachTime": ' + (s.askEachTime ? "true" : "false") +
    ',\n  "addDescription": ' + (s.addDescription ? "true" : "false") +
    ',\n  "dngConverter": ' + jsonStr(s.dngConverter) + ',\n  "dngProfile": ' + jsonStr(s.dngProfile) + '\n}\n');
}

/** Modal dialog for the settings. Returns the new (already saved) settings, or null if cancelled. */
function showSettingsDialog(cur: Settings, okLabel: string): Settings | null {
  const w: any = new Window("dialog", "Zerene Stacker settings");
  w.orientation = "column";
  w.alignChildren = "left";
  const desc = w.add("checkbox", undefined, "Set IPTC Description to DATE/stack-nnn (needs exiftool)");
  desc.value = cur.addDescription;
  const ask = w.add("checkbox", undefined, "Ask each time");
  ask.value = cur.askEachTime;
  w.add("statictext", undefined, "DNG converter executable (optional; empty = use Photoshop):");
  const conv = w.add("edittext", undefined, cur.dngConverter);
  conv.characters = 50;
  w.add("statictext", undefined, "Camera profile for the converter, .dcp (optional):");
  const prof = w.add("edittext", undefined, cur.dngProfile);
  prof.characters = 50;
  const buttons = w.add("group");
  buttons.alignment = "right";
  const okBtn = buttons.add("button", undefined, okLabel, { name: "ok" });
  const cancelBtn = buttons.add("button", undefined, "Cancel", { name: "cancel" });
  // Close explicitly: the implicit close of "ok"/"cancel" buttons left the dialog on screen in Bridge.
  let result: Settings | null = null;
  okBtn.onClick = function () {
    const dngConverter = trimStr(conv.text);
    const dngProfile = trimStr(prof.text);
    if (dngConverter !== "" && !fileAt(dngConverter).exists) { alert("DNG converter not found:\n" + dngConverter); return; }
    if (dngProfile !== "" && !fileAt(dngProfile).exists) { alert("Camera profile not found:\n" + dngProfile); return; }
    result = { askEachTime: !!ask.value, addDescription: !!desc.value, dngConverter: dngConverter, dngProfile: dngProfile };
    w.close(1);
  };
  cancelBtn.onClick = function () { w.close(0); };
  w.show();
  if (result !== null) {
    try { saveSettings(result); } catch (e) { alert("Could not save settings: " + e); }
  }
  return result;
}

/** Shell command posting a macOS notification. msg must not contain quotes. */
function notifyCmd(msg: string): string {
  return "osascript -e 'display notification \"" + msg + "\" with title \"Zerene Stacker\"'";
}

/** Remove a folder this tool created, only if nothing was written to it. */
function removeEmptyDir(dir: string): void {
  app.system("/bin/rmdir " + shq(dir) + " >/dev/null 2>&1");
}

/** Convert with Photoshop, then call onDone. Partial failures are reported and the run continues. */
function convertWithPhotoshop(files: string[], tiffDir: string, onDone: () => void, onFail?: () => void): void {
  if (Number(app.system("/bin/mkdir -p " + shq(tiffDir))) !== 0) { alert("Could not create " + tiffDir); return; }
  runInPhotoshop("(" + convertToTiffSide.toString() + ")(" + (files as any).toSource() + ", " +
    (tiffDir as any).toSource() + ");", "TIFF conversion", onDone, onFail);
}

/**
 * Send a *Side function call to Photoshop. Its "ERR:" result calls onFail; otherwise a "WARN:" block
 * is shown and onDone runs. what names the step in messages.
 */
function runInPhotoshop(body: string, what: string, onDone: () => void, onFail?: () => void): void {
  const bt = new BridgeTalk();
  bt.target = "photoshop";
  bt.body = body;
  let replied = false;
  bt.onError = function (m) { replied = true; alert("Photoshop error:\n" + m.body); if (onFail) { onFail(); } };
  bt.onResult = function (m) {
    replied = true;
    try {
      if (m.body.indexOf("ERR:") === 0) {
        alert(what + " failed:\n" + m.body);
        if (onFail) { onFail(); }
        return;
      }
      const lines = m.body.split("\n");
      for (let i = 0; i < lines.length; i++) {
        if (lines[i].indexOf("WARN:") === 0) { alert("Some files were skipped:\n" + lines.slice(i).join("\n")); break; }
      }
      onDone();
    } catch (e) {
      alert("Zerene Stacker: " + e);
    }
  };
  if (!BridgeTalk.isRunning("photoshop")) { BridgeTalk.launch("photoshop"); }
  // With no Photoshop to answer, neither callback ever fires.
  if (!bt.send(3600) && !replied && !BridgeTalk.isRunning("photoshop")) {
    alert("Could not reach Photoshop, so nothing was done.");
    if (onFail) { onFail(); }
  }
}

/**
 * The files to give the DNG converter, or null if it cannot handle this set. A non-DNG file is
 * tolerated only when it shares its name with a DNG (an earlier TIFF of the same frame); any other
 * file means Photoshop converts everything, so one stack never mixes two renderers.
 */
function dngConverterInputs(files: string[]): string[] | null {
  const stems: { [k: string]: boolean } = {};
  const dngs: string[] = [];
  for (let i = 0; i < files.length; i++) {
    if (/\.dng$/i.test(files[i])) {
      dngs.push(files[i]);
      stems["k" + files[i].replace(/\.dng$/i, "").toLowerCase()] = true;
    }
  }
  if (dngs.length === 0) { return null; }
  for (let i = 0; i < files.length; i++) {
    if (!/\.dng$/i.test(files[i]) && !stems["k" + files[i].replace(/\.[^.\/]+$/, "").toLowerCase()]) { return null; }
  }
  return dngs;
}

/** Log why the configured converter was not used, and tell the user. reason must not contain quotes. */
function noteConverterFallback(reason: string): void {
  const line = "echo " + shq("DNG converter not used: " + reason) + ' >>"$HOME/Library/Logs/BridgeZereneStack.log"; ' +
    notifyCmd("Using Photoshop: " + reason);
  app.system("/bin/sh -c " + shq(line) + " >/dev/null 2>&1 &");
}

interface DngProgress { win: any; bar: any; label: any; cancelBtn: any; total: number; }
interface DngJob {
  donePath: string; pidPath: string; shPath: string; files: string[]; tiffDir: string;
  onDone: () => void; onFail?: () => void; progress: DngProgress | null;
  startedAt: number; ticks: number; cancelled: boolean;
}
const dngJobs: { [id: string]: DngJob } = {};
let dngJobCounter = 0;

/** Non-modal progress window. Purely cosmetic: a UI failure here must never stop the conversion. */
function openDngProgress(total: number, onCancel: () => void): DngProgress | null {
  try {
    const win: any = new Window("palette", "Zerene Stacker");
    win.orientation = "column";
    win.alignChildren = "fill";
    win.add("statictext", undefined, "Converting DNG files to TIFF...");
    const bar = win.add("progressbar", undefined, 0, total);
    bar.preferredSize = [360, 14];
    const label = win.add("statictext", undefined, "0 of " + total + " TIFFs written");
    label.characters = 30;
    const cancelBtn = win.add("button", undefined, "Cancel");
    cancelBtn.alignment = "right";
    cancelBtn.onClick = onCancel;
    win.show();
    return { win: win, bar: bar, label: label, cancelBtn: cancelBtn, total: total };
  } catch (e) {
    return null;
  }
}

/** Number of visible .tif files in dir. */
function countTiffs(dir: string): number {
  const all = folderAt(dir).getFiles();
  let n = 0;
  for (let i = 0; i < all.length; i++) {
    const nm = decodeURI(all[i].name);
    if (all[i] instanceof File && /\.tif$/i.test(nm) && nm.charAt(0) !== ".") { n++; }
  }
  return n;
}

/** Show how many TIFFs have appeared in tiffDir. */
function updateDngProgress(p: DngProgress | null, tiffDir: string): void {
  if (!p) { return; }
  try {
    const n = Math.min(countTiffs(tiffDir), p.total);
    p.bar.value = n;
    if (p.cancelBtn.enabled) { p.label.text = n + " of " + p.total + " TIFFs written"; }
    p.win.update();
  } catch (e) { /* cosmetic */ }
}

function closeDngProgress(p: DngProgress | null): void {
  if (!p) { return; }
  try { p.win.close(); } catch (e) { /* cosmetic */ }
}

/**
 * Run the DNG converter detached so Bridge stays responsive; pollDngConverter picks up the result.
 * The runner accepts the output only if the tool succeeded and wrote one TIFF per input; otherwise
 * it removes what was written so the Photoshop fallback starts clean.
 */
function startDngConverter(
  inputs: string[], files: string[], tiffDir: string, s: Settings, onDone: () => void, onFail?: () => void
): void {
  dngJobCounter++;
  const id = "j" + new Date().getTime() + "-" + dngJobCounter;
  const tmp = Folder.temp.fsName;
  const shPath = tmp + "/zs-dng-" + id + ".sh";
  const donePath = tmp + "/zs-dng-" + id + ".done";
  const pidPath = tmp + "/zs-dng-" + id + ".pid";
  const quoted: string[] = [];
  for (let i = 0; i < inputs.length; i++) { quoted.push(shq(inputs[i])); }
  const profile = s.dngProfile === "" ? "" : " -dcp " + shq(fileAt(s.dngProfile).fsName);
  writeTextFile(shPath, [
    "#!/bin/sh",
    LOG_SETUP,
    'echo "=== $(date) DNG converter start (' + inputs.length + ' files)"',
    "OUT=" + shq(tiffDir),
    "DONE=" + shq(donePath),
    "PIDF=" + shq(pidPath),
    'mkdir -p "$OUT"',
    shq(fileAt(s.dngConverter).fsName) + profile + ' -out "$OUT" ' + quoted.join(" ") + " </dev/null &",
    "CPID=$!",
    // Lets Bridge tell a dead runner from a slow conversion, and stop the converter on Cancel.
    'printf "%s %s\\n" "$$" "$CPID" > "$PIDF.tmp" && mv "$PIDF.tmp" "$PIDF"',
    'wait "$CPID"',
    "ST=$?",
    'N=$(ls "$OUT"/*.tif 2>/dev/null | wc -l | tr -d " ")',
    'if [ "$ST" = 0 ] && [ "$N" = "' + inputs.length + '" ]; then R=ok; else R=failed; rm -f "$OUT"/*.tif; fi',
    'echo "DNG converter: $R (status $ST, $N TIFFs)"',
    'printf %s "$R" > "$DONE.tmp" && mv "$DONE.tmp" "$DONE"',
    'rm -f "$0" "$PIDF"',
    ""
  ].join("\n"));
  const job: DngJob = {
    donePath: donePath, pidPath: pidPath, shPath: shPath, files: files, tiffDir: tiffDir,
    onDone: onDone, onFail: onFail, progress: null, startedAt: new Date().getTime(), ticks: 0, cancelled: false
  };
  job.progress = openDngProgress(inputs.length, function () { cancelDngJob(job); });
  dngJobs[id] = job;
  app.system("/bin/sh " + shq(shPath) + " >/dev/null 2>&1 &");
  app.scheduleTask('pollDngConverter("' + id + '")', 500, false);
}

/** Signal the converter, but only if that pid is still the runner's child or a command writing to this job's folder. */
function signalConverter(job: DngJob, signal: string): void {
  const line = "read -r R C < " + shq(job.pidPath) + ' && { [ "$(ps -o ppid= -p "$C" | tr -d " ")" = "$R" ] || ' +
    'ps -ww -p "$C" -o command= | grep -qF -- ' + shq(job.tiffDir) + "; } && kill -" + signal + ' "$C"';
  app.system("/bin/sh -c " + shq(line) + " >/dev/null 2>&1");
}

/** Whether the job's runner script is still running. It gets 30 seconds to record its pid. */
function dngRunnerAlive(job: DngJob): boolean {
  if (!new File(job.pidPath).exists) { return new Date().getTime() - job.startedAt < 30000; }
  const line = "read -r R _ < " + shq(job.pidPath) + ' && ps -ww -p "$R" -o command= | grep -qF -- ' + shq(job.shPath);
  return Number(app.system("/bin/sh -c " + shq(line) + " >/dev/null 2>&1")) === 0;
}

function cancelDngJob(job: DngJob): void {
  if (job.cancelled) { return; }
  job.cancelled = true;
  job.ticks = 0;
  if (job.progress) {
    try {
      job.progress.cancelBtn.enabled = false;
      job.progress.label.text = "Cancelling...";
    } catch (e) { /* cosmetic */ }
  }
  signalConverter(job, "TERM");
}

/** Remove the job's TIFFs. Its output folder is always one this run created, so they are all from this job. */
function clearDngOutput(job: DngJob): void {
  app.system("/bin/rm -f " + shq(job.tiffDir) + "/*.tif");
}

/** After a failure: stop on Cancel, otherwise convert the whole set with Photoshop. */
function dngJobFailed(job: DngJob, reason: string): void {
  if (job.cancelled) {
    clearDngOutput(job);
    if (job.onFail) { job.onFail(); }
    return;
  }
  noteConverterFallback(reason);
  convertWithPhotoshop(job.files, job.tiffDir, job.onDone, job.onFail);
}

function pollDngConverter(id: string): void {
  const job = dngJobs[id];
  if (!job) { return; }
  const f = new File(job.donePath);
  if (!f.exists) {
    updateDngProgress(job.progress, job.tiffDir);
    job.ticks++;
    if (job.ticks % 10 === 0) {  // every 5 seconds
      if (job.cancelled) { signalConverter(job, "KILL"); }  // it ignored TERM
      // Check for the result again: the runner exits right after writing it.
      if (!dngRunnerAlive(job) && !new File(job.donePath).exists) {
        closeDngProgress(job.progress);
        delete dngJobs[id];
        signalConverter(job, "KILL");  // an orphan must not keep writing into the Photoshop fallback's folder
        clearDngOutput(job);
        new File(job.pidPath).remove();
        new File(job.shPath).remove();
        dngJobFailed(job, "the DNG converter stopped unexpectedly");
        return;
      }
    }
    app.scheduleTask('pollDngConverter("' + id + '")', 500, false);
    return;
  }
  closeDngProgress(job.progress);
  let status = "";
  if (f.open("r")) { status = f.read(); f.close(); }
  f.remove();
  delete dngJobs[id];
  if (status === "ok" && !job.cancelled) {
    try { job.onDone(); } catch (e) { alert("Could not start Zerene: " + e); }
    return;
  }
  dngJobFailed(job, "the DNG converter failed, see the log");
}

/** Convert with the configured DNG converter when it can handle these files, otherwise with Photoshop. */
function convertToTiffs(files: string[], tiffDir: string, s: Settings, onDone: () => void, onFail?: () => void): void {
  if (s.dngConverter === "") { convertWithPhotoshop(files, tiffDir, onDone, onFail); return; }
  const inputs = dngConverterInputs(files);
  if (inputs === null) {
    noteConverterFallback("not every frame is a DNG");
    convertWithPhotoshop(files, tiffDir, onDone, onFail);
    return;
  }
  startDngConverter(inputs, files, tiffDir, s, onDone, onFail);
}

/**
 * One Zerene batch task: save 16-bit LZW TIFF. Task codes: 1 = Align+Stack All (PMax), 2 = (DMap).
 * No DMap threshold is set, so Zerene shows its own contrast threshold dialog during the DMap task.
 */
function zereneTaskXml(code: number): string {
  return '          <Task>\n' +
    '            <OutputImageDispositionCode value="2" />\n' +
    '            <Preferences>\n' +
    '              <SaveImage.FileType value="tif" />\n' +
    '              <SaveImage.BitsPerColor value="16" />\n' +
    '              <SaveImage.CompressionType value="LZW" />\n' +
    '            </Preferences>\n' +
    '            <TaskIndicatorCode value="' + code + '" />\n' +
    '          </Task>\n';
}

/**
 * A batch script with one batch over sourceDir, running the given task codes (1 = PMax, 2 = DMap) in order.
 * projectCode: 101 = new projects are temporary (documented); 102 = save new projects in the source
 * folder, as <sourceDir>/ZSProject (found by trial). A batch with no tasks crashes Zerene's parser.
 */
function zereneBatchXml(sourceDir: string, codes: number[], projectCode?: number): string {
  let tasks = "";
  for (let i = 0; i < codes.length; i++) { tasks += zereneTaskXml(codes[i]); }
  return '<?xml version="1.0" encoding="UTF-8"?>\n<ZereneStackerBatchScript>\n  <BatchQueue>\n    <Batches length="1">\n' +
    '      <Batch>\n        <Sources length="1">\n          <Source value="' + xmlEsc(sourceDir) + '" />\n' +
    '        </Sources>\n        <ProjectDispositionCode value="' + (projectCode || 101) + '" />\n        <Tasks length="' + codes.length + '">\n' +
    tasks +
    '        </Tasks>\n      </Batch>\n    </Batches>\n  </BatchQueue>\n</ZereneStackerBatchScript>\n';
}

/** Zerene's own Java launch command (it rewrites the file on every normal launch), or "" after telling the user. */
function zereneLaunchCmd(): string {
  const cfg = new File("~/Library/Preferences/ZereneStacker/zerenstk.launchcmd");
  cfg.encoding = "UTF-8";
  let cmd = "";
  if (cfg.exists && cfg.open("r")) { cmd = cfg.read().replace(/[\r\n]+$/, ""); cfg.close(); }
  if (cmd === "") { alert("Zerene's launch command file was not found; start Zerene once normally, then retry."); }
  return cmd;
}

/**
 * Shell lines run after Zerene exits: move the project a code-102 batch saved as <dir>/ZSProject (Zerene picks that
 * name) to projectDir, and rename its .zsj (and any .zsj.backup beside it) to match. A renamed project opens and saves
 * normally (tested). The project refers to its source frames in dir by path, so dir must be kept.
 */
function moveProjectLines(dir: string, projectDir: string): string[] {
  const projectName = projectDir.substring(projectDir.lastIndexOf("/") + 1);
  return [
    "PDIR=" + shq(dir),
    "PROJ=" + shq(projectDir),
    "NAME=" + shq(projectName),
    'if [ ! -f "$PDIR/ZSProject/ZSProject.zsj" ]; then',
    '  echo "no ZSProject in $PDIR; nothing to move"',
    "  " + notifyCmd("Zerene saved no project, so there is no zerene-project"),
    'elif [ -e "$PROJ" ]; then',
    '  echo "$PROJ exists; left the project at $PDIR/ZSProject"',
    "  " + notifyCmd("zerene-project already exists; the new project was left in ZSProject beside the TIFFs"),
    'elif mv "$PDIR/ZSProject" "$PROJ"; then',
    '  for F in "$PROJ"/ZSProject.zsj*; do [ -e "$F" ] && mv "$F" "$PROJ/$NAME${F#"$PROJ"/ZSProject}"; done',
    '  echo "project moved to $PROJ"',
    "else",
    '  echo "could not move the project to $PROJ"',
    "fi"
  ];
}

/**
 * Before a run that saves a project: an earlier projectDir, or a ZSProject left in the source folder dir, would
 * block the new one (Zerene's project save stops on an existing name). Offer to move them to the Trash.
 * Returns false if the user declined or the Trash failed; the run should then stop.
 */
function clearOldProject(dir: string, projectDir: string): boolean {
  const old: string[] = [];
  if (folderAt(projectDir).exists) { old.push(projectDir); }
  if (folderAt(dir + "/ZSProject").exists) { old.push(dir + "/ZSProject"); }
  if (old.length === 0) { return true; }
  if (!confirm("A Zerene project from an earlier run:\n" + old.join("\n") +
    "\n\nMove it to the Trash so this run can save a new one?")) { return false; }
  for (let i = 0; i < old.length; i++) {
    app.system("/usr/bin/trash " + shq(old[i]));
    if (folderAt(old[i]).exists) { alert("Could not move this folder to the Trash:\n" + old[i]); return false; }
  }
  return true;
}

/**
 * Open Zerene on dir and run a DMap there through the Batch API, then leave Zerene and the project
 * open for retouching (-leaveLastBatchProjectOpen, no -exitOnBatchScriptCompletion). Zerene asks for
 * the contrast threshold as usual and saves the DMap in dir. Once Zerene exits, the project is moved
 * to projectDir (moveProjectLines). before: shell lines to run first, such as tagging the TIFFs.
 * Zerene loads every image in dir, Zerene outputs included, so dir must hold only the frames.
 */
function dmapInteractiveInZerene(dir: string, projectDir: string, before?: string[]): void {
  const cmd = zereneLaunchCmd();
  if (cmd === "") { return; }
  const stamp = String(new Date().getTime());
  const tmp = Folder.temp.fsName;
  const xmlPath = tmp + "/zs-dmap-" + stamp + ".xml";
  const shPath = tmp + "/zs-dmap-" + stamp + ".sh";
  writeTextFile(xmlPath, zereneBatchXml(dir, [2], 102));
  writeTextFile(shPath, [
    "#!/bin/sh",
    LOG_SETUP,
    'echo "=== $(date) interactive DMap on "' + shq(dir)
  ].concat(before || []).concat([
    cmd + " -noSplashScreen -leaveLastBatchProjectOpen -batchScript " + shq(xmlPath) + " </dev/null",
    'echo "zerene exit status: $?"',
    "rm -f " + shq(xmlPath)
  ]).concat(moveProjectLines(dir, projectDir)).concat([
    'echo "=== $(date) done"',
    'rm -f "$0"',
    ""
  ]).join("\n"));
  app.system("/bin/sh " + shq(shPath) + " >/dev/null 2>&1 &");
}

/** Shell line setting $EXIFTOOL to exiftool's path, or "" if it is not installed. */
const EXIFTOOL_SET = 'EXIFTOOL=$(command -v exiftool || ls /opt/homebrew/bin/exiftool /usr/local/bin/exiftool 2>/dev/null | head -n 1)';

/**
 * Shell lines defining `zs_crop FRAME TARGET` (needs $EXIFTOOL), which copies FRAME's Camera Raw crop (crs:HasCrop,
 * crs:CropLeft...) onto the TIFF TARGET, so Bridge, Camera Raw and Lightroom show it cropped. It returns 1 if FRAME has
 * no crop, else 0. The crop is the frame's own, such as a DNG's that the capture app recorded. Its values are fractions
 * of the raw image's default crop area, before the photo's orientation is applied; TARGET is upright, so the crop is
 * turned to match. It is copied only when TARGET is exactly the frame's full default crop size turned upright: a
 * converter that already applied the crop (Photoshop through Camera Raw) gives a smaller image, and that is left
 * alone. Rotated crops and mirrored orientations are skipped. TARGET is also marked as having Camera Raw settings
 * (crs:HasSettings, process version 15.4): without that, Bridge renders a TIFF directly and ignores the crop. Put on the TIFFs given to Zerene, the crop reaches
 * Zerene's outputs too, because Zerene copies the metadata of a source TIFF onto what it saves.
 */
function cropFunctionLines(): string[] {
  // Fields: has, left, top, right, bottom, angle, orientation, frame width, frame height, target width, target height.
  const awk =
    "{ if (NF != 11) { print \"skip: missing tags\"; exit } " +
    "l = $2; t = $3; r = $4; b = $5; o = $7; w = $8; h = $9; " +
    "if ($6 != 0) { print \"skip: the crop is rotated\"; exit } " +
    "if (o == 1 || o == \"-\") { L = l; T = t; R = r; B = b } " +
    "else if (o == 3) { L = 1 - r; R = 1 - l; T = 1 - b; B = 1 - t } " +
    "else if (o == 6) { L = 1 - b; R = 1 - t; T = l; B = r; x = w; w = h; h = x } " +
    "else if (o == 8) { L = t; R = b; T = 1 - r; B = 1 - l; x = w; w = h; h = x } " +
    "else { print \"skip: orientation \" o; exit } " +
    "if ($10 != w || $11 != h) { print \"skip: the image is \" $10 \"x\" $11 \", not the frame's full \" w \"x\" h; exit } " +
    "printf \"ok %.6f %.6f %.6f %.6f\\n\", L, T, R, B }";
  return [
    "zs_crop() {",
    "  ZT=$2",
    "  ZC=$(\"$EXIFTOOL\" -n -f -p '$XMP-crs:HasCrop $XMP-crs:CropLeft $XMP-crs:CropTop $XMP-crs:CropRight " +
      "$XMP-crs:CropBottom $XMP-crs:CropAngle $Orientation $DefaultCropSize' \"$1\" 2>/dev/null)",
    '  case "$ZC" in True\\ *|true\\ *|1\\ *) ;; *) return 1 ;; esac',
    "  ZS=$(\"$EXIFTOOL\" -n -p '$ImageWidth $ImageHeight' \"$ZT\" 2>/dev/null)",
    "  ZR=$(echo \"$ZC $ZS\" | awk " + shq(awk) + ")",
    '  echo "crop of $1: $ZC; $ZT is $ZS"',
    '  case "$ZR" in',
    "    ok\\ *)",
    "      # shellcheck disable=SC2086",
    "      set -- $ZR",
    // Without HasSettings, Bridge treats a TIFF as plain and ignores its crop (checked: a 2:3 preview, not 4:5).
    '      if "$EXIFTOOL" -q -overwrite_original -XMP-crs:HasSettings=True -XMP-crs:AlreadyApplied=False \\',
    '          -XMP-crs:Version=19.0 -XMP-crs:ProcessVersion=15.4 \\',
    '          -XMP-crs:HasCrop=True -XMP-crs:CropLeft="$2" -XMP-crs:CropTop="$3" \\',
    '          -XMP-crs:CropRight="$4" -XMP-crs:CropBottom="$5" -XMP-crs:CropAngle=0 "$ZT"; then',
    '        echo "crop copied to $ZT: left $2 top $3 right $4 bottom $5"',
    "      else",
    '        echo "exiftool failed; crop not set on $ZT"',
    "      fi",
    "      ;;",
    '    *) echo "crop not copied to $ZT ($ZR)" ;;',
    "  esac",
    "}"
  ];
}

/** Shell lines copying each frame's crop onto its TIFF (same base name, .tif) in dir, if exiftool is installed. */
function cropTiffsLines(frames: string[], dir: string): string[] {
  if (frames.length === 0) { return []; }
  const quoted: string[] = [];
  for (let i = 0; i < frames.length; i++) { quoted.push(shq(frames[i])); }
  return [EXIFTOOL_SET].concat(cropFunctionLines()).concat([
    'if [ -n "$EXIFTOOL" ]; then',
    "  # shellcheck disable=SC2043",
    "  for F in " + quoted.join(" ") + "; do",
    '    B=$(basename "$F"); T=' + shq(dir) + '/"${B%.*}.tif"',
    '    if [ -f "$T" ]; then zs_crop "$F" "$T" || :; fi',
    "  done",
    "else",
    '  echo "exiftool not found; crop not copied"',
    "fi"
  ]);
}

/**
 * Run a Zerene batch on tiffDir (PMax then DMap, 16-bit LZW TIFFs) and leave Zerene open on the project
 * (-leaveLastBatchProjectOpen, no -exitOnBatchScriptCompletion). Once the user quits Zerene, move both
 * outputs up into stackDir and the project to <stackDir>/zerene-project. Runs as a detached
 * shell script so Bridge's UI is not blocked. tiffDir is kept: the project refers to its frames there.
 */
function autoStackInZerene(
  stackDir: string, tiffDir: string, stamp: string, addDescription: boolean, frames: string[]
): void {
  const cmd = zereneLaunchCmd();
  if (cmd === "") { return; }

  const tmp = Folder.temp.fsName;
  const xmlPath = tmp + "/zs-batch-" + stamp + ".xml";
  const shPath = tmp + "/zs-run-" + stamp + ".sh";
  writeTextFile(xmlPath, zereneBatchXml(tiffDir, [1, 2], 102));

  // Description: the last two path components of the stack folder, e.g. "2026-11-14/stack-021".
  const parts = stackDir.split("/");
  const description = parts.slice(Math.max(0, parts.length - 2)).join("/");

  const quotedFrames: string[] = [];
  for (let i = 0; i < frames.length; i++) { quotedFrames.push(shq(frames[i])); }
  const lines = [
    "#!/bin/sh",
    // Keep everything (including Zerene's console output) in a log so failures are diagnosable.
    LOG_SETUP,
    'echo "=== $(date) auto-stack start"',
    "STACK=" + shq(stackDir),
    "DIR=" + shq(tiffDir),
    // Not -runMinimized: the user must be able to see and answer Zerene's DMap threshold dialog.
    // Zerene stays open after the batch; everything below waits until the user quits it.
    cmd + " -noSplashScreen -leaveLastBatchProjectOpen -batchScript " + shq(xmlPath) +
      " </dev/null",
    "ZST=$?",
    'echo "zerene exit status: $ZST"',
    'P=$(ls "$DIR"/*" ZS PMax.tif" 2>/dev/null | head -n 1)',
    'D=$(ls "$DIR"/*" ZS DMap.tif" 2>/dev/null | head -n 1)',
    // Description (IPTC Caption-Abstract + XMP dc:description) = "DATE/stack-nnn", via exiftool if installed.
    "DESC=" + shq(description),
    "WANT_DESC=" + (addDescription ? "1" : "0"),
    EXIFTOOL_SET,
    'if [ "$WANT_DESC" != 1 ]; then',
    '  :',
    'elif [ -n "$EXIFTOOL" ] && [ -n "$P" ] && [ -n "$D" ]; then',
    '  "$EXIFTOOL" -overwrite_original -IPTC:Caption-Abstract="$DESC" -XMP-dc:Description="$DESC" "$P" "$D" ||',
    '    echo "exiftool failed; description not set"',
    'elif [ -z "$EXIFTOOL" ]; then',
    '  echo "exiftool not found; description not set"',
    "fi"
  ].concat(cropFunctionLines()).concat([
    // The outputs take the crop of the first frame that has one.
    'if [ -n "$EXIFTOOL" ] && [ -n "$P" ] && [ -n "$D" ]; then',
    "  for F in " + (quotedFrames.length ? quotedFrames.join(" ") : "''") + "; do",
    '    if zs_crop "$F" "$P"; then zs_crop "$F" "$D"; break; fi',
    "  done",
    "fi",
    // A non-zero exit can leave a truncated output, so leave the outputs beside the TIFFs in that case.
    'if [ "$ZST" = 0 ] && [ -n "$P" ] && [ -n "$D" ] && mv "$P" "$D" "$STACK"/; then',
    "  " + notifyCmd("PMax and DMap saved in the stack folder"),
    "else",
    "  " + notifyCmd("Stacking failed; see the zerene folder"),
    "fi"
  ]).concat(moveProjectLines(tiffDir, stackDir + "/zerene-project")).concat([
    'echo "=== $(date) done"',
    "rm -f " + shq(xmlPath) + ' "$0"',
    ""
  ]);
  writeTextFile(shPath, lines.join("\n"));
  app.system("/bin/sh " + shq(shPath) + " >/dev/null 2>&1 &");
}

function convertFolderAndAutoStack(): void {
  let settings = loadSettings();
  if (settings.askEachTime) {
    const chosen = showSettingsDialog(settings, "Start");
    if (chosen === null) { return; }  // Cancel aborts the run
    settings = chosen;
  }
  // Let the dialog finish closing and repaint before the work below blocks Bridge's UI thread.
  // Exceptions in a scheduled task vanish silently, so report them here.
  // Pass the settings themselves: re-reading the file would lose the dialog's values if saving them failed.
  app.scheduleTask("try { convertFolderNow(" + (settings as any).toSource() +
    '); } catch (e) { alert("Zerene Stacker: " + e); }', 300, false);
}

function convertFolderNow(settings: Settings): void {
  const dir = app.document.presentationPath;
  // Literal path first (the constructor decodes %XX), then as given in case Bridge returned it encoded.
  let folder = folderAt(dir);
  if (!folder.exists) { folder = new Folder(dir); }
  if (!folder.exists) { alert("The current Bridge view is not a folder on disk:\n" + dir); return; }
  const files: string[] = [];
  const all = folder.getFiles();
  for (let i = 0; i < all.length; i++) {
    const f = all[i];
    const nm = decodeURI(f.name);  // File.name is URL-encoded ("%20" for a space)
    if (f instanceof File && IMAGE_EXT.test(nm) && !ZERENE_OUTPUT.test(nm) && nm.charAt(0) !== ".") { files.push(f.fsName); }
  }
  if (files.length < 2) { alert("Fewer than two image files in " + folder.fsName); return; }
  // Names the runner's temporary files.
  const stamp = String(new Date().getTime());
  const tiffDir = folder.fsName + "/zerene";
  const stackDir = folder.fsName;
  const projectDir = stackDir + "/zerene-project";

  const existing = folderAt(tiffDir);
  if (existing.exists) {
    const choice = askExistingFolder(existing.fsName, "the folder's images");
    if (choice === "cancel") { return; }
    if (choice === "use") {
      // The batch loads every image in the folder, so it must hold only frames.
      const have = existingFrames(existing);
      if (have.others > 0) {
        alert("The zerene folder holds files that are not frames, such as earlier outputs, and Zerene would load " +
          "them as frames. Move them out, or choose Replace.\n" + existing.fsName);
        return;
      }
      if (have.frames.length < 2) { alert("Fewer than two TIFF files in " + existing.fsName); return; }
      if (!clearOldProject(tiffDir, projectDir)) { return; }
      autoStackInZerene(stackDir, tiffDir, stamp, settings.addDescription, files);
      return;
    }
    // Replace: recoverable on purpose, since the folder may hold saved outputs or projects. No rm fallback.
    app.system("/usr/bin/trash " + shq(existing.fsName));
    if (folderAt(tiffDir).exists) { alert("Could not move this folder to the Trash:\n" + existing.fsName); return; }
  }
  if (!clearOldProject(tiffDir, projectDir)) { return; }
  convertToTiffs(files, tiffDir, settings, function () {
    // Partial conversion failures continue, but one frame is not a stack.
    if (countTiffs(tiffDir) < 2) { alert("Fewer than two frames were converted, so nothing was stacked:\n" + tiffDir); return; }
    autoStackInZerene(stackDir, tiffDir, stamp, settings.addDescription, files);
  }, function () { removeEmptyDir(tiffDir); });
}

/** Shell snippet stamping the TIFFs in dir with a description, via exiftool if installed. "" if no description. */
function describeTiffsCmd(dir: string, description: string): string {
  return description === "" ? "" :
    EXIFTOOL_SET + "; " +
    'if [ -n "$EXIFTOOL" ]; then "$EXIFTOOL" -overwrite_original -ext tif -ext tiff -IPTC:Caption-Abstract=' + shq(description) +
    " -XMP-dc:Description=" + shq(description) + " " + shq(dir) + "; fi; ";
}

/**
 * Plain launch of Zerene on the given frames (documented: "If image files or directories are specified
 * on the command line, then a new project will be immediately opened"). Uses Zerene's own launch
 * command; nothing is automated and no project is saved. (`open -a` does not pass files through.)
 * Only for a folder that holds more than frames: a batch can load only a whole folder.
 */
function launchZereneOnFrames(dir: string, frames: string[]): void {
  const cmd = zereneLaunchCmd();
  if (cmd === "") { return; }
  const quotedFrames: string[] = [];
  for (let i = 0; i < frames.length; i++) { quotedFrames.push(shq(frames[i])); }
  const line = "{ " + LOG_SETUP + '; echo "=== $(date) open Zerene on "' + shq(dir) + "; " +
    cmd + " -noSplashScreen " + quotedFrames.join(" ") + '; echo "zerene exit status: $?"; }</dev/null >/dev/null 2>&1 &';
  app.system("/bin/sh -c " + shq(line) + " >/dev/null 2>&1 &");
}

/**
 * The TIFF frames in an existing zerene folder (earlier Zerene outputs left out), and a count of the other
 * visible files there, such as those outputs or a JPEG, which Zerene would also load from the folder.
 */
function existingFrames(folder: Folder): { frames: string[]; others: number } {
  const frames: string[] = [];
  let others = 0;
  const all = folder.getFiles();
  for (let i = 0; i < all.length; i++) {
    const nm = decodeURI(all[i].name);
    if (all[i] instanceof File && nm.charAt(0) !== ".") {
      if (/\.tiff?$/i.test(nm) && !ZERENE_OUTPUT.test(nm)) { frames.push(all[i].fsName); } else { others++; }
    }
  }
  return { frames: frames, others: others };
}

/** Ask what to do with an existing zerene folder: "replace", "use", or "cancel". what: whose fresh TIFFs Replace makes. */
function askExistingFolder(dir: string, what: string): string {
  const w: any = new Window("dialog", "zerene folder exists");
  w.orientation = "column";
  w.alignChildren = "left";
  w.add("statictext", undefined, "This folder already exists:");
  w.add("statictext", undefined, dir);
  w.add("statictext", undefined, "Replace moves it to the Trash and makes fresh TIFFs of " + what + ". Use as-is keeps it.");
  const buttons = w.add("group");
  buttons.alignment = "right";
  let answer = "cancel";
  const replaceBtn = buttons.add("button", undefined, "Replace");
  const useBtn = buttons.add("button", undefined, "Use as-is");
  const cancelBtn = buttons.add("button", undefined, "Cancel");
  replaceBtn.onClick = function () { answer = "replace"; w.close(1); };
  useBtn.onClick = function () { answer = "use"; w.close(1); };
  cancelBtn.onClick = function () { answer = "cancel"; w.close(0); };
  w.show();
  return answer;
}

/**
 * Selected images -> TIFFs in <folder>/zerene, then an interactive DMap in Zerene (dmapInteractiveInZerene), which
 * leaves Zerene open on the project and saves it as <folder>/zerene-project once Zerene exits.
 */
function openSelectionInZerene(): void {
  let sel: any[] = [];
  try { sel = app.document.selections; } catch (e) { sel = []; }
  if (!sel || sel.length === 0) { alert("Nothing is selected. Select at least two image files in Bridge first."); return; }
  const files: string[] = [];
  const outputs: string[] = [];
  let parent = "";
  for (let i = 0; i < sel.length; i++) {
    const f = sel[i].spec;
    const nm = f instanceof File ? decodeURI(f.name) : "";
    if (IMAGE_EXT.test(nm)) {
      if (ZERENE_OUTPUT.test(nm)) { outputs.push(nm); continue; }
      files.push(f.fsName);
      if (parent === "") { parent = f.parent.fsName; }
    }
  }
  if (files.length < 2) { alert("Select at least two image files in Bridge first. Zerene outputs do not count as frames."); return; }
  if (outputs.length > 0) { alert("Skipping Zerene outputs:\n" + outputs.join("\n")); }
  const tiffDir = parent + "/zerene";
  const projectDir = parent + "/zerene-project";
  // Same as the full automation: last two components of the stack folder, e.g. "2026-11-14/stack-021".
  const pparts = parent.split("/");
  const description = loadSettings().addDescription ? pparts.slice(Math.max(0, pparts.length - 2)).join("/") : "";
  const existing = folderAt(tiffDir);
  if (existing.exists) {
    const choice = askExistingFolder(existing.fsName, "the selection");
    if (choice === "cancel") { return; }
    if (choice === "use") {
      // Earlier Zerene outputs in this folder are results, not frames: leave them out of the project.
      // Anything else visible (a JPEG output, say) also forces an explicit list, or Zerene would load it as a frame.
      const found = existingFrames(existing);
      const have = found.frames;
      if (have.length === 0) { alert("No source TIFF files in " + existing.fsName); return; }
      if (found.others > 0) {
        alert("The zerene folder holds files that are not frames, such as earlier outputs. A batch would load them " +
          "as frames, so Zerene opens on the frames alone, without a DMap or a saved project.");
        launchZereneOnFrames(existing.fsName, have);
        return;
      }
      if (clearOldProject(existing.fsName, projectDir)) { dmapInteractiveInZerene(existing.fsName, projectDir); }
      return;
    }
    // Replace: recoverable on purpose, since the folder may hold saved outputs or projects. No rm fallback.
    app.system("/usr/bin/trash " + shq(existing.fsName));
    if (folderAt(tiffDir).exists) { alert("Could not move this folder to the Trash:\n" + existing.fsName); return; }
  }

  if (!clearOldProject(tiffDir, projectDir)) { return; }
  // The TIFFs get the description and the frames' crop first; Zerene carries both onto whatever it saves.
  const before = cropTiffsLines(files, tiffDir).concat([describeTiffsCmd(tiffDir, description)]);
  convertToTiffs(files, tiffDir, loadSettings(), function () { dmapInteractiveInZerene(tiffDir, projectDir, before); },
    function () { removeEmptyDir(tiffDir); });
}

/**
 * Shell command moving finished TIFFs from the staging folder into the zerene folder, never
 * overwriting. The staging folder is removed only if everything moved; otherwise it is kept.
 */
function moveStagedTiffsCmd(staging: string, zereneDir: string, description: string, frames: string[]): string {
  return "{ " + LOG_SETUP + '; echo "=== $(date) add frames to "' + shq(zereneDir) + "; " +
    "S=" + shq(staging) + "; Z=" + shq(zereneDir) + "; " + describeTiffsCmd(staging, description) +
    cropTiffsLines(frames, staging).join("\n") + "\n" +
    'for F in "$S"/*.tif; do [ -e "$Z/$(basename "$F")" ] || mv "$F" "$Z"/; done; ' +
    'if rmdir "$S"; then ' + notifyCmd("Added the TIFFs to the zerene folder") +
    "; else " + notifyCmd("Some TIFFs could not be added; see the adding folder") + "; fi; }</dev/null >/dev/null 2>&1 &";
}

/** Selected images -> TIFFs added to the existing <folder>/zerene. Does not start or notify Zerene. */
function addSelectionToZereneFolder(): void {
  let sel: any[] = [];
  try { sel = app.document.selections; } catch (e) { sel = []; }
  const selected: File[] = [];
  const outputs: string[] = [];
  for (let i = 0; i < (sel ? sel.length : 0); i++) {
    const f = sel[i].spec;
    const nm = f instanceof File ? decodeURI(f.name) : "";
    if (IMAGE_EXT.test(nm)) {
      if (ZERENE_OUTPUT.test(nm)) { outputs.push(nm); } else { selected.push(f); }
    }
  }
  if (selected.length === 0) { alert("Select at least one image file in Bridge first. Zerene outputs do not count as frames."); return; }
  if (outputs.length > 0) { alert("Skipping Zerene outputs:\n" + outputs.join("\n")); }
  const parent = selected[0].parent.fsName;
  const zereneDir = parent + "/zerene";
  const existing = folderAt(zereneDir);
  if (!existing.exists) { alert("There is no zerene folder here yet:\n" + zereneDir); return; }

  // A frame already in the folder is left alone, so retouching or a re-render there is never replaced.
  const have: { [k: string]: boolean } = {};
  const all = existing.getFiles();
  for (let i = 0; i < all.length; i++) {
    const nm = decodeURI(all[i].name);
    if (all[i] instanceof File && /\.tiff?$/i.test(nm)) { have["k" + nm.replace(/\.[^.]+$/, "").toLowerCase()] = true; }
  }
  const files: string[] = [];
  const skipped: string[] = [];
  for (let i = 0; i < selected.length; i++) {
    const nm = decodeURI(selected[i].name);
    if (have["k" + nm.replace(/\.[^.]+$/, "").toLowerCase()]) { skipped.push(nm); } else { files.push(selected[i].fsName); }
  }
  if (files.length === 0) { alert("Every selected image is already in the zerene folder."); return; }
  if (skipped.length > 0) { alert("Already in the zerene folder, skipping:\n" + skipped.join("\n")); }

  const settings = loadSettings();
  const parts = parent.split("/");
  const description = settings.addDescription ? parts.slice(Math.max(0, parts.length - 2)).join("/") : "";
  // Convert in a fresh subfolder: the DNG converter's failure path deletes every TIFF in its output folder.
  const staging = existing.fsName + "/adding-" + new Date().getTime();
  convertToTiffs(files, staging, settings, function () {
    app.system("/bin/sh -c " + shq(moveStagedTiffsCmd(staging, existing.fsName, description, files)) + " >/dev/null 2>&1 &");
  }, function () { removeEmptyDir(staging); });
}

/** File name of a path without its extension. */
function tifStem(path: string): string { return path.substring(path.lastIndexOf("/") + 1).replace(/\.[^.]+$/, ""); }

/** Pixel sizes of files, in order, read with sips. [0, 0] for a file sips cannot read. */
function pixelSizes(files: string[]): number[][] {
  const out = Folder.temp.fsName + "/zs-sizes-" + new Date().getTime() + ".txt";
  const quoted: string[] = [];
  for (let i = 0; i < files.length; i++) { quoted.push(shq(files[i])); }
  app.system("for F in " + quoted.join(" ") + '; do /usr/bin/sips -g pixelWidth -g pixelHeight "$F" 2>/dev/null | ' +
    "/usr/bin/awk '/pixelWidth:/{w=$2} /pixelHeight:/{h=$2} END{print w+0, h+0}'; done > " + shq(out) + " 2>/dev/null");
  const f = new File(out);
  let text = "";
  if (f.open("r")) { text = f.read(); f.close(); }
  f.remove();
  const lines = text.split("\n");
  const sizes: number[][] = [];
  for (let i = 0; i < files.length; i++) {
    const parts = i < lines.length ? lines[i].split(" ") : [];
    sizes.push(parts.length === 2 ? [Number(parts[0]) || 0, Number(parts[1]) || 0] : [0, 0]);
  }
  return sizes;
}

/**
 * Film scans: the current folder's TIFFs, trimmed to the size of the smallest one (centered), into
 * <folder>/zerene, so Zerene gets frames of one size. A scanner's auto-crop varies by a few pixels.
 */
function trimFolderTiffsToZereneFolder(): void {
  const dir = app.document.presentationPath;
  let folder = folderAt(dir);
  if (!folder.exists) { folder = new Folder(dir); }
  if (!folder.exists) { alert("The current Bridge view is not a folder on disk:\n" + dir); return; }
  const files: string[] = [];
  const all = folder.getFiles();
  for (let i = 0; i < all.length; i++) {
    const nm = decodeURI(all[i].name);
    if (all[i] instanceof File && /\.tiff?$/i.test(nm) && !ZERENE_OUTPUT.test(nm) && nm.charAt(0) !== ".") {
      files.push(all[i].fsName);
    }
  }
  if (files.length < 2) { alert("Fewer than two TIFF files in " + folder.fsName); return; }
  // Every output is <stem>.tif, so x.tif and x.tiff would overwrite each other.
  const stems: { [k: string]: boolean } = {};
  for (let i = 0; i < files.length; i++) {
    const k = "k" + tifStem(files[i]).toLowerCase();
    if (stems[k]) { alert("Two TIFFs share the name " + tifStem(files[i]) + "; rename one and retry."); return; }
    stems[k] = true;
  }

  const sizes = pixelSizes(files);
  let minW = 0, minH = 0, maxW = 0, maxH = 0;
  const unreadable: string[] = [];
  const listing: string[] = [];
  for (let i = 0; i < files.length; i++) {
    const w = sizes[i][0], h = sizes[i][1];
    if (w === 0 || h === 0) { unreadable.push(files[i]); continue; }
    listing.push(decodeURI(new File(files[i]).name) + ": " + w + " x " + h);
    if (minW === 0 || w < minW) { minW = w; }
    if (minH === 0 || h < minH) { minH = h; }
    if (w > maxW) { maxW = w; }
    if (h > maxH) { maxH = h; }
  }
  if (unreadable.length > 0) { alert("Could not read the size of:\n" + unreadable.join("\n")); return; }
  // Auto-crop differences are a few pixels; anything larger is probably a different frame or orientation.
  if ((maxW - minW) > minW * 0.02 || (maxH - minH) > minH * 0.02) {
    if (!confirm("These TIFFs differ in size by more than 2%:\n" + listing.join("\n") +
      "\n\nTrim them all to " + minW + " x " + minH + " anyway?")) { return; }
  }

  const zereneDir = folder.fsName + "/zerene";
  const projectDir = folder.fsName + "/zerene-project";
  // Both come from an earlier run; Zerene's project save would also stop on an existing name.
  const old: string[] = [];
  if (folderAt(zereneDir).exists) { old.push(zereneDir); }
  if (folderAt(projectDir).exists) { old.push(projectDir); }
  if (old.length > 0) {
    if (!confirm("From an earlier run:\n" + old.join("\n") + "\n\nMove to the Trash and start again?")) { return; }
    for (let i = 0; i < old.length; i++) {
      app.system("/usr/bin/trash " + shq(old[i]));
      if (folderAt(old[i]).exists) { alert("Could not move this folder to the Trash:\n" + old[i]); return; }
    }
  }
  if (Number(app.system("/bin/mkdir -p " + shq(zereneDir))) !== 0) { alert("Could not create " + zereneDir); return; }

  // Frames already the common size are copied as they are; only the others go through Photoshop.
  const toTrim: string[] = [];
  const copyFailed: string[] = [];
  for (let i = 0; i < files.length; i++) {
    if (sizes[i][0] === minW && sizes[i][1] === minH) {
      if (Number(app.system("/bin/cp -p " + shq(files[i]) + " " + shq(zereneDir + "/" + tifStem(files[i]) + ".tif"))) !== 0) { copyFailed.push(files[i]); }
    } else {
      toTrim.push(files[i]);
    }
  }
  if (copyFailed.length > 0) { alert("Could not copy:\n" + copyFailed.join("\n")); }
  const stack = function (): void {
    if (countTiffs(zereneDir) < 2) { alert("Fewer than two frames in the zerene folder, so Zerene was not started:\n" + zereneDir); return; }
    dmapInteractiveInZerene(zereneDir, projectDir);
  };
  if (toTrim.length === 0) { stack(); return; }
  runInPhotoshop("(" + trimToSizeSide.toString() + ")(" + (toTrim as any).toSource() + ", " +
    (zereneDir as any).toSource() + ", " + minW + ", " + minH + ");", "Trimming", stack,
    function () { removeEmptyDir(zereneDir); });
}

if (BridgeTalk.appName === "bridge") {
  // One "Zerene Stacker" submenu under Tools holds all the commands.
  MenuElement.create("menu", "Zerene Stacker", "at the end of Tools", "zereneMenu");
  const where = "at the end of zereneMenu";
  const item = MenuElement.create(
    "command",
    "Convert Folder to TIFF + Auto-Stack (PMax + DMap)",
    where,
    "zereneAutoStack"
  );
  item.onSelect = convertFolderAndAutoStack;
  const selItem = MenuElement.create(
    "command",
    "Selection to TIFF in Zerene Folder + DMap in Zerene",
    where,
    "zereneOpenSelection"
  );
  selItem.onSelect = openSelectionInZerene;
  const addItem = MenuElement.create(
    "command",
    "Add Selection to Existing Zerene Folder",
    where,
    "zereneAddSelection"
  );
  addItem.onSelect = addSelectionToZereneFolder;
  const trimItem = MenuElement.create(
    "command",
    "Trim Folder TIFFs to Common Size + DMap in Zerene",
    where,
    "zereneTrimTiffs"
  );
  trimItem.onSelect = trimFolderTiffsToZereneFolder;
  const cfgItem = MenuElement.create(
    "command",
    "Settings...",
    where,
    "zereneSettings"
  );
  cfgItem.onSelect = function () { showSettingsDialog(loadSettings(), "Save"); };
}
