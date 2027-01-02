# Player position relay

First [install and verify the local writer](README.md). Skip that step if the server already uses the verified profile hook.

Run one relay per game server and tracker. Anyone with the tracker link can see the positions of **all living, connected players** on the map. Confirm the group wants this before pairing. The relay reads a local file and sends outbound HTTPS requests. It opens no listener and needs no game database, RCON access, inbound port or Cloudflare account.

## Runtime and files

Copy only `sidecar.mjs` to a root-owned, non-writable location such as `/opt/pz-relay/sidecar.mjs`. The [example service](pz-relay.service) uses `/usr/bin/node`. Adjust both Node paths, the service account and the bind source for the host. No packages, app build, game assets or Git checkout are needed at runtime.

Use a patched, supported Node LTS, preferably the app's pinned version. The standalone relay's minimum is **22.18.0 on Node 22 or 24.2.0 on Node 24 and newer**. Skip Node 23. [Node's entry-point API](https://nodejs.org/api/esm.html#importmetamain) sets this floor. The service checks it because older versions can exit successfully without running the loop.

```sh
/usr/bin/node --version
/usr/bin/node --input-type=module --eval 'if (!import.meta.main) process.exit(1)'
/usr/bin/node --check /opt/pz-relay/sidecar.mjs
```

## Read access

Use a dedicated, non-login `pz-relay` user and group with no game group membership. The source is the **lowercase** `mod_storage/pztracker/positions.txt` under the persistent data root. The example assumes this directory contains only tracker output. Confirm the actual path, owner, permissions, ACLs and absence of symlinks before proceeding. Keep the game umask and private ancestor directories unchanged.

1. Back up existing ACLs with `getfacl -p` to a private file outside the game tree. Check for existing named entries and masks before any edit. The example below assumes a private directory (0700), a regular file (0600), and no extended or default ACLs. Adapt to existing ACLs without broadening anyone else's access.
2. Grant search-only access on this specific directory and read-only access on the file. The example unit uses [BindReadOnlyPaths](https://manpages.debian.org/trixie/systemd/systemd.exec.5.en.html) to expose the directory at a private path inside the service. This avoids granting the relay traversal rights through the game home. Bind the **directory** so a replaced file is visible. A single-file mount can remain attached to an obsolete inode.
3. Add a default ACL **only** on this output-only directory to handle recreation. Never apply a recursive ACL or change the game service umask. If the directory contains other data, stop and arrange a separate export of just the snapshot.

```sh
# Example only, run by the host administrator after checking the above conditions.
dir=/var/lib/pz-data/mod_storage/pztracker
setfacl -m u:pz-relay:--x "$dir"
setfacl -m u:pz-relay:r-- "$dir/positions.txt"
setfacl -d -m u::rwx,u:pz-relay:r--,g::---,m::r--,o::--- "$dir"
getfacl -p "$dir" "$dir/positions.txt"
```

With a [default ACL](https://man7.org/linux/man-pages/man2/umask.2.html), a normal 0666 create can inherit read access even with umask 0077. An explicit 0600 create, later chmod, or rename from elsewhere can mask or bypass it. The group bits reported by `ls` can reflect the ACL mask. Inspect effective permissions with `getfacl`. Verify recreation using a disposable sibling created as the game user with the same umask, then check again after an actual scheduled restart. Do not delete the live file for a test. If the whole directory is replaced, recheck ACLs and restart the relay to refresh its mount.

Test the namespace in the actual container. For example, run the offline check as a temporary service with the same mount and user while the writer is producing fresh snapshots.

```sh
systemd-run --wait --pipe --collect -p User=pz-relay -p Group=pz-relay \
  -p "BindReadOnlyPaths=$dir:/run/pz-relay-input" \
  -p Environment=PZ_POSITION_FILE=/run/pz-relay-input/positions.txt \
  /usr/bin/node /opt/pz-relay/sidecar.mjs --check
```

This reads once with no credentials and **no network**. Exit 0 and a verification message mean a fresh, complete snapshot, including an empty one. Retry if a write was in progress. Separately verify in the same context that writes, directory listing and reads of saves, databases and profile files are denied. If the container blocks mounts or ACL inheritance fails, stop. A fallback is a game-user export job with no credentials that atomically copies only the regular snapshot into a private shared runtime directory, readable by the relay. Do not run the network service as the game user or root.

## Pairing contract

The tracker operator and host administrator must agree on a single tracker, the HTTPS origin and a distinct random token per tracker. Transfer both values through a private secret channel. Keep them out of Git, tickets, command lines, shell history, unit text and logs. The tracker URL grants edit access.

| Input                 | Format                                                                                                                                                                         |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `PZ_POSITION_FILE`    | Absolute path visible **inside** the service. The example uses `/run/pz-relay-input/positions.txt`.                                                                            |
| `PZ_TRACKER_URL_FILE` | File containing `https://tracker.example.com/t/<64 lowercase hex characters>`. No user info. Search and fragment are removed.                                                  |
| `PZ_RELAY_TOKEN_FILE` | File containing the raw token, at least 32 printable ASCII characters without spaces. Prefer 32 random bytes encoded as 64 hex characters. No quotes, JSON or `Bearer` prefix. |

Each credential is one UTF-8 line with an optional final LF or CRLF. The example uses [systemd credentials](https://manpages.debian.org/trixie/systemd/systemd.exec.5.en.html#CREDENTIALS) sourced from root-only files `/etc/pz-relay/tracker-url` and `/etc/pz-relay/relay-token` (directory 0700, files 0600). Only file paths appear in the environment. The direct `PZ_TRACKER_URL` and `PZ_RELAY_TOKEN` variables remain available for development. Set exactly one source per value. Restart the service after rotation.

On the Worker side, the operator configures the secret `PZ_RELAYS` as one JSON object mapping each tracker ID to its matching raw token. Preserve other entries. Only the relay and Worker need the token. Wait for explicit approval and confirmation that the endpoint and mapping are ready before starting the service.

## Delivery and recovery

The relay opens the file every 500 ms between attempts. A complete UTF-8 snapshot has an epoch-millisecond timestamp, up to 128 tab-separated player rows and a final `END` line. Each row has name, X, Y, floor and compass direction. A missing direction is an empty last field. Synchronize the host clock. Incomplete snapshots, timestamps older than 10 seconds or more than 5 seconds ahead, and malformed rows are ignored. The file limit is 64 KiB.

The only network operation is an HTTPS POST to `/t/<id>/positions` with bearer authorization and a JSON object containing a `players` array. Each player has `name`, `x`, `y`, `z` and optional `heading` in degrees. Redirects fail. Requests time out after 5 seconds. File and network errors back off to 8 seconds, with a fresh read on each attempt. The relay never queues history.

| HTTP status | Meaning                                                                                      |
| ----------- | -------------------------------------------------------------------------------------------- |
| 204         | Accepted, even with zero viewers.                                                            |
| 400 / 413   | Invalid JSON or payload, or missing, zero or excessive content length (maximum 65536 bytes). |
| 403         | Bearer token mismatch.                                                                       |
| 404         | Unknown tracker, missing or short token mapping, or wrong endpoint.                          |
| 405         | Wrong method.                                                                                |
| 503         | Unusable Worker credential configuration.                                                    |
| Other       | Unexpected response. Check the Worker and any proxy without logging request data.            |

Each new nonempty snapshot refreshes map viewers, including stationary players. One accepted empty snapshot clears markers immediately. Repeated empties are suppressed until another nonempty attempt or relay restart. There is no game-online indicator. New map viewers start empty and receive the next publication. The tracker broadcasts positions to map sockets only and does not persist them. If the game, relay or network stops, clients expire markers 20 seconds after the last received update. Background browser timers can be delayed.

## Activation and verification

1. Install the reviewed unit under `/etc/systemd/system/pz-relay.service`. Verify with `systemd-analyze verify /etc/systemd/system/pz-relay.service`. Confirm the container supports the service restrictions. Outbound HTTPS and ordinary DNS resolution must work. No listener or port forwarding is needed.
2. Once paired, run `systemctl daemon-reload` and `systemctl enable --now pz-relay.service`. It runs independently of game restarts and retries unexpected process exits. Check `systemctl is-active pz-relay` and the unit journal for the first HTTP 204. An active service alone does not prove delivery. A stale file will not produce a request.
3. Confirm an empty start, then join, move, change floor and disconnect with the map open in two browsers. Check that only the intended tracker updates. While connected, stop only the relay, verify markers expire, then start it again and confirm recovery. Recheck after the next normal game restart. Report status and timing only. Do not share raw snapshots, request paths, credentials or player data.
4. To undo, disable and stop the relay, revoke just this tracker mapping with the operator, remove its unit and credential files, reload systemd and reverse the dedicated ACL changes. Review the saved ACLs for intervening changes before restoring them. No game restart is needed to remove the relay.
