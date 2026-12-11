/**
 * Household accounts: Sign in with Google, sessions, households, members, and invites.
 *
 * The app sends Google's ID token. We check it against Google's published keys (RS256, aud = GOOGLE_CLIENT_ID,
 * iss = accounts.google.com, not expired, verified email), then issue our own session token. The server keeps
 * only a hash of it. Nobody joins a household without an invite, except emails in ALLOWED_OWNER_EMAILS.
 * The code lives in auth/: google.js (tokens, invite links), signin.js (sign-in, sessions), household.js (members, access).
 */
export { GOOGLE_CERTS_URL, signInReady, ownerEmailCount, isDbLimit, dbLimitError, verifyGoogleIdToken, lastSignInError, cleanInviteId, maskEmail, inviteInfo } from "./auth/google.js";
export { signInGoogle, signInStart, signInRedirect, redeemCode, authSession, requireAction, signOut } from "./auth/signin.js";
export { meView, updateMe, listMembers, listHouseholdLog, householdRoleFromInvite, createInvite, revokeInvite, updateMember, removeMember, renameHousehold, listBudgetAccess, setBudgetAccess } from "./auth/household.js";
