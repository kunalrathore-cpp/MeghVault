export const OAUTH_CALLBACK_TYPES = {
  googleSuccess: "GOOGLE_OAUTH_SUCCESS",
  githubSuccess: "GITHUB_OAUTH_SUCCESS",
  googleError: "GOOGLE_OAUTH_ERROR",
  githubError: "GITHUB_OAUTH_ERROR",
  googleDriveConnected: "GOOGLE_DRIVE_CONNECTED",
  googleDriveError: "GOOGLE_DRIVE_ERROR",
  githubIntegrationConnected: "GITHUB_INTEGRATION_CONNECTED",
  githubIntegrationError: "GITHUB_INTEGRATION_ERROR",
} as const;

export type OAuthCallbackType = (typeof OAUTH_CALLBACK_TYPES)[keyof typeof OAUTH_CALLBACK_TYPES];

const callbackTypeSet = new Set<string>(Object.values(OAUTH_CALLBACK_TYPES));
const callbackSuccessTypes = new Set<string>([
  OAUTH_CALLBACK_TYPES.googleSuccess,
  OAUTH_CALLBACK_TYPES.githubSuccess,
  OAUTH_CALLBACK_TYPES.googleDriveConnected,
  OAUTH_CALLBACK_TYPES.githubIntegrationConnected,
]);
const callbackErrorTypes = new Set<string>([
  OAUTH_CALLBACK_TYPES.googleError,
  OAUTH_CALLBACK_TYPES.githubError,
  OAUTH_CALLBACK_TYPES.googleDriveError,
  OAUTH_CALLBACK_TYPES.githubIntegrationError,
]);
const signInSuccessTypes = new Set<string>([
  OAUTH_CALLBACK_TYPES.googleSuccess,
  OAUTH_CALLBACK_TYPES.githubSuccess,
]);
const signInErrorTypes = new Set<string>([
  OAUTH_CALLBACK_TYPES.googleError,
  OAUTH_CALLBACK_TYPES.githubError,
]);
const integrationCompletionTypes = new Set<string>([
  OAUTH_CALLBACK_TYPES.googleDriveConnected,
  OAUTH_CALLBACK_TYPES.githubIntegrationConnected,
]);

export function isOAuthCallbackType(value: string): value is OAuthCallbackType {
  return callbackTypeSet.has(value);
}

export function isOAuthCallbackSuccess(value: string) {
  return callbackSuccessTypes.has(value);
}

export function isOAuthCallbackError(value: string) {
  return callbackErrorTypes.has(value);
}

export function isOAuthSignInSuccess(value: string) {
  return signInSuccessTypes.has(value);
}

export function isOAuthSignInError(value: string) {
  return signInErrorTypes.has(value);
}

export function isOAuthIntegrationCompletion(value: string) {
  return integrationCompletionTypes.has(value);
}
