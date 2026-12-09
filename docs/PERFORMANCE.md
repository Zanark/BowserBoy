# Hosted gameplay performance

## Live diagnostics (December 9 maintenance)

The player now has a small bottom-right panel for **Browser FPS**, **Game FPS**
and **LCD updates/s**. Browser FPS counts `requestAnimationFrame` callbacks;
Game FPS reads the actual native core frame counter. LCD updates count new
native revisions submitted by the room renderer, or copied in screen-only
fullscreen. Neither browser callbacks nor GPU submission prove physical
monitor scan-out or a game's own animation rate.

These are approximately one-second wall-time windows, not a smoothed
five-minute average. Native fast-forward can exceed 60. Paused gameplay
reports zero; loading/power-off/hidden/warm-up states do not invent a rate.
Counter rollback, a new runtime or a display-mode switch establishes a fresh
native/LCD baseline. A visible but unfocused window is labelled separately.

**Download performance log** is available in both cartridge/settings drawers.
It exports the latest 900 samples in chronological order, normally about
15 minutes while visible. The bounded in-memory log includes raw counters,
focus/visibility, dimensions/DPR/GPU, native speed/shader settings, light
toggles, existing GPU-fence ages/recovery wait, audio scheduling context and
JS heap where available. `null` means unavailable, not zero. Audio source
metadata is bounded to eight sources; it contains no audio samples.
Heap bytes are not GPU memory or total application memory. A fence's age is
not a completed GPU timing measurement. Exported user-agent and GPU metadata
describe that browser/device, not every device.

No ROM/save content, filenames or input history is collected. No diagnostic
data is uploaded or written to browser storage. Download before reload/close:
this is an in-memory recorder, not crash-proof persistence. Hidden-tab
throttling can create real time gaps; the timestamps retain them. Truncation
and diagnostic errors are included explicitly. Automation can read the same
report through the exported `diagnostics.report()` in `src/app.js`.

The owner reported a later, game-specific collapse near 2 FPS after sustained
play, switching lights off, 4x speed and external-application focus. Earlier
original-demo results do not qualify that game or those conditions. No
complete five-minute reproduction, root cause or performance fix is claimed.
The owner has paused gameplay/performance testing until an explicit signal
tonight; deploying instrumentation does not lift that pause. Later use the
local build first, then independently compare the deployed browser with the
same supplied local game/save. A standalone native emulator or local build
does not prove the hosted browser has identical rendering/runtime behavior.
Keep the owned test browser's output muted without disabling native audio
processing. See [139](../TODO/139_LIVE_PERFORMANCE_DIAGNOSTICS.todo) and
[138](../TODO/138_OWNER_GBA_PERFORMANCE.todo).

## Existing hosted qualification workflow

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

Two independent standard hosted jobs test Windows Server 2025 Microsoft Edge
and Linux Firefox in the pinned Playwright container, headed under Xvfb.
Neither job cancels the other on failure.
The installed runner Edge is versioned in the receipt; Firefox is the
Playwright build, not a claim about the user's installed Firefox version.
Windows Server, Linux, hosted/software GPUs, headless Edge, a virtual Firefox
display and otherwise idle runners are **not Windows 11 laptop hardware
qualification**. Linux Firefox does not qualify Windows Firefox. Inspect the
actual browser version, OS, CPU, GPU renderer, viewport and drawing-buffer
dimensions in each receipt.

## What is actually measured

Each console has its own disposable browser context and original built-in
homebrew: Twin Lab for DS and Pixel Lab for GBA. No commercial games, BIOS,
personal saves or existing browser profile are uploaded.

1. Boot the actual hosted demo and record native API/settings plus the
   browser, renderer and hosted-source identities.
2. Warm up for three seconds, then sample uninterrupted default gameplay.
3. Sustain alternating directional input, repeatedly save/load Slot 10, and
   leave the real autosave timer enabled. Measure the complete stress loop,
   including its final operation rather than stopping the clock early.
4. Close transient controls, warm up for three seconds and measure recovery
   for half the requested duration.

After the timing windows, capture the original-homebrew native PNG with a
30-second deadline and verify expected dimensions/nonblank pixels. This proof
is still required for a passing test, but a stalled screenshot callback must
not prevent collecting FPS first. Capture failure remains a failure, with any
completed measurements preserved in the JSON receipt.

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
Up to two outstanding boundary fences can remain unacknowledged at sample end.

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

