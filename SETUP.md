# Firebase Integration & Testing Setup

## Step 1: Firebase Project Setup

### 1.1 Create/Configure Firebase Project
1. Go to [Firebase Console](https://console.firebase.google.com/)
2. Create a new project or select existing one
3. Enable **Authentication** service
4. Configure sign-in methods (Email/Password, Google, etc.)

### 1.2 Generate Service Account Key
1. Go to **Project Settings** → **Service Accounts**
2. Click **Generate new private key**
3. Download the JSON file
4. Save it as `firebase-service-account.json` in your project root
5. **IMPORTANT**: Add this file to `.gitignore`

### 1.3 Get Firebase Config
1. Go to **Project Settings** → **General**
2. Copy your web app config object
3. Note your **Project ID**

### 1.4 Enable Email/Password Authentication
1. Go to **Authentication** → **Sign-in method**
2. Enable **Email/Password** provider
3. Optionally enable **Email link (passwordless sign-in)**

## Step 2: Environment Setup

### 2.1 Create .env file
```bash
# Copy the example and fill in your values
cp .env.example .env
```

### 2.2 Update .env with your Firebase details
```bash
# Firebase Configuration
GOOGLE_APPLICATION_CREDENTIALS=./firebase-service-account.json
FIREBASE_PROJECT_ID=your-actual-project-id

# Server Configuration
PORT=3000
BASE_URL=http://localhost:3000
NODE_ENV=development

# Test Client Configuration
TEST_CLIENT_ID=test-client-123
TEST_REDIRECT_URI=http://localhost:3000/callback
```

## Step 3: Install Dependencies & Start Server

```bash
# Install all dependencies
npm install

# Start the OIDC bridge server
npm run dev
```

The server should start on http://localhost:3000

## Step 4: Test the OIDC Flow

### 4.1 Test Discovery Endpoint
```bash
curl http://localhost:3000/.well-known/openid-configuration
```

### 4.2 Test JWKS Endpoint
```bash
curl http://localhost:3000/.well-known/jwks.json
```

### 4.3 Get Firebase ID Token

**Option 1: Use the simple token generator**
Open `get-firebase-token.html` in your browser:
- Enter Firebase config (API Key, Auth Domain, Project ID)
- Either **Sign In** with existing account or **Create Account** for new users
- Copy the generated token

**Option 2: Use the full test client**
Open `test-client.html` in your browser and follow Step 2

**Option 3: Programmatically (for developers)**
```javascript
// Sign in existing user
import { getAuth, signInWithEmailAndPassword } from 'firebase/auth';
const auth = getAuth();
const userCredential = await signInWithEmailAndPassword(auth, email, password);
const idToken = await userCredential.user.getIdToken();

// OR create new user
import { createUserWithEmailAndPassword } from 'firebase/auth';
const userCredential = await createUserWithEmailAndPassword(auth, email, password);
const idToken = await userCredential.user.getIdToken();
```

### 4.4 Test Authorization Flow
Replace `FIREBASE_ID_TOKEN` with your actual token:

```bash
# Step 1: Get authorization code
curl "http://localhost:3000/authorize?client_id=test-client-123&redirect_uri=http://localhost:3000/callback&response_type=code&firebase_token=FIREBASE_ID_TOKEN"

# This will redirect you to the callback URL with a code parameter
```

### 4.5 Exchange Code for Tokens
Replace `AUTH_CODE` with the code from step 4.4:

```bash
curl -X POST http://localhost:3000/token \
  -H "Content-Type: application/x-www-form-urlencoded" \
  -d "grant_type=authorization_code&code=AUTH_CODE&redirect_uri=http://localhost:3000/callback&client_id=test-client-123"
```

### 4.6 Test UserInfo Endpoint
Replace `ACCESS_TOKEN` with the token from step 4.5:

```bash
curl -H "Authorization: Bearer ACCESS_TOKEN" http://localhost:3000/userinfo
```

## Step 5: Troubleshooting

### Common Issues:

1. **Firebase Admin not initialized**
   - Check `GOOGLE_APPLICATION_CREDENTIALS` path
   - Verify service account JSON is valid
   - Ensure Firebase project ID is correct

2. **Invalid Firebase token**
   - Token might be expired (1 hour lifetime)
   - Verify token is from correct Firebase project
   - Check Firebase Authentication is enabled

3. **CORS issues**
   - Server includes CORS headers
   - For production, configure specific origins

4. **Authorization code expired**
   - Codes expire after 10 minutes
   - Generate new code if expired

### Debug Mode:
```bash
DEBUG=* npm run dev
```

## Step 6: Integration with Shopify

Once basic flow works, configure Shopify:

1. **Shopify Partner Dashboard**:
   - Set Authorization URL: `https://your-domain.com/authorize`
   - Set Token URL: `https://your-domain.com/token`
   - Set UserInfo URL: `https://your-domain.com/userinfo`

2. **Deploy to Production**:
   - Deploy to Heroku/Vercel/etc.
   - Update `BASE_URL` environment variable
   - Configure Apigee proxy if needed

## Security Checklist for Production

- [ ] Use HTTPS everywhere
- [ ] Implement proper client authentication
- [ ] Add rate limiting
- [ ] Use persistent storage for auth codes
- [ ] Implement key rotation
- [ ] Add comprehensive logging
- [ ] Validate all redirect URIs
- [ ] Implement PKCE for additional security
