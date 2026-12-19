# bridge-zerene-stack

An Adobe Bridge extension for macOS that prepares focus-stack frames for
[Zerene Stacker](https://www.zerenesystems.com/cms/stacker). It converts images to TIFF, then either
stacks a whole folder in batch (**PMax and DMap**) or sets the frames up for you to work on in
Zerene's own interface.

This is an independent hobby project. It is not affiliated with or endorsed by Zerene Systems, let
alone Adobe.

## Commands

All the commands appear under **Tools › Zerene Stacker** in Bridge.

### Convert Folder to TIFF + Auto-Stack (PMax + DMap)

Converts all the images in the current Bridge folder to TIFF files in a `zerene` subfolder. It leaves out earlier Zerene outputs (files with a `ZS` token in the name). The folder needs
at least two images. Zerene then runs through its documented
[Batch API](https://www.zerenesystems.com/cms/stacker/docs/batchapi). It makes the PMax image, then
shows its usual contrast threshold dialog for the DMap image. Once you set the threshold and click
**OK**, Zerene finishes the DMap and stays open with the project loaded, for retouching or further
stacking. When you quit Zerene, the folder ends up with two new files:

- `<date-time> ZS PMax.tif`
- `<date-time> ZS DMap.tif`

Both are 16-bit, LZW-compressed TIFFs, named by Zerene's own default scheme.

If the frames carry a Camera Raw crop (`crs:HasCrop`, `crs:CropLeft` and so on, as Bridge, Camera Raw
and Lightroom store it in XMP), the crop is copied onto both outputs, so they open cropped in Camera Raw
and show cropped in Bridge. Zerene itself ignores these settings. The crop is taken from the first frame
that has one and turned to match the upright output. It is copied only when the outputs are exactly the
frames' full size: a converter that has already applied the crop makes them smaller, and then nothing is
copied. Rotated crops are not copied. This needs `exiftool`, and the log says what was done.

The crop is stored as Camera Raw settings (`crs:HasSettings` is set too, or Bridge ignores it), so
opening such a TIFF from Bridge shows the Camera Raw dialog. Shift-double-click opens it directly in
Photoshop with the crop applied.

Zerene's project is saved too, as `zerene-project` in the stack folder (see
[Saved projects](#saved-projects)). The project refers to the TIFFs, so the `zerene` folder is
kept; delete both once you no longer need the project. If stacking fails, the outputs are left in
the `zerene` folder. Only these two outputs are moved: images you save yourself from Zerene stay in
the `zerene` folder. A macOS notification reports the result, and Bridge and Photoshop stay usable
while Zerene runs.

If the `zerene` folder already exists, you choose one of:

- **Replace** moves it to the Trash and makes fresh TIFFs of the folder's images.
- **Use as-is** stacks the TIFFs already there. Zerene loads every image in the folder, so if it
  holds anything besides frames, such as earlier outputs, the command says so and stops.
- **Cancel** does nothing.

### Selection to TIFF in Zerene Folder + DMap in Zerene

Converts the two or more images selected in Bridge to TIFFs in a `zerene` subfolder of their folder.
Zerene then opens on the `zerene` folder and runs a DMap, as the Trim command below does: it shows its
contrast threshold dialog, saves the DMap image in the `zerene` folder, and stays open with the project
loaded. The project is saved as `zerene-project` (see [Saved projects](#saved-projects)). Earlier
Zerene outputs in the selection are skipped and reported.

Each frame's Camera Raw crop, if any, is copied onto its TIFF under the same rules as above. Zerene
copies a source TIFF's metadata onto each image it saves, so the crop reaches those images too,
whatever you name them. If you also crop in Zerene, remove the Camera Raw crop from that output.

If the `zerene` folder already exists, you choose one of:

- **Replace** moves it to the Trash and makes fresh TIFFs of the selection.
- **Use as-is** runs the DMap on the TIFFs already there. A batch loads every image in the folder,
  so if the folder also holds other files, such as earlier Zerene outputs, Zerene instead opens
  normally on the frames alone, with no DMap and no saved project, and the command says so.
- **Cancel** does nothing.

### Add Selection to Existing Zerene Folder

Converts the selected images to TIFFs and adds them to the existing `zerene` subfolder of their
folder. Earlier Zerene outputs in the selection are skipped and reported. So is a selected image
whose name already has a TIFF there, so existing frames are never overwritten. The frames' crop is
copied onto the new TIFFs, as for the command above. Zerene is not started or told about the new files, so add them to any
open project yourself. If there is no `zerene` folder, the command says so and stops.

### Trim Folder TIFFs to Common Size + DMap in Zerene

Meant for film scans, which are TIFFs already but can differ in size by a few pixels when the
scanning software crops each frame automatically. Zerene needs frames of one size. This command
takes every TIFF in the current Bridge folder (leaving out earlier Zerene outputs) and writes
copies into a `zerene` subfolder, all trimmed to the smallest width and the smallest height among
them. The trim is taken equally from both sides of each dimension. Frames that are already that
size are copied unchanged. Photoshop trims the others and saves them as LZW TIFFs. Every output is
named `<name>.tif`.

Sizes are read with macOS's `sips`. If they differ by more than 2% in either direction, the command
lists them and asks before going on, since that usually means a frame from another scan. If the
`zerene` folder or a `zerene-project` folder from an earlier run exists, the command offers to move
them to the Trash first.

Zerene then opens on the `zerene` folder and runs a DMap through the Batch API. It shows its usual
contrast threshold dialog and saves the DMap image in the `zerene` folder. Zerene stays open
afterwards with the project loaded, for retouching or further stacking. This uses
`-leaveLastBatchProjectOpen` and leaves out `-exitOnBatchScriptCompletion`.

The project is saved as `zerene-project` (see [Saved projects](#saved-projects)).

### Saved projects

The three commands that run Zerene each save its project the same way. The batch saves it in the
`zerene` folder, as `ZSProject` (Zerene picks that name). When Zerene exits, the project is moved into the folder
you started from and renamed `zerene-project` (its `.zsj` file too), so it can be reopened later with
File › Open Project. While Zerene is still open, the project is called `ZSProject`. The project
refers to its frames by path, so keep the `zerene` folder as long as you want the project.

If a `zerene-project` from an earlier run is already there, the command offers to move it to the
Trash first and stops if you decline.

### Settings...

| Setting                 | Effect                                                                                                                                                                                                     |
| ----------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Set IPTC Description    | Writes the last two components of the stack path, such as `2026-11-14/stack-021`, to the IPTC Caption-Abstract and XMP `dc:description`. Needs `exiftool`; without it, the step is skipped. On by default. |
| Ask each time           | Shows this dialog at the start of each auto-stack run. On by default.                                                                                                                                      |
| DNG converter           | Optional external converter, described below. Empty means Photoshop.                                                                                                                                       |
| Camera profile          | Optional `.dcp` file passed to the external converter.                                                                                                                                                     |

Settings are saved in `~/Library/Application Support/Adobe/BridgeZereneStack.json`. The description
goes on the two outputs when auto-stacking, and on the newly converted TIFFs for the two selection
commands.

## Image formats and conversion

The extension accepts DNG, the common camera raw formats (CR2, CR3, CRW, NEF, NRW, ARW, ORF, RAF,
RW2, PEF, SRW, 3FR, IIQ), TIFF, JPEG, PSD and PNG.

The full workflow has been used on real stacks only with **DNG** frames. NEF, JPEG, PNG, TIFF and
PSD files have been checked through the conversion step but not stacked in Zerene, and the other raw
formats have not been tested. Raw files depend on Photoshop's Camera Raw supporting the camera. An
8-bit source stays 8-bit when converted, even though Zerene's final output is saved as 16-bit.

By default, Photoshop does the conversion, opening each file with dialogs suppressed and saving an
LZW TIFF. A frame that cannot be converted is reported and the run continues with the rest. Two
frames with the same base name cannot both be converted, so the second is skipped and reported.

### Optional: an external DNG converter

The DNG-to-TIFF conversion available via Bridge was observed to corrupt some images. The word
'corrupt' might be the source of some debate: subtle details in a background were dropped. The same
image read into Photoshop and saved as a TIFF was fine.

If you have a command-line DNG-to-TIFF converter, you can enter its path in **Settings...**,
optionally with a `.dcp` camera profile matching your camera. It is called as:

```
<converter> [-dcp <profile.dcp>] -out <dir> file.dng ...
```

It must write one `<name>.tif` per input and exit 0. It runs in the background, with a progress
window counting the TIFFs as they appear. There is no time limit, and **Cancel** in that window stops
the converter, removes its TIFFs and ends the run.

Photoshop converts the whole set instead, with a notification and a line in the log, if any frame is
not a DNG or the converter fails or stops unexpectedly. This way a stack never mixes two renderers. A non-DNG file with
the same name as a DNG in the same set is treated as an earlier conversion of that frame and
ignored.

## How this plugin works

Bridge extensions are ExtendScript startup scripts. This one is written in TypeScript and compiled
to a single ES5 `.jsx` file.

1. **Collect** the image files in the current Bridge folder, skipping Zerene outputs.
2. **Convert** them into a `zerene` subfolder. Photoshop receives the work over
   BridgeTalk. Its _Image Processor_ has no way to run without its dialog, so the extension does the
   same open, save-as-TIFF and close itself.
3. **Stack**: write a Zerene batch script (`ZereneStackerBatchScript` XML) and a small shell script
   to a temp folder, then run them detached. The shell script launches Zerene with the command saved
   in `~/Library/Preferences/ZereneStacker/zerenstk.launchcmd` plus
   `-noSplashScreen -leaveLastBatchProjectOpen -batchScript <file>`. Zerene stays visible so that
   you can answer its DMap contrast threshold dialog, and stays open after the batch.
4. **Tidy**: when you quit Zerene, set the description if enabled, copy the frames' crop (see above),
   move the `ZS PMax` and `ZS DMap` outputs up into the stack folder if Zerene exited cleanly, and
   move the project to `zerene-project`.

Background steps, including Zerene's console output, are logged to
`~/Library/Logs/BridgeZereneStack.log`.

### What it relies on in Zerene

From the Batch API page: `-batchScript`, `-exitOnBatchScriptCompletion`, `-leaveLastBatchProjectOpen`, `-noSplashScreen`, a folder as `<Source>`,
`OutputImageDispositionCode` 2 (save in the source folder), `TaskIndicatorCode` 1 (PMax), and
per-task `<Preferences>`.

Found by experiment (not in the docs page, so worth checking if you are a Zerene developer):

- `TaskIndicatorCode` **2** is _Align and Stack All (DMap)_.
- `ProjectDispositionCode` **102** saves each new project in its source folder, as
  `<source>/ZSProject/ZSProject.zsj`, also with `-exitOnBatchScriptCompletion`. Other values tried
  (100, 1-3, 103, 104, 201) saved nothing.
- A `<Source>` must be a folder: with image files as sources, the batch ran nothing. A folder
  source loads every image in it, Zerene outputs included.
- `SaveImage.FileType=tif`, `SaveImage.BitsPerColor=16` and `SaveImage.CompressionType=LZW` work as
  task preferences.

## Requirements

- macOS, Adobe Bridge and Photoshop (developed against the 2027 versions)
- Zerene Stacker, started normally at least once so that it writes its launch command file
- Optional: `exiftool`, to set the description and copy the crop
- Optional: a DNG-to-TIFF command-line converter
- The **Replace** choice and the offers to trash an earlier project need the macOS `/usr/bin/trash` command. Without it, the folder is left
  alone and the command reports the failure.
- Node.js and [pnpm](https://pnpm.io/) to build
- To run `pnpm run lint`: [ShellCheck](https://www.shellcheck.net/) and `xmllint`

## Development

```bash
pnpm install
pnpm run build        # writes dist/ZereneStack.jsx
pnpm run lint         # type checks, ESLint, and checks on the build and generated scripts
pnpm run install-ext  # build, then copy into each Bridge version's Startup Scripts folder
```

Restart Bridge after installing. The commands appear under **Tools › Zerene Stacker**.

## License

[MIT](./LICENSE).

## AI usage

I used Claude while developing this.
