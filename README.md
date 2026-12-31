# PZ Tracker

A live wanted-items list for Project Zomboid. Create a tracker and copy its link for your group. Anyone with the link can edit that list. Tracker names are fixed after creation.

The Collection tab treats every skill book, recipe magazine and skill-training VHS outside Wanted as owned. New trackers start fully checked. Uncheck what you need to add it to Wanted, or check it to move it to Found. Clearing Found keeps those items checked. Tapes that teach two skills appear under both and count once. Use the menu beside a skill or topic to change its whole group.

The home page remembers the five most recently opened trackers in this browser's local storage. Only their IDs and names are saved. Anyone using this browser profile can reopen them. Clearing site data clears the history and leaves the shared trackers intact.

## Local setup

Use pnpm and the Node version pinned in `package.json`. The app requires no secrets.

```sh
pnpm install --frozen-lockfile
pnpm run catalog:generate
pnpm run cf:typegen
pnpm run dev
```

Open the local URL Vite prints. For a different Steam library, pass the path to the game's **media** directory when generating the catalogue.

```sh
pnpm run catalog:generate "D:/SteamLibrary/steamapps/common/ProjectZomboid/media"
```

The default path is `C:/Program Files (x86)/Steam/steamapps/common/ProjectZomboid/media`. To use a different path for all builds and releases, set `PZ_MEDIA_DIR` in the ignored `.env` file as shown in [.env.example](.env.example). A command-line path overrides that setting for one run.

Only the machine building the site needs the game. Regenerate the catalogue after game updates. Git ignores the generated manifests in `src/catalog/generated/`, the icons in `public/catalog/` and the build in `.cloudflare/`. Visitors to a deployed site can access the catalogue and icons.

## Catalogue

Individual VHS tapes use the inventory names and recording IDs from the local game's recorded media files. Search for `VHS` to browse every tape, or type a show title and episode number. Training tapes list their skills beneath the title. Try `VHS mechanics` to find tapes by skill. Each recording uses the icon and category of its home or retail tape. The two generic tape entries remain available.

The generator reads vanilla Build 42 item scripts, English item and category translations, and packed UI and world textures. It omits hidden, debug, obsolete, and placeholder entries. Multiple definitions with one identifier become one entry. Items sharing an English label remain distinct. When a translation is missing, the generator derives a readable label from the item ID and reports it. The industrial dishwasher's original sprite is missing in 42.23.0, so it uses the metal dishwasher tile.

## Live lists

Each link identifies a unique SQLite-backed Cloudflare Durable Object. Each edit is a validated server function call. The object commits the change and revision together, then broadcasts the current list over hibernating WebSockets. Each new connection receives a snapshot. Clients ignore older revisions and reconnect automatically. Editing the same note simultaneously uses the last saved value.

Adding an existing item increments its quantity up to 999 and returns it to Wanted. Checking an item moves the whole quantity to Found. Notes are optional and limited to 240 characters. Removing items and clearing Found require confirmation.

## Development checks

- Run `pnpm run validate` for type generation, migration checks, formatting checks, lint, type checking, tests and a production build.
- For changes to `src/durable/schema.ts`, run `pnpm run tracker:generate` and `pnpm run tracker:check`. Review the SQL and metadata in `drizzle-tracker/`. Pending migrations run when each Durable Object starts.

## Manual deployment

To publish on a custom hostname, set `PZ_DOMAIN` in your ignored `.env` file before building. Use the hostname alone, without a scheme or path. This disables the default Workers subdomain and preview URLs. Set it again in any new checkout used to deploy.

Pushing to GitHub never triggers a release. From a local checkout with dependencies installed and the game available, run `pnpm run deploy:check` to regenerate the catalogue, run validation and verify the production Worker and its bundled icons. This check does not upload anything.

When ready to publish, sign in with `pnpm exec cf auth login` if needed and confirm the target account with `pnpm exec cf auth whoami`. Run `pnpm run deploy` to repeat the checks and upload the verified build to the `pz-tracker` Worker. The build includes local edits and is tagged with the current Git commit. Each tracker stores its data in its own Durable Object.

After publishing, confirm the active Worker version has the expected commit tag. Open the home page, create a test tracker and check that adding an item shows its icon and updates a second tab.

## Artwork

The [highway illustration](src/highway.webp) was generated with the built-in image generation tool and converted to WebP. Inventory icons come from the local game installation.

<details>
<summary>Illustration prompt</summary>

Create original panoramic pixel art for a survival supply tracker website. Extra wide cinematic landscape, 3:1 aspect ratio. A lonely, atmospheric rural Kentucky highway in a zombie apocalypse, at a dramatic golden-orange sunset. Meticulous authentic 16-bit indie game environment art. Crisp intentional visible square pixels, clean graphic silhouettes, controlled limited dusk palette, textured clusters and subtle dithering. Eye level standing in an abandoned cracked two-lane asphalt highway, dashed yellow lines leading toward distant Appalachia hills in the center, a small glowing pale yellow setting sun in hazy bands of clouds near center. On left third: one highly detailed prominent abandoned dark rusty red 1990s station wagon askew on the roadside, rear toward viewer with roof rack and bags, overgrown grass, leaning timber telephone poles, draping sagging cables sweeping across the sky. On right third: an iconic tall rural water tower on spindly legs, behind a silhouetted old gas station with awning, dark pines and dense bushes. A few tiny menacing lone shambling zombies on the distant road. Tiny flock of crows against the sky. Cinematic, somber, eerie but beautiful. Upper sky muted smoky burnt umber, bright glowing peach/gold near horizon, shadows in charcoal with olive teal undertones, at bottom deep almost black asphalt and very dark foreground vegetation. Day's last amber highlights rim the car and tufts of grass. Scene fills frame edge to edge. All main scenic details in middle horizontal band. Pure art only. No words or letters anywhere, no signature, no text, no logos, no interface or frame.

</details>