Once a console test starts, it writes a compact Actions summary and a complete
single-line JSON receipt prefixed `BOWSERBOY_PERFORMANCE_JSON` in the job log,
including actual measurements and any incomplete/failed stage. Setup or shared
fixture failures can precede this receipt; inspect Actions/Playwright logs.
HTML, JSON and screenshots are generated on the disposable runner but **never
uploaded as artifacts**. Download the job logs for persistent CI evidence;
HTML/screenshots remain available when reproducing locally.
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

## Zero-charge constraint

The owner requires website and pipeline work to incur no charges. This
supersedes the initial seven-day report upload and later proposed opt-in.
This workflow uses only standard public-repository runners, disables Node
package-manager caching, uploads no artifacts and has no recurring schedule,
paid service, larger runner or paid GPU. Jobs run only on public-repository
`main`; they skip if repository visibility or ref does not meet that condition.
GitHub documents standard public runner compute as free and job logs/summaries
as excluded from artifact storage:
<https://docs.github.com/en/billing/concepts/product-billing/github-actions>.

Do not treat this configuration as proof of the account's billing controls
or a promise about unrelated account usage. Existing Pages workflows have
their own caches, failure artifacts and deployment artifact. Preserve the
release gates. The owner explicitly deferred the account-level zero-dollar
budget and directed development to continue without adding chargeable services.
An account-level hard cap, when configured, must enable **Stop usage when
budget limit is reached**, not alerts alone. The personal account's settings
have not been verified; the documented budget REST endpoints cover
organizations, not this personal account. No account-wide billing setting
was changed, and this work does not certify unrelated account storage/spend.
<https://docs.github.com/en/billing/how-tos/set-up-budgets>.

## First hosted run

