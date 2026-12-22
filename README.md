# Training Matrix 2027

The website in docs uses Google sign-in and Cloud Firestore on Spark. Publish main /docs through GitHub Pages. The original functions directory is retained for reference. The website does not call it. Use firebase deploy --only firestore:rules only after testing rule changes against a separate emulator.

## Access

The project administrator provisions the first active Super Admin in tmUsers through the privileged console. Client access to the owner record is denied. Keep private registry files and service account credentials out of Git. Only verified Google accounts on the company domain can access assigned data.

Open Users & Access to assign Cost Centers. Include View Training Need in every role. Edit draft covers course details and assignments. Manage positions covers the roster. Submit to TMC lets a department start an approval round. Active Super Admins manage central requirements and other users, including backup Super Admins. Test the backup login before deactivating a departing administrator. Department Admins with Edit draft can import the selected assigned draft. Roster changes require Manage positions.

## Workflow

Import Excel reads the completed template. Check title changes and course warnings before replacing the department draft. Wait for Saved to Firebase. Open Preview Matrix, select Edit Matrix and confirm names and company emails for three distinct signers. Select Done, then Start approval. Share Copy link manually. Signers without department access must open the link containing the Cost Center code. Refresh between signatures. Each step requires an explicit signature from the designated account.

Returning or reopening archives the prior round, clears current signatures and starts a draft. Signed documents include signature images visible to authorized readers. Personal reusable ink is private to the account. PDF output is for printing and has no digital certificate.

## Operations

- tmCenters holds one document per department. Positions, courses and imported notes are JSON fields. A document including central requirements and signatures must fit within the Firestore document size limit.
- tmUsers controls access. tmSystem/settings holds central course definitions. tmEvents records changes. The history subcollection records previous approval rounds.
- Rules enforce identity, permissions, version checks, signer sequence and locking. Editors check training field completeness in the UI. TMC should verify training content before signing.
- Monitor Firestore usage. The admin dashboard reads the full center list and recent events. Reload after a version conflict and reapply unsaved changes.
- For local testing install firebase and @firebase/rules-unit-testing outside docs. Run Firestore Emulator on localhost port 8787 for project demo-training, then run node tests/spark.cjs. Tests clear only the emulator project.

## Employee Portal
Verified company Google users without an assigned role open the portal by default. Assigned accounts can open Employee Portal from Training Need. Approval links still use the restricted workspace. Disabled accounts remain blocked. The final approver publishes a filtered snapshot to tmPortal atomically with the last signature. Reopening removes the snapshot. Read access starts at midnight Bangkok time on 1 January 2027. The final approver is trusted to publish accurate course and position fields. Rules enforce the approval transition and version but cannot compare every nested item with the original JSON.

## Administration
Super Admins can add 3–6 digit Cost Center codes, set initial positions, and rename Draft centers. Codes are permanent. Use Positions for later roster changes.
Users & Access supports an Excel template and a current access export generated locally. Protect exported files as internal data. Use one row per email, with comma-separated assigned codes. Uploading replaces that account's assignments. Omitted accounts stay unchanged. Changes to Role apply default permissions. Existing custom permissions survive same-role updates. Super Admins require individual management. Preview and confirm up to 400 changed rows per transaction. A stale settings version requires a reload and a fresh preview.

## Emergency revisions
Only active Super Admins can force completion. Complete the current Prepared or Reviewed step, or complete all remaining steps directly from the draft or an open round. Optional attachments are evidence, never account signatures. An empty step is waived. Use a reason for every revision. Check all course conditions before publication.
Edit Matrix on a closed department creates a revised version without restarting approval. Previous signatures refer to their original version only. The Employee Portal receives the updated course projection and publication status, without signatures, evidence or internal revision details.
Version history is a separate Super Admin ledger under tmCenters/{code}/versions. Each operation requires an immutable snapshot, verified actor, timestamp, version and reason in the same transaction. Existing Audit log events are unchanged.
