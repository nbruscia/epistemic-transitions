# Workshop selection, attribution, and question limits

This update is based on `main` at `67434c19d89b9d3dc5f5b2183b71c2bd1c64a504`. It preserves the current visualization files, domain filter, secondary-domain links, link-control switch, compact Response clusters, and recent graphic changes.

## Joining

Join shared session opens a compact dialog: choose a workshop, enter a name or initials, review the summary, and join. Blank names are rejected; names are trimmed, whitespace normalized, and limited to 40 characters. Names are remembered independently for each workshop in this browser. The active session and name remain in the header, including after saves.

The source list in `workshop-config.js` contains Pilot / Testing (`pilot-2026-v2`), Faculty Workshop 01 (`faculty-workshop-01`), and Faculty Workshop 02 (`faculty-workshop-02`). These are permitted interface choices, not assertions that data already exists in Firebase. Joining reads the existing collections; it does not create a workshop document or reset records. Empty sessions remain empty until a participant contributes. The menu is not server-side workshop authorization.

Anonymous Firebase authentication remains in use, with explicit browser-local persistence. Same-origin Web Locks serialize first-time sign-in across tabs. Leaving does not sign out. Refresh/rejoin retains the UID and quota in that browser. A current browser with Web Locks and working persistent storage is required. A different browser/profile/device, private session, cleared storage, or deleted anonymous account creates a different identity. Initials are self-reported and do not establish a verified person or prevent someone obtaining another anonymous UID.

## New records and historical compatibility

New nodes, edges, reinforcements, and questions include `createdBy` (Firebase UID), `contributorName`, and server `createdAt`. Session association remains the existing `workshops/{sessionId}/...` path. Names are stored on each contribution, so later name corrections do not change old attribution. Identical initials remain distinguishable by UID.

Questions are separate immutable documents. Slot 1 retains the historical ID `{uid}-question-{nodeId}`; slot 2 uses `{uid}-question-{nodeId}-q2`. Every slot has its own timestamp and attribution. The historical first question is read and counted, never overwritten or assigned a name retroactively. Existing unnamed records remain readable. This compatibility is based on the deterministic IDs used by the repository's previous adapter; independently imported records using other IDs should be audited before assuming server-side quota compatibility.

The interface shows 0/2, 1/2, or 2/2 and total questions counts each document. At the limit, submission is disabled with an explanation. Empty questions and duplicate trimmed, case-insensitive comments are rejected. Reinforce retains its one-document-per-UID-per-node identity and cannot be overwritten. A transaction reads the fixed slots and creates the next available record; concurrent clients retry rather than overwrite. Pending buttons guard rapid clicks. The server rules reject arbitrary interaction IDs, extra slots, updates, deletes, and duplicate notes. Historical blank questions still count as existing records.

The data remains available for future analysis/export. No new export feature or analytical visualization is included, and no production data has been migrated or modified by this implementation.

## Required Firebase rules rollout — separate from the website

**Do not merge/publish this client until the live rules have been reviewed and the compatible rules are deployed.** GitHub Pages deploys only the website; it does not deploy `firestore.rules`. The checked-in old rules were a draft with no interaction match and do not establish what rules are currently deployed.

1. Retrieve and retain the currently deployed rules for project `epistemic-transitions`. Compare them with this proposed ruleset; preserve any additional real access controls. The proposal continues anonymous workshop reads/creates and does not add secure session-admin authorization.
2. The required changes allow validated `contributorName` on new nodes, edges, and interactions; permit valid Transition status; provide authenticated reads of historical interactions; and allow only immutable reinforcement/question slot creates. Question slot 2 requires slot 1 to exist. All historical records remain untouched.
3. `questionLimit` in `workshop-config.js` is the sole editable limit. Run `node scripts/generate-rules.cjs` after changing it, then run the tests and deploy the regenerated rules. `node scripts/generate-rules.cjs --check` detects drift. The generator supports 1–5 slots within a bounded rule-read budget. Reducing the limit does not remove historical records; those records stay readable and count in the UI.
4. With authorized Firebase CLI access, deploy only rules: `firebase deploy --only firestore:rules --project epistemic-transitions`. Coordinate the client release immediately afterward: the new rules intentionally reject old unnamed writes and old attempts to edit a question. Participants should refresh after release. Do not deploy database resets, imports, or emulator data.
5. Merge/publish the client and perform a short write smoke test only in a dedicated approved test session. The predefined sessions were not probed or written during development; their existing contents are unknown. Do not clear them for testing.

## Validation

- `node --experimental-vm-modules tests/adapter.cjs`: actual adapter with an in-memory SDK; attribution for all record types, stable existing UID, separate questions, repeat-join limit, duplicate clicks, and legacy compatibility.
- `pnpm test:rules`: Firestore emulator with `demo-epistemic-tests`, requiring Java 21+. Tests concurrent three-way submissions, duplicate comments, third/random IDs, overwrites/deletes, UID ownership, one reinforcement, unnamed legacy first slot, new-session isolation, Transition/Response targets, and attribution. No production connection is used.
- `node tests/identity-ui.cjs`: browser tests with mocked shared sessions and native Graphviz; validation/confirmation, safe name display, per-session names, 0/2–2/2, refresh/rejoin, failure recovery, all four modes, Domain/status filters, and mobile dialog.
- Existing `tests/workshop-ui.cjs` remains compatible with the new join form. Rendering source files are unchanged.

Browser tests use `PLAYWRIGHT_MODULE`, `D3_TEST_FILE`, `CHROME_PATH`, and (for identity tests) `GRAPHVIZ_DOT` to locate installed local dependencies. Native Graphviz substitutes for CDN WASM in the four-mode test; live Firebase authentication, deployed rules, and production-session writes were not exercised.
