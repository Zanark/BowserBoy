# Hosted gameplay performance

The separate **Hosted gameplay FPS and stress** Actions workflow tests
<https://zanark.github.io/BowserBoy/>. It never substitutes a local build for
the public website. It is manual-only, has read-only repository permissions,
uses no PAT/secrets, and does not change or bypass the nineteen-shard Pages
release gate. No recurring schedule is installed.

The owner reported approximately 5 FPS on a Windows 11 laptop, in both Edge
and Firefox, and explicitly selected a **50 FPS minimum**. That report is
not yet an independently reproduced result on the owner's laptop.

## Run it

Open [Actions / Hosted gameplay FPS and stress](https://github.com/Zanark/BowserBoy/actions/workflows/performance.yml),
select **Run workflow**, trusted `main`, and 60, 120 or 180 seconds per sample.
Select the device pixel ratio explicitly; 1, 1.25, 1.5 and 2 are available.
This tests the application's normal renderer at that browser/device scale,
not a hidden low-quality mode. The normal application pixel-ratio policy,
lighting, effects, native shaders and autosave are unchanged.

Two independent Windows Server 2025 runner jobs test Microsoft Edge and
Playwright's pinned Firefox. Neither job cancels the other on failure.
The installed runner Edge is versioned in the receipt; Firefox is the
Playwright build, not a claim about the user's installed Firefox version.
Windows Server, a hosted/software GPU, headless mode and an otherwise idle
runner are **not Windows 11 laptop hardware qualification**. Inspect the
actual browser version, OS, CPU, GPU renderer, viewport and drawing-buffer
dimensions in each receipt.

## What is actually measured

Each console has its own disposable browser context and original built-in
homebrew: Twin Lab for DS and Pixel Lab for GBA. No commercial games, BIOS,
personal saves or existing browser profile are uploaded.

1. Boot the actual hosted demo and verify the native framebuffer has the
   expected dimensions and nonblank pixels. Attach that original-homebrew
   screenshot outside the timing window.
2. Warm up for three seconds, then sample uninterrupted default gameplay.
3. Sustain alternating directional input, repeatedly save/load Slot 10, and
   leave the real autosave timer enabled. Measure the complete stress loop,
   including its final operation rather than stopping the clock early.
4. Close transient controls, warm up for three seconds and measure recovery
   for half the requested duration.

The uninterrupted and recovery windows must meet all three 50 FPS floors:

| Metric | Meaning |
|---|---|
| Native FPS | Advancement of pinned EmulatorJS `gameManager.getFrameNum()` divided by actual wall time, not the requested nominal duration |
| Distinct core submissions/s | Room frames submitted by the existing renderer for which the native frame counter differs from the preceding submitted frame |
| GPU acknowledgements/s | Submitted room fences subsequently acknowledged by the existing application's GPU synchronization path |

These are separate observations, **not monitor scan-out measurements**.
The native API reports emulator frames, not a game's own animation rate.
The distinct-frame metric is a source-counter proxy: it does not perform
expensive per-frame screenshot/pixel comparisons or prove every game pixel
changed. GPU completion does not prove a monitor displayed that frame.
One outstanding boundary fence can remain unacknowledged at sample end.

rAF callbacks/s are diagnostic only. A 60 FPS browser animation loop cannot
pass a 5 FPS native core, nor can a 60 FPS core hide a 5 FPS room/LCD path.
Reports also include pacing p50/p95/maximum, >100 ms rAF stalls, render and
DS-screen-copy wall time, half-second cumulative counters, checkpoint-cycle
latencies, native-counter resets and before/after JS/WASM heap snapshots.
Long-task events are recorded where supported; Firefox's unavailable API is
reported as unavailable, not zero. Heap snapshots exclude GPU allocations
and are not proof for or against memory leaks.

Checkpoint dialogs and state restoration intentionally disrupt gameplay.
The stress sample is labelled **disruptive**, with no continuous-50-FPS
claim; failed actions, lost native source, hidden document, GPU/context
failure or uncaught page errors still fail. Recovery has the full 50 FPS
budget. Native-counter resets fail uninterrupted samples rather than being
silently treated as wraparound or enormous positive FPS.

Instrumentation wraps existing render/copy methods only while measuring,
restores them afterward, and adds a lightweight rAF observer. It does not
stop the room, disable effects, force software acceleration, reduce
resolution, disable autosave or alter core timing settings. Its small
nonzero observation overhead still belongs in interpretation.

## Reports and failures

Each job writes a compact Actions summary and always uploads a seven-day
artifact with the Playwright HTML report, JSON results and available native
or failure screenshots. The `performance` attachment is the per-console JSON
receipt, including actual measurements and any incomplete/failed stage.
Startup, telemetry or unsupported GPU failures are failures, not zero-FPS
successes. A real budget failure is a useful diagnostic result; do not lower
the budget, retry away a failure or weaken the application to get a green run.

Five hosted entry/runtime files are SHA-256 fingerprinted before measurement.
The receipt separately names the harness commit. A checkout SHA alone does
not identify deployed bytes; deployment may lag main. These are source
fingerprints, not a claim to hash every dependency/CDN core or prevent a
concurrent deployment during a run. Avoid deploying while comparing runs.

Interpret results by layer: a slow native counter implicates native/runtime
scheduling or contention, while a fast native counter with slow submissions
points toward the room/display path. Neither alone proves a particular
method is the bottleneck. Compare wall-time samples and stalls, then
reproduce on the real device and game. Lightweight original demos cannot
qualify demanding commercial DS games.

## Reproduce locally against the deployed site

From `C:\devdesk\homedesk\BowserBoyAdvance` in PowerShell:

```powershell
$env:PERF_BROWSER = 'msedge' # or firefox; install its matching Playwright browser if missing
$env:PERF_SECONDS = '60'
$env:PERF_MIN_FPS = '50'
$env:PERF_DEVICE_SCALE = '1'
npm run test:performance
```

Use `-- --headed` for a separately labelled visible-browser comparison;
do not use or drive the owner's existing browser profile. Output is at
`C:\devdesk\homedesk\BowserBoyAdvance\playwright-report\performance\index.html`
and `C:\devdesk\homedesk\BowserBoyAdvance\test-results\performance\results.json`.
No development server or build is started. An explicit `PERF_BASE_URL` may
select a loopback development server for harness development only; those
results are not public-site evidence. Five-second samples are permitted for
smoke testing but do not qualify sustained performance.

The correctness suite's older isolated native-clock experiments deliberately
stop the room or change settings. They remain separate and must not be
presented as this integrated gameplay benchmark.
