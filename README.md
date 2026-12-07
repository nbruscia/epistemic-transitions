# Epistemic Transitions

A faculty workshop tool for mapping emerging directions in architectural education and research.

For the contributor-identification update, question limits, test commands, and the required separate Firebase rules rollout, see [WORKSHOP-IDENTITY.md](WORKSHOP-IDENTITY.md).

## Current prototype

The initial prototype includes:
- Six provisional transformations.
- Contributions categorized as conditions, educational implications, responses, or new transformations.
- Four views: D3 Organic, Graphviz Hierarchy (`dot`), Radial (`twopi`), and Clustered (`sfdp`).\n- D3 zoom/pan, collision avoidance, and temporary node dragging (no persistent pinning).
- Connections between ideas.
- JSON, DOT (Graphviz), and SVG exports.
- Browser-local persistence.

Open `index.html` locally or host this repository using GitHub Pages.

## Faculty workshop interface

- **Allow new Transitions** is a keyboard-accessible local interface switch at the bottom of 04 / Preserve (it scrolls with the content). It starts OFF in browser-local mode and resets OFF on each successful shared-session join. Leaving restores the local choice for this page visit. Reloading resets the preference. Responses remain available; Educational implications are hidden for this session, with existing data retained.
- This switch is not authorization and does not control other participants. An authoritative shared-session admin control would require a separate authenticated permissions design and server-side enforcement; this change does not modify Firestore rules.
- **04 / Preserve** retains export, import, and restore as disabled future/admin features. Clear contributions is enabled only in browser-local sessions, with confirmation; it remains visible but disabled in shared sessions, with a handler guard against shared clearing.
- **01 / Contribute → Connect to a node** groups Transitions by Observed, Emerging, Anticipated, and Uncategorized / Legacy using flat native option groups. Response contributions still connect to Transitions. The Link ideas selectors and visualization logic are unchanged, including Orbital.

### UI regression check

Run `node tests/workshop-ui.cjs` with Playwright installed, `D3_TEST_FILE` pointing to a local D3 v7 bundle, and optionally `PLAYWRIGHT_MODULE` / `CHROME_PATH` pointing to existing installations. The check intercepts all remote requests and substitutes an in-memory shared-session adapter, so it never contacts Firebase. It checks session defaults, contributions, legacy entries and selection retention, disabled Preserve controls, keyboard operation, mobile placement, and Orbital rendering.

**Local mode:** Contributions remain browser-local. **Shared mode:** Click **Join shared session** to sign in anonymously and synchronize through Firestore. Shared mode requires the Firestore rules to be deployed first.

## GitHub Pages deployment

In **Settings → Pages**, choose **Deploy from a branch**, branch **main**, folder **/(root)**, then save. GitHub will display the published URL when deployment completes.

## Firebase project

- Project ID: `epistemic-transitions`
- Cloud Firestore: configured by project owner
- Anonymous Authentication: enabled by project owner
- Database rules: `firestore.rules` is a **draft** and has not been deployed.

## Firestore activation\n\n1. In Firebase Console → Firestore Database → **Rules**, replace the default rules with the reviewed contents of [`firestore.rules`](./firestore.rules).\n2. Use the Rules Playground or emulator to test allowed creates and denied updates/deletes.\n3. Click **Publish** in the Rules editor only after tests pass.\n4. Open the GitHub Pages app in two independent browsers, click **Join shared session**, and enter the same session ID, e.g. `pilot-2026`.\n5. Confirm an entry in browser A appears in browser B.\n\n**Security limitation:** The initial anonymous write model is intended only for a facilitated pilot. Any person who knows the public Firebase project and collection path could anonymously contribute. A session ID is an organizer, not a secret. Enable App Check and stronger server-side session authorization before broad public distribution.\n\n## Before enabling shared submissions

1. Test Firestore rules in the Firebase Rules Playground or emulator.
2. Confirm that anonymous users can create only valid new contributions, cannot overwrite others' work, and cannot read unrelated collections.
3. Decide how session access and facilitator privileges should be secured. A workshop code alone is not authentication.
4. Implement and test an authenticated shared-session data adapter using Firestore `onSnapshot` listeners.
5. Review anonymous-auth abuse protection, data retention, and privacy expectations.
6. Deploy reviewed rules before enabling Firebase write operations in the public app.

## Next implementation milestones

- Refine D3-force behavior, labeling, and interaction as the network grows.
- Refine Graphviz layout interpretation and labeling after the faculty pilot.
- Add a Firestore-backed collaboration option with safe session initialization and facilitator controls.
- Preserve versioned snapshots for workshop analysis.

The Firebase web app configuration contains public client identifiers, **not administrative credentials**. Never commit service-account private keys.
