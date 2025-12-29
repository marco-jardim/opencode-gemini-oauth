// Google OAuth Configuration (Antigravity/AI Studio)
export const OAUTH_CONFIG = {
  clientId: "1071006060591-tmhssin2h21lcre235vtolojh4g403ep.apps.googleusercontent.com",
  clientSecret: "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",
  redirectUri: "http://localhost:36742/oauth-callback",
  port: 36742,
  scopes: [
    "https://www.googleapis.com/auth/cloud-platform",
    "https://www.googleapis.com/auth/userinfo.email",
    "https://www.googleapis.com/auth/userinfo.profile",
    "https://www.googleapis.com/auth/cclog",
    "https://www.googleapis.com/auth/experimentsandconfigs",
  ],
  authUrl: "https://accounts.google.com/o/oauth2/v2/auth",
  tokenUrl: "https://oauth2.googleapis.com/token",
};

// Code Assist API Endpoints (fallback order)
export const CODE_ASSIST_ENDPOINTS = [
  "https://autopush-cloudcode-pa.sandbox.googleapis.com",
  "https://cloudcode-pa.googleapis.com",
];

// Headers for Code Assist API
export const CODE_ASSIST_HEADERS = {
  "User-Agent": "antigravity/1.11.5",
  "X-Goog-Api-Client": "google-cloud-sdk vscode_cloudshelleditor/0.1",
};

// Storage file name
export const STORAGE_FILE = "gemini-oauth-accounts.json";

// Token refresh buffer (refresh 60s before expiry)
export const TOKEN_REFRESH_BUFFER_MS = 60 * 1000;
