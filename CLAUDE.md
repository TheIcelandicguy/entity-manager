# CLAUDE.md — Entity Manager

Home Assistant custom integration, domain `entity_manager`, **v3.7.6**.
Repo `TheIcelandicguy/entity-manager`; source at `E:\entity-manager`.

An admin-only sidebar panel ("Entity Manager", `mdi:tune`) for viewing, enabling,
disabling, renaming, auditing and bulk-managing every entity across every
integration, plus device/area/label assignment and firmware updates. Built for
large installs. No Python requirements; `integration_type: service`,
`iot_class: calculated`, `config_flow: true`, `dependencies: ["frontend"]`,
minimum HA 2024.7.0.

`OVERVIEW.md` in this repo is current and was verified against source — use it
when you need more depth than this file. The unverified root docs that used to
sit beside it (STRUCTURE.md, PROJECT_SUMMARY.md, QUICKSTART.md, DEVREF.md,
INSTALL.md, cursorrules.md) were deleted on 2026-09-22; README.md covers
installation, and git history has the rest.

Before ending a session, run `python check_docs.py` and update this file.
The script checks that every path, constant, line count, test count and service
this file quotes still matches the repo, and exits 1 when one does not.

**Adding or changing a user-facing feature means updating the in-panel Help
Guide in the same PR.** It is `_showHelpGuide()` in `entity-manager-panel.js`: a
`sections` array (the table of contents) plus one `<div class="help-section"
id="help-<id>">` per entry, and the two must agree. Hint "?" buttons deep-link
with `this._sectionHint(text, 'help-<id>')` (or a `.em-hint-help` button with
`data-help-section`); the id must match a section, otherwise the click opens the
guide and silently scrolls nowhere. Between 3.1.0 and 3.6.1 the guide was never
touched and fell five releases behind, and one of its claims (Set Alias is
shared across browsers) was simply wrong.

**The Claude skill for this repo is kept here, not only on claude.ai.** It is
`.claude/skills/entity-manager-dev/SKILL.md`, which Claude Code loads from the
clone. Update it in the same PR as the change it describes, and when you cut a
release (its description quotes the version, the command count and the minimum
HA; `check_docs.py` fails when any of them is stale). claude.ai and Cowork read
their own library and nothing pushes to it. After you change the skill, run
`python build_skill.py --out "E:\skills for update claude_ai"` (Davíð's hand-off
folder) and **tell him the file is ready to upload** under Customize > Skills, then
to ask a new chat for the version. Say it in the final message of the session, not
just in a commit. `check_docs.py` warns while the copy claude.ai syncs back under
`~/.claude/skills/synced/` differs from the repo.

## Layout

All paths below are relative to the repo root. Note that `tests/` lives at the
**root**, not inside the component directory.

