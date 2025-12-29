import type { Plugin, AuthHook } from "@opencode-ai/plugin";
import { startOAuthFlow } from "./oauth.js";
import { createAntigravityFetch } from "./fetch-wrapper.js";
import { getActiveAccount } from "./storage.js";

const GeminiOAuthPlugin: Plugin = async (_input) => {
  const authHook: AuthHook = {
    provider: "google",

    loader: async (_auth, _provider) => {
      const account = getActiveAccount();

      if (!account) {
        // No account stored - will need to use auth methods to authenticate first
        return {
          apiKey: "",
        };
      }

      // Account exists, return fetch wrapper that handles token refresh
      return {
        apiKey: "",
        fetch: createAntigravityFetch(),
      };
    },

    methods: [
      {
        type: "oauth",
        label: "OAuth with Google (Gemini Pro)",
        authorize: async () => {
          const { authUrl, waitForCallback, server } = await startOAuthFlow();

          return {
            url: authUrl,
            instructions:
              "Opening browser for Google authentication. Please sign in with your Google AI Pro account.",
            method: "auto" as const,
            callback: async () => {
              try {
                const account = await waitForCallback();

                return {
                  type: "success" as const,
                  refresh: account.refreshToken,
                  access: account.accessToken || "",
                  expires: account.expiresAt || Date.now() + 3600 * 1000,
                };
              } catch (error) {
                console.error("OAuth failed:", error);
                return { type: "failed" as const };
              } finally {
                server.close();
              }
            },
          };
        },
      },
      {
        type: "api",
        label: "Manually enter API Key",
        prompts: [
          {
            type: "text",
            key: "apiKey",
            message: "Enter your Google API Key:",
            placeholder: "AIza...",
            validate: (value: string) => {
              if (!value || value.trim().length === 0) {
                return "API Key is required";
              }
              if (!value.startsWith("AIza")) {
                return "Invalid Google API Key format";
              }
              return undefined;
            },
          },
        ],
        authorize: async (inputs) => {
          const apiKey = inputs?.apiKey;
          if (!apiKey) {
            return { type: "failed" };
          }
          return {
            type: "success",
            key: apiKey,
          };
        },
      },
    ],
  };

  return {
    auth: authHook,
  };
};

export default GeminiOAuthPlugin;
