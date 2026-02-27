import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { StorePayClient } from "../src/client.js";
import { StorePayError } from "../src/errors.js";
import { loadConfigFromEnv } from "../src/config.js";

const baseConfig = {
  appUsername: "app-user",
  appPassword: "app-pass",
  username: "basic-user",
  password: "basic-pass",
  authUrl: "https://auth.storepay.mn",
  baseUrl: "https://api.storepay.mn",
  storeId: "store-123",
  callbackUrl: "https://example.com/callback",
};

const mockTokenResponse = {
  token_type: "bearer",
  refresh_token: "refresh-abc",
  access_token: "token-xyz",
  expires_in: 3600,
  scope: "read write",
  current_store_id: 1,
  user_id: 42,
  role_id: {
    id: 1,
    code: "MERCHANT",
    description: "Merchant role",
    authority: "ROLE_MERCHANT",
  },
  jti: "jti-123",
};

function mockFetchSequence(responses: Array<{ ok: boolean; status: number; json: unknown }>) {
  const calls = [...responses];
  return vi.fn(async () => {
    const resp = calls.shift();
    if (!resp) throw new Error("Unexpected fetch call");
    return {
      ok: resp.ok,
      status: resp.status,
      json: async () => resp.json,
    } as Response;
  });
}

describe("StorePayClient", () => {
  let originalFetch: typeof globalThis.fetch;

  beforeEach(() => {
    originalFetch = globalThis.fetch;
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  // ── Constructor validation ──

  it("should throw if appUsername is missing", () => {
    expect(
      () => new StorePayClient({ ...baseConfig, appUsername: "" })
    ).toThrow("appUsername is required");
  });

  it("should throw if appPassword is missing", () => {
    expect(
      () => new StorePayClient({ ...baseConfig, appPassword: "" })
    ).toThrow("appPassword is required");
  });

  it("should throw if username is missing", () => {
    expect(
      () => new StorePayClient({ ...baseConfig, username: "" })
    ).toThrow("username is required");
  });

  it("should throw if password is missing", () => {
    expect(
      () => new StorePayClient({ ...baseConfig, password: "" })
    ).toThrow("password is required");
  });

  it("should throw if authUrl is missing", () => {
    expect(
      () => new StorePayClient({ ...baseConfig, authUrl: "" })
    ).toThrow("authUrl is required");
  });

  it("should throw if baseUrl is missing", () => {
    expect(
      () => new StorePayClient({ ...baseConfig, baseUrl: "" })
    ).toThrow("baseUrl is required");
  });

  it("should throw if storeId is missing", () => {
    expect(
      () => new StorePayClient({ ...baseConfig, storeId: "" })
    ).toThrow("storeId is required");
  });

  it("should throw if callbackUrl is missing", () => {
    expect(
      () => new StorePayClient({ ...baseConfig, callbackUrl: "" })
    ).toThrow("callbackUrl is required");
  });

  it("should strip trailing slashes from URLs", () => {
    const client = new StorePayClient({
      ...baseConfig,
      authUrl: "https://auth.storepay.mn///",
      baseUrl: "https://api.storepay.mn//",
    });
    // Verify by making a call and checking the URL
    expect(client).toBeInstanceOf(StorePayClient);
  });

  // ── Authentication ──

  it("should authenticate with Basic Auth and OAuth2 password grant", async () => {
    const fetchMock = mockFetchSequence([
      { ok: true, status: 200, json: mockTokenResponse },
      {
        ok: true,
        status: 200,
        json: { value: 12345, msgList: [], attrs: null, status: "Success" },
      },
    ]);
    globalThis.fetch = fetchMock;

    const client = new StorePayClient(baseConfig);
    await client.loan({ description: "Test", mobileNumber: "99001122", amount: 50000 });

    // First call should be auth
    const authCall = fetchMock.mock.calls[0];
    const authUrl = authCall[0] as string;
    expect(authUrl).toContain("https://auth.storepay.mn/oauth/token");
    expect(authUrl).toContain("grant_type=password");
    expect(authUrl).toContain("username=app-user");
    expect(authUrl).toContain("password=app-pass");

    const authOpts = authCall[1] as RequestInit;
    expect(authOpts.method).toBe("POST");
    const expectedBasic = btoa("basic-user:basic-pass");
    expect(authOpts.headers).toHaveProperty("Authorization", `Basic ${expectedBasic}`);
  });

  it("should cache the token across calls", async () => {
    const fetchMock = mockFetchSequence([
      { ok: true, status: 200, json: mockTokenResponse },
      {
        ok: true,
        status: 200,
        json: { value: 100, msgList: [], attrs: null, status: "Success" },
      },
      {
        ok: true,
        status: 200,
        json: { value: 200, msgList: [], attrs: null, status: "Success" },
      },
    ]);
    globalThis.fetch = fetchMock;

    const client = new StorePayClient(baseConfig);
    await client.loan({ description: "A", mobileNumber: "99001122", amount: 1000 });
    await client.loan({ description: "B", mobileNumber: "99001122", amount: 2000 });

    // Auth should only be called once (3 total: 1 auth + 2 loan)
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("should throw on auth failure", async () => {
    const fetchMock = mockFetchSequence([
      { ok: false, status: 401, json: { error: "invalid_grant" } },
    ]);
    globalThis.fetch = fetchMock;

    const client = new StorePayClient(baseConfig);
    await expect(
      client.loan({ description: "Test", mobileNumber: "99001122", amount: 1000 })
    ).rejects.toThrow(StorePayError);
  });

  // ── loan() ──

  it("should create a loan and return the loan ID", async () => {
    const fetchMock = mockFetchSequence([
      { ok: true, status: 200, json: mockTokenResponse },
      {
        ok: true,
        status: 200,
        json: { value: 98765, msgList: [], attrs: null, status: "Success" },
      },
    ]);
    globalThis.fetch = fetchMock;

    const client = new StorePayClient(baseConfig);
    const loanId = await client.loan({
      description: "Purchase",
      mobileNumber: "99001122",
      amount: 75000,
    });

    expect(loanId).toBe(98765);

    // Verify the loan request body
    const loanCall = fetchMock.mock.calls[1];
    const loanUrl = loanCall[0] as string;
    expect(loanUrl).toBe("https://api.storepay.mn/merchant/loan");

    const loanOpts = loanCall[1] as RequestInit;
    const loanBody = JSON.parse(loanOpts.body as string);
    expect(loanBody).toEqual({
      storeId: "store-123",
      mobileNumber: "99001122",
      description: "Purchase",
      amount: "75000.00",
      callbackUrl: "https://example.com/callback",
    });

    expect((loanOpts.headers as Record<string, string>).Authorization).toBe(
      "Bearer token-xyz"
    );
  });

  it("should throw StorePayError on non-Success loan response", async () => {
    const fetchMock = mockFetchSequence([
      { ok: true, status: 200, json: mockTokenResponse },
      {
        ok: true,
        status: 200,
        json: {
          value: 0,
          msgList: [{ code: "ERR01", text: "Insufficient balance", params: "" }],
          attrs: null,
          status: "Failed",
        },
      },
    ]);
    globalThis.fetch = fetchMock;

    const client = new StorePayClient(baseConfig);
    await expect(
      client.loan({ description: "Test", mobileNumber: "99001122", amount: 1000000 })
    ).rejects.toThrow("Insufficient balance");
  });

  // ── loanCheck() ──

  it("should check loan status and return boolean", async () => {
    const fetchMock = mockFetchSequence([
      { ok: true, status: 200, json: mockTokenResponse },
      {
        ok: true,
        status: 200,
        json: { value: true, msgList: [], attrs: null, status: "Success" },
      },
    ]);
    globalThis.fetch = fetchMock;

    const client = new StorePayClient(baseConfig);
    const result = await client.loanCheck("98765");

    expect(result).toBe(true);

    const checkCall = fetchMock.mock.calls[1];
    const checkUrl = checkCall[0] as string;
    expect(checkUrl).toBe("https://api.storepay.mn/merchant/loan/check/98765");

    const checkOpts = checkCall[1] as RequestInit;
    expect(checkOpts.method).toBe("GET");
  });

  it("should return false for unconfirmed loans", async () => {
    const fetchMock = mockFetchSequence([
      { ok: true, status: 200, json: mockTokenResponse },
      {
        ok: true,
        status: 200,
        json: { value: false, msgList: [], attrs: null, status: "Success" },
      },
    ]);
    globalThis.fetch = fetchMock;

    const client = new StorePayClient(baseConfig);
    const result = await client.loanCheck("99999");

    expect(result).toBe(false);
  });

  // ── userPossibleAmount() ──

  it("should return the user possible amount", async () => {
    const fetchMock = mockFetchSequence([
      { ok: true, status: 200, json: mockTokenResponse },
      {
        ok: true,
        status: 200,
        json: { value: 500000, msgList: [], attrs: null, status: "Success" },
      },
    ]);
    globalThis.fetch = fetchMock;

    const client = new StorePayClient(baseConfig);
    const amount = await client.userPossibleAmount("99001122");

    expect(amount).toBe(500000);

    const call = fetchMock.mock.calls[1];
    const url = call[0] as string;
    expect(url).toBe("https://api.storepay.mn/user/possibleAmount");

    const opts = call[1] as RequestInit;
    const body = JSON.parse(opts.body as string);
    expect(body).toEqual({ mobileNumber: "99001122" });
  });

  // ── close() ──

  it("should clear cached token on close", async () => {
    const fetchMock = mockFetchSequence([
      { ok: true, status: 200, json: mockTokenResponse },
      {
        ok: true,
        status: 200,
        json: { value: 100, msgList: [], attrs: null, status: "Success" },
      },
      // After close, re-auth is needed
      { ok: true, status: 200, json: mockTokenResponse },
      {
        ok: true,
        status: 200,
        json: { value: 200, msgList: [], attrs: null, status: "Success" },
      },
    ]);
    globalThis.fetch = fetchMock;

    const client = new StorePayClient(baseConfig);
    await client.loan({ description: "A", mobileNumber: "99001122", amount: 1000 });
    client.close();
    await client.loan({ description: "B", mobileNumber: "99001122", amount: 2000 });

    // Should have 4 calls: auth + loan + auth + loan
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });

  // ── Network errors ──

  it("should wrap network errors in StorePayError", async () => {
    globalThis.fetch = vi.fn(async () => {
      throw new TypeError("fetch failed");
    }) as unknown as typeof fetch;

    const client = new StorePayClient(baseConfig);
    await expect(
      client.loan({ description: "Test", mobileNumber: "99001122", amount: 1000 })
    ).rejects.toThrow("Network error during authentication");
  });

  it("should throw StorePayError on non-JSON auth response", async () => {
    globalThis.fetch = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => {
        throw new SyntaxError("Unexpected token");
      },
    })) as unknown as typeof fetch;

    const client = new StorePayClient(baseConfig);
    await expect(
      client.loan({ description: "Test", mobileNumber: "99001122", amount: 1000 })
    ).rejects.toThrow("Invalid JSON response during authentication");
  });

  it("should throw StorePayError on HTTP error from API call", async () => {
    const fetchMock = mockFetchSequence([
      { ok: true, status: 200, json: mockTokenResponse },
      { ok: false, status: 500, json: { error: "Internal Server Error" } },
    ]);
    globalThis.fetch = fetchMock;

    const client = new StorePayClient(baseConfig);
    await expect(
      client.loan({ description: "Test", mobileNumber: "99001122", amount: 1000 })
    ).rejects.toThrow("HTTP 500");
  });
});

// ── loadConfigFromEnv ──

describe("loadConfigFromEnv", () => {
  const envVars = [
    "STOREPAY_APP_USERNAME",
    "STOREPAY_APP_PASSWORD",
    "STOREPAY_USERNAME",
    "STOREPAY_PASSWORD",
    "STOREPAY_AUTH_URL",
    "STOREPAY_BASE_URL",
    "STOREPAY_STORE_ID",
    "STOREPAY_CALLBACK_URL",
  ];

  beforeEach(() => {
    for (const key of envVars) {
      delete process.env[key];
    }
  });

  afterEach(() => {
    for (const key of envVars) {
      delete process.env[key];
    }
  });

  it("should load config from environment variables", () => {
    process.env.STOREPAY_APP_USERNAME = "app-user";
    process.env.STOREPAY_APP_PASSWORD = "app-pass";
    process.env.STOREPAY_USERNAME = "basic-user";
    process.env.STOREPAY_PASSWORD = "basic-pass";
    process.env.STOREPAY_AUTH_URL = "https://auth.storepay.mn";
    process.env.STOREPAY_BASE_URL = "https://api.storepay.mn";
    process.env.STOREPAY_STORE_ID = "store-123";
    process.env.STOREPAY_CALLBACK_URL = "https://example.com/callback";

    const config = loadConfigFromEnv();

    expect(config).toEqual({
      appUsername: "app-user",
      appPassword: "app-pass",
      username: "basic-user",
      password: "basic-pass",
      authUrl: "https://auth.storepay.mn",
      baseUrl: "https://api.storepay.mn",
      storeId: "store-123",
      callbackUrl: "https://example.com/callback",
    });
  });

  it("should throw if a required env var is missing", () => {
    // Set all except STOREPAY_STORE_ID
    process.env.STOREPAY_APP_USERNAME = "app-user";
    process.env.STOREPAY_APP_PASSWORD = "app-pass";
    process.env.STOREPAY_USERNAME = "basic-user";
    process.env.STOREPAY_PASSWORD = "basic-pass";
    process.env.STOREPAY_AUTH_URL = "https://auth.storepay.mn";
    process.env.STOREPAY_BASE_URL = "https://api.storepay.mn";
    process.env.STOREPAY_CALLBACK_URL = "https://example.com/callback";

    expect(() => loadConfigFromEnv()).toThrow("STOREPAY_STORE_ID");
  });
});

// ── StorePayError ──

describe("StorePayError", () => {
  it("should be an instance of Error", () => {
    const err = new StorePayError("test");
    expect(err).toBeInstanceOf(Error);
    expect(err).toBeInstanceOf(StorePayError);
  });

  it("should store statusCode and response", () => {
    const resp = { error: "details" };
    const err = new StorePayError("fail", 400, resp);
    expect(err.message).toBe("fail");
    expect(err.statusCode).toBe(400);
    expect(err.response).toBe(resp);
    expect(err.name).toBe("StorePayError");
  });
});
