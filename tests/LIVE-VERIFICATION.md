# Live Firebase verification — December 7, 2026

Result: **PASS. Client ready for deployment; not merged or published.**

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
