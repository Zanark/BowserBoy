# BowserBOY architecture

[Engineering book](book/README.md) | [Player guide](GUIDE.md) | [Verification](VERIFICATION.md)

This is the concise implementation reference. The first
[chaptered book](book/README.md) adds diagram-first explanations, worked
examples, dedicated algorithms/data-structures and design-principle chapters,
and revision-bound source references. It describes qualified source; release
status remains a separate verification claim.

## Website identity, console identity and future direction

BowserBOY is the website and shared tabletop. BowserBOY ADVANCED is its
published GBA console. Its supplied purple artwork
still reads ADVANCE. That artwork is not the website's chrome logo.

| Surface | Asset or implementation | Current ownership |
|---|---|---|
| Table header and README lead | `assets/website-logo.png` | BowserBOY chrome identity |
| GBA tools and native settings | `assets/logo.png` | Static Advance identity, not the animated Inspect header |
| Inspection header | `assets/inspection-logo.png`, explicitly copied from the approved README APNG | Purple console identity with orbiting stars; static `assets/logo.png` under reduced motion |
| GBA rear shell and idle/loading/startup LCD | `assets/logo.png` through `src/brand.js` | Original purple console identity |
| GBA bezel and LCD-fullscreen bezel | Letter-only metallic texture | Console presentation, not website branding |
| DS tools/Inspect, loading LCD and lower-body underside | `assets/ds-logo.png` | Latest supplied transparent DS identity; no lid emblem |

The DS adds a separate model and stylus beside GBA, a console
selector and independent DeSmuME session. The three-box shelf library is parked
at the owner's December4 request: the scene constructs an empty detached shelf
container, with no boxes/cards, active controller, Games UI or shelf preload.
Existing `shelf:*` records and source factories remain preserved for possible
future reuse, not silently deleted or loaded.
The earlier decorative cartridges are archived in a detached factory.
See the [historical library contract](GAME-LIBRARY.md) for state ownership, physical
animation, precise private paths and the empty public manifest boundary.

The repository is `Zanark/BowserBoy`; historical Pages links and the local
checkout name remain `BowserBoyAdvance`.

## Console tools and shared lighting

`web/index.html` keeps the singular `#action-dock.scene-actions` responsible
for movable/collapsible console tools. The independent `#lighting-dock` owns
the original Lamp, Room and Pear Boy buttons, preserving their IDs and existing
`src/app.js` handlers. Both use shared `.icon-dock` styling; only console tools
inherit the selected console's palette and drag/collapse behavior. Lighting
uses its own warm palette and responsive placement. No scene lights, room
render passes, animation loops or event handlers are added.

## Orientation-locked console relocation

`DeskMotion` in `src/pear-motion.js` shares upright 120Hz body integration
between the consoles and the `PearMotion` default-bounds subclass. Console
colliders are the actual table-oriented world AABBs translated relative to
their roots. Asymmetric extents determine contact/support height and the
root-coordinate workspace; the original resting root Y remains the floor.
No angular velocity or desk quaternion changes are introduced.

`src/scene.js` separates saved desk poses from play/Inspect transforms.
Both bodies reference their own model position, but console physics is
skipped during play/Inspect and transitions so temporary clearance cannot
be integrated into saved desk placements.
Inactive-model motion explicitly invalidates room paints. Returning to the
table copies the exact saved position/quaternion after interpolation.
DS reflection capture waits until dragging/falling stops.

A four-pixel drag threshold preserves click-to-play. Pointer moves use a
camera-facing plane and grab offset; wheel depth translates that plane by
the accepted displacement and counts as movement even without pointer travel.
Keyboard steps clear throw velocity. Capture loss, cancellation, blur, resize,
view and system changes cancel safely. Broad-phase box overlap rejects
occupied held placements; released bodies use the shared contact solver.
The dock exposes independent movement/reset without switching native cores.
Positions are not persisted across reloads. Full rotating-body response,
moving-support tracking, stable stacking and impulse propagation are out of scope.

## Mode-based physical clearance

`src/desk-clearance.js` finds the nearest clear root position at unchanged
height. Higher-priority world boxes become forbidden XZ rectangles expanded
by the moving model's actual orientation bounds and a small gap. Candidate
coordinates include both desired coordinates and every obstacle boundary;
their cross-products handle corners and multiple blockers. All candidates
are checked against every vertically overlapping obstacle and workspace.
Equal-distance candidates use a stable numerical tie so recomputing local
bounds from moved world geometry cannot flip props between opposite sides.

`resolveDeskClearance` in `src/scene.js` runs immediately before room paints,
including transition frames and the final table-restoration frame. Play and
Inspect preserve the active console's position/quaternion/hinge; the other
console is placed before pear-boy and loose props. Stable table placement
instead preserves pear-boy, then places props, then consoles. The fixed lamp
remains an obstacle. Sleeping objects participate, independent of fixed-step
physics. Actual rope/hand/foot bounds are included; the contact-shadow plane
is not a physical obstruction. Pose signatures avoid redoing settled layouts,
while animated limbs invalidate their clearance envelope.

Temporary focus displacements do not replace saved console table positions.
Returning to stable table restores pear-boy's chosen XZ and reconciles the
lower-priority models. Height, held state, vertical motion and table console
quaternions are retained; displaced elevated bodies cannot stay asleep on a
support they have left. Layout is planned before positions are applied.
Explicit Pear moves, cancellation and reset supersede its saved focus-entry
anchor, including during return transitions. Equal-ranked console placements
retry the opposite order before declaring the workspace exhausted.
Insufficient space reports an explicit error and withholds that room paint,
rather than drawing intersections or claiming placement succeeded. Nothing
changes material depth tests, visibility, camera framing or native touch mapping.

## pear-boy: movable light and constrained ropes

`src/pear-boy.js` builds the procedural pear, separate curious/scared faces,
braided rope meshes and four distributed warm point emitters. Higher emitter
positions and longer falloff broaden the lit desk area; they do not add
shadow-map passes or simulate subsurface scattering. The dock uses the existing
scene/app event boundary for independent power, brightness, movement and reset.

`src/pear-motion.js` advances an upright body at 120Hz with gravity, bounded
release velocity, box-based prop collisions, desk bounds, bounce, friction
and sleep. Body and rope accumulators accept up to5s of elapsed time per
callback, bounded to600 fixed120Hz substeps rather than slowing simulated time
under multi-second software-rendered stalls. Pointer drags use a camera-facing plane
plus grab offset; wheel depth translates that plane by the actual clamped displacement. Keyboard
steps clear pointer-style release velocity for deliberate placement. Cancellation
restores the original pose and clears momentum. The contact shadow stays on
the table, fading and widening with height.

`src/pear-rope.js` uses fixed-step Verlet particles, a pinned anchor, heavier
tip and iterative length/body/table constraints. The finite desk top ends at
world Z=10, with a 2.4-unit front fascia. Elliptical rounded-corner contact
avoids an invisible square-expanded ledge under partly overhanging feet.
Top/side projection lets the feet
hang outside the front edge without cutting through the wood. Explicit reset
and reduced motion settle the ropes for the actual body position rather than
translating a flat-table rest pose. Dynamic tube vertices,
normals and both bounds follow the particles in place. The thicker .14-radius
arms and legs are longer than the first pear model; hands and feet follow their
rope ends. Constraints also run when an anchor moves between physics steps,
preventing visible stretching on high-frequency pointer frames. Convergence
is bounded at 120 iterations, ending early below .002 segment-length error.
Body movement, ropes and face updates run before idle-paint suppression.

Cursor gaze uses a stable face anchor, not a moving eye mesh. A shared face
group turns the eyes, mouth and freckles together around the pear's axis;
vertical motion adjusts radial scale to follow its tapered shell. The body,
leaf and anchor do not chase their own face movement. Held/airborne
state selects squeezed eyes and a trembling mouth; settling restores the
curious face. Reduced motion snaps gaze and removes decorative swing/tremble.
DS reflections wait for landing instead of capturing every falling frame.

This is stylized physics, not a general cloth/rotating-rigid-body engine.
Ropes collide with their own body and desk only; arbitrary prop-surface
contacts and moving supports are not fully simulated.

## DS extension: separate consoles, one active core

