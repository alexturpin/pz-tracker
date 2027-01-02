# Server-side player positions

This optional integration has two independent parts. The game writes a local snapshot. The [Node.js relay](RELAY.md) can then publish it to a single tracker. Verify the local writer first. Anyone with that tracker link will see all connected living players when publishing is enabled.

The server profile hook was tested on a Linux dedicated server running Build 42.23.0, including a connection from an unchanged Steam client. Keep `DoLuaChecksum=true`. Leave `Mods=` and `WorkshopItems=` unchanged. The tracker requires no client files or Workshop subscription.

## Install or upgrade the writer

1. Identify the active server profile, the persistent data root and the separate Steam installation. Use the paths visible to the game process. Arrange a maintenance window, pause automated restarts and stop the game gracefully. Make and verify a dated private backup outside the data and installation trees. Include the profile, world, databases, mod data and any existing tracker files. Preserve ownership, permissions and ACLs.
2. **Upgrading from the original layout:** check the Steam installation for `media/lua/server/PZTrackerBootstrap.lua`, including case variants and any bind mount or startup script that restores it. Back up and remove only that tracker bootstrap from the game tree. On Build 42.23.0 its presence there caused clients without the file to fail checksum validation even though snapshots worked. Do not leave a Lua backup in the game tree.
3. Copy these specific files under the persistent data root, preserving case. Use the game account, keep the files private and compare against any existing files before replacing them. Do not replace the entire `Server` or `mods` directory. If the tested files and hook already match, skip installation.

| Repository path relative to `relay/`                        | Destination relative to the persistent data root       |
| ----------------------------------------------------------- | ------------------------------------------------------ |
| `data/Server/PZTrackerBootstrap.lua`                        | `Server/PZTrackerBootstrap.lua`                        |
| `data/mods/PZTracker/42/mod.info`                           | `mods/PZTracker/42/mod.info`                           |
| `data/mods/PZTracker/common/media/lua/server/PZTracker.lua` | `mods/PZTracker/common/media/lua/server/PZTracker.lua` |

4. Locate the **existing** `Server/<servername>_spawnregions.lua` for the active profile. Check for `PZTracker` references first. If an identical hook is present once, leave it alone. If there are duplicates, a different hook, a missing file or custom top-level return logic, review the profile manually before continuing.
5. Append a newline and the contents of [spawnregions.append.lua](profile/spawnregions.append.lua) **exactly once**, after the complete original file and outside the `SpawnRegions` function. Use an append operation as the game account. Never overwrite the file with the snippet, reformat it or change its encoding. The guard prevents double registration in one Lua session. Recheck after regenerating or changing the profile.
6. Compare the result with the backup. Confirm the original bytes are an unchanged prefix, the only addition is the hook, and file ownership and mode are unchanged. For Linux, set `original` and `profile` to the backup and live file paths respectively and run the following read-only checks. Expect a successful comparison and a count of one.

```sh
cmp -n "$(stat -c %s -- "$original")" -- "$original" "$profile"
grep -Fc 'reloadServerLuaFile("PZTrackerBootstrap.lua")' -- "$profile"
```

## Verify

- Start the game and look for `[PZTracker] Server profile writer registered` and normal server startup. If the bootstrap is unavailable, check the active profile, paths, case and game-user access. Confirm normal spawn choices still work.
- Look for the lowercase path `mod_storage/pztracker/positions.txt` under the data root. Check timestamps locally without sharing file contents. The writer runs on server start and on `OnTickEvenPaused`, about every two seconds. An empty server should still emit a timestamp and `END` with no player rows. The relay's [offline check](RELAY.md#read-access) can verify the file without credentials.
- Connect using an unchanged client. Verify movement, heading, floor and removal on disconnect. Check for checksum and write errors. Confirm other mods and spawn definitions are unchanged, then restore the normal restart schedule. Recheck after game updates.
- Build 42.23 can recommend `getModStorage():writer(name)` in its logs. The tested `getFileWriter` call already writes to mod-specific storage. Keep it until a live test verifies the replacement's caller context, file location, overwrite behavior, permissions and paused-server updates.

For an offline regression check, run `lua relay/tests/profile.lua` from the repository root with a standalone Lua interpreter. It simulates client and server loads, missing and failing bootstraps, repeated registration, and occupied and empty snapshots. The first two unavailable messages are intentional. A successful mock still requires a real client connection test when changing the installation method.

## Uninstall or roll back

Stop and disable the relay first if installed, following [relay removal](RELAY.md#activation-and-verification). Stop the game safely. Remove only the appended hook, or restore the verified original profile if it has had no subsequent edits. Remove the tracker bootstrap and tracker mod files listed above. Remove private tracker output only if no longer needed. Leave all unrelated storage and server files intact. Keep the old Steam-tree bootstrap absent. Restart and confirm normal spawn selection and client connections with checksums enabled.
