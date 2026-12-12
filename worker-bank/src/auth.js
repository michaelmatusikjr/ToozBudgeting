/**
 * Household accounts: Sign in with Google, sessions, households, members, and invites.
 *
 * The app sends Google's ID token. We check it against Google's published keys (RS256, aud = GOOGLE_CLIENT_ID,
 * iss = accounts.google.com, not expired, verified email), then issue our own session token. The server keeps
 * only a hash of it. Nobody joins a household without an invite, except emails in ALLOWED_OWNER_EMAILS.
 * People can also sign in with a username and password (auth/password.js) and join through a link invite (auth/links.js).
 * The code lives in auth/: google.js (tokens, invite links), signin.js (sign-in, sessions), household.js (members, access),
 * password.js (username and password), links.js (link invites and new sign-in links).
 */
export { GOOGLE_CERTS_URL, signInReady, ownerEmailCount, isDbLimit, dbLimitError, verifyGoogleIdToken, lastSignInError, cleanInviteId, maskEmail, inviteInfo } from "./auth/google.js";
export { signInGoogle, signInStart, signInRedirect, redeemCode, authSession, requireAction, signOut } from "./auth/signin.js";
export { passwordSalt, passwordSignIn, setLogin, cleanUsername, PBKDF2_ITERATIONS } from "./auth/password.js";
export { peekInvite, joinWithPassword, createResetLink, parseJoinCode } from "./auth/links.js";
export { meView, updateMe, listMembers, listHouseholdLog, householdRoleFromInvite, createInvite, revokeInvite, updateMember, removeMember, renameHousehold, listBudgetAccess, setBudgetAccess } from "./auth/household.js";