`src/ds-handheld.js` constructs the second clamshell, two LCD meshes,
buttons, stylus and insertable card; it does not replace `view.model` (GBA).
`src/scene.js` selects the active model for framing/inspection/picking.
`src/app.js` serializes console selection, releases held inputs and pauses the
inactive core. Each retained session has its own iframe/message session ID.

The DS rests at a 110-degree opening; unlocked gameplay uses an identity
root quaternion and zero lid rotation (180-degree opening), facing the camera.
Its table pose faces the lamp, rests on underside rubber feet and clears the
loose cartridges. Inspection invalidation compares the active root's identity,
position and quaternion, rather than always watching the GBA.
The held DS sits left of the default pear and above the GBA. Its lift delays
sideways motion until it has risen, with a vertical arc that clears the GBA.
`dsPoseBounds` transforms each geometry bound into the desired root/lid pose
without mutating the visible scene; framing reserves phone-panel space and
raises the model to keep its lower bound above desk consoles.

Inspect preserves the current DS angles. `dsInspectAction` selects body
rotation or hinge opening; slider/drag/arrows clamp the latter to 30-180 degrees.
`dsGameplayPose` clones the root quaternion and lid angle only when locked.
Locked editing is disabled; zoom remains available. The snapshot is session-only,
independent of `consolePoses.ds`. Play uses the snapshot or the flat default.
Table transitions and switching away restore the original 110-degree hinge.
The existing reduced-motion-aware tween interpolates both body and lid.
Hinge edits explicitly invalidate paints/shadows/reflections; cube capture
waits for gesture release. GBA pose behavior is unchanged.

The front-left power cap belongs to the physical control map, not the emulator's
`DS_CONTROLS`. Its separately labelled minimum-44px DOM target and the tools
button share `togglePower`, checkpoint/error handling and cold-boot semantics.
It remains available while powered off; an empty slot opens tools with guidance.
Projected targets reject back-facing/offscreen caps and lid occlusion.
The ABXY diamond is offset outward as a unit so both caps and recessed sockets
clear the actual beveled touchscreen border without leaving the control deck.
Targets still project from their physical cap anchors; no independent hitbox
offset or per-frame collision correction is added. The D-pad also clears the border.
Its shared cross is animated once per room paint from native `bba:control`
feedback, including combined keyboard/pointer holds. Down-minus-up and
right-minus-left select pitch/yaw; normalized diagonal axes bound the total
tilt to0.16radians. The center depresses0.012units, not the other caps'
0.065units, keeping the visible tilted surface above the deck. Existing
elapsed-time damping rates50/80 give quick compression/release with an exact
rest snap; moving transforms invalidate paints, settled feedback does not.
The existing four direction engravings share one unlit lime material while
their native direction is held, restoring their original rim material on
release. This small, exposure-independent cue keeps the selected edge readable
in a dark room without new geometry, lights, render passes or an animation loop.
Only changed marker assignments invalidate the view; opposing held arrows
remain individually marked even when their net tilt cancels.
Hit anchors inherit the cross transform. Native input is not delayed, and
GBA's separate motion path is unchanged.
Touch raycasts require the lower LCD to be the first actual DS surface,
preventing stylus input through a folded lid or the rear shell.

The side stylus has isolated materials, a hover halo and a tip anchor.
A scene-level non-raycastable clone is the held visual; original docked
geometry remains in pose bounds so pen movement cannot reframe the camera.
The tip follows the pointer ray, lifted along that same ray rather than the
LCD normal. Local +Y points mostly toward the camera. A projected 44px target
supports touch/keyboard pickup and return; native touch still uses unchanged
LCD UVs. Escape returns the held pen before opening tools. Blur/cancel,
dialogs, Inspect and console changes clear it and native input.

`src/ds-touch.js` serializes contact edges in the native-player adapter.
The pinned manager's `getFrameNum()` must change before the next queued
sample is delivered: consecutive message tasks, or even browser RAFs, can
otherwise press and release between native input polls. Pending drag moves
coalesce, but contact starts, final positions and separate taps remain ordered.
Normal pointer-up completes the contact; cancellation clears pending contacts
and immediately releases the native pen, even after host pointer-up. Input
disable, settings, configuration, restore and pause also cancel pending input.
The existing physical UV mapping and GBA input path remain unchanged.

Each DS LCD owns its own existing `ScreenIllumination` instance, sampling
the corresponding copied framebuffer texture, never the combined display.
Both the forward area emitter and dim control bounce inherit the screen's
hinge/body transform. Power-off clears and hides DS emitters, avoiding four
unnecessary lights in GBA-only rendering. Sampling errors are surfaced once
and disable that emitter until reload; paused frames remain sampled.
The idle render gate waits for all LCD light smoothing to settle.

`playDsStartupSound` synthesizes a separate original sine-partial glass chime
on explicit DS power-on. It honors DS mute/volume, closes its audio context,
reports blocked audio and does not replace the GBA square-wave tune.
Empty-slot power is real powered-idle state with cartridge guidance.

The physical shell uses #0077FF blue-cyan, metalness .80, roughness .35, deterministic
fine-grain roughness/bump and clearcoat. Lime hinge/stylus plastic is dielectric
(.40 roughness); blue D-pad and lime convex controls use .45 roughness.
Deep-blue slot trim uses .25 roughness and .50 metalness.
The rear lid's two square recesses are extruded holes with inset floors,
centered on the lid's X axis and paired around its vertical center.
The supplied project emblem is parented to the lower-body root, facing
outward from its underside in the clear area beside the battery cover.
It does not follow the upper hinge or appear on either lid face.

A 128px cube probe captures the actual existing room with both consoles hidden,
then PMREM filters the reflection for DS paint only. Paint reflection strength
is 20; lighting/background, GBA materials and renderer resolution are unchanged.
This supersedes the earlier #2A9D98/3.5 teal appearance, which rendered green
under the warm lamps. The lower deck/rear, touch-screen surround, battery
cover and retaining clips use a separate #40A0FF paint for the subsequently
requested slightly lighter NDS base. Lid/hinge paint remains #0077FF.
Neither paint emits light; metalness, roughness and grain remain shared.
Pose/light changes invalidate the probe; replacement maps are disposed.
The first render starts only after DS storage initialization. Initial shader
compilation otherwise blocked IndexedDB events beyond its unchanged 5s deadline.

`src/ds-controller.js` owns DS UI, launch/cancel, lifecycle, control projection,
touch raycasts, capture, checkpointing and 30-second autosave.
`src/ds-cartridge.js` validates original-DS CPU ranges, content identity,
native/display regions and `.bbds-save` binary envelopes.
`src/ds-store.js` uses `bowserboy-ds`, separate from GBA's database.
Keys include `emulatorjs-4.2.3-desmume` plus ROM SHA-256.

The shared `src/player.js` adapter defaults to GBA; an explicit DS init selects
non-threaded DeSmuME with external BIOS disabled. Two animation frames after
the native start callback allow the first real framebuffer to exist.
Native dimensions must be 256x384, stacked top/bottom with no gap.
WebGL presentation may be an integer multiple; the controller copies its upper
and lower halves into two 256x192 textures. Lower-mesh UV coordinates map to
native 256x192 stylus coordinates, then the adapter dispatches mouse events at
the corresponding lower half of the runtime canvas. Origin, frame source and
session identity are checked on both sides.

DS initialization sets the pinned loader's `EJS_noAutoFocus` option. Otherwise
its bubbling synthetic `mousedown` focuses the hidden runtime parent, blurs
the host and immediately releases the captured stylus. Genuine host blur still
releases inputs. Synthetic coordinates sample the browser driver's inclusive
`width - 1`/`height - 1` viewport, keeping away from its offscreen endpoints.
This preserves input at the last native row/column without changing physical
UV mapping or applying a game-specific screen offset. GBA autofocus is unchanged.

The DS database stores one validated checkpoint per ROM, not ROM files.
Portable `.bbds-save` files contain magic `BBDS0001`, little-endian metadata
length, UTF-8 JSON identities/lengths/checksums, then binary state and optional
battery data. State is limited to 64 MiB, battery data to 16 MiB. Imports
validate length, runtime, ROM and SHA-256 before restore.
Power off captures state but Power on uses battery-only direct boot;
reselecting the same ROM resumes the stored checkpoint.

