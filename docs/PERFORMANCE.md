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
the run's artifacts API. The diagnostic pipeline is delivered; the application
does **not** meet the owner's 50 FPS requirement and has not been optimized.

Independent Pages
[47330201855](https://github.com/Zanark/BowserBoy/actions/runs/47330201855)
fails the unchanged LCD-size/power-slider browser case's 120-second deadline
in shard 18; deployment is skipped. No release gate is bypassed. The previous
successful Pages deployment remains run 47325773973. Workflow publication,
diagnostic execution, application performance and Pages deployment are
separate outcomes.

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
