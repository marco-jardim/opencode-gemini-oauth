import { OAUTH_CONFIG, TOKEN_REFRESH_BUFFER_MS } from "./constants.js";
import {
  getActiveAccount,
  addOrUpdateAccount,
  type Account,
} from "./storage.js";

// Check if access token is expired or about to expire
export function isTokenExpired(account: Account): boolean {
  if (!account.accessToken || !account.accessTokenExpiry) {
    return true;
  }
  return Date.now() >= account.accessTokenExpiry - TOKEN_REFRESH_BUFFER_MS;
}

// Refresh access token using refresh token
export async function refreshAccessToken(
  account: Account
): Promise<{ accessToken: string; expiresAt: number }> {
  const response = await fetch(OAUTH_CONFIG.tokenUrl, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams({
      client_id: OAUTH_CONFIG.clientId,
      client_secret: OAUTH_CONFIG.clientSecret,
      refresh_token: account.refreshToken,
      grant_type: "refresh_token",
    }).toString(),
  });

  if (!response.ok) {
    const error = await response.text();
    throw new Error(`Token refresh failed: ${error}`);
  }

  const data = (await response.json()) as {
    access_token: string;
    expires_in: number;
  };

  const expiresAt = Date.now() + data.expires_in * 1000;

  // Update stored account
  const updatedAccount: Account = {
    ...account,
    accessToken: data.access_token,
    accessTokenExpiry: expiresAt,
  };
  addOrUpdateAccount(updatedAccount);

  return {
    accessToken: data.access_token,
    expiresAt,
  };
}

// Get valid access token (refresh if needed)
export async function getValidAccessToken(): Promise<string> {
  const account = getActiveAccount();

  if (!account) {
    throw new Error("No authenticated account. Please run OAuth login first.");
  }

  if (isTokenExpired(account)) {
    const { accessToken } = await refreshAccessToken(account);
    return accessToken;
  }

  return account.accessToken!;
}