`scripts/demo-ds-rom.mjs` generates original **Twin Lab** ARM9/ARM7 homebrew
at build/serve time. ARM9 draws both LCDs and a button-controlled marker;
ARM7 reads the touchscreen over SPI and shares pen coordinates with ARM9.
The pinned, external-BIOS-disabled generated firmware uses 16 ADC units per
pixel on both axes. ARM9 shifts both by four, centers its 8x8 brush and bounds
the brush origin to 0-248/0-184 to avoid framebuffer overflow. The old Y
division by 24 plus 11 and restricted drawing rectangle were demo bugs, not
camera-dependent projection corrections. Native and physical LCD tests cover
the conversion. Changed demo bytes produce a new content identity, leaving
older demo checkpoints isolated rather than loading incompatible states.
No manufacturer logo array, BIOS, firmware or third-party game bytes are
included. Actual DeSmuME boot/input/stylus verification is bounded by
`tests/browser/ds.spec.mjs`, not a commercial compatibility claim.

## Existing GBA cartridge lifecycle

The application is vanilla HTML, CSS and JavaScript modules, with pinned
Three.js 0.186.1 for real-time 3D graphics. There is no
application backend or UI framework. Node is used for serving,
allowlisted static packaging, the original test ROM generator and tests.

The runtime boundary is:

```text
Local .gba File
      |
      v
Header/size validation -> SHA-256 game identity
      |
      v
Host UI + checked IndexedDB checkpoint store
      |
      v
Same-origin player iframe + message session ID
      |
      v
Pinned EmulatorJS 4.2.3 -> single-threaded mGBA WebAssembly
      |
      v
Native CRT Geom -> retained core WebGL canvas
      |
      v
Three.js CanvasTexture -> LCD mesh in the tabletop scene
```

`src/app.js` owns UI state and serializes user actions. File validation happens
before the running cartridge is replaced. Switching cartridges checkpoints the
old game if auto-save is enabled; otherwise it asks before discarding progress.
A new iframe removes the previous emulator's globals, listeners and DOM.

The file is structured-cloned to `player.html`. Only that child creates a
temporary ROM blob URL; the URL is revoked after loading. Both sides check
message origin, source window and session identity. Commands have timeouts;
late messages cannot resolve a different cartridge's requests.

**This is lifecycle isolation, not a security sandbox.** The third-party
emulator script runs with the website's origin privileges. The application does
not send ROM bytes to a backend, but loading CDN code remains a trust boundary.
The CDN receives ordinary request/network metadata. A future self-hosted runtime
would reduce that dependency and needs a deliberate license/provenance review.

## Pinned compatibility adapter

Version-sensitive engine access is in `src/player.js` and `src/audio.js`. The runtime URL is
`https://cdn.emulatorjs.org/4.2.3/data/`; this pins the release path, not the
CDN operator's bytes with an integrity guarantee. GBA uses the `mgba` core and
the `gba` control scheme. Threads are explicitly off.

The native configuration hook also sets `suspend_screensaver_enable = false`
for both systems. OS screen-sleep inhibition is not required for gameplay.
The distributed core's `PlatformEmscriptenDoSetWakeLock` otherwise requests
`navigator.wakeLock` and can leak a denied permission as an unhandled rejection.
Disable that optional native behavior through its configuration, not by
granting browser permissions, replacing the Wake Lock API or suppressing global
errors. Native GBA restoration and DS quick-tap cases explicitly deny screen
wake locks before boot and retain their real framebuffer/input assertions.

The documented loader globals configure ROM/name, controls, buttons, readiness
and start callbacks. The pinned source also supplies the internal operations
used by the adapter:

- `gameManager.getState()` and `getSaveFile()` capture a copied binary state
  and flushed cartridge save, respectively.
- `gameManager.FS`, `getSaveFilePath()`, `mkdir()` and `loadSaveFiles()` restore
  the cartridge save, then `loadState()` restores the instant checkpoint.
- A battery-only boot loads that cartridge save into a fresh runtime and calls
  `gameManager.restart()` to start the ROM with it; it never calls `loadState()`.
- `togglePlaying()`, `play()` and `pause()` preserve pause behavior.
- `simulateInput(0, button, value)` receives the shell's physical and keyboard
  input. Native virtual controls are disabled on all devices.
- `volume` and `setVolume()` apply sound preferences both to new playback and
  the current OpenAL sources. Runtime settings persistence remains disabled.
- A wrapped `startGameError()` reports startup failures to the host.

The adapter allows two animation frames after restoring before acknowledging
the operation. Browser animation frames are not proof that the emulated game
has finished displaying a state, especially with software graphics.
Restore/import therefore copy the exact validated source checkpoint into the
newest automatic slot instead of immediately recapturing a potentially stale
core state. Normal periodic captures continue afterward. When restoring while
paused the adapter temporarily runs the core and restores pause.
The upstream child `beforeunload` handler is suppressed: it otherwise resets
the core even when navigation is cancelled. Only the host prompts for leaving.
That reset also caused a real reload regression by contaminating the final
checkpoint; the browser suite covers restoration across navigation.

EmulatorJS expects all four controller-map objects, even for one-player GBA.
Omitting the unused player maps throws during construction. These assumptions
are version-specific: do not upgrade the URL without running the live-core tests.

Current online options describe `EJS_onSaveUpdate` and
`EJS_fixedSaveInterval`, but the 4.2.3 loader does not wire them. The application
therefore owns its timer and checked checkpoint persistence.

### Audio continuity and peak protection

The pinned native runtime uses Emscripten OpenAL. Its original configuration
requests 64 ms of audio buffering, but playback begins immediately. Increasing
that configuration alone did not establish the measured scheduling cushion.
`src/audio.js` configures a 256 ms native buffer budget and a 200 ms OpenAL scheduling lookahead,
then adds 96 ms of pre-roll when a native playing source initializes/restarts.
The original 128 ms budget's startup cushion drained during sustained play:
instrumented local playback exposed repeated roughly 100 ms underrun/restart
gaps. Larger allocation alone still does not guarantee live queued sound:
subsequent private playback reproduces starvation with 256 ms allocated.
Normal playback now defaults native VSync off, allowing the existing native
audio synchronization to pace the core instead of relying on animation-frame
deadlines. An isolated 90s comparison retains 161-206 ms of live headroom without
the baseline's repeated gaps. Explicit saved VSync settings override this default;
fast-forward still releases VSync and 1x restores the selected preference.
The reserve trades additional audio latency for
tolerance of brief stalls; configured capacity is not measured end-to-end delay.
It is not a permanent guarantee of queued sound on a host slower than real time.

The pre-roll is applied after OpenAL initializes `bufStartTime`, not before its
time update. Pre-roll offsets are clamped to zero so future playback cannot
produce a negative native buffer offset. The configuration hook is installed
before the core starts; it validates the pinned configuration/API rather than
silently ignoring an incompatible runtime.

Do not remove recovery pre-roll as an isolated shortcut: a measured startup-only
variant increases starvation from 18 gaps/13 restarts to 139 gaps/92 restarts
over comparable 90s windows. Keep the buffering and correct the default clock.

Source gains use continuous 15 ms ramps for volume/mute. An explicit envelope
tracks overlapping changes because native AudioParam assignments do not provide
a reliable starting point for the next ramp. Newly scheduled replacement sources
inherit the current target volume/mute before playback instead of reverting
to their native default gain. Native settings/UI state remain intact.

The stable OpenAL master feeds a Web Audio dynamics compressor before the
destination: -3 dB threshold, zero knee, 20:1 ratio, 3 ms attack and 80 ms release.
This reduces overloaded peaks; it is not an absolute brick-wall ceiling or a
classifier that can distinguish unwanted buzz from valid game audio.

```mermaid
flowchart TD
    A[Native mGBA audio buffers] --> B[OpenAL scheduling with 96 ms pre-roll]
    B --> C[Source volume and mute with 15 ms ramps]
    C --> D[Stable context master]
    D --> E[Peak compressor]
    E --> F[Browser audio destination]
```

These are pinned-runtime hooks, not browser-wide AudioContext patches. Save
formats, default demo bytes, game speed, pause, power and CRT selection are
unchanged. Sustained CPU/GPU starvation, device/driver faults and subjective
audio quality remain separate qualification boundaries.

## Actual 3D handheld and native CRT screen

