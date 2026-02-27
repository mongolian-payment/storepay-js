import type { StorePayConfig } from "./types.js";

/**
 * Load StorePay configuration from environment variables.
 *
 * Required environment variables:
 *  - STOREPAY_APP_USERNAME
 *  - STOREPAY_APP_PASSWORD
 *  - STOREPAY_USERNAME
 *  - STOREPAY_PASSWORD
 *  - STOREPAY_AUTH_URL
 *  - STOREPAY_BASE_URL
 *  - STOREPAY_STORE_ID
 *  - STOREPAY_CALLBACK_URL
 *
 * @throws {Error} if any required variable is missing.
 */
export function loadConfigFromEnv(): StorePayConfig {
  const required: Array<[keyof StorePayConfig, string]> = [
    ["appUsername", "STOREPAY_APP_USERNAME"],
    ["appPassword", "STOREPAY_APP_PASSWORD"],
    ["username", "STOREPAY_USERNAME"],
    ["password", "STOREPAY_PASSWORD"],
    ["authUrl", "STOREPAY_AUTH_URL"],
    ["baseUrl", "STOREPAY_BASE_URL"],
    ["storeId", "STOREPAY_STORE_ID"],
    ["callbackUrl", "STOREPAY_CALLBACK_URL"],
  ];

  const config: Record<string, string> = {};

  for (const [key, envVar] of required) {
    const value = process.env[envVar];
    if (!value) {
      throw new Error(`Missing environment variable: ${envVar}`);
    }
    config[key] = value;
  }

  return config as unknown as StorePayConfig;
}
