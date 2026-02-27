// ── Configuration ──

export interface StorePayConfig {
  /** OAuth app username (used in password grant body) */
  appUsername: string;
  /** OAuth app password (used in password grant body) */
  appPassword: string;
  /** Basic Auth username (used in Authorization header) */
  username: string;
  /** Basic Auth password (used in Authorization header) */
  password: string;
  /** Auth server URL (e.g. "https://auth.storepay.mn") */
  authUrl: string;
  /** API base URL (e.g. "https://api.storepay.mn") */
  baseUrl: string;
  /** Merchant store ID */
  storeId: string;
  /** Callback URL for loan notifications */
  callbackUrl: string;
}

// ── User-facing input types ──

export interface StorePayLoanInput {
  /** Description of the loan */
  description: string;
  /** Customer mobile number */
  mobileNumber: string;
  /** Loan amount */
  amount: number;
}

// ── Wire-format request types (sent to the API) ──

export interface StorePayLoanRequest {
  storeId: string;
  mobileNumber: string;
  description: string;
  /** Amount formatted as a float string */
  amount: string;
  callbackUrl: string;
}

export interface StorePayUserCheckRequest {
  mobileNumber: string;
}

// ── OAuth2 login response (internal) ──

export interface StorePayLoginResponse {
  token_type: string;
  refresh_token: string;
  access_token: string;
  expires_in: number;
  scope: string;
  current_store_id: number;
  user_id: number;
  role_id: {
    id: number;
    code: string;
    description: string;
    authority: string;
  };
  jti: string;
}

// ── API response types ──

export interface MsgStruct {
  code: string;
  text: string;
  params: string;
}

export interface StorePayLoanResponse {
  /** Loan ID */
  value: number;
  msgList: MsgStruct[];
  attrs: unknown;
  /** "Success" indicates the request was successful */
  status: string;
}

export interface StorePayCheckResponse {
  /** Whether the loan is confirmed */
  value: boolean;
  msgList: MsgStruct[];
  attrs: unknown;
  status: string;
}

export interface StorePayUserCheckResponse {
  /** Possible loan amount for the user */
  value: number;
  msgList: MsgStruct[];
  attrs: unknown;
  status: string;
}
