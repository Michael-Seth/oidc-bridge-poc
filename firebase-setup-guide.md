# Firebase Service Account Setup

## The Error You're Seeing

```
Failed to determine project ID: Error while making request: getaddrinfo ENOTFOUND metadata.google.internal
```

This happens because Firebase Admin SDK can't find your service account credentials.

## Quick Fix Steps

### 1. Get Your Firebase Service Account Key

1. Go to [Firebase Console](https://console.firebase.google.com/)
2. Select your project (`ring-test-99de8` based on your token)
3. Click **Project Settings** (gear icon)
4. Go to **Service Accounts** tab
5. Click **Generate new private key**
6. Download the JSON file
7. **Rename it to `firebase-service-account.json`**
8. **Save it in your project root** (same folder as `index.ts`)

### 2. Set Environment Variable (Optional)

Create a `.env` file in your project root:

```bash
FIREBASE_PROJECT_ID=ring-test-99de8
GOOGLE_APPLICATION_CREDENTIALS=./firebase-service-account.json
```

### 3. Restart Your Server

```bash
# Stop the current server (Ctrl+C)
# Then restart:
npx tsx index.ts
```

You should see:
```
✅ Firebase Admin initialized with service account
OIDC Bridge server running on http://localhost:3000
```

## Why This Happens

The error occurs because:

1. **Local Development**: Firebase Admin SDK tries to use Google Cloud metadata service
2. **Missing Credentials**: No service account file found
3. **Network Error**: `metadata.google.internal` doesn't exist on local machines

## File Structure Should Look Like:

```
oidc-bridge-poc/
├── firebase-service-account.json  ← Your downloaded file
├── index.ts
├── package.json
└── ...other files
```

## Security Note

The `firebase-service-account.json` file is already in `.gitignore` so it won't be committed to version control.

## Test After Setup

Once fixed, test the authorization flow:
1. Get Firebase token from `get-firebase-token.html`
2. Use "Test with OIDC Bridge" button
3. Should redirect properly without errors