Action-button letters recover the original `bold 95px Arial` raster, .25x.28
label footprint and -.005 vertical placement. Half-alpha marching contours
convert that antialiased boundary into actual cap cuts, floors/walls and solid
counter islands, rather than approximating the font with bespoke polygons.
The original browser/system font selection remains; no font binary is bundled.
Only A/B use shallow floors at local z=.047 to avoid harsh deep-wall occlusion.
Other molded labels keep their polygon font. Groove material, cap silhouette/
rim normals and shared press motion stay intact.

`src/handheld.js` constructs original beveled front/rear shells, a volumetric
bezel, buttons, speaker, ports, battery cover and screws. Wood grain and
decorative cartridge labels are locally drawn canvas textures, not reference
photographs or copied manufacturer logos. Shared original polygon glyphs with
proper counters and beveled extrusion form L/R, START/SELECT and ZANARK;
D-pad arrows also retain raised depth and darker rubber. A/B glyphs instead
cut the cap faces: solid counter islands follow the original dome, while softer gray
floors and sidewalls sit below it. Original lathe rim normals are retained and
the face normals meet them continuously. All cap markings move with their
parent; START/SELECT and their outline share the shell plastic.
The cream rubber caps retain their color with rougher, less glossy surfaces.
Only A/B floor/wall tint changes to `#999d98`; the cap and lighting stay unchanged.
The front POWER/BBA-001 decals are removed, not the LED or underside label.

The front bezel derives a 1536x174 letter mask from the supplied image's
lettering band (25,250,2115,240). Neutral-highlight alpha masking removes
saturated orbital accents. This keeps distinctive
letterforms without stars or modifying the source PNG. The physical label uses
a lit transparent material; warm room illumination can tint its appearance.
Solid 7x7 alpha cores seed an eight-neighbor reconstruction of the original
connected letter pixels. Detached thin contours are discarded, not recolored;
the original glyph edges and counters are not eroded. This removes the exterior
light frame/underline while leaving every other use of the source PNG unchanged.
The lettering is centered at 60% of the existing canvas width and height:
another 20% reduction from the preceding 75% edition, not a smaller LCD or plane.
Static vertical chrome bands and a subtle horizontal iridescent tint are clipped
to that unchanged alpha. Only this label uses the metallic finish; its lit
standard material has roughness .4 and metalness .1, so warm illumination still
warms it. No animation, emission, environment map or per-frame update is added.
Fullscreen uses the same canvas object, not another rasterization or copy.
The top ZANARK maker mark retains a chamfered matching-plastic frame.
The rear battery cover retains the unchanged supplied purple artwork on a
3.45-unit-wide frame, about 17% wider than the previous 2.95-unit engraving.
`engraveRearLogo` traces a512x171alpha mask at16 using the shared `alphaContours`
extractor. Nested loops alternate artwork cavities and solid plastic islands.
Only the old rear cap triangles are removed; the original outer bevel, cover
thickness, grips and side normals remain. Colored floors now sit .024units
below the cover face, with matching-plastic walls, all parented to the cover.
This is four times the earlier .006-unit cut, not a dark overlay or raised logo.
UVs continue to sample the exact original1024x342texture. The existing white,
untone-mapped basic material preserves bright artwork; the walls/cover remain
lit plastic. The cavity mask is not the color texture. Geometry is constructed
once, with no recurring texture work or new scene lighting. A/B retains its
original half-alpha threshold and projection through the same extractor.
`src/scene.js` owns the WebGL 2 renderer, lights/shadows, raycast picking and
animated table/play/inspection poses. Inspection supports dragging, touch
rotation/pinch, wheel zoom and keyboard rotation/reset. Reduced motion skips
the tween; unavailable/lost graphics contexts are reported explicitly.

The resting camera is closer without changing handheld geometry/root scale.
Normal play has its separately fitted closer framing described below.
A 1000-by-26-unit solid wooden slab is 2.4 units
thick: top Y=0, front Z=10, darker wood on its edges. Repeated grain avoids
stretching the texture across its width. The plaster wall spans the viewport;
the room floor sits at Y=-35, leaving visible open space below the front edge.
The approximately 17.7-unit-tall STORSEGEL-style lamp may be clipped by the
resting frame; replacing the old lantern does not change the camera or
handheld scale.

The LCD is a front-facing plane on that model, textured directly from the
same-origin emulator canvas. It is not a CSS-transformed iframe, screenshot
loop or simulated game image. The source iframe normally has a nonzero 720x480
layout and opacity zero; it remains active behind the scene. The parent canvas
owns keyboard focus. Replacing a cartridge disposes its old screen texture
before removing the iframe.

Native CRT Geom is `crt-geom.glslp` in the pinned distribution's `shaders.js`.
`EJS_defaultOptions.shader` selects it at startup. A shared `CRT_SHADERS` catalog
drives the host dropdown and preference validation: all nine CRT presets supplied
by pinned 4.2.3, plus `disabled` for unfiltered output. Native IDs are preserved
exactly; five do not have a `.glslp` suffix. Selection uses `changeSettingOption`
without restarting the core. Explicit saved choices remain; Geom is the fresh
and legacy default. Advanced native selections synchronize with existing options,
while non-CRT native selections retain the separate read-only indicator.
Missing shader resources
fail explicitly rather than quietly substituting another CRT effect.

Built-in startup and idle/loading canvases have a separate, baked treatment
from `src/lcd-crt.js`: a tiny RGB phosphor/scanline tile and soft radial
vignette, cached per canvas in a `WeakMap`. Two canvas fills run only when
that built-in content is drawn; there is no added timer, noise animation,
pixel readback or room postprocessing pass. Startup reuses its mask and
gradient; idle status screens stay static. GBA uses 160 logical rows and DS
status LCDs use 192. `setScreen` replaces the complete GBA texture with the
native framebuffer; DS replaces its status textures with native-copy targets.
Neither gameplay path calls the treatment, so native CRT presets (or
Unfiltered) never receive a second host filter.

The core canvas normally uses `preserveDrawingBuffer: false`; an actual probe
produced all-black texture copies despite a working on-screen core. The adapter
therefore disables native auto-start, waits for `EJS_ready`, wraps only that
canvas instance's `getContext` to retain its WebGL framebuffer, then clicks the
native start control. This guarantees configuration before context creation;
it does not patch browser prototypes or the parent Three.js context.
The core can use WebGL 1 even though Three.js requires WebGL 2.

After startup the adapter marks its canvas with `data-bba-display`; the host
uses this owned DOM contract rather than reaching into engine globals.
The screen's `CanvasTexture` uploads the retained, post-shader framebuffer
each render frame, so curvature/scanlines follow the LCD around the 3D model
and are naturally occluded when its back faces the camera.

The inner LCD/recess outlines use original quadratic curves fitted around the
pinned CRT Geom image boundary. Both are actual mesh geometry; the outer charcoal
bezel stays unchanged. `createLcdGeometries` keeps the original rectangular
framebuffer UV coordinates, so the border does not warp the already-filtered
image again. `setScreenCurve` disposes/replaces geometry only when the effective
shader changes, retaining the mesh, material, texture and native runtime.
Unfiltered and other native presets restore the rectangular display/surround
rather than cropping their corners or assuming CRT Geom's fit applies to them.
Revalidate the outline against actual native output on an engine/shader upgrade.

The LCD is now 4.05 by 2.7 units, retaining native 3:2 mapping. The surrounding
bezel gaps are approximately half the previous side/top/bottom gaps. Both
curved and rectangular geometries carry explicit `userData.viewport` dimensions:
`ShapeGeometry.parameters` does not expose width/height. Screen illumination
uses that metadata rather than falling back to an incorrect 10-by-10 emitter.
The dark ribbed power cap, track and label share a tangent-aligned mount facing
out of the lower underside edge, within the shell thickness, not the front face.
The cap moves locally along that mount; its registered anchor still drives the
minimum 44-by-44-pixel target. Short-height play framing retains the same 180px
reserve as desktop, keeping the complete lower-edge target above the icon dock.
Shell scale and actual power lifecycle are unchanged. Normal play alone uses
9.8/5.35 horizontal/vertical fit envelopes instead of 10.2/5.55, with a -0.12
world-Y camera/look offset: about four percent closer, not a model stretch.
Inspection retains 10.2/5.55 and cartridge insertion 10.2/8.3. The 180px reserve
remains, preserving landscape target/dock clearance.

