# @mongolian-payment/storepay

StorePay payment SDK for Node.js — create loans, check loan status, query user possible amounts.

[![npm version](https://img.shields.io/npm/v/@mongolian-payment/storepay.svg)](https://www.npmjs.com/package/@mongolian-payment/storepay)
[![license](https://img.shields.io/npm/l/@mongolian-payment/storepay.svg)](./LICENSE)

> Part of the **[mongolian-payment](https://github.com/mongolian-payment)** SDK suite.
> Also available for Python: **[mongolian-payment-storepay](https://pypi.org/project/mongolian-payment-storepay/)** ([source](https://github.com/mongolian-payment/storepay-py)).

## Requirements

- Node.js >= 18.0.0 (uses native `fetch`)

## Installation

```bash
npm install @mongolian-payment/storepay
```

## Quick Start

```typescript
import { StorePayClient } from "@mongolian-payment/storepay";

const client = new StorePayClient({
  appUsername: "YOUR_APP_USERNAME",
  appPassword: "YOUR_APP_PASSWORD",
  username: "YOUR_USERNAME",
  password: "YOUR_PASSWORD",
  authUrl: "https://auth.storepay.mn",
  baseUrl: "https://api.storepay.mn",
  storeId: "YOUR_STORE_ID",
  callbackUrl: "https://yourapp.com/payment/callback",
});

// Create a loan
const loanId = await client.loan({
  description: "Order #12345",
  mobileNumber: "99001122",
  amount: 50000,
});

// Check loan status
const confirmed = await client.loanCheck(String(loanId));
if (confirmed) {
  console.log("Loan confirmed!");
}

// Query a user's possible loan amount
const possibleAmount = await client.userPossibleAmount("99001122");

// Clear cached tokens when done
client.close();
```

## Configuration from Environment Variables

```typescript
import { StorePayClient, loadConfigFromEnv } from "@mongolian-payment/storepay";

const client = new StorePayClient(loadConfigFromEnv());
```

| Variable                | Description                         |
| ----------------------- | ----------------------------------- |
| `STOREPAY_APP_USERNAME` | OAuth app username                  |
| `STOREPAY_APP_PASSWORD` | OAuth app password                  |
| `STOREPAY_USERNAME`     | Basic Auth username                 |
| `STOREPAY_PASSWORD`     | Basic Auth password                 |
| `STOREPAY_AUTH_URL`     | Auth server URL                     |
| `STOREPAY_BASE_URL`     | API base URL                        |
| `STOREPAY_STORE_ID`     | Merchant store ID                   |
| `STOREPAY_CALLBACK_URL` | Callback URL for loan notifications |

> Never hard-code credentials — load them from the environment or a secrets vault.

## API Reference

Authentication is automatic — the client performs an OAuth2 password-grant login on
the first request and refreshes the token when it expires.

| Method | Description |
|--------|-------------|
| `loan(input)` | Create a loan request → resolves to the loan ID (`number`) |
| `loanCheck(id)` | Check loan status → `true` if confirmed |
| `userPossibleAmount(mobileNumber)` | Get the user's maximum possible loan amount |
| `close()` | Clear cached authentication tokens |

```typescript
// loan() input fields
const loanId = await client.loan({
  description: "Payment for order", // loan description
  mobileNumber: "99001122",         // customer mobile number
  amount: 10000,                    // loan amount (number)
});

const confirmed = await client.loanCheck(String(loanId));
const amount = await client.userPossibleAmount("99001122");
```

## Error Handling

All API errors throw `StorePayError`, which includes the HTTP status code and response body:

```typescript
import { StorePayError } from "@mongolian-payment/storepay";

try {
  await client.loanCheck("invalid_id");
} catch (err) {
  if (err instanceof StorePayError) {
    console.error(err.message);    // Human-readable message
    console.error(err.statusCode); // HTTP status code (if available)
    console.error(err.response);   // Raw response body (if available)
  }
}
```

## License

MIT
