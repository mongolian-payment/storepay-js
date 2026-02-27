import type {
  StorePayConfig,
  StorePayLoanInput,
  StorePayLoanRequest,
  StorePayLoanResponse,
  StorePayCheckResponse,
  StorePayUserCheckRequest,
  StorePayUserCheckResponse,
  StorePayLoginResponse,
} from "./types.js";
import { StorePayError } from "./errors.js";

/**
 * StorePay payment client.
 *
 * Handles OAuth2 password-grant authentication (with Basic Auth) and
 * provides methods for creating loans, checking loan status, and
 * querying user possible amounts.
 */
export class StorePayClient {
  private readonly appUsername: string;
  private readonly appPassword: string;
  private readonly username: string;
  private readonly password: string;
  private readonly authUrl: string;
  private readonly baseUrl: string;
  private readonly storeId: string;
  private readonly callbackUrl: string;

  private accessToken: string | null = null;
  private tokenExpiresAt: number = 0;

  constructor(config: StorePayConfig) {
    if (!config.appUsername) {
      throw new Error("StorePayClient: appUsername is required");
    }
    if (!config.appPassword) {
      throw new Error("StorePayClient: appPassword is required");
    }
    if (!config.username) {
      throw new Error("StorePayClient: username is required");
    }
    if (!config.password) {
      throw new Error("StorePayClient: password is required");
    }
    if (!config.authUrl) {
      throw new Error("StorePayClient: authUrl is required");
    }
    if (!config.baseUrl) {
      throw new Error("StorePayClient: baseUrl is required");
    }
    if (!config.storeId) {
      throw new Error("StorePayClient: storeId is required");
    }
    if (!config.callbackUrl) {
      throw new Error("StorePayClient: callbackUrl is required");
    }

    this.appUsername = config.appUsername;
    this.appPassword = config.appPassword;
    this.username = config.username;
    this.password = config.password;
    // Strip trailing slashes for consistent URL building
    this.authUrl = config.authUrl.replace(/\/+$/, "");
    this.baseUrl = config.baseUrl.replace(/\/+$/, "");
    this.storeId = config.storeId;
    this.callbackUrl = config.callbackUrl;
  }

  // ── Public API ──

  /**
   * Create a loan request.
   *
   * @returns The loan ID on success.
   * @throws {StorePayError} if the API returns an error or non-Success status.
   */
  async loan(input: StorePayLoanInput): Promise<number> {
    await this.auth();

    const body: StorePayLoanRequest = {
      storeId: this.storeId,
      mobileNumber: input.mobileNumber,
      description: input.description,
      amount: input.amount.toFixed(2),
      callbackUrl: this.callbackUrl,
    };

    const data = await this.post<StorePayLoanResponse>(
      `${this.baseUrl}/merchant/loan`,
      body
    );

    if (data.status !== "Success") {
      const msg = data.msgList?.[0]?.text ?? data.status;
      throw new StorePayError(
        `StorePay loan failed: ${msg}`,
        undefined,
        data
      );
    }

    return data.value;
  }

  /**
   * Check the status of a loan.
   *
   * @param id - The loan ID to check.
   * @returns `true` if the loan is confirmed, `false` otherwise.
   * @throws {StorePayError} on network or API errors.
   */
  async loanCheck(id: string): Promise<boolean> {
    await this.auth();

    const data = await this.get<StorePayCheckResponse>(
      `${this.baseUrl}/merchant/loan/check/${encodeURIComponent(id)}`
    );

    if (data.status !== "Success") {
      const msg = data.msgList?.[0]?.text ?? data.status;
      throw new StorePayError(
        `StorePay loanCheck failed: ${msg}`,
        undefined,
        data
      );
    }

    return data.value;
  }