### Physical cartridge insertion

The original cartridge builder also creates one retained loaded-cartridge group
under the handheld root. `insertCartridge` uses the validated content identity:
a different cartridge starts a one-shot insertion; an already-seated identity
does not reinsert on power cycling or retry. It moves along local Y from 3.8
to 1.52, with an 850 ms framing interval and a 1350 ms smooth downward slide.
Reduced motion seats immediately. Restoring an off console also seats without
animation; selecting a cartridge while off still does not switch power on.

Playing-view insertion briefly widens the camera and lowers the shell .86 units
into the actual desk lamp's beam, retaining positive tabletop clearance.
After seating, the camera and shell return over 850 ms. No ambient/fake fill
light is added specifically for loading. The cartridge follows inspection/table
transforms as a child;
errors retain it seated. A new ROM reuses its geometry instead of allocating
another prop on every selection.

Framing and insertion share a timeline advanced only after actual scene draws.
Each step is bounded to 500 ms, smaller than the overlapping lowered/visible
early-cartridge window. A multi-second graphics stall therefore cannot skip
the whole slide. Fast rendering retains the 850/1350 ms choreography; slow
rendering can lengthen the visual animation, never native loading.
The next eligible paint computes its pose and framing from the next capped
step, then commits that step only after drawing. Recovery/modal callbacks do
not advance the clock. This avoids displaying the previous clock step or
reporting seating on a skipped callback before painting the seated cartridge.
Completed motions clear their state so an idle console can stop drawing.
Framing does not trigger a view-mode callback, pause the core or reset input.

View transitions use `src/transition-motion.js` to measure elapsed time from
the request, including a stalled first paint. Only desk pickup/put-down
transitions retain a painted lifted midpoint; ordinary play/Inspect changes
can reach their final pose on the first eligible late paint. Unpainted
callbacks cannot commit transition time, and completion is published only
after the final pose is actually rendered. Reduced-motion durations remain
covered separately.
Native loading proceeds independently: there is no animation-based startup
delay, invented percentage or looping reinsertion during a long download.

### Dark room and screen-colored illumination

The .055-radius power indicator uses a darker green lens with reduced gloss.
Its pure-green emission compensates for the existing .018-to-.45 night
exposure adaptation, preventing white clipping in dark Inspect. Only the LED
emission changes; room exposure, native LCD lighting and renderer resolution
are preserved. Power off still sets its emission to zero.

`src/lighting.js` models a STORSEGEL-style open white drum shade, thin white
rims and three splayed ash legs with flat tabletop feet. The geometry is
authored in meters: approximately 30 cm overall height and an 18 cm shade
diameter. One scene unit represents 0.017 meters, so the lamp body applies the
inverse of that conversion. The camera and handheld geometry/scale are
unchanged. A neutral white procedural weave textures both reflected and emitted
shade color, so switching the lamp on does not wash the fabric flat. Its
periodic threads have no brown speckles or low-frequency dirty patches.
Shade and bulb emission use a warmer cream tint; wooden legs retain their
separate subtle grain. No cable is modeled.
A broad warm downward spotlight uses
inverse-square falloff, no arbitrary distance cutoff and one 1024-square
shadow map. This replaces the six expensive cubemap passes of the intermediate
point-light implementation.

A finite 10.588-by-8.824-unit rectangle approximates transmitted shade light.
Its plane sits outside the fabric and points toward the desk: intersecting the
shade previously produced a hard diagonal LTC self-lighting seam. Three.js
rectangular-light dimensions do not inherit parent scaling, so dimensions
explicitly convert meters to scene units. A downward 9.412-unit-square
rectangle just below the open shade softly lights the ash legs; it adds no
shadow pass. An upward 6-by-6-unit rectangle retains the first wood-bounce
approximation. Shade/bulb surfaces use authored emission (60/80 when on).
Clicking the actual shade or using the toolbar toggles all lamp sources
together; the obsolete separate switch cap is removed with the old model.
The lamp starts on each visit; switching it does not pause, power off or
replace the cartridge.

Optional room lights start off on every visit. Their explicit toolbar toggle
controls a ceiling rectangle and reflected hemisphere independently of the
lamp, LCD, pause and console power. With room lights off there is no ambient
or hemisphere fill; with both lamp and room off the LCD is the sole source.

The LCD has an attached rectangular area light matching its physical plane.
Three.js emits along local negative Z, so the light is rotated toward the LCD's
front. At most every 125 ms, a 24-by-16 CPU canvas samples the actual retained
post-shader framebuffer. Each sRGB channel is converted to linear light before
averaging; smoothed color and intensity then drive that one-sided source.
Full-white forward intensity is 12, reduced from 120 to dim the desk pool;
this is an artistic balance, not calibrated against a physical GBA display.
The source follows pickup/inspection transforms and clears immediately on
power off. Static status textures are sampled once rather than every frame.

**Experimental control spill (workstreams 60/65):** a separate reverse-facing
`controlSpill` rectangle approximates a faint first bounce onto coplanar
controls, which the forward emitter cannot reach. It sits 1.2 units in front
of the LCD, spans twice its viewport dimensions and uses the same smoothed
linear color at `Math.pow(peak, .25) * .1` intensity. The sublinear response
keeps darker pictures' controls barely visible without increasing the
full-white ceiling. The forward light is `peak * 12`; materials and room
lighting are unchanged. Black frames and
power-off clear both lights. There is no extra sampling, shadow map or loop.
This is deliberately removable: delete only the isolated `controlSpill`
construction/clear/update lines and its dedicated regression, not the main
screen light or the independent fullscreen-resume fix. User approval is pending.

```mermaid
flowchart TD
    A[Retained native post-shader framebuffer]
    B[24 x 16 sampling, at most 8 Hz]
    C[sRGB to linear RGB and average]
    D[Elapsed-time smoothing]
    E[One-sided area light attached to LCD]
    A --> B --> C --> D --> E
    F[Physical power off] --> G[Clear source and intensity]
    G --> E
```

Scene exposure gradually adapts from 0.018 with either lamp or room lights on
to 0.45 with both off;
the visible LCD remains unlit and is not tone-mapped. This is an authored
real-time approximation, not path tracing or full global illumination.
The spotlight casts shadows; rectangular paper/ceiling/LCD/bounce and hemisphere
sources do **not** implement occlusion or cast shadows.
Do not interpret orientation/falloff checks as proof
that light can never leak through geometry.

Buttons use dielectric clearcoat materials. A/B move 0.075 units inward;
Start/Select move 0.04. The shared D-pad depresses 0.016 units and rocks
0.1 radians per axis, with opposing directions cancelling tilt. Shoulders
move 0.12 units downward and hinge 0.075 radians. Elapsed-time damping uses
50 on compression and 80 on release: more visible travel and a snappier return,
without overshoot or scaling. These real mesh transforms follow the same input
state as the actual core; the animation does not delay native key events.

The face has actual beveled openings around A/B, Start/Select and the D-pad,
with clearance for their motion. Shared round-control dimensions define both
each opening and its cap. Dark receiving floors sit below the face rather than
forming raised socket lids. The earlier solid sockets intersected moving caps,
creating unnatural dark/covered regions during presses. No press-only emission,
material color replacement or disabled cap/shell shadows conceals the problem.
The existing lamp, screen-light and shadow invalidation paths are unchanged.

### Rendering without starving the core

Camera changes synchronize view/inverse matrices and active-model world
transforms immediately, independent of GPU eligibility. Resize, zoom and DS
hinge reframing must not leave pointer rays using the prior camera pose while
the native core and screen copies continue. Rendering also updates the camera
inverse after `lookAt`, before a pending-fence early return.
The same synchronization reprojects DS hardware/stylus HTML hotspots. Waiting
for a GPU paint leaves desktop-sized hit targets after a phone resize; clicking
the stale stylus target can move the visible viewport away from the LCD.
Touch regressions require targets inside the viewport, not merely inside a
canvas rectangle that may itself extend offscreen.

