import { CODE_ASSIST_ENDPOINTS, CODE_ASSIST_HEADERS } from "./constants.js";
import { getValidAccessToken } from "./token.js";

// Model name mappings (user-friendly -> actual API model)
const MODEL_ALIASES: Record<string, string> = {
  "gemini-3-pro-preview": "gemini-3-pro-high",
  "gemini-3-flash-preview": "gemini-3-flash",
  "gemini-2.5-pro": "gemini-2.5-pro-exp-03-25",
  "gemini-2.5-flash": "gemini-2.5-flash",
  "gemini-2.5-flash-lite": "gemini-2.5-flash-lite-001",
  // Claude models via Antigravity
  "gemini-claude-sonnet-4-5": "claude-sonnet-4-5",
  "gemini-claude-sonnet-4-5-thinking": "claude-sonnet-4-5-thinking",
  "gemini-claude-opus-4-5": "claude-opus-4-5",
  "gemini-claude-opus-4-5-thinking": "claude-opus-4-5-thinking",
};

// Extract action from URL path (e.g., "generateContent", "streamGenerateContent")
function extractAction(url: string): string | null {
  const match = url.match(/:(\w+)(?:\?|$)/);
  return match ? match[1] : null;
}

// Transform model name in request body
function transformRequestBody(body: string): string {
  try {
    const parsed = JSON.parse(body);

    // Transform model name if present
    if (parsed.model) {
      const modelName = parsed.model.replace(/^models\//, "");
      parsed.model = `models/${MODEL_ALIASES[modelName] || modelName}`;
    }

    return JSON.stringify(parsed);
  } catch {
    return body;
  }
}

// Create fetch wrapper that intercepts Gemini API calls
export function createAntigravityFetch(): typeof fetch {
  let currentEndpointIndex = 0;

  const antigravityFetch: typeof fetch = async (input, init) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : (input as Request).url;

    // Check if this is a Gemini API call
    if (!url.includes("generativelanguage.googleapis.com")) {
      // Pass through non-Gemini requests
      return fetch(input, init);
    }

    // Extract the action from the URL
    const action = extractAction(url);
    if (!action) {
      return fetch(input, init);
    }

    // Get access token
    let accessToken: string;
    try {
      accessToken = await getValidAccessToken();
    } catch (error) {
      throw new Error(
        `Failed to get access token: ${error instanceof Error ? error.message : "Unknown error"}`
      );
    }

    // Transform request body
    let body = init?.body;
    if (typeof body === "string") {
      body = transformRequestBody(body);
    }

    // Try endpoints in order
    let lastError: Error | null = null;

    for (let i = 0; i < CODE_ASSIST_ENDPOINTS.length; i++) {
      const endpointIndex = (currentEndpointIndex + i) % CODE_ASSIST_ENDPOINTS.length;
      const endpoint = CODE_ASSIST_ENDPOINTS[endpointIndex];
      const targetUrl = `${endpoint}/v1internal:${action}`;

      try {
        const response = await fetch(targetUrl, {
          method: init?.method || "POST",
          headers: {
            ...CODE_ASSIST_HEADERS,
            "Content-Type": "application/json",
            Authorization: `Bearer ${accessToken}`,
            ...(init?.headers as Record<string, string>),
          },
          body,
          signal: init?.signal,
        });

        // If successful or client error, use this endpoint next time
        if (response.ok || (response.status >= 400 && response.status < 500)) {
          currentEndpointIndex = endpointIndex;
          return response;
        }

        // Server error - try next endpoint
        if (response.status >= 500) {
          lastError = new Error(`Server error: ${response.status}`);
          continue;
        }

        return response;
      } catch (error) {
        lastError = error instanceof Error ? error : new Error(String(error));
        continue;
      }
    }

    // All endpoints failed
    throw lastError || new Error("All Code Assist endpoints failed");
  };

  return antigravityFetch;
}
