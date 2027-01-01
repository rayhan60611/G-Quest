# Local data and optional research interactions

The app works offline without joining a study. The shipped build has no approved protocol. Collection and export are locked even if an old database contains consent. No live survey, analytics service or research upload is connected. Separately, the optional online recommendation request is disabled in the currently configured EAS `preview` build profile (`eas.json` sets `EXPO_PUBLIC_ONLINE_RECOMMENDATIONS` to `"false"`). See [local-data-and-persistence.md](local-data-and-persistence.md) for what a build with it enabled could send.

## Controls

Open Profile → Privacy and data. A future reviewed build must supply an approved protocol version, participant notice, permitted features and export permission in lib/researchProtocol.ts. Confirm study purpose, oversight, retention period, withdrawal process, export recipients and access controls before release. A new protocol version requires new consent. Participation defaults to off. A participant must explicitly agree after seeing the notice.

Withdrawal deletes local research events, opportunities and the consent record, leaving ordinary profile, points and gameplay intact. Rejoining creates a fresh random pseudonym. Full reset also clears profile and photo data, assessment and migration backups, local activity history, participation, GreenPoints and settings. SQLite deletion and initialization are transactional. The obsolete AsyncStorage entry is removed first, outside SQLite, after successful migration. A failure there aborts reset. A migration marker prevents accidental reimport. A fresh local avatar is generated.

## Storage and semantics

The research tables were added in SQLite schema version 6 (the current schema is version 11) and are created without backfilling past activity. The research export format has its own version, schema v1 (the `schemaVersion` field of the export JSON). It is unrelated to the SQLite schema version. Research identifiers use independent 128-bit SQLite randomblob identifiers. research_consent stores a participant pseudonym, protocol version and UTC consent timestamp. research_opportunity stores one opportunity per participant, challenge and local calendar day. Its first displayed source and approved inputs stay fixed through rerenders and later edits. The local participation ID links a recommended join to gameplay and stays out of exports. research_event stores unique event IDs, UTC timestamps and one event of each kind per opportunity.

- Home, Explore and Completed track cards on the focused foreground screen. At least half the available card area must intersect the viewport. An explicit open or skip also establishes display. This is a visibility proxy, not evidence that a participant read the card.
- Exposure can lead to explicit skip or acceptance. Acceptance means a new join from that recommendation. A library join or a resumed quest does not establish acceptance. Start and completion follow the persisted participation. Events for these transitions share the gameplay transaction.
- Skip today on Explore hides that suggestion for the local day. The gameplay skip is stored as the persisted status of that action in today's recommendation round. It is saved locally regardless of research consent, and it survives a restart. After a restart the suggestion stays hidden because the round status is skipped, not because of the in-memory research skipped list, which is rebuilt only from research events and is empty without consent. A research skip event is recorded only when an approved protocol exists, valid research consent is stored for that protocol version, and the challenge and day are eligible. Missing activity, expired opportunities and missing events are unknown outcomes. Never infer rejection or failure. Survey difficulty labels are separate and absent.
- The allowlist can include daily minutes and whether the corresponding habit was disclosed as practiced. Unknown or withheld habits remain null. No feature is approved in this build. No reason strings, free text, demographics, photos, names, email, credentials or other profile identifiers are exported.

## Integrity and open items

- Each opportunity allows one event per kind and enforces the order exposure, then acceptance or skip, then start, then completion or failure. A skipped opportunity cannot be accepted. Repeated displays or skips add nothing. Tests: `lib/researchSkip.test.mjs`, `lib/research.test.mjs`.
- Without consent no research row is written, while the round skip itself still persists.
- A failure event is logged once when an accepted challenge passes its persisted seven-day deadline without completion. It follows acceptance or start, never follows a skip or a completion, and is distinct from a skip. A challenge with no recorded outcome stays unknown and is not treated as a failure. The deadline and the failure itself are stored locally whether or not research is on. See [local-data-and-persistence.md](local-data-and-persistence.md).
- Not implemented and not required for these tasks: an optional feedback event and a delete-records-but-keep-consent action.
- Consent for a different protocol version does not count. Collection and export stay off. Consenting again to the current version deletes the earlier events and starts a new pseudonym (tested in `lib/researchExportSample.test.mjs`).
- Blocked pending approval: the research protocol (GQUEST-55), and a reviewed export schema usable by GQUEST-28, whose contract is survey based.

## Requirements for the GQUEST-55 protocol: multi-day attempts

These are requirements for the protocol to describe. Nothing here is approved, and production collection and export stay disabled while `approvedProtocol` is null.

- An accepted challenge is one seven-day attempt and can be completed on any day of that period. The time between its acceptance and completion events can therefore span several local days. Analysis must not assume that they fall on the same day.
- Events are keyed to the participation. Each attempt has at most one acceptance, one start, and one completion or one failure, and the order within a journey is unchanged.
- Accepting an attempt that is already open adds no second acceptance. A later exposure of that challenge stays an exposure only.
- A failed attempt is kept, and an immediate retry is a new attempt with its own exposure and journey. Its events are separate from the failed attempt's.
- A skip is a different outcome and never becomes a failure. Failure applies only to an accepted attempt.
- Several check-ins on one local day are allowed and are not exported as separate events. Only start, completion and failure are logged.

## Sample export and schema

`docs/samples/research-export-sample.json` was produced by the real export module from synthetic data under a synthetic protocol (`synthetic-sample-v1`). It holds one completed journey, one skip and one exposure with no recorded outcome. `docs/research-export.schema.json` describes the format. It is **proposed and not approved**. `lib/researchExportSample.test.mjs` generates a fresh export, validates it against the schema, and checks the committed sample has the same shape. The export folder flow is `lib/saveResearchExport.ts`, tested with a stand-in folder (the folder is chosen first, and nothing is written when the picker is cancelled or export is locked). The native picker itself has not been tested on a device.

GQUEST-28 compatibility is **not established**. The preprocessing contract in `ml/README.md` takes survey-based records and states that research events, identifiers and timestamps are excluded. This export therefore cannot feed that pipeline without a new, agreed contract.

The optional feedback event named in the Jira text is not implemented, because no reviewed schema or protocol defines it.

## Manual offline export

When protocol and consent permit, explicitly confirm Export research JSON and choose a trusted local folder in the native directory picker. Avoid shared or cloud-backed locations. There is no automatic export. Web file export is disabled. A JSON document contains schemaVersion, protocolVersion and events. This illustrative record uses synthetic values only.

```json
{"schemaVersion":1,"protocolVersion":"synthetic-v1","events":[{"participantId":"11111111111111111111111111111111","opportunityId":"22222222222222222222222222222222","eventId":"33333333333333333333333333333333","challengeId":"plant-based-meal","type":"exposure","timestamp":"2026-12-18T12:00:00.000Z","source":"rules","features":{"minutes":15}}]}
```

Local gameplay contains personal information and shares a database with these pseudonymous rows. Timestamps, repeated patterns and the local participation link can enable identification. There is no app-level database encryption or guaranteed forensic erasure. Reset cannot remove exported files, device backups, original photos or third-party copies. Delete exported copies separately. Local storage does not establish anonymity or regulatory compliance.