Unchanged shadows are cached and idle static scenes stop painting once motion
and illumination settle. Model, lamp, power, resize and button changes invalidate
the relevant state. Modal tools suspend 3D uploads/readbacks and painting behind
their blurred backdrop, **not** the native game.
Pending operations on an already-running native core also suspend room paints.
`updateControls` synchronizes `view.nativeBusy` with `running && busy`; the
existing operation lifecycle clears it on success or error. This gives
captures, restores and storage writes priority without pausing emulation or
input. Startup without a running core still presents cartridge insertion.

Handheld sharpness is mandatory. The backing pixel ratio stays at its original
device-aware setting, `min(devicePixelRatio, 2)`: slow frames and scheduling
stalls never reduce it. The former adaptive-resolution mitigation was visibly
rejected and is removed, not hidden behind another automatic quality setting.
Model geometry, artwork, materials, anti-aliasing and native GBA resolution
are unchanged. Performance optimizations must preserve this visual contract.
On contexts with GPU synchronization support, each complete room draw submits
one fence. Later callbacks poll it with a zero timeout and do not submit another
room draw until it completes. Successful completion observed within100ms
permits the next paint immediately: twice-elapsed idle on moderate frames
unnecessarily reduced DS room refresh. Completions observed after100ms retain
the original twice-elapsed recovery, capped1000ms for stationary play and200ms
otherwise, to leave native/runtime headroom during severe rendering stalls.
Observation elapsed includes callback scheduling, not just GPU execution.
Fence failures surface through the
existing error notice; context restoration resets scheduling.
The renderer still draws the complete scene at its original resolution, without
a tiled presentation canvas or retained parent drawing buffer.
Only the no-fence fallback retains the older slow-callback recovery: twice the
callback gap above50ms, capped at1000ms for stationary play and200ms otherwise.
This fallback is not covered by the measured completed-fence speedup.
Cheap pose/button calculations still advance and retain dirty shadows across
skipped paints. Light damping uses elapsed time since the actual previous paint.
DS native framebuffer halves copy before the room-paint gate, so recovery does
not leave the copied LCDs stale. Correct copies and bounded GPU submissions do
not themselves establish that native readbacks meet the responsiveness deadline.

`player.html` hides the engine toolbar, context menu, virtual
gamepad and its separate mobile menu opener. The latter is not a child of the
gamepad wrapper, so hiding that wrapper alone leaves an unwanted LCD overlay.

Cartridges, the modeled top slot and Escape open a modal tools drawer. ROMs,
saves, backups, pause/fullscreen, key bindings, sound and shader choice live
there; the playing LCD contains no application buttons. Notices appear in
normal flow directly below the header logo or inside an open drawer. Opening tools releases held
keys but does not pause the core. Fullscreen retains the entire scene and its
tools, rather than only the source iframe.
Backdrop dismissal requires both the pointer press and click to land outside
the drawer's bounds. Dialog padding and drags starting inside do not dismiss it.
It uses the existing close lifecycle for remap cleanup, notices and game focus.

Notices share translucent violet glass, an 18px backdrop blur, a subtle
highlight/border and a 44px dismiss target. Error glass has a warmer tint.
Long text scrolls within a viewport-bounded card. At the user's request,
header notices may overlap the console: showing, changing, moving or dismissing
a notice does not shrink or shift the handheld. The scene ResizeObserver watches
only the scene host, not the notice host; ordinary viewport fitting still
preserves the complete default handheld and toolbar clearance.
Explicit inspection zoom multiplies that ordinary baseline, rather than being
silently clamped away; intentional zoom-in can crop the console as before.
No new per-frame DOM measurement loop or emulator restart is introduced.

Ordinary play also exposes a separate accessible 50-100% range control, sharing
the fullscreen widget's styling. Twice `HandheldScene.playZoom` divides the
ordinary camera distance only in playing mode. The default 50% leaves the
existing framing exact; 100% halves that distance and can crop the handheld.
`setPlayZoom` updates the target during an existing transition/cartridge reframe,
otherwise updates the camera immediately. Resize and subsequent mode returns
retain this page-session value; inspection's multiplier/reset remain independent.
The widget hides during transitions/table/Inspect and LCD fullscreen, using
explicit fullscreenchange visibility rather than underlying DOM intersection.
On narrow/short screens it occupies the hidden header's top-left space so the
dock, native LCD and original default camera envelope do not need to move.
It never resizes the native framebuffer or touches runtime/audio/save settings.

The separate screen-only fullscreen target copies the same retained post-shader
framebuffer already feeding the LCD. A lightweight CSS bezel matches the physical
4.47-by-3.39 surround, complete 4.05-by-2.7 LCD and metallic chroma wordmark.
At initialization the physical texture's canvas replaces the decorative
fullscreen placeholder, retaining its ID, class and accessibility attributes.
Sharing the bitmap avoids divergent fonts and antialiased-edge rounding from
an additional canvas copy. Only the decorative artwork is shared this way;
the live game retains its existing framebuffer presentation.
The picture remains 3:2: a definite viewport-sized, min-size-zero flex container
fits the bezel to both available dimensions, leaving black margins. This avoids
the previous grid track's intrinsic canvas sizing overflowing the viewport.
Safe-area padding reserves space for exit and bottom-right zoom controls.
The accessible 50-100% slider scales the complete centered bezel/picture together;
100% is the largest uncropped fit, not a crop-to-fill mode. Container-relative
sizing follows orientation changes without restarting or resizing the native core.
It never reparents the live iframe, starts a second runtime or changes saved power
intent. Its animation loop continues while `HandheldScene.setScreenFullscreen`
explicitly stops the unseen room's Three animation loop. On exit it resets the
room's frame timing/recovery deadline, marks the view dirty and starts a fresh
animation callback. This does not depend on a covered canvas's old callback
resuming automatically, recreate the live texture or restart the native core.
Mapped host input is enabled independently of table/inspection mode, with held
input released on entry/exit. Fullscreen changes restore the original mode's
input gating and dock focus; Escape or the named exit button closes the mirror.
Unsupported/refused requests and copy/exit failures report explicit errors.

The responsive quick dock reuses those same handlers for fullscreen, keybindings,
checked save/load, autosave and restart. `src/icons.js` supplies consistent SVGs,
accessible names and tooltip labels. Each button retains a 44px target; the 320px
layout wraps into three rows with the two added dock controls (two at390px).
The dotted grip captures only its own primary pointer; ordinary action buttons
retain their original handlers. Position is player-relative and clamped after
drag, expansion, resize and fullscreen. ResizeObserver observes only dock size,
not every animation frame. A separate hidden content wrapper removes collapsed
actions from focus order. Grip arrows/Shift/Home provide keyboard movement/reset.
The existing capture-phase Escape menu handler cancels a drag before opening
settings; pointer cancel/lost capture/blur end movement. State is page-local.
Manual slot selection opens/focuses the existing
drawer selector rather than introducing a second save implementation.

Speed choices update validated native `ff-ratio`, `fastForward` and `slowMotion`
options through the same preference pipeline. The adapter's `changeSettingOption`
calls reach pinned `setFastForwardRatio` and `toggleFastForward` core methods.
After applying speed options, the adapter explicitly disables native VSync while
fast-forward is active and restores the selected native VSync preference at 1x.
This does not rewrite that preference: the native menu can re-enable rAF pacing
without clearing its fast-forward flag, and reselecting an unchanged ratio used
to skip all native calls, leaving a 4x label with normal-speed emulation.
The regression uses an optional original Pixel Lab VBlank counter in SRAM
bytes 4-5, measuring actual cartridge frames against wall time. It does not infer
acceleration from the dock, API arguments or native-loop iteration counts.
They do not change Three.js timing or pretend the host can guarantee 4x throughput.
Native-menu changes remain compatible and round-trip back into the dock.

Accessible, transparent DOM hit targets are projected onto the actual physical
mesh buttons each frame. They supply pointer capture, touch and keyboard
activation, not the artwork. Their positions track the real camera/model;
they are hidden during transitions, table view and inspection. The child
`setInputEnabled` command releases held sources and gates keyboard/host input
outside play view, except while the screen-only fullscreen target is active.
The game continues and native gamepad mappings remain.