| Path | Responsibility |
|---|---|
| `custom_components/entity_manager/__init__.py` | 150 lines. Registers the static path `/api/entity_manager/frontend` (served with long cache headers), the WS API, voice intents, the two services, and the sidebar panel (`require_admin=True`), and installs the voice sentences
(`async_install_sentences`). The panel JS `?v=` key is `<manifest version>-<first 10 hex of the file's SHA-256>`, so any redeploy that changes the panel reaches browsers and Companion apps after an HA restart, even without a version bump. |
| `.../const.py` | `DOMAIN`, `MAX_BULK_ENTITIES = 500`, `RENAME_LOG_MAX_ENTRIES = 1000`, `VALID_ENTITY_ID = ^[a-z][a-z0-9_]*\.[a-z0-9_]+\Z`. No VERSION constant — the version lives only in `manifest.json` and `package.json`. |
| `.../websocket_api.py` | 2,936 lines. All 27 WS handlers, `async_setup_ws_api()`, and the `enable_entity()` / `disable_entity()` helpers the services reuse. |
| `.../voice_assistant.py` | Enable/Disable intent handlers and `resolve_voice_target()`, which turns what was said into an entity ID. It returns a `VoiceResolution` (entity, how it matched, the other candidates, the near misses); `_resolve_entity_id` is the thin wrapper the intents use, so the panel and intents share entity matching; routing and pipeline execution are separate checks. |
| `.../voice_sentences.py` | 168 lines. Installing the sentence files into `<config>/custom_sentences/<lang>/` and reporting on them (`sentence_status`). Kept out of `__init__` because `websocket_api` reads the same files and cannot import `__init__` without a cycle. |
| `.../rename_log.py` | The server-side rename ledger. `RenameLog` listens for HA's `entity_registry_updated` event (the one with `old_entity_id`, fired for a rename from any source: this panel, HA's UI, an integration) and keeps the newest 1,000 renames in `.storage/entity_manager_renames` (timestamp, old ID, new ID, and the admin only for a rename made through `rename_entity`: HA's registry event carries no user, so `rename_entity` calls `expect()` first and any other rename is logged with none), saved 10 s after the last one. `now_called()` follows a dead ID through later renames. Started in `async_setup_entry`, flushed on unload, found through `get_rename_log(hass)`. The file is in `_STORAGE_REPORT_SKIP`, so the manual-references report ignores it. |
| `.../sentences/en/entity_manager.yaml` | Voice sentences, copied into `<config>/custom_sentences/en/` at startup. Inside the component, because only that directory is deployed. |
| `.../config_flow.py` | Single step, unique-ID guarded, no options flow. |
| `.../frontend/entity-manager-panel.js` | 19,940 lines. The whole UI as one `EntityManagerPanel extends HTMLElement`. |
| `.../frontend/entity-manager-panel.css` | 8,001 lines, all `--em-*` variables. |
| `tests/` | Python tests: `test_const.py`, `test_websocket_api.py`, `test_voice_assistant.py`, `test_rename_log.py`, `conftest.py`. |
| `.../frontend/tests/` | Vitest specs + `vitest.setup.js`. |
| `deploy.ps1` | Thin wrapper over `E:\tools\deploy-to-ha.ps1` (see Deploy). No `sync-to-ha.ps1` helper is checked in; that old name is still used locally on this machine only. |
| `check_docs.py` | Verifies this file against the repo. Run it before ending a session. |
| `build_skill.py` | Zips the skill under `.claude/skills/` into `dist-skill/<name>.skill` (gitignored) for upload to claude.ai. |
| `ruff.toml` | Pins Ruff lint rules (E4, E7, E9, F, plus bugbear and import sorting; tests are exempt from the last two) so CI does not inherit widened future defaults. |
| `mypy.ini` | Mypy settings (missing third-party imports are ignored), so a local run and CI agree. |

## Architecture

```
entity-manager-panel.js  --this.hass.callWS-->  websocket_api.py  -->  HA registries
```

- The panel talks to the backend **only** over HA's WebSocket bus. There is no
  HTTP view and no REST endpoint.
- All 27 commands are named `entity_manager/<name>` and carry **both**
  `@websocket_api.require_admin` and `@websocket_api.async_response` (27/27 in
  source). The panel itself is `require_admin=True`. Every command reads or
  writes registry data, so a handler missing either decorator is a security hole.
- `async_setup_ws_api()` is the single registration point. A handler that isn't
  registered there silently does not exist.
- Registry writes happen in `websocket_api.py` (`er.async_get` / `dr.async_get`)
  and in `voice_assistant.py`. Nowhere else.
- The frontend uses **native** HA WS APIs for anything HA already exposes:
  `config/{area,floor,device,entity,label}_registry/list|update`,
  `history/history_during_period`, `homeassistant/expose_entity[/list]`,
  `assist_pipeline/pipeline/list`, and services like `update.install` /
  `button.press`. Custom `entity_manager/*` commands are reserved for what HA
  does not expose cleanly — the grouped entity tree, YAML rewriting, recorder
  queries, HACS scanning, config-entry health. Do not add a command that
  duplicates a native API.

### The 27 commands

Read: `get_disabled_entities` (`state` = disabled|enabled|all), `export_states`,
`get_automations`, `get_template_sensors`, `get_entity_details`,
`get_config_entry_health`, `get_areas_and_floors`, `get_last_activity`
(optional `entity_ids`; recorder query), `list_hacs_items`,
`resolve_voice_target` (`phrase`; what the voice intents would make of it,
writing nothing), `get_voice_status` (sentence files, registered intents),
`get_broken_references` (entity IDs referenced in config that exist in
neither the entity registry nor the state machine, each with a `reason` when
the registry still remembers why it's gone, a `now_called` when the rename log
shows where it went and that ID exists, and a `target` identifying which
item to pass to `remove_broken_reference`; writes nothing), `get_rename_log`
(optional `limit`, 1–1000, default 100; the newest renames first, each with the
admin's name, whether the new ID `exists` and whether renaming it back is
possible, `can_undo`; writes nothing).

Write: `enable_entity`, `disable_entity`, `bulk_enable`, `bulk_disable`
(`entity_ids`, 1–500), `rename_entity` (`old_entity_id`, `new_entity_id`),
`update_entity_display_name` (`entity_id`, optional `name`; null clears),
`remove_entity`, `assign_entity_device`, `unassign_entity_device`,
`import_entity_states` (`entities`, 1–500), `update_yaml_references`
(`old_entity_id`, `new_entity_id`, `dry_run`), `register_template`,
`reinstall_voice_sentences` (optional `force`; overwrites an edited copy),
`remove_broken_reference` (`source`, `target`, `entity_id`; see Unusual bits —
refuses with a `message` wherever deletion isn't structurally unambiguous).

Only two HA services exist: `entity_manager.enable_entity` and
`entity_manager.disable_entity`. They share an admin gate in `__init__.py` that
mirrors `require_admin`; calls with no `context.user_id` (system-initiated) are
allowed. Everything else is WebSocket-only.

### Unusual bits

- Bulk ops go through `_bulk_toggle()`, which handles each entity individually
  and returns `{"success": [...], "failed": [...]}`. The panel depends on that
  split for accurate toasts and undo — do not collapse it to a boolean.
- `update_yaml_references` and `register_template` do regex text replacement over
  YAML config files, not semantic YAML parsing. They skip `secrets.yaml` and the
  dirs `custom_components`, `.storage`, `deps`, `tts`, `__pycache__`, `backups`, `snapshots`,
  `www`, `.git`, and write a `<file>.em-bak` beside every file they modify (a later
  edit gets `<file>.em-bak-<UTC stamp>`, so the first backup survives; the new text is
  written to a temp file and swapped in, CRLF and BOM are kept, and a symlink out of
  the config dir is refused — all in `_write_yaml_text`). The three handlers that
  rewrite config (`update_yaml_references`, `remove_broken_reference`,
  `register_template`) run one at a time under `_serialised`. Keep
  all three guards in any change to that path. Only `update_yaml_references`
  takes `dry_run`; `register_template` has no preview mode.
- `update_yaml_references` takes one `old_entity_id`/`new_entity_id` pair or a
  `renames` list (≤500). `_Rewriter` matches every entity-ID token in one regex
  pass and looks it up in the old→new table, so big batches stay linear and
  swaps cannot chain. `_TOKEN`'s trailing boundary also excludes `*` and `?` —
  found live on the house: an `entity_id: "binary_sensor.shelly*cloud"`
  auto-entities glob filter was misread as a literal, complete reference to a
  dead `binary_sensor.shelly`, which both the scanner (falsely flagged as
  broken) and the rewriter (would corrupt the glob, if an entity literally
  named `binary_sensor.shelly` were ever renamed) shared the same tokenizer
  for. A real entity ID can never be followed by a wildcard character, so the
  exclusion only rejects false matches, never hides a real one. Besides YAML
  it rewrites **storage-mode dashboards**
  (`async_load` / `async_save`), **config entry data/options**
  (`async_update_entry` — UI helpers keep their source entity there),
  **persons** (`device_trackers`), **Assist pipelines**
  (`async_update_pipeline`) and the **Energy dashboard preferences**
  (`async_get_manager` → `manager.async_update`, only the three keys
  `EnergyManager.async_update` merges) through HA's APIs — never by editing
  `.storage` on disk, which HA would overwrite from memory, so no HA stop is
  needed. Each gets
  a JSON backup under `.storage/entity_manager_backups/`. After a YAML write it
  reloads `automation`, `script`, `scene`, `template`. Integration Stores in
  `.storage` and files under `custom_components` are only **reported** in
  `manual_references` (`_STORAGE_REPORT_SKIP` filters registries, caches and
  credentials).
- `get_broken_references` is the scanning half of the **Broken References**
  card in Cleanup & Health; the card also offers Remove and Update actions
  (below), but the scan itself writes nothing. It scans the same six sources
  (YAML, storage dashboards, config entries, persons, Assist pipelines,
  Energy preferences) for entity-ID-shaped tokens via `_Rewriter._TOKEN`, but
  reports instead of rewriting — never touches disk or calls any HA write
  API. A token only counts as broken when its domain belongs to at least one
  entity that still exists somewhere (registry or state machine); otherwise a
  `word.word` string the same loose token shape also matches (a Jinja filter,
  a Python attribute access) would be a false positive. That also means a
  domain with zero surviving entities anywhere in the house is invisible to
  this scan — a known gap, not a bug. Each broken ID carries a `reason` when
  the registry's `deleted_entities` still remembers it: a record with no
  config entry (or whose config entry is gone) means the owning integration
  was removed; one whose config entry is still configured means the entity
  itself was removed — manually, or the device stopped providing it — while
  the integration stayed. HA purges a removed-integration record after 30
  days (`ORPHANED_ENTITY_KEEP_SECONDS`); a still-configured one is kept
  indefinitely. `reason` is `null` once purged, or for anything gone before
  this registry mechanism saw it. Each source group also carries a `target`
  (the file path, dashboard `url_path`, config entry ID, person ID or
  pipeline ID — `energy` has none, it's a singleton) identifying exactly
  which item a `remove_broken_reference` call should act on. The YAML scan
  blanks comments first (`_blank_yaml_comments`, offsets preserved): an ID in
  a commented-out card or a note is not a reference. A `#` counts only at line
  start or after whitespace and outside quotes; block-scalar lines (`key: |` /
  `>`) and Jinja's `#}` are left alone, and where the per-line quote tracking
  is unsure it keeps the text, so the failure mode is a commented ID still
  reported, never a real reference hidden. Scanner-only — a rename still
  rewrites IDs inside comments. The scanner also
  excludes a `service:`/`perform_action:`/`action:`/`trigger:` call target
  (`light.turn_on`, `notify.mobile_app_<device>`, …) — same `domain.name`
  shape as an entity ID, never one. `action:` is in that list because HA
  2024.10 renamed each automation/script step's service-call key from
  `service:` to `action:` — Davíð's own automations and scripts config both
  use the new form, so the `service:`/`perform_action:`-only version of this
  fix left every step's call target still flagged. Safe for the *older*
  Lovelace `tap_action:` dialect `action` is also overloaded for (`{action:
  "toggle", service: "light.turn_on"}`): there `action` only ever holds a
  short dispatch-type string, never a dotted value, so it was never going to
  match this token shape anyway — the real target lives under the sibling
  `service`/`perform_action` key, already excluded. Structural sources
  (dashboards, config entries) skip it by the dict key in `_tokens_in_obj`;
  YAML has no structure to key off, so `_yaml_tokens()` checks by text
  position instead — a 40-char lookback from each token requiring the key to
  start right after a real delimiter, so an unrelated key that merely ends in
  "...service" can't match. This is scanner-only: `_replace_in_obj` (the
  actual rewrite) only ever substitutes a token that is an exact key in that
  rename's own mapping, and nobody renames an entity to or from a literal
  service name, so it needed no change.
- The card's **Remove** button calls `remove_broken_reference` (`source`,
  `target`, `entity_id`). It only deletes where that's structurally
  unambiguous: a matching list item, or — via `_prune_entity`, a
  `_replace_in_obj`-shaped recursive walker that deletes instead of
  substituting — a whole single-entity dict dropped from a list in one unit
  (a dashboard card, an Energy flow entry) when checking the dict's own
  *direct* field values only, so a card whose `entities` sub-list merely
  *contains* the ID is pruned, not dropped wholesale. YAML gets its own
  text-based `_remove_yaml_list_entry` instead of `_prune_entity`, since
  blind substitution on arbitrary YAML risks corrupting it: it only deletes
  a standalone `- id` block-list line or one element of an inline
  `[a, id, b]` flow-list. Anywhere the ID sits in a bare scalar field — a
  config entry's only required field, a value inside a template string —
  nothing is touched and the result comes back `removed: false` with a
  `message` explaining why, rather than guessing at a destructive edit that
  could break the owning integration worse than the dangling reference
  already does. Every real removal writes a backup first via the same
  `.storage/entity_manager_backups/` mechanism `update_yaml_references` uses.
  The **Update…** button is not a separate command — it just calls
  `update_yaml_references` with the broken ID as `old_entity_id`, same as a
  rename, which is why it repoints every occurrence of that ID at once
  rather than only the one row clicked. Rows are `notClickable` (the normal
  Entity Details dialog needs `get_entity_details`, which fails for an ID
  that doesn't exist) but still open their own
  `_showBrokenReferenceDetailsDialog` on click, showing every place that
  same ID turns up broken across the whole scan, each with its `reason` —
  since the scan is already in memory client-side, this is a client-side
  cross-reference, not another WS round-trip. Every row (inline or in that
  dialog) also gets an **Open…** button when `_brokenRefOpenPath()` knows an
  in-app page for its source — a dashboard's own `url_path` (a top-level
  route, *not* nested under `/lovelace/`), `/config/integrations/integration/
  <domain>#config_entry=<id>` (domain parsed from the source's own `label`,
  since it never contains whitespace), `/config/person/edit/<id>`,
  `/config/energy`, or the Assist pipelines list (pipelines have no stable
  per-id route). YAML gets no Open button — HA has no built-in file viewer.
  For a dashboard source, `_navigateTo(path, entityId)` then calls `_flashBrokenReference()`,
  which waits 10 s for slow cards (cameras, calendars) to settle, then backs off and polls up to 40 s more, inside `ha-panel-lovelace` only, for Lovelace's
  `hui-warning` / `hui-warning-element` placeholders. HA doesn't print the ID in them, so
  `_warningIsFor()` walks up through shadow-root hosts to the row or card whose
  `_config.entity` names it (a singular `entity` only — an entities card's list would claim
  every placeholder inside it). It pulses and scrolls to those; if placeholders exist but
  none can be tied to the ID for 8 s it flashes them all without scrolling and says so, and
  if none appear it toasts that the entity may be on another tab. `trigger:` is excluded
  like `action:` —
  `trigger: button.pressed` is a trigger platform, not an entity.
  Navigation is a direct `history.pushState` + `location-changed` dispatch
  (`_navigateTo()`), not the delegated `data-open-path` handling some dialogs
  wire, since this needs to work from both the inline Cleanup & Health view
  and a plain dialog. `_showEntityPickerDialog` (Update…'s picker) pre-fills
  its search with `_suggestReplacementEntity()`'s best guess — same domain,
  word-overlap against object_id and friendly_name — when one clears the
  60% bar Voice's own near-miss matching uses; the matching row is also
  highlighted, and the search can be cleared to browse everything.
- `rename_entity` only touches the entity registry. The panel rewrites
  references itself via `_updateReferences()` after every rename path: the bulk
  rename queue (dry-run preview → renames → one update for the successes), the
  single-rename dialog (`_renameWithReferences`) and undo/redo of a rename.
  Before 3.2.0 no rename path wrote references at all.
- Bulk rename has **Import CSV / Export CSV** (`old_entity_id,new_entity_id,display_name`).
  Import is frontend-only: `_pickFile` → `_readImportText` → `_parseCsv` (quotes, BOM, `;` or `sep=`) →
  `_validateRenameCsv` → a summary dialog → rows land in the normal queue, so the
  reference preview and undo apply unchanged. Rows targeting an ID already in use
  are rejected, which rules out swaps and chains. Display names are set after the
  renames, through `update_entity_display_name`, with a `display_name_change` undo step.
- **Files in and out go through three helpers so they work in the Companion
  apps.** `_pickFile(onFile)` opens a file input with **no `accept` filter** —
  Android's picker greyed out a real CSV in OneDrive under `.csv,text/csv` — and
  keeps it in the page until the picker closes. `_readImportText(file)` refuses
  files over 5 MB, Excel workbooks and other binary files with a message, and
  reads non-UTF-8 text as Windows-1252 (Excel's plain "CSV" type).
  `_downloadFile(blob, name)` mirrors HA's own `fileDownload`: an attached
  `<a target=_blank download>`, and the blob URL is revoked after 10 s because
  the Android app fetches it asynchronously. Use these for any new import or
  export; do not create detached inputs or revoke a blob URL straight away.
- Bulk Rename's phone/tablet rules sit at the end of its CSS section. The width
  rules are **container queries** on `.em-bulk-rename-view` (`em-brv`: ≤900,
  ≤680, ≤480 px), because on a tablet the EM sidebar leaves the view
  phone-narrow while the viewport is not; touch sizing is `pointer: coarse`.
  The banner buttons use the `brv-banner-btn` classes, not inline styles, so
  those rules can reach them.
- A release bumps **four** places: `manifest.json`, `package.json` (+ lock, via
  `npm version`), the README badge, and `EM_VERSION` at the top of
  `entity-manager-panel.js` — the panel prints that constant in its header when
  the panel config carries no version. `check_docs.py` now fails on a stale one.
- **Dead Devices** (a section of the Cleanup card) lists devices still in the
  registry whose every enabled entity with a state is `unavailable`, and has
  been for `EM_DEAD_DEVICE_DAYS` (7). Frontend-only: `_deadDeviceCandidates()`
  reads `this.data` and live states, `_computeDeadDevices()` dates each one
  from the recorder through `_unavailableSince` — a device is down since its
  *last* entity dropped. Where the recorder has nothing it falls back to the
  live `last_changed`, which a restart resets, so the only mistake it can make
  is leaving a device out. **Keep** hides one for 30 days (`em-dead-device-kept`).
  **Remove…** follows `_deviceRemovalPlan()`: when the device is the only one
  its single config entry has, the entry is deleted (`DELETE
  config/config_entries/entry/<id>` through `hass.callApi` — the one REST call
  in the panel, because HA has no WebSocket command for it); otherwise the
  device is removed with native `config/device_registry/remove_config_entry`,
  and only when every entry reports `supports_remove_device`. Anything else
  gets no button. It never removes just the entities: a loaded integration
  would recreate them. Not undoable, and not on the undo stack.
- The **Duplicate Names** card in Cleanup & Health finds entities whose displayed
  name repeats their device name — HA composes `<device> <entity>` when
  `has_entity_name` is set, and several integrations already put the device name
  in the entity name. Detection is frontend-only from
  `config/{entity,device}_registry/list`; matching is whole-word and
  accent-folded (`_nameWords` mirrors `_folded_form` in `voice_assistant.py`),
  because a substring test flags "Back" inside "Backpack". The fix **sets** the
  whole intended name (`<device> <remainder>`) via `update_entity_display_name`.
  Two HA rules make that the right shape: clearing the name falls back to the
  bad `original_name`, and a display name is used **verbatim** — HA prepends the
  device name only when no display name is set
  (`_async_get_full_entity_name_generic`), so setting just "power" would read as
  "Power" with the device lost. Entities whose own name *is* the
  device name, and devices carrying another device's name, are reported only.
  A third section compares each **integration entry title** with its device:
  HA titles an entry when the integration is first added and never revisits it,
  so 58 of 71 Shelly entries here still read the name their device had on setup
  day. Retitling goes through native `config_entries/update`, and only when the
  entry owns exactly one device — with several, the name is a judgement call.
- The **Voice** view (sidebar Actions and the stats-nav tile, both reaching
  `_openView('voice')` → `_renderVoiceView`) has four tabs, and
  the reason it exists is that HA's own UI does these badly or not at all.
  **Test a phrase** calls `resolve_voice_target` and writes nothing; it reports
  routing and resolution *separately*, because a name can resolve perfectly
  while the wording never reaches Entity Manager — "entity" is the word that
  routes. A miss lists the near misses with the share of spoken words they
  matched, against the 60% `_MIN_WORD_MATCH` bar. **Aliases** writes HA's
  registry `aliases` through native `config/entity_registry/update`; the
  suggestion comes from `_suggestVoiceAlias`, an Icelandic→English word table
  (`EntityManagerPanel.VOICE_WORDS`) over `_voiceFolded`, which mirrors
  `_folded_form` in `voice_assistant.py`. This is the practical fix for an
  English recogniser hearing "Skrifstofa" as "screen Store". **Status** shows
  the sentence file, the registered intents and every pipeline, warning when
  one cannot work — speech-to-phrase only transcribes sentences it was given in
  advance, so the wildcard slot can never be filled there. **Exposure**
  bulk-toggles `homeassistant/expose_entity`. Note the panel's older
  `em-entity-aliases` localStorage feature is a *display* nickname and has
  nothing to do with these; voice code is named `_voice*` to keep them apart.
- The **Suggestions** view rebuilds from fresh data after every assign/apply, so
  `_refreshSuggestionsKeepingState()` snapshots which groups are open (keyed by
  header path, with `(N)` counts stripped), the scroll position and the search
  text, and restores them on the new render. Use it, not `_refreshView()`, for
  any action inside that view. Area, Naming and Label sections each have a
  **Select all** and **Ignore Selected** bar. Ignoring writes `area:<deviceId>`,
  `naming:<entityId>` or `label:<name>` keys to `_ignoredSugKeys` (localStorage
  `em-ignored-suggestions`, per browser) and removes the rows from the DOM
  without a re-render, so open groups and scroll stay put; `refreshSugCounts`
  then recounts the header counts, the "Found N" line and the cached tile
  count from the DOM. Select all, the counts and the bulk actions cover only
  rows the search box has not hidden (`pickBoxes`). View ignored /
  Restore read the same keys. Label cards carry their own `em-label-ignore-cb`
  because their inner checkboxes choose what **Apply** assigns, not what is
  ignored.
- Frontend mutations call `_pushUndoAction({...})` to record reversible state
  once the command has succeeded, so a failed command leaves no undo step. Undo/redo is 50 steps, persisted to
  `localStorage`. `remove_entity` is deliberately undo-exempt.
- All colour comes from `--em-*` CSS variables, never HA theme variables
  directly, so the theme engine can override light/dark correctly.
- **Header filter pills.** The Categories / Hardware / Areas / Labels counts in
  an integration or device header are buttons: clicking one filters that
  header's devices and entities. A header holds a *list* of filters — same kind
  OR'd, different kinds AND'd (`_pillMatchesAll`) — persisted per browser under
  `em-intg-pill-filters` and `em-device-pill-filters`, and validated on load so
  junk in storage cannot break the panel. Pills count entities everywhere,
  Hardware keeping its device count in the tooltip. With pills active the ⋯ menu
  can Select, Enable or Disable exactly what they show, and a banner above the
  list says how many are active, because a filter that outlives a reload must
  never look like missing data.
- **Renaming a device** (the Device button in Bulk Rename) writes only the
  device's `name_by_user` and puts its entity changes in the rename queue.
  Entity IDs carry references, and the queue already owns the dry-run preview,
  the reference update, per-entity failures and undo — a second path writing IDs
  directly is how the Energy dashboard broke before 3.4.0. It matches entity IDs
  against every name the device has had this session and, failing that, the
  prefix its IDs share, because a device renamed twice no longer matches its own
  entity IDs until the queue runs.
- Browser preferences and local display nicknames live under `em-*` `localStorage` keys, with three
  legacy camelCase holdouts (`em_undoStack`, `em_redoStack`,
  `em_lastActivityCache`). These are per-browser and never synced. Voice aliases and exposure settings
  are stored in HA and shared across browsers.

### Voice behaviour and verification limits

EM voice commands change the entity registry's enabled/disabled setting. They do
not turn a light on or off. In Assist, use "disable entity desk lamp" or
"enable entity desk lamp" with an admin user context. A voice satellite without
that context is refused. The shipped sentences are English.

Voice aliases use HA's entity-registry aliases, shared with its built-in Assist
agent. For normal commands such as "turn on desk lamp", the entity must also be
enabled and exposed to Assist. EM's registry commands can resolve disabled and
unexposed entities. Google exposure does not make EM's custom intents available
through Google Assistant.

The phrase tester checks EM wording and entity resolution only; it does not run
HA's built-in intents, speech recognition, or a complete Assist pipeline. Its
routing check recognises the literal openings in the shipped sentences; it is
not a full parser for arbitrary custom sentence syntax. Pipeline warnings flag
speech-to-phrase, missing speech-to-text and non-English language settings; they
do not verify that a chosen conversation agent will forward custom intents.

The 23 September live check added one registry alias and verified both EM
resolution and a built-in Assist state query immediately, without a restart or
conversation reload. It did not exercise spoken audio or switch a device.
The legacy browser-local display alias feature remains separate.
Exposure displays Assist and Google status; its bulk buttons update Assist only.
Suggested alias batches ask for confirmation with a count. Exposure changes
confirm the selected count, reject selections above 500, and block duplicate
submissions while pending. Failed writes keep the selection and do not create
an undo entry. Status explains the admin-user and satellite limitations.

## Tests and lint

Run from the repo root:

```
npm test                                                  # vitest run
npm run test:watch
npm run lint                                              # eslint .
npx eslint custom_components/entity_manager/frontend/     # what CI runs
ruff check custom_components/
ruff format --check custom_components/
mypy custom_components/entity_manager --ignore-missing-imports
node --check custom_components/entity_manager/frontend/entity-manager-panel.js
bandit -r custom_components/ --severity-level medium
pytest tests/ -v --tb=short                               # CI only — see below
```

- **`pytest` does not run on this machine.** Home Assistant does not support
  Windows: its own runner module imports `fcntl` and `resource`
  unconditionally, so collection dies before the first test, and stubbing those
  only gets as far as HA's event loop policy, which expects a Unix loop.
  DAVIDPC has Python 3.14 only, so use the Linux Python 3.12 CI job for this checkout's Python tests.
  A compatible Linux development environment can also run them. Run the local
  frontend, lint and type checks before pushing, then inspect the real Python
  CI result; the Python 3.11 and E2E jobs are placeholders.
- `pytest.ini` sets `asyncio_mode = auto`.
- Vitest uses jsdom with `testTransformMode: { ssr: ['**/*'] }` — without it the
  setup file's `node:fs` import is stubbed and every run fails with
  "fileURLToPath is not a function". Config in `vitest.config.js`, specs matched at
  `custom_components/entity_manager/frontend/tests/**/*.test.js`.
- CI is `.github/workflows/ci.yml`, on PRs and pushes to `main`, Python 3.12 with
  `pytest-homeassistant-custom-component`. `ruff format --check` fails the build
  on formatting alone, so run ruff and mypy before pushing. The
  "Python Tests (3.11)" job is a deliberate no-op and the E2E job is a
  placeholder — no Playwright tests exist. Both are required checks in the
  repository ruleset, so deleting either job blocks every merge until the ruleset
  is edited. The "frontend-tests" job runs `node --check` on the panel and then
  `npm test`.

## Deploy

```
.\deploy.ps1
.\deploy.ps1 -DryRun    # show what would change, write nothing
```

The checked-in wrapper is a thin wrapper over `E:\tools\deploy-to-ha.ps1`,
shared by every integration on this machine. No `sync-to-ha.ps1` script is in
the repo; a local gitignored helper with that name points at the same
underlying script for muscle memory and old permission lists. It copies
`custom_components\entity_manager` →
`Z:\custom_components\entity_manager` with `robocopy /E /R:2 /W:2` (`/E`,
never `/MIR`), excluding the dirs `__pycache__`, `.git`, `.claude`, `.venv`,
`tests` and the files `*.pyc`, `*.pyo`, `test_*.py` plus local settings files.
Before copying it refuses to run unless `Z:\configuration.yaml` exists and
warns about anything on `Z:` that is newer than its `E:` counterpart (a hand
edit on the HA side about to be overwritten); afterwards it lists files on
`Z:` that the repo no longer has and fails if the deployed `manifest.json`
version does not match the source. Robocopy exit codes 0–7 are success (1 =
files copied); only ≥8 is a failure. The pre-2026-08-30 standalone script the
wrappers replaced is kept locally as sync-to-ha.ps1.bak-2026-08-30; it is
gitignored along with sync-to-ha.ps1 itself, so neither is in the repo.

- **Python changes need an HA restart; frontend-only changes need only a hard
  browser refresh.** Getting this backwards is the usual reason a change looks
  like it did not apply.
- `/E` never deletes, so a module you delete from the repo stays on `Z:`,
  still importable, until you remove it by hand — the deploy output names it.
  Never edit under `Z:\custom_components\entity_manager` directly; the next
  deploy overwrites it and the edit was never in git.
- `/R:2 /W:2` matters: robocopy's default is a million retries at 30 s, so a
  file HA holds open becomes a hang rather than an error. If the copy fails on a
  lock, restart HA and re-run.

## Gotchas

- The HACS release zip (`.github/workflows/release-asset.yml`) is built from
  the component directory and excludes `__pycache__`, `*.pyc`, `*.pyo`,
  every `tests/` folder (including `frontend/tests/`), `test_*.py` and
  `.claude/`. Anything else in `custom_components/entity_manager/` ships to
  every user, so keep local tooling out of it.
- **There is no `Z:\CLAUDE.md` any more.** Until 2026-09-10 a Jan–Feb 2026 copy
  of this repo's docs sat loose in the Home Assistant config root (CLAUDE.md,
  README.md, INSTALL.md, STRUCTURE.md, PROJECT_SUMMARY.md, QUICKSTART.md,
  CHANGELOG.md, CHANGES.md, info.md, cursorrules.md, CODE_OF_CONDUCT.md,
  eslint.config.js, sentences\). They were archived in
  `_from_Z/` (commit `20b0034`) and removed from the tree on 2026-09-18; git
  history still has them. If any of them reappear on `Z:`, something is copying
  the repo root instead of `custom_components\entity_manager`.
- The pre-2026-08-30 version of this file is in git history at commit
  `656230b`, not in the working tree. It contradicted itself on the version and
  documented wrong parameter names for `rename_entity`,
  `update_entity_display_name`, `get_last_activity` and `import_entity_states`.
  Do not reintroduce anything from it without checking source.
- Version bumps must touch both `manifest.json` and `package.json`.
- `VALID_ENTITY_ID` is stricter than it looks — the domain must start with a
  letter, not an underscore. Validate against it before any registry write.
- `remove_entity` is irreversible, and YAML-defined entities can return on the
  next HA restart.
- **Voice sentences only work from `<config>/custom_sentences/<lang>/`.** HA's
  conversation agent reads nowhere else and gives integrations no way to
  register their own, so `async_install_sentences` (in `voice_sentences.py`)
  copies the shipped file there on setup and calls `conversation.reload` when
  it changed. The Voice view's reinstall button runs the same code, and its
  `force` flag is the only thing that overwrites an edited copy. A copy whose first line
  is no longer `SENTENCE_MARKER` counts as user-edited and is never overwritten.
  The sentences use a **wildcard** slot, not HA's built-in `{name}` list: that
  list is built from exposed entities, and a disabled entity has no state, so it
  could never match the entities these intents exist for. `_resolve_entity_id`
  matches exact → substring → word by word (`_MIN_WORD_MATCH`, closest name
  wins), over name, original_name, object ID and **aliases**, each name scored
  separately. Verified on live HA 2026.9.3; a voice request with no user context
  is refused, so a Voice satellite cannot use these intents, and Google
  Assistant never reaches them at all — it maps exposed entities to traits and
  never consults the conversation agent.
- `strings.json` and `translations/en.json` hold the same text (`check_docs.py`
  fails when they differ); there is no options flow, so neither has `options`.
