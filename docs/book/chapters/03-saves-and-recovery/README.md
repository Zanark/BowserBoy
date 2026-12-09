# 03 - Saves and recovery

[Previous](../02-runtime-and-power/README.md) | [Book index](../../README.md) | [Next](../04-handheld-geometry/README.md)

## Identify content, not a filename

`identifyRom()` checks an uncompressed `.gba` name, the 192-byte minimum,
32 MiB maximum and the fixed GBA header byte at offset `0xb2`. It then hashes
the file's complete bytes with SHA-256. These checks are a useful format
boundary, not a full proof that an arbitrary cartridge is valid or safe.

The hash is the storage key. Renaming a file therefore preserves its saves;
patching even one byte produces a different identity. A title is presentation
metadata, not a substitute for content identity.

```mermaid
flowchart TD
    A["ROM bytes"] --> B["Header and size checks"]
    B --> C["SHA-256 game ID"]
    C --> D["games store: ID-keyed record"]
    D --> E["Automatic checkpoint"]
    D --> F["Three manual checkpoints"]
    D --> G["Battery bytes and boot mode"]
    H["device store: console intent"] --> I["Power flag and retained cartridge Blob"]
```

*Figure 03-01. Game progress and remembered device intent have distinct
records. A device refresh is not a new game identity.*

## There are three kinds of protection

An automatic checkpoint is a rolling convenience. Three manual slots provide
independent rollback points. An exported `.bba-save` is portable recovery
outside browser storage. None is a cloud synchronization service.

Each checkpoint includes native instant-state bytes and optional battery-save
bytes. `putSlot()` also updates the record's battery field and selects checkpoint
boot mode. `putBattery()` changes the battery field and boot mode without
overwriting checkpoint slots. This is how a real power cycle can cold boot
while preserving separately restorable snapshots.

The database has a `games` store keyed by game ID and a `device` store for the
console record. An update reads and modifies a game within one read/write
transaction. The promise resolves on transaction completion, not the first
request callback. A successful `put` request followed by an aborted transaction
is not a successful save.

## Walk through a portable backup

`encodeBackup()` validates the capture, writes the format/version/runtime/ROM
identity and encodes the binary arrays as Base64. It includes SHA-256 hashes
of the state and optional battery bytes. `decodeBackup()` bounds file size,
parses JSON, checks format and runtime, requires the exact ROM identity,
validates Base64 and decoded capture sizes, then compares checksums.

The limits are deliberate: 16 MiB for native state, 1 MiB for battery bytes
and 24 MiB for the JSON backup file. Base64 expands binary data by roughly
one third, so encoded and decoded limits serve different purposes.
Chunked conversion avoids expanding a large array into one function call.

Checksums detect damaged bytes; they are not signatures or encryption.
An attacker who can rewrite a backup can also recompute its hashes. The
runtime identifier is a compatibility fence, not a promise that future native
versions can import every old snapshot.

## Recover without success-shaped fallbacks

Storage is bound to the browser profile and origin, including the port.
Switching from the public site to localhost is a different save location.
Private browsing, eviction and clearing site data can remove records.
The UI reports unavailable storage and keeps export useful instead of claiming
a session was saved permanently.

The database-opening timeout and blocked/version-change handling avoid waiting
forever behind another tab. They do not create backup copies elsewhere.

**Exercise.** A renamed ROM has the same bytes; a patched ROM has the same title.
Which can import the original backup?

**Answer.** The renamed byte-identical ROM. Title equality does not bypass the
exact content identity check. Export before migration; do not edit the backup's
ROM field to disguise incompatibility.

**Source trail:** [S-03 and S-04](../../SOURCES.md);
[recovery procedures](../../../SAVING.md).

## Later maintenance note: taking progress to another emulator (2026-12-09)

The edition above describes its historical source. The current GBA player also
supports raw `.sav` import and **Export .sav** in the combined cartridge/settings
drawer. This note does not reissue the frozen PDF or change its historical claims.

A checkpoint remembers the machine; a battery save remembers what the game
wrote to its cartridge. Exporting a `.bba-save` under a different extension would
not make it portable: its JSON, native instant-state bytes and runtime metadata
are a different representation. Instead, the host requests the adapter's existing
`battery` command, validates the returned bytes and downloads exactly that array.
The ROM's base filename is retained so `Game.gba` yields `Game.sav`.

```mermaid
flowchart TD
    A["Game's own Save menu"] --> B["Live native battery memory"]
    B --> C["Existing battery command"]
    C --> D["Validate bytes; reject absent or empty data"]
    D --> E["Download unchanged Game.sav"]
    E --> F["Compatible emulator + matching game/version"]
```

*Figure 03-02. Raw export crosses a representation boundary without adding a
BowserBOY container. Matching filenames help discovery, not compatibility.*

Consider a stored checkpoint at room A, followed by an in-game save at room B.
Export must read the live battery at B, not the database's older battery at A.
It must also work if a later browser checkpoint write fails. The download path
therefore has no database write or instant-state capture dependency, and it
does not replace slots or restart the runtime.

<a id="raw-export-question"></a>
**Changed-condition retry.** The player is paused and IndexedDB writes fail.
Can exporting still protect the most recent in-game save? Does it protect
movement made after that save?
[Attempt first, then read the explanation.](#raw-export-answer)

<a id="raw-export-answer"></a>
**Answer.** Yes to the in-game save while the native core remains healthy:
the `battery` request reads its current bytes even when paused, and Blob download
does not write IndexedDB. No to later unsaved movement: raw battery memory is
not an instant-state checkpoint. An empty or failed native read must produce
an error, not a success notice or an empty backup.
[Return to the question.](#raw-export-question)

**Maintenance source:** [S-14](../../SOURCES.md#s-14-raw-gba-save-export-2026-12-09)
and the [current transfer guide](../../../SAVING.md#export-an-in-game-gba-save-to-another-emulator).
The original-demo native round trip checks byte fidelity and battery boot;
it does not certify every external emulator or commercial game.