`src/preferences.js` defines the ten GBA controls, libretro button identifiers,
default physical key codes (Z=A, X=B), validation and versioned preference
storage. Duplicate keys, Escape/Tab and browser shortcut modifiers are not valid
bindings. Volume is an integer 0-100 and mute is independent of the chosen level.
The simple shader selector offers CRT Geom or unfiltered. Older version-1 preferences
without a shader field gain CRT Geom without losing sound/remapping.
Preferences use localStorage key `bowser-boy-advance-preferences`. Missing data
uses defaults; corrupt/denied reads and failed writes are reported explicitly.
Failed writes retain active session settings without claiming persistence.
The optional boolean `autoSave` defaults true for older preference records;
explicit false survives refresh. Save-storage failures turn automatic captures
off for recovery and cannot be undone accidentally by a sound preference update.

`src/keyboard.js` is shared by the host and player iframe. It tracks the action
originally pressed, ignores repeated keydowns, and releases on keyup/blur even
if bindings change. The child intercepts native keyboard handling so old keys
cannot bypass a remap through upstream controls. Existing gamepad mappings remain.
DS uses its fixed `DS_CONTROLS` codes in both the scene host and runtime iframe:
A/S send Y/X, Q/W send L/R. DS shoulder overrides clone rather than mutate the
shared GBA control entries. The iframe applies `preferences.controls` only to
GBA; otherwise inherited A/S shoulder bindings would shadow the DS face keys.

Both keyboard paths add a default `fastForward: Space` action after the GBA
bindings, preserving an explicit existing Space remap's priority. It uses the
same source-counted input bridge and cleanup as console buttons, not a second
global key listener. Press applies native `ff-ratio=2.0`, fast-forward enabled
and slow motion disabled; release explicitly disables fast-forward for 1x,
even after a manually selected higher speed. Existing VSync coordination
removes the display cap while boosted and restores the selected normal pacing.
The host receives speed acknowledgements for the dock label. Temporary held
speed does not write localStorage, and preference changes cancel held speed
before applying so a later volume change cannot resurrect it. Native settings
snapshot only after releasing input. Blur, hidden-page, mode/menu/fullscreen
cleanup uses the existing release paths. Auto-repeat after release cannot
re-engage a boost without a new physical keydown.