[Run 47314543584](https://github.com/Zanark/BowserBoy/actions/runs/47314543584)
used harness `0dd113803ded42626436209188008e0b03b60c3b`, 60-second samples
and DPR 1. Windows Edge used SwiftShader: DS steady native 10.61 FPS,
distinct submissions/GPU acknowledgements 0.18/s; recovery 10.75 FPS and
0.19/s. GBA steady native 7.25 FPS and display 0.11/s. Both correctly fail
the unchanged 50 FPS budget; these software-GPU results do not reproduce the
owner's exact laptop conditions or identify the root cause.

Windows Firefox could not create WebGL2
(`AllowWebgl2:false restricts context creation on this system`). Both tests
failed startup and measured no FPS. The owner approved the Linux Firefox
alternative; subsequent qualification is recorded below.
The independent Pages run
[47314519227](https://github.com/Zanark/BowserBoy/actions/runs/47314519227)
failed the existing raw-save reload test's 120-second deadline in shard 15,
so deployment was skipped. No production source changed; the last verified
successful deployment at that point was run 47306238120. The initial
performance run's two artifacts were subsequently archived locally, checked
against GitHub's SHA-256 digests and ZIP CRCs, and removed from remote storage.

## Mixed-runner qualification

[Run 47323642843](https://github.com/Zanark/BowserBoy/actions/runs/47323642843)
uses `01361964e87c73bb1fec1a562349a6b82a5f726c`. Edge completes both
consoles: DS steady native 7.50 FPS and room/GPU 0.16/s, recovery native
7.56 FPS and room/GPU 0.16/s on SwiftShader. These remain real budget
failures, not a harness success or identification of the laptop bottleneck.

Linux Firefox failed before entering the tests: GitHub's container executes
as root but supplies `/github/home` owned by `pwuser`. Playwright reports
that Firefox cannot launch with that ownership mismatch and explicitly
recommends `HOME=/root`. The benchmark step now sets that container-owned
home, without changing browser security flags, renderer settings or quality.
Subsequent qualification is recorded below; do not report Firefox FPS from
this failed launch.

The independent unchanged Pages run
[47323587070](https://github.com/Zanark/BowserBoy/actions/runs/47323587070)
**passes all 21 jobs**, including all nineteen browser shards and deployment.
No application-source performance fix is included.

The HOME-corrected run
[47325954680](https://github.com/Zanark/BowserBoy/actions/runs/47325954680)
does launch Firefox, expose both demos' native APIs/settings and identify llvmpipe. However,
its native screenshot callback never returns; both tests spend their entire
510-second deadline before any FPS window. Those are **not Firefox FPS
results**. The harness now performs framebuffer proof after measurements,
with the explicit 30-second capture deadline above. It does not skip proof
to pass, lower the 50 FPS floor or change runtime/browser quality settings.
The reporting correction is qualified in the next section.
Windows Edge completes both consoles again (DS steady native 7.32 FPS,
room/GPU 0.16/s), and the unchanged Pages run
[47325773973](https://github.com/Zanark/BowserBoy/actions/runs/47325773973)
passes all 21 jobs and deploys.

## Completed diagnostic qualification

[Run 47330272693](https://github.com/Zanark/BowserBoy/actions/runs/47330272693),
harness `af9511c05defde97a1fa4fd21dafde147618e3bc`, produces four complete
steady/stress/recovery receipts at the requested 60 seconds and DPR 1.
All four tests correctly remain **failed**, not waived or retried.

| Host / browser / console | Steady native FPS | Distinct LCD / GPU acknowledgements per second | Recovery native FPS |
|---|---:|---:|---:|
| Windows Edge / DS | 10.58 | 0.19 / 0.19 | 10.23 |
| Windows Edge / GBA | 7.06 | 0.11 / 0.11 | 7.46 |
| Linux Firefox / DS | 0 counter advancement | 0 / 0.55 | 0 counter advancement |
| Linux Firefox / GBA | 0 counter advancement | 0 / 0.45 | 0 counter advancement |

Edge uses SwiftShader and verifies nonblank native framebuffers after timing.
Firefox uses llvmpipe, observes no native counter advancement throughout all
three windows, and fails native PNG proof at its explicit 30-second deadline.
Those are observed counter results, not default values or qualified playable
Firefox FPS. The backend/framebuffer remains unqualified; do not extrapolate
these software-GPU results to the owner's laptop or claim a root cause.
Both browsers exercise checkpoint UI cycles, but UI acknowledgements alone
cannot establish advancing native gameplay.

The corrected ordering preserves all timing results despite the capture
failure. Actual uploaded performance artifacts: **zero**, verified through
the run's artifacts API. At this diagnostic stage the pipeline was delivered, but the application
did **not** meet the owner's 50 FPS requirement. The subsequent local
optimization results below do not replace these failed hosted receipts.

Independent Pages
[47330201855](https://github.com/Zanark/BowserBoy/actions/runs/47330201855)
fails the unchanged LCD-size/power-slider browser case's 120-second deadline
in shard 18; deployment is skipped. No release gate is bypassed. The previous
successful Pages deployment remains run 47325773973. Workflow publication,
diagnostic execution, application performance and Pages deployment are
separate outcomes.

## Local rendering optimization qualification (December 4)

Workstream 134 ([issue 133](https://github.com/Zanark/BowserBoy/issues/133))
has a locally qualified candidate, **not a new deployment or a claim that
the owner's games now pass**. Tests use disposable original-homebrew contexts,
Edge 158.0.4370.61 headless, Ryzen 7 PRO 7840U / Radeon 780M through ANGLE
D3D11, a 1440x900 viewport and the normal application lighting/settings.

Each run uses 60 seconds of uninterrupted gameplay, approximately 60 seconds
of disruptive checkpoint stress and 30 seconds of recovery. All three
unchanged 50 FPS gates pass in both uninterrupted and recovery windows:

| Console / DPR | Steady native / distinct / GPU per second | Recovery native / distinct / GPU per second | Stress cycles |
|---|---:|---:|---:|
| DS / 1 | 53.77 / 53.75 / 53.73 | 53.39 / 52.69 / 52.69 | 43 |
| GBA / 1 | 60.28 / 60.11 / 60.09 | 60.27 / 59.97 / 59.94 | 56 |
| DS / 2 | 51.50 / 51.45 / 51.43 | 50.95 / 50.22 / 50.19 | 42 |
| GBA / 2 | 60.26 / 60.00 / 59.96 | 60.15 / 59.39 / 59.32 | 55 |

DPR 2 really renders a 2880x1800 drawing buffer, not a reduced-resolution
substitute. All four receipts have no page/console errors, native-counter
resets or health violations. Required after-timing native PNG proof passes:
DS 256x384/six colors; GBA 240x160/two colors. The disruptive stress windows
are not continuous-50-FPS claims. DS DPR 2 recovery has only 0.19 FPS of GPU
margin; these results are not a guarantee under other workloads or devices.
No commercial ROM, personal save, owner's browser or Windows Firefox was
qualified. Earlier hosted software-GPU failures remain failures.

### Causal changes, not a low-quality mode

- **Bounded presentation:** at most two actual room GPU fences may be pending.
  Completion is polled oldest-first without blocking; source frame/revision
  stamps suppress redundant uploads and DS LCD copies. Restore and setting
  revisions invalidate those stamps. Legacy unversioned canvases still paint.
- **Unchanged settled pixels:** preserve the room framebuffer and conservatively
  scissor LCD-only paints when geometry, camera, lighting, reflections and
  viewport are unchanged. All invalidations use the ordinary full paint.
  The December 7 correction uses a cropped frustum only to cull off-screen
  meshes; it retains the full-room camera for rasterization. Cropped camera
  rasterization introduced small but real software-GPU pixel differences.
  Temporary layer masks preserve child traversal and are restored in `finally`.
  Render opaque LCDs before expensive shell fragments. Reuse world matrices
  only during those settled partial paints and restore renderer/scene state
  in `finally`. The framebuffer parity tests compare with full-room rendering
  and the original LCD order at DPR 1 and 2.
- **Asynchronous light sampling:** GPU-downsample the same source to 24x16,
  retain nearest sampling and the existing linear-color average, interpolation
  and cadence, then read via Three's asynchronous PBO/fence path. Keep one
  sample pending, reject stale source revisions and surface readback failures.
  Actual light-uniform changes, not merely a pending readback, invalidate
  the room. Recreate immutable texture storage when source dimensions change.
- **Native completion scheduling:** the actual pinned GBA Emscripten module
  captures `options.postMainLoop` during initialization. Install that supported
  hook through the pinned `initModule`/`EJS_Runtime` boundary and present only
  when its actual native frame counter changes. Restore the factory immediately
  after initialization. The ordinary room loop remains for interaction and
  fallback; DS retains its ordinary scheduling. No emulation clock, audio,
  frameskip, VSync, WASM or native shader was changed.
- **Native-sized DS source:** the hidden iframe is 256x384, not 512x768;
  each physical LCD remains native 256x192. Map stylus pixel centers over the
  full canvas before excluding the native driver's outer endpoints. Applying
  the old whole-canvas `extent - 1` mapping at this size truncated lower-LCD
  `(0,0)` onto row 191 of the upper LCD. Exact-corner native brush and physical
  pixel assertions now pass without weakening them. Projection/occlusion
  caches also invalidate while controls are hidden.

GPU timer diagnostics found room shading around 22 ms GBA / 17 ms DS before
the partial/early-depth changes, versus roughly 6.4 / 4.9 ms afterward.
That alone did not fix GBA: its native counter ran near 60 while parent rAF
repeated stale frames, yielding about 41 distinct submissions/s. A paired
12-second experiment measured 60.35 native / 41.45 distinct / 41.45 GPU
before the native-completion hook and 60.17 / 60.17 / 60.01 afterward.
These short causal diagnostics are separate from the sustained table.

An earlier intermediate candidate genuinely failed sustained qualification:
DS steady 49.82 native and recovery 48.62 GPU; GBA steady 42.61 GPU.
Those failures led to further scheduling/matrix work; thresholds were not
lowered. A third in-flight frame and a native-sized GBA iframe did not help
and were rejected.

### Correctness and remaining boundaries

Syntax checks, all 76 unit cases and build pass. Seven focused browser
regressions cover frame-listener lifecycle/monotonic clocks, native revision
copying, hidden projection invalidation, asynchronous lighting/storage resize,
real two-fence backpressure and exact framebuffer parity.

Actual-native checks cover DS buttons, four stylus poses including exact
corners/high-DPI phone input, quick taps, independent LCD lighting, checkpoint
restore, console isolation, GBA native CRT and GPU recovery. After correcting
the corner mapping, the dedicated five-case stylus/tap run passes. A final
combined 19-case run has 18 passes and one **CDN startup failure** in the rolled
stylus case: it reports the emulator CDN unreachable before gameplay. That
run is not reported as green; the same rolled case passed the preceding
dedicated run. No retry, longer deadline or weaker assertion hides the failure.
Publication and actual public-site/laptop/game qualification remain separate.

## Checked publication and corrective qualification (December 7)

The owner explicitly requested push, deployment, monitoring and real-site
verification. Source `65b416cec71357ae3653a4a0b10d34e62b93f951` was pushed,
but [Pages 47822094618](https://github.com/Zanark/BowserBoy/actions/runs/47822094618)
failed five browser shards and **skipped deployment**. This is not a live fix.
The failed gate exposed seven cases; no assertion, timeout or release dependency
was relaxed.

The corrective candidate retains full-room rasterization while culling with
the cropped LCD frustum. Both consoles' exact partial/full pixel comparisons
pass at DPR 1 and 2 on local Edge/SwiftShader. Removing only early LCD ordering
while retaining cropped rasterization still produced 20 differing DS pixels;
that alternative was rejected. The queue fixture now honors `nextPaint`.
Native-only speed isolation stops both rAF and the new native-frame listener,
then restores both; it retains every native-clock assertion. The VSync fixture
no longer tries to dismiss an already expired unrelated popup.

Audio startup keeps the existing 96 ms pre-roll, now anchored after the native
scheduler's work rather than its earlier clock snapshot. Focused regression
coverage simulates 12 ms of scheduler work and checks that existing playback
positions are not reseeded. Native audio, volume and lifecycle requirements
remain unchanged.

The local 13-case software-renderer batch passed 12 cases; raw-save reload
still exceeded the existing 120-second case budget. Its trace reached reload
after approximately 112 seconds, with repeated clicks on an already-focused
canvas each taking over eight seconds. The keyboard fixture now clicks only
when focus is absent, and the raw-save case leaves unrelated console/lighting
panels collapsed. It then passes import, native battery-only cold boot, exact
checkpoint preservation and post-reload framebuffer assertions within the
unchanged budget. Separate final checks also pass native event lifecycle and
both exact LCD pixel cases, including fewer draw calls and restored layer masks.
All 78 unit cases pass. These local results do not replace the required new
nineteen-shard hosted release gate or establish deployed behavior.

Corrective source `e0218ddba04973d60e6072624ff5dae1875f30e1` was then
pushed. [Pages 47836889916](https://github.com/Zanark/BowserBoy/actions/runs/47836889916)
passed the build and seventeen shards, but three native-game scene-transition
assertions failed on shards 6 and 19; deployment was again **skipped**.
The quick-actions/fullscreen case remained `moving` instead of `table`;
the two native-lighting cases remained `moving` instead of `inspecting`.
All seven previously reported cases are absent from this run's failures.
Trace DOM snapshots show the tools and native-source dialogs without an
`open` attribute at the relevant actions; no uncaught page error was recorded.
Neither fact establishes the remaining cause.

All three unchanged failing cases pass together locally on Edge/SwiftShader.
A separate isolated transition probe also passes with explicit 4x CPU
throttling; this is a diagnostic experiment, not hardware qualification.
Do not call these results a reproduction or a fix of the hosted failure.
Those three assertions now log renderer/transition state only on failure,
including GPU fence status, recovery deadline, native-busy state, modal state
and desk-clearance blocking. They retain the original expectation and
15-second deadline, rethrow failures and change no production behavior.
This diagnostic milestone is intended to identify the hosted-only boundary,
not bypass it or claim the performance fixes are live.
The diagnostic-path probe confirms the original assertion is rethrown.
A second local three-case run passes both lighting cases, but the long dock
case exceeds its overall 120-second limit after completing the transition,
all responsive checks and its final runtime-identity assertion. Its initial
native setup now uses the same 960x720 viewport as the lighting fixtures;
all explicit fullscreen sizes and the final 1440x1100 check remain unchanged.
This fixture adjustment is not an application resolution change.
The adjusted dock case passes locally with every original assertion and
viewport retained; both diagnostic-wrapped lighting cases also pass.

Diagnostic source `d86fcd156766db7c77bd1f55582c60fabe6497cd` was pushed.
[Pages 47843760716](https://github.com/Zanark/BowserBoy/actions/runs/47843760716)
passes all three previously failing cases, but fails two different cases:
held-Space cancellation remains `moving` on entering Inspect, and invalid/raw
import setup leaves autosave `true` after the requested toggle. Deployment
is **skipped**. Thus the transitions are not established as corrected; a
local or later hosted pass cannot erase the earlier failures.

Failure-state reporting now runs in the dock, scene and player suites'
failure-only teardown hooks, rather than wrapping only three assertions.
It retains the original failure and emits both a concise log and JSON
attachment; unavailable diagnostics are explicitly reported. All original
assertions and timeouts remain unchanged. The invalid-import fixture now
turns autosave off before native startup, retaining the same off-state,
live-runtime and exact stored-progress checks while excluding the unrelated
periodic-save window from setup. Both latest failing cases pass locally;
an owned-browser probe verifies the generalized diagnostic attachment.
These are fixture/observability changes, not a production transition fix.

Source `126c902b4965e3ccb8cdf230ab8df991dd6aa56d` was pushed.
[Pages 47847915203](https://github.com/Zanark/BowserBoy/actions/runs/47847915203)
passes the previous failures, but skips deployment after two input cases
fail: the DS phone's accessible right-button pulse never advances its native
marker, and the GBA mobile inspection case's 100 ms gameplay press leaves
the native screenshot unchanged. Its failure-state receipt has no transition,
open modal, busy native operation, lost context or pending room fence.
The cases still require actual native movement, not only a DOM input event.

Both adapters could submit a complete press and release between native
frames. A deterministic regression for each real core freezes only the
reported native frame counter, sends a same-task keydown/keyup pair and
observes the actual `simulateInput` calls. Both fail before the correction:
`[pressed, released]` arrives before any native frame, instead of retaining
the press. This is separate from changing the core's speed or graphics.

The candidate retains ordinary input-source releases until the next native
frame if the press has not yet been sampled. It uses the initialization-time
native completion hook for both cores, while room presentation still listens
only for GBA. Independent held sources remain independent; fast-forward is
not delayed. Explicit input-mode/configuration changes, pause, hidden-page
cleanup and native-keyboard blur cancel pending releases without replay.
The cancellation regression uses the adapter's actual pause boundary, not
an invented assumption that opening host tools sends a native pause command.
The original DS-phone and GBA-mobile cases pass in the first local candidate
batch. The final seven-case Edge/SwiftShader batch passes both deterministic
core regressions, independent source retention, pause/resume cleanup, the
original DS-phone/GBA-mobile cases, every shell button/mixed input/fullscreen,
native settings/power lifecycle and held-Space pacing/cancellation.
All 78 unit cases, syntax checks and the build pass. No timeout, graphics,
save behavior, core speed, frameskip or performance threshold was reduced.
No hosted correction or deployment is yet established.

The `dc593ef` gate (`47854117563`) passes build and eighteen browser shards,
including the new real-core input regressions and previous mobile failures.
One storage-recovery case instead receives the existing ten-second native
command timeout before its injected IndexedDB write failure; deploy is skipped.
This is not evidence that the storage-failure branch ran. The unchanged case
passes locally (57 seconds) and with explicit 2x CPU slowdown (60 seconds).
The latter observes shared host/native long tasks up to 4.76 seconds, but does
not reproduce or establish the hosted timeout's cause.

That nonvisual storage fixture now starts at 960x720, retaining every native
save/recovery/iframe/export/error-badge assertion and both ten-second command
and 120-second case deadlines. The same 2x CPU diagnostic passes in 46.9 seconds;
this is fixture-cost containment, not a production performance correction or
causal proof. Application rendering, saves and full-size/performance gates
remain unchanged. A new complete hosted gate is required.

### Actual public delivery: December 7

Source `262bcc4d0254578daebb84724d15086b9e425fb6` passes build, all nineteen
browser shards and deployment in [Pages47857834694](https://github.com/Zanark/BowserBoy/actions/runs/47857834694).
All 55 actual HTTPS payloads match exact committed/generated release bytes.
Seven actual-public-site cases pass: GBA/DS short-input/cancellation regressions,
DS phone controls, mobile GBA inspection/gameplay, both five-second notice
cases and power-off storage-failure recovery.

Actual `https://zanark.github.io/BowserBoy/` measurements use Edge158,
Radeon780M/D3D11, 1440x900, normal graphics and autosave. Each qualification
includes 60-second steady gameplay, approximately 60 seconds of disruptive
input/checkpoint stress, 30-second recovery and required native framebuffer
proof. DPR2 really uses a 2880x1800 drawing buffer.

| Console / DPR | Steady native / distinct / GPU FPS | Recovery native / distinct / GPU FPS |
|---|---|---|
| DS / 1 | 59.84 / 58.92 / 58.91 | 59.41 / 57.74 / 57.71 |
| GBA / 1 | 60.28 / 60.18 / 60.16 | 60.32 / 60.15 / 60.08 |
| DS / 2 | 56.75 / 56.70 / 56.70 | 55.13 / 54.50 / 54.47 |
| GBA / 2, instrumented repeat | 60.29 / 60.02 / 60.00 | 60.27 / 59.27 / 59.27 |

All three unchanged 50-FPS floors pass in steady/recovery. Stress deliberately
opens checkpoint dialogs and replaces runtime state; it is not continuous
50-FPS proof. DS DPR2 stress measures 46.23 native / 38.10 distinct / 38.19
GPU FPS; it is not relabelled as a 50-FPS pass.

**Preserved failure:** the first GBA DPR2 attempt passes steady
60.26 / 59.86 / 59.86, then fails after 48 completed stress cycles because
the Slot10 chooser is not visible after Load. No recovery or native proof is
claimed for that attempt. A bounded diagnostic repeat records pointer/click,
disabled-state and chooser-open events while retaining the same interactions,
deadlines and FPS floors; it passes with no production change. This does not
reproduce or prove a fix for the intermittent chooser failure. Performance
workstream134 remains open for that issue, software-GPU and actual owner
device/game qualification. Original lightweight homebrew and this test machine
do not establish performance of an unspecified commercial game or another
device. Earlier low-FPS observations and failed release attempts remain above;
their causes are not retroactively inferred from this successful window.

A fresh 60-second/stress/30-second DPR 2 run of the corrective candidate **does
not pass all performance gates**:

| Console | Steady native / distinct / GPU per second | Recovery native / distinct / GPU per second |
|---|---:|---:|
| DS | 35.95 / 35.93 / 35.91 | 35.51 / 35.01 / 35.01 |
| GBA | 60.27 / 59.05 / 59.02 | 60.27 / 58.31 / 58.24 |

This uses the same recorded Edge/Radeon/viewport/DPR configuration as the
December 4 table, not a new game/device qualification. Five-second control
samples of the original cropped renderer also measured approximately 35 FPS
for DS. Aggregate host CPU load was 88% when inspected after the sustained
run; it was not sampled throughout the windows and does not prove a cause.
Do not replace these failures with the earlier successful receipts, attribute
the regression to one code change without the control, or claim a clean idle
host. Keep the 50 FPS requirement and broader performance work open.

A later five-second DPR 1 diagnostic observes DS 42.65 native FPS with the
normal room and 45.48 with the room animation stopped. Stopping the room is
an isolation control only, never a production workaround. CPU profiling
samples are dominated by unnamed native WebAssembly functions; this does not
identify their internal responsibilities or prove a host-load cause.
Actual pinned core options report `desmume_cpu_mode` with **interpreter only**,
one core by default, zero frameskip and 256x192 internal resolution.
Do not invent an available JIT option or change CPU, graphics or frameskip
settings on that basis. A separate normal-only five-second sample is 41.15 FPS.
These short, profiled/non-profiled samples are not paired sustained
qualifications, a demonstrated fix, or owner-device/game acceptance.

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
select a loopback development server for isolated candidate qualification
or harness development; those
results are not public-site evidence. Five-second samples are permitted for
smoke testing but do not qualify sustained performance.

For a candidate, first run `npm run build`, then start
`node scripts\serve.mjs --dist --port 5277` in a separate owned terminal.
Set `$env:PERF_BASE_URL = 'http://127.0.0.1:5277/'` in the test terminal
before the same commands above. Rebuild before testing source edits: this
server reads `dist`, not the live source tree. Do not overlap clean timing
windows with other GPU tests or voice inference, and stop only the server
you started when finished.

The correctness suite's older isolated native-clock experiments deliberately
stop the room or change settings. They remain separate and must not be
presented as this integrated gameplay benchmark.