  /**
   * Get the possible loan amount for a user.
   *
   * @param mobileNumber - The user's mobile number.
   * @returns The possible loan amount.
   * @throws {StorePayError} on network or API errors.
   */
  async userPossibleAmount(mobileNumber: string): Promise<number> {
    await this.auth();

    const body: StorePayUserCheckRequest = { mobileNumber };

    const data = await this.post<StorePayUserCheckResponse>(
      `${this.baseUrl}/user/possibleAmount`,
      body
    );

    if (data.status !== "Success") {
      const msg = data.msgList?.[0]?.text ?? data.status;
      throw new StorePayError(
        `StorePay userPossibleAmount failed: ${msg}`,
        undefined,
        data
      );
    }

    return data.value;
  }

  /**
   * Clear cached authentication tokens.
   */
  close(): void {
    this.accessToken = null;
    this.tokenExpiresAt = 0;
  }

  // ── Private helpers ──

  /**
   * Authenticate via OAuth2 password grant with Basic Auth.
   * Caches the token until it expires (with a 30-second safety margin).
   */
  private async auth(): Promise<void> {
    // Return early if we have a valid cached token
    if (this.accessToken && Date.now() < this.tokenExpiresAt) {
      return;
    }

    const params = new URLSearchParams({
      grant_type: "password",
      username: this.appUsername,
      password: this.appPassword,
    });

    const url = `${this.authUrl}/oauth/token?${params.toString()}`;
    const basicAuth = btoa(`${this.username}:${this.password}`);

    let res: Response;
    try {
      res = await fetch(url, {
        method: "POST",
        headers: {
          Authorization: `Basic ${basicAuth}`,
        },
      });
    } catch (err) {
      throw new StorePayError(
        `Network error during authentication: ${err instanceof Error ? err.message : String(err)}`
      );
    }

    let json: unknown;
    try {
      json = await res.json();
    } catch {
      throw new StorePayError(
        "Invalid JSON response during authentication",
        res.status
      );
    }

    if (!res.ok) {
      throw new StorePayError(
        `StorePay authentication failed: HTTP ${res.status}`,
        res.status,
        json
      );
    }

    const login = json as StorePayLoginResponse;

    if (!login.access_token) {
      throw new StorePayError(
        "StorePay authentication failed: no access_token in response",
        res.status,
        json
      );
    }

    this.accessToken = login.access_token;
    // Cache until 30 seconds before expiry
    this.tokenExpiresAt = Date.now() + (login.expires_in - 30) * 1000;
  }

  /**
   * Send a POST request to the StorePay API with Bearer auth.
   */
  private async post<T>(url: string, body: unknown): Promise<T> {
    let res: Response;
    try {
      res = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${this.accessToken}`,
        },
        body: JSON.stringify(body),
      });
    } catch (err) {
      throw new StorePayError(
        `Network error calling ${url}: ${err instanceof Error ? err.message : String(err)}`
      );
    }

    let json: unknown;
    try {
      json = await res.json();
    } catch {
      throw new StorePayError(
        `Invalid JSON response from ${url}`,
        res.status
      );
    }

    if (!res.ok) {
      throw new StorePayError(
        `StorePay API error: HTTP ${res.status}`,
        res.status,
        json
      );
    }

    return json as T;
  }

  /**
   * Send a GET request to the StorePay API with Bearer auth.
   */
  private async get<T>(url: string): Promise<T> {
    let res: Response;
    try {
      res = await fetch(url, {
        method: "GET",
        headers: {
          Authorization: `Bearer ${this.accessToken}`,
        },
      });
    } catch (err) {
      throw new StorePayError(
        `Network error calling ${url}: ${err instanceof Error ? err.message : String(err)}`
      );
    }

    let json: unknown;
    try {
      json = await res.json();
    } catch {
      throw new StorePayError(
        `Invalid JSON response from ${url}`,
        res.status
      );
    }

    if (!res.ok) {
      throw new StorePayError(
        `StorePay API error: HTTP ${res.status}`,
        res.status,
        json
      );
    }

    return json as T;
  }
}