Pinned [EmulatorJS 4.2.3 GameManager](https://cdn.emulatorjs.org/4.2.3/data/src/GameManager.js)
already exposes native ratio/toggle functions and momentary input 27. That raw
input inverts an existing latched fast-forward state, so this adapter uses the
native setting functions instead to guarantee exactly 2x held and 1x released.
No frame skipping, extra emulation loop or ROM-specific speed patch is added.

Physical buttons use pointer capture and release on pointerup, cancellation or
lost capture. Very short taps are held for at least 40 ms to cross a core input
poll; each press has a unique source. The child combines held sources per action,
so releasing a touch/mouse press cannot cancel a still-held keyboard key.
Continuous game input is not disabled by a background checkpoint transaction.
Input messages and settings RPCs retain the existing origin/source/session checks.

### Native advanced settings

The existing runtime host is a native HTML dialog. An explicit `display:block`
keeps it and its iframe nonzero-sized even when closed; opacity, pointer gating
and `aria-hidden` keep the source out of the playing UI. `showModal()` exposes
that same element in the browser's top layer. The iframe is never moved,
recreated or detached to open settings, so its native game and canvas survive.
While open it fills the responsive panel; closing restores the source layout.

The child's `settings` command moves only the existing `settingsMenu` DOM
subtree from the hidden toolbar into its native game parent. Native event
handlers remain attached; bounded CSS overrides turn its floating menu into
a scrollable panel and leave the canvas rendering underneath. The adapter
adds keyboard button semantics to the native menu's clickable category rows.
Host and child gameplay-key paths are gated while settings are open. Escape
from either document returns to Cartridges; native modal focus/inertness handles
the rest of the scene. Opening/closing does not change the core's pause state.

Optional version-1 `emulatorOptions` preferences store validated native string
options on close, reporting failed writes as session-only. They feed the pinned
`EJS_defaultOptions` at the next launch, including restart-required choices.
The host's shader selector shows an advanced native shader when selected;
sound/remapping changes preserve it, and choosing a simple filter clears that
override. Native storage remains disabled. Host-owned save, keyboard, virtual
gamepad, core identity and thread controls are excluded from the native menu
through `EJS_hideSettings`; empty input/save/gamepad categories are removed.
This restores native settings, not the entire native toolbar or a second
unchecked save system. Runtime, save and backup identities remain unchanged.

The physical power switch is independent of pause. Power off flushes only
battery memory, commits it, removes the iframe and clears the live LCD texture.
The host retains the selected ROM File and battery bytes in memory and stores
the last local cartridge plus power intent in a separate device record. Power on
creates a new iframe, installs only battery memory and restarts the ROM. A
failed persistent write leaves the old runtime on for recovery/export. If
application save storage was unavailable initially but emulation remains
available, explicit session-only power cycling does not claim persistence.
Globally denied IndexedDB can also prevent the pinned native runtime starting;
the browser fixtures distinguish that boundary from denial of our save store.

### Startup and remembered power

Logical `powered` state is independent of native `running`: an empty cartridge
slot or a failed CDN load does not silently flip the physical switch off.
Only the power handler changes this intent after its checked device write.
On first use the missing console record means off; inserting a cartridge leaves
it off. Hydration serializes tools until the remembered console is restored.

`src/brand.js` decodes the supplied transparent logo and complete padded
sparkle/glow/orbit sprites before constructing the scene. The same artwork is used on the rear battery cover,
idle/loading status LCD, header and dialogs. Decode failures are explicit.
`src/startup.js` draws the wordmark over a purple starfield, with three supplied
star sprites crossing behind/in front of it along elliptical orbits, with the
supplied ring and pulsing glow, into a 960x640 canvas using the same logical
240x160 composition and LCD texture/light path for 3.2 seconds. High-quality
source scaling and removal of the earlier extra logo shadow address startup
blur without changing native game resolution or its shader. Narrow source
strips displace the central wordmark by a gentle two-cycle sine wave; the outer
orbit and composition remain centered. Reduced motion draws the whole image
without displacement in a static
500 ms presentation. An original three-note square-wave chip arpeggio follows
mute/volume. Short separated opening notes and an eight-level descending gain
envelope replace the earlier overlapping sine tones; 2 ms attack and 8 ms
release ramps soften the outer edges without removing the pulse-wave character.
The same melody, startup cue, independent audio context and cleanup remain;
audio permission failures are reported without blocking gameplay indefinitely.
No Nintendo recording, boot ROM or video is loaded. Animation/chime are original;
the wordmark/star artwork is supplied, not independently authored. The active
SVG favicon uses the original 3D shell's exact outline with simplified LCD,
D-pad, diagonal A/B buttons and speaker slots. Its transparent square canvas
retains the landscape silhouette at16/32/64px; the supplied star remains an
animation sprite, not the browser-tab icon.
The effects come from isolated regions of the supplied sprite sheet, not logo
fragments. Transparent margins and a 98px horizontal orbit radius keep rotated
stars inside the LCD for the full reveal; tests sample all corners every100ms.
The centered wordmark is 160px wide inside the 226px supplied ring, leaving
substantial clearance without enlarging the framebuffer or clipping the orbit.

Only a genuine off-to-on switch action calls that presentation, then cold-boots
the cartridge with battery save data. Refresh while already on restores the
stored ROM using normal checked resume selection, without calling startup.
A refresh recreates the native process; it cannot promise every unsaved frame.
An off console can retain its cartridge without creating an iframe.

```mermaid
flowchart TD
    A[Read local console record] --> B{Remembered power?}
    B -->|Missing or off| C[Dark LCD, retain inserted cartridge]
    B -->|On| D[Reload cached cartridge and checked resume point]
    C --> E[Physical power on]
    E --> F[Commit on intent]
    F --> G[Original LCD reveal and chime]
    G --> H[Cold ROM boot with battery save]
    D --> I[No startup replay]
    H --> J[Physical power off]
    I --> J
    J --> K[Commit battery and off intent, then remove runtime]
    K --> C
```

## Persistent data

`src/save-store.js` opens database `bowser-boy-advance`, version 2. Upgrade
adds a separate `device` store without deleting/replacing the existing `games`
store or its records.
The primary key is the ROM's SHA-256 digest. A record contains public file
metadata, runtime identity and independent `automatic`, `manual`, `manual2` and
`manual3` slots. `manual` remains the old quick save, so no destructive schema
migration or reinterpretation of existing binary data is needed.
Each slot has binary `state`, optional binary `sram` and an ISO timestamp.
Optional `battery` contains nullable `sram` and its capture timestamp. A
`bootMode` of `battery` suppresses automatic checkpoint restoration after a
deliberate power off; checkpoint writes set it back to `checkpoint` and update
the battery copy atomically. Older records without these fields retain normal
checkpoint-selection behavior. The original game-record shape and backup/runtime
identities are unchanged.

The `device` store holds one `console` key: schema version 1, boolean `powered`
and a nullable cartridge containing its name and Blob bytes. Reads validate
shape/size; cached ROMs go through normal header validation and content hashing
before launch. This is one locally cached active cartridge, not a ROM library
or an upload. Device writes report success only after transaction completion.
Aborted writes do not replace the previous switch state. Physical off flushes
the battery first and retains the live runtime if either write fails.

Writes read/update a record in one read-write transaction. Success is reported
only on transaction completion, not the individual request. This prevents
concurrent slots from erasing one another and treats aborted/quota-failed writes
as failures. The rolling slot never replaces a manual slot. Selected-slot imports
and saves preserve the other manual checkpoints. Backup format/runtime identity
stay unchanged: each external file contains one captured session, not all slots.

The engine also maintains its own Emscripten save filesystem. It is not the
application's checkpoint-success authority. Runtime ROM/core caches and settings
storage are disabled; the website's checked IndexedDB records and exported
backups define resume behavior.

`src/cartridge.js` validates ROM shape, identifies content, selects the newest
slot, and encodes/decodes versioned backups. Base64 is transport, not encryption.
Checksums detect accidental corruption, not authenticity. A backup should come
from a trusted copy of this application.

## Source and packaging map

| Path | Responsibility |
|---|---|
| `web/index.html`, `web/styles.css`, `assets/cartridge.svg` | Scene host, projected controls and hidden tools drawer |
| `assets/website-logo.png` | Supplied chrome BowserBOY website header/dialog identity; separate from console art |
| `assets/logo.png`, `assets/star.png`, `assets/orbit.png`, `assets/glow.png`, `src/brand.js` | Purple GBA console branding/effects, padded sprites and checked decoding |
| `assets/brand-mark.svg` | Original transparent handheld favicon, matching the actual shell outline |
| `src/icons.js` | Quick-dock SVGs, names, tooltip labels and speed badge |
| `src/handheld.js`, `src/scene.js` | Original 3D geometry/textures, live LCD, picking and inspection |
| `src/lighting.js` | Clean tripod lamp, one-map shadows, finite shade/wood light, optional room lights and sampled LCD |
| `src/app.js` | File selection, host lifecycle, UI and user save actions |
| `src/player.js`, `web/player.html` | Pinned runtime adapter and child document |
| `src/cartridge.js`, `src/save-store.js` | Identity, backups and checked storage |
| `src/preferences.js`, `src/keyboard.js` | Shared controls, persistent sound/remapping/shader and held-key lifecycle |
| `scripts/demo-rom.mjs` | Original ARM7TDMI cartridge generator |
| `scripts/site-files.mjs`, `build.mjs`, `serve.mjs` | Explicit public-file allowlist, clean build, loopback serving |
| `tests` | Focused unit and real-browser checks |
| `.github/workflows/pages.yml` | Check/build/browser-test gates and Pages deployment |

The server is loopback-only and serves only public allowlisted files. The
build replaces only the generated `dist` directory and adds `.nojekyll`.
Documentation/private context cannot enter the deployed artifact through a
recursive repository copy.
The website's table header and both panel logos use the supplied2148x732
RGBA chrome orbit and sparkle artwork in `assets/website-logo.png`; intrinsic HTML dimensions
match it. A neutral header shadow replaces the previous violet glow.
The header adds a CSS-only left-to-right shimmer every six seconds: a duplicate
of that same transparent PNG, neutral brightening/glow and a feathered moving
mask. The 1.8-second sweep changes neither layout nor supplied artwork and adds
no JavaScript/scene update loop. It pauses in hidden play view; reduced motion
removes the shimmer while retaining the static image and its base shadow.
Tools/settings panel logos do not animate.
The2170x725purple `assets/logo.png` remains exclusively console artwork.
`src/brand.js` still loads it for the existing GBA handheld's rear and LCD
idle/loading/startup; the bezel retains its metallic lettering. There is no
new shared branding abstraction, console selector or second emulator.
BowserBOY ADVANCED is the user's name for that first console; its supplied
artwork still reads ADVANCE. Future consoles on the table are product direction,
not runtime support. Repository rename is owner-managed; storage keys, saves,
relative URLs and current Pages prefix remain unchanged by this update.
The public allowlist includes PNG and the development
server supplies image/png MIME. Responsive dimensions preserve the raster's
aspect ratio. The supplied rear-shell/startup image is not recreated or recolored;
the front bezel deliberately derives star-free metallic chroma lettering from it.
See supplied-artwork provenance
in THIRD_PARTY_NOTICES.md. The active SVG favicon replaces the earlier generic
rounded/infinity icon and subsequent star icon; relative HTML/SVG paths preserve
GitHub Pages subpath hosting.
Only `three.module.js`, its relative `three.core.js` dependency, the unmodified
`RectAreaLightUniformsLib.js` / `RectAreaLightTexturesLib.js` lookup helpers and
the exact MIT license are mapped from the pinned package to public `vendor` paths.
An import map resolves `three` relative to the document, preserving nested
GitHub Pages hosting. No `node_modules` directory is publicly served.
Pages deployment requires the separate syntax/unit/build job and all nineteen
complete test-level browser shards on Ubuntu 24.04, with one worker per runner.
The 56 cases run exactly once, with two or three cases per runner. Parallelism
is across isolated runners, not competing software-rendered games on one CPU.
Nineteen browser jobs plus the independent build fit the documented
[20-job GitHub Free concurrency baseline](https://docs.github.com/en/actions/reference/limits).
This is a scheduling budget, not proof of the owner's plan or available slots:
other workflows, provisioning and external services can still cause queues.
The shard denominator comes from `strategy.job-total`, keeping it synchronized
with the current single-axis shard matrix.
Browser jobs use the official Playwright 1.64.1 Noble image pinned by manifest
digest, matching the package version and provisioning its browsers and system
dependencies without repeated runner-side APT downloads. The container keeps
its own 1GiB shared memory and init process; no host IPC or additional
capabilities are requested. Update the image/version together with Playwright.
Sharding changes scheduling, not coverage or the existing assertion, test,
suite and job deadlines.

## Upstream receipts

- [4.2.3 loader](https://github.com/EmulatorJS/EmulatorJS/blob/v4.2.3/data/loader.js)
- [4.2.3 emulator source](https://github.com/EmulatorJS/EmulatorJS/blob/v4.2.3/data/src/emulator.js)
- [4.2.3 game manager](https://github.com/EmulatorJS/EmulatorJS/blob/v4.2.3/data/src/GameManager.js)
- [4.2.3 bundled shaders](https://github.com/EmulatorJS/EmulatorJS/blob/v4.2.3/data/src/shaders.js)
- [Current option documentation](https://emulatorjs.org/docs/options/)
- [Control identifiers](https://emulatorjs.org/docs4devs/control-mapping/)

## Deliberately out of scope

Raw GBA `.sav` import uses `decodeBatterySave` in `src/cartridge.js` to bound
standard EEPROM/SRAM/flash lengths before reading bytes. The host's existing
save picker dispatches `.sav` to a confirmed battery-only operation, not
`decodeBackup`. `SaveStore.putBattery` selects battery boot without replacing
checkpoint slots; `launch(cartridge, null, sram)` uses the existing player's
filesystem write, `loadSaveFiles` and core restart. No state-file load occurs.
Storage failure aborts before destroying the live runtime and enables an
explicit session-only retry. Raw bytes lack trustworthy ROM identification
and checksums, so game/version compatibility remains the player's responsibility.

No cloud accounts/sync, server ROM library, offline/PWA guarantee, raw `.sav`
export or DS raw-save import, GB/GBC support or complete game compatibility
matrix. Those are future product decisions, not hidden capabilities.
