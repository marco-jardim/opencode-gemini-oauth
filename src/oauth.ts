import { createServer, type Server } from "node:http";
import { randomBytes, createHash } from "node:crypto";
import { URL, URLSearchParams } from "node:url";
import { OAUTH_CONFIG } from "./constants.js";
import { addOrUpdateAccount, type Account } from "./storage.js";

// Generate PKCE code verifier and challenge
function generatePKCE(): { verifier: string; challenge: string } {
  const verifier = randomBytes(32)
    .toString("base64url")
    .replace(/[^a-zA-Z0-9]/g, "")
    .substring(0, 43);

  const challenge = createHash("sha256")
    .update(verifier)
    .digest("base64url")
    .replace(/[^a-zA-Z0-9\-_]/g, "");

  return { verifier, challenge };
}

// Generate random state for CSRF protection
function generateState(): string {
  return randomBytes(16).toString("hex");
}

// Build the authorization URL
function buildAuthUrl(state: string, codeChallenge: string): string {
  const params = new URLSearchParams({
    client_id: OAUTH_CONFIG.clientId,
    redirect_uri: OAUTH_CONFIG.redirectUri,
    response_type: "code",
    scope: OAUTH_CONFIG.scopes.join(" "),
    state,
    code_challenge: codeChallenge,
    code_challenge_method: "S256",
    access_type: "offline",
    prompt: "consent",
  });

  return `${OAUTH_CONFIG.authUrl}?${params.toString()}`;
}

// Exchange authorization code for tokens
async function exchangeCodeForTokens(
  code: string,
  codeVerifier: string
): Promise<{
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
}> {
  const response = await fetch(OAUTH_CONFIG.tokenUrl, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams({
      client_id: OAUTH_CONFIG.clientId,
      client_secret: OAUTH_CONFIG.clientSecret,
      code,
      code_verifier: codeVerifier,
      grant_type: "authorization_code",
      redirect_uri: OAUTH_CONFIG.redirectUri,
    }).toString(),
  });

  if (!response.ok) {
    const error = await response.text();
    throw new Error(`Token exchange failed: ${error}`);
  }

  const data = (await response.json()) as {
    access_token: string;
    refresh_token: string;
    expires_in: number;
  };

  return {
    accessToken: data.access_token,
    refreshToken: data.refresh_token,
    expiresIn: data.expires_in,
  };
}

// Get user info from access token
async function getUserInfo(
  accessToken: string
): Promise<{ email: string; name: string }> {
  const response = await fetch(
    "https://www.googleapis.com/oauth2/v2/userinfo",
    {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    }
  );

  if (!response.ok) {
    throw new Error("Failed to get user info");
  }

  const data = (await response.json()) as { email: string; name: string };
  return { email: data.email, name: data.name };
}

// Get project ID from access token
async function getProjectId(accessToken: string): Promise<string | undefined> {
  try {
    const response = await fetch(
      "https://cloudcode-pa.googleapis.com/v1/userWorkspace",
      {
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "X-Goog-Api-Client": "google-cloud-sdk vscode_cloudshelleditor/0.1",
        },
      }
    );

    if (response.ok) {
      const data = (await response.json()) as { managedProjectId?: string };
      return data.managedProjectId;
    }
  } catch {
    // Ignore errors, project ID is optional
  }
  return undefined;
}

export interface OAuthFlowResult {
  authUrl: string;
  server: Server;
  waitForCallback: () => Promise<Account>;
}

// Start OAuth flow - returns URL and callback promise separately
export async function startOAuthFlow(): Promise<OAuthFlowResult> {
  const { verifier, challenge } = generatePKCE();
  const state = generateState();
  const authUrl = buildAuthUrl(state, challenge);

  return new Promise((resolveSetup, rejectSetup) => {
    let callbackResolve: (account: Account) => void;
    let callbackReject: (error: Error) => void;

    const callbackPromise = new Promise<Account>((resolve, reject) => {
      callbackResolve = resolve;
      callbackReject = reject;
    });

    const server = createServer(async (req, res) => {
      try {
        const url = new URL(req.url || "/", `http://localhost:${OAUTH_CONFIG.port}`);

        if (url.pathname === "/oauth-callback") {
          const code = url.searchParams.get("code");
          const returnedState = url.searchParams.get("state");
          const error = url.searchParams.get("error");

          if (error) {
            res.writeHead(400, { "Content-Type": "text/html" });
            res.end(`
              <html>
                <body style="font-family: system-ui; padding: 40px; text-align: center;">
                  <h1 style="color: #dc2626;">Authentication Failed</h1>
                  <p>Error: ${error}</p>
                  <p>You can close this window.</p>
                </body>
              </html>
            `);
            callbackReject(new Error(`OAuth error: ${error}`));
            return;
          }

          if (!code || returnedState !== state) {
            res.writeHead(400, { "Content-Type": "text/html" });
            res.end(`
              <html>
                <body style="font-family: system-ui; padding: 40px; text-align: center;">
                  <h1 style="color: #dc2626;">Invalid Response</h1>
                  <p>Missing code or invalid state.</p>
                  <p>You can close this window.</p>
                </body>
              </html>
            `);
            callbackReject(new Error("Invalid OAuth response"));
            return;
          }

          // Exchange code for tokens
          const tokens = await exchangeCodeForTokens(code, verifier);
          const userInfo = await getUserInfo(tokens.accessToken);
          const projectId = await getProjectId(tokens.accessToken);

          const account: Account = {
            email: userInfo.email,
            refreshToken: tokens.refreshToken,
            accessToken: tokens.accessToken,
            expiresAt: Date.now() + tokens.expiresIn * 1000,
            projectId,
            managedProjectId: projectId,
          };

          // Save account
          addOrUpdateAccount(account);

          res.writeHead(200, { "Content-Type": "text/html" });
          res.end(`
            <html>
              <body style="font-family: system-ui; padding: 40px; text-align: center;">
                <h1 style="color: #16a34a;">Authentication Successful!</h1>
                <p>Logged in as: <strong>${userInfo.email}</strong></p>
                <p>You can close this window and return to OpenCode.</p>
                <script>setTimeout(() => window.close(), 2000);</script>
              </body>
            </html>
          `);

          callbackResolve(account);
        } else {
          res.writeHead(404);
          res.end("Not found");
        }
      } catch (err) {
        res.writeHead(500, { "Content-Type": "text/html" });
        res.end(`
          <html>
            <body style="font-family: system-ui; padding: 40px; text-align: center;">
              <h1 style="color: #dc2626;">Error</h1>
              <p>${err instanceof Error ? err.message : "Unknown error"}</p>
              <p>You can close this window.</p>
            </body>
          </html>
        `);
        callbackReject(err instanceof Error ? err : new Error("Unknown error"));
      }
    });

    server.listen(OAUTH_CONFIG.port, async () => {
      // Open browser automatically
      try {
        const open = (await import("open")).default;
        await open(authUrl);
      } catch {
        // Browser opening is optional
      }

      resolveSetup({
        authUrl,
        server,
        waitForCallback: () => callbackPromise,
      });
    });

    server.on("error", (err) => {
      rejectSetup(new Error(`Failed to start OAuth server: ${err.message}`));
    });

    // Timeout after 5 minutes
    setTimeout(() => {
      server.close();
      callbackReject(new Error("OAuth flow timed out"));
    }, 5 * 60 * 1000);
  });
}
