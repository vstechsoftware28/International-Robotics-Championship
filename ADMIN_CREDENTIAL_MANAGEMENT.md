# Organizer Admin Credential Management (`Vishawayantar - IRC`)

This document outlines the secure procedures for managing organizer credentials on the dedicated Firebase project `international-robotics-c-39d9c` (never `inventorymanage-19139`).

> **Security Invariants**
> - Organizer passwords are **never** stored in Firestore, `.env` files, or frontend source code.
> - Only Firebase Authentication accounts holding the server-assigned custom claim `admin === true` can access `#/admin` or `/api/admin-*` endpoints.
> - Participant team accounts (`teamRegId` claim, no `admin` claim) are blocked from the Admin Panel and cannot access admin credential management.

---

## 1. Changing the Organizer Password

1. Sign in to the Organizer Admin Panel at `#/admin` using your authorized organizer email and current password.
2. Open **Account & Security** in the left navigation sidebar.
3. Under **Change Organizer Password**:
   - Enter your **Current Password** (required to satisfy Firebase Authentication recent-login / reauthentication via `reauthenticateWithCredential`).
   - Enter a **New Password** (minimum 10 characters) and **Confirm New Password**.
   - Click **Update Organizer Password** and confirm in the confirmation dialog.
4. Behind the scenes, [firebase.js](file:///c:/VS%20TECH/International%20Robotics%20Competition/src/services/firebase.js) verifies `admin === true` via `getIdTokenResult(user, true)`, reauthenticates with `EmailAuthProvider.credential`, calls `updatePassword(user, newPassword)`, and refreshes the ID token to confirm `admin === true` remains preserved on the same UID.

*Alternative (if locked out):* Trigger a standard Firebase Password Reset email from Firebase Console (`Authentication -> Users -> Reset password`) for the organizer UID. Custom claims (`admin: true`) remain attached to the UID.

---

## 2. Changing the Organizer Email (With Mandatory Verification)

1. Sign in to the Organizer Admin Panel at `#/admin` and open **Account & Security**.
2. Under **Change Organizer Email**:
   - Enter your **Current Password** (mandatory reauthentication).
   - Enter the **New Organizer Email** address.
   - Click **Send Email Verification Link** and confirm.
3. [firebase.js](file:///c:/VS%20TECH/International%20Robotics%20Competition/src/services/firebase.js) reauthenticates the organizer and invokes Firebase Authentication `verifyBeforeUpdateEmail(user, newEmail)`.
4. Open the inbox of the **new** email address and click the Firebase verification link:
   - Your organizer email does **not** change until the verification link is clicked.
   - Because the Firebase Auth `uid` stays identical, your `admin === true` custom claim is preserved automatically.
5. Sign out and sign back in with the newly verified email address to refresh your session label.

---

## 3. Replacing an Organizer Account & Revoking Old Admin Access

If a new organizer account replaces an existing organizer account:

1. **Create the new organizer account** in Firebase Console (`Authentication -> Users -> Add user`) for project `international-robotics-c-39d9c` (must not be a participant team email/UID).
2. **Grant `admin: true` to the new organizer UID** using [set-admin-claim.mjs](file:///c:/VS%20TECH/International%20Robotics%20Competition/scripts/admin/set-admin-claim.mjs):
   ```bash
   # Preview first (dry run)
   node --env-file=.env scripts/admin/set-admin-claim.mjs --uid <NEW_ORGANIZER_UID>

   # Apply claim
   node --env-file=.env scripts/admin/set-admin-claim.mjs --uid <NEW_ORGANIZER_UID> --confirm
   ```
3. **Verify the new organizer can sign in** at `#/admin` and load the registration dataset.
4. **Revoke `admin: true` and invalidate sessions on the old organizer UID**:
   ```bash
   # Preview revocation (dry run)
   node --env-file=.env scripts/admin/set-admin-claim.mjs --uid <OLD_ORGANIZER_UID> --revoke

   # Revoke admin claim and invalidate all refresh tokens immediately
   node --env-file=.env scripts/admin/set-admin-claim.mjs --uid <OLD_ORGANIZER_UID> --revoke --confirm
   ```
5. *(Recommended)* In Firebase Console -> `Authentication -> Users`, disable or delete the old organizer user account once handover is confirmed.
