# Email Verifier

This context describes the product language for a local email verification tool intended for sales teams.

## Language

**Email Verifier**:
A local Windows desktop tool that checks whether email addresses are likely valid, invalid, catch-all, or unverifiable.
_Avoid_: Spam checker, inbox placement tool, sender reputation tool

**Sales Team User**:
A non-technical user who installs the verifier on a laptop to check whether prospect email addresses are deliverable before outreach.
_Avoid_: Developer, operator, admin user

**Local Desktop Installer**:
A packaged application installer that lets a Sales Team User run the verifier on their laptop without manually running Node.js commands or Docker Compose.
_Avoid_: Self-hosted deployment, developer setup

**Single-User Local App**:
A verifier installation owned and used by one Sales Team User on one laptop, with that user's verification history and uploaded CSV files stored locally.
_Avoid_: Team workspace, shared server, multi-user app

**Port 25 Readiness**:
The condition that a user's laptop and network allow outbound SMTP connections on port 25, which is required for direct mailbox verification.
_Avoid_: Internet access, network health

**First-Run Setup**:
The initial setup flow where a Sales Team User configures the local verifier's Sender Identity and confirms Port 25 Readiness before using Manual Check or CSV Verification.
_Avoid_: Environment configuration, onboarding

**Sender Identity**:
The domain and email address used by the verifier when speaking to recipient mail servers during SMTP checks.
_Avoid_: Admin email, account email

**Settings**:
The place where a Sales Team User can update Sender Identity and rerun Port 25 Readiness checks after First-Run Setup.
_Avoid_: Admin panel, configuration file

**Manual Check**:
A one-email verification flow used by a Sales Team User for quick checks outside a list workflow.
_Avoid_: Single API verification, ad hoc test

**CSV Verification**:
A list workflow where a Sales Team User uploads a CSV, selects or confirms the email column, verifies the addresses, and receives a results CSV.
_Avoid_: Bulk job, batch process

**Verified Results CSV**:
The downloadable CSV produced by CSV Verification, containing the original rows plus verification result fields for each email address.
_Avoid_: Export, report

**Verification History**:
A local list of previous Manual Checks and CSV Verifications that lets a Sales Team User reopen or redownload past results.
_Avoid_: Audit log, admin history

**Verification Status**:
The canonical result for an email address: valid, invalid, catch-all, or unverifiable.
_Avoid_: Score, grade

**Verification Reason**:
A short human-readable explanation of why an email received its Verification Status.
_Avoid_: Error message, debug output
