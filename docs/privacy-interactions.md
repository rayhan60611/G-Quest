# Local data and optional research interactions

The app works offline without joining a study. The shipped build has no approved protocol. Collection and export are locked even if an old database contains consent. No live survey, analytics service or upload is connected.

## Controls

Open Profile → Privacy and data. A future reviewed build must supply an approved protocol version, participant notice, permitted features and export permission in lib/researchProtocol.ts. Confirm study purpose, oversight, retention period, withdrawal process, export recipients and access controls before release. A new protocol version requires new consent. Participation defaults to off. A participant must explicitly agree after seeing the notice.

Withdrawal deletes local research events, opportunities and the consent record, leaving ordinary profile, points and gameplay intact. Rejoining creates a fresh random pseudonym. Full reset also clears profile and photo data, assessment and migration backups, local activity history, participation, GreenPoints and settings. SQLite deletion and initialization are transactional. The obsolete AsyncStorage entry is removed first, outside SQLite, after successful migration. A failure there aborts reset. A migration marker prevents accidental reimport. A fresh local avatar is generated.

## Storage and semantics

SQLite user_version 6 adds three tables without backfilling past activity. Schema v1 uses independent 128-bit SQLite randomblob identifiers. research_consent stores a participant pseudonym, protocol version and UTC consent timestamp. research_opportunity stores one opportunity per participant, challenge and local calendar day. Its first displayed source and approved inputs stay fixed through rerenders and later edits. The local participation ID links a recommended join to gameplay and stays out of exports. research_event stores unique event IDs, UTC timestamps and one event of each kind per opportunity.

- Home, Explore and Completed track cards on the focused foreground screen. At least half the available card area must intersect the viewport. An explicit open or skip also establishes display. This is a visibility proxy, not evidence that a participant read the card.
- Exposure can lead to explicit skip or acceptance. Acceptance means a new join from that recommendation. A library join or a resumed quest does not establish acceptance. Start and completion follow the persisted participation. Events for these transitions share the gameplay transaction.
- Skip today on Explore hides that suggestion for the local day. Without consent this is in-memory only. With consent, explicit skips also survive restart. Missing activity, expired opportunities and missing events are unknown outcomes. Never infer rejection or failure. Survey difficulty labels are separate and absent.
- The allowlist can include daily minutes and whether the corresponding habit was disclosed as practiced. Unknown or withheld habits remain null. No feature is approved in this build. No reason strings, free text, demographics, photos, names, email, credentials or other profile identifiers are exported.

## Manual offline export

When protocol and consent permit, explicitly confirm Export research JSON and choose a trusted local folder in the native directory picker. Avoid shared or cloud-backed locations. There is no automatic export. Web file export is disabled. A JSON document contains schemaVersion, protocolVersion and events. This illustrative record uses synthetic values only.

```json
{"schemaVersion":1,"protocolVersion":"synthetic-v1","events":[{"participantId":"11111111111111111111111111111111","opportunityId":"22222222222222222222222222222222","eventId":"33333333333333333333333333333333","challengeId":"plant-based-meal","type":"exposure","timestamp":"2026-12-18T12:00:00.000Z","source":"rules","features":{"minutes":15}}]}
```

Local gameplay contains personal information and shares a database with these pseudonymous rows. Timestamps, repeated patterns and the local participation link can enable identification. There is no app-level database encryption or guaranteed forensic erasure. Reset cannot remove exported files, device backups, original photos or third-party copies. Delete exported copies separately. Local storage does not establish anonymity or regulatory compliance.
