# Live Firebase verification — December 7, 2026

Historical result for the **two-question version: PASS**. The three-question version was subsequently verified below.

The user confirmed deployment of the revised Firestore rules and authorized dedicated-session testing. The candidate client and adapter were served locally, unchanged. Only the served workshop configuration was substituted with new QA IDs so the real dropdown workflow could be tested without reading or writing faculty sessions. Firebase authentication, reads, writes, transactions, and permission denials were real, not mocked. An independent authenticated read-only verifier checked committed records, avoiding optimistic snapshots in the UI.

Successful run: `qa-identity-f016e072`; isolation check: `qa-isolation-f016e072` (remained empty). The populated session contains two QA nodes, three QA edges, and seven QA interactions. Records were retained, not deleted.

Verified:

- Select workshop → enter/confirm trimmed name or initials → join; blank-name validation and active contributor display.
- Real anonymous sign-in and stable UID across refresh, leave/rejoin, and concurrent tabs in the same browser context.
- Contributor name, UID, and committed server timestamp on a Transition, Response, connections, reinforcement, and each question.
- Two separate Response questions, independently displayed and counted, 2/2 disabling, and one reinforcement.
- Direct server rejection of third-slot/arbitrary-ID questions, question overwrites, repeated reinforcement, missing contributor name, and forged UID.
- Two simultaneous distinct Transition questions from separate tabs both survive; a further question fails. Simultaneous identical questions produce only one record.
- Earlier session records remain unchanged on refresh/rejoin; leaving restores browser-local mode; a different QA session remains empty.
- The same contributor name under a different anonymous UID remains distinguishable and has its own quota.
- No browser script errors in the successful run.

Historical unnamed/blank questions are covered by the prior emulator tests, including retention of the old document ID as slot 1. Existing live faculty sessions were deliberately not inspected, so this run does not claim a live audit of all historical faculty data. The test verifies deployed permission behavior, not an administrative comparison of live rule source text.

Earlier QA-only runs (`qa-identity-acbbfeb1`, `qa-identity-2aa48177`, `qa-identity-997db82f`) stopped on test-harness timestamp/read-back timing assertions. Their QA records remain intact. The second run's saved concurrent records were independently read back and verified. The final harness reads committed data through a separate connection, and the complete run passes. No application changes were needed during live verification.

The client remains in PR #2. Merge/publish is the next deployment step, followed by a fresh-page smoke check. Participants must refresh to obtain the new client; the old client cannot submit unnamed records under the new rules. Anonymous identities do not follow a person across cleared storage, browser profiles, or devices.

## Three-question live verification — December 8, 2026

Result: **PASS. Client ready for deployment; not pushed, merged, or published by this verification.** The user confirmed publishing the revised rules. The local candidate used actual Firebase authentication, transactions, and independent server readback. Only the served workshop choices were replaced with dedicated QA IDs.

Session `qa-identity-ec390763` contains two QA nodes, three QA edges, and nine QA interactions. Isolation session `qa-isolation-ec390763` remained empty. All QA records were retained; no existing faculty session was accessed or modified.

- Select Workshop → Enter Name or Initials → Join Session passed, with blank-name validation and visible attribution.
- Three independent questions saved with unique IDs, contributor UID/name, and server timestamps. A direct fourth-slot write was rejected with `permission-denied`.
- Reinforce remained limited to one; duplicate reinforcement, arbitrary question IDs, overwrites, missing attribution, and forged ownership were denied.
- Refresh/rejoin retained identity, unchanged records, and the disabled 3/3 state.
- Multiple tabs retained three distinct questions and blocked excess/duplicate submissions. Identical names with different UIDs remained separately attributable.
- Leaving restored browser-local mode; the separate test session remained isolated.

Historical-record compatibility was verified with emulator fixtures, without reading faculty contributions. This tests deployed permissions rather than retrieving the deployed rules source.
