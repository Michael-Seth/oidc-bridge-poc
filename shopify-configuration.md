# Shopify OIDC Configuration

## Shopify Partner Dashboard Settings

### 1. App Configuration
Navigate to your Shopify Partner Dashboard and configure your app:

```
App URL: https://your-domain.com/shopify/install
Allowed redirection URL(s): https://your-apigee-proxy.com/oidc-bridge/authorize
```

### 2. OIDC Provider Settings
In your Shopify app's authentication settings:

```
Provider Name: Firebase OIDC Bridge
Issuer URL: https://your-apigee-proxy.com/oidc-bridge
Authorization URL: https://your-apigee-proxy.com/oidc-bridge/authorize
Token URL: https://your-apigee-proxy.com/oidc-bridge/token
UserInfo URL: https://your-apigee-proxy.com/oidc-bridge/userinfo
JWKS URL: https://your-apigee-proxy.com/oidc-bridge/.well-known/jwks.json
Client ID: your-shopify-client-id
Client Secret: your-shopify-client-secret
Scopes: openid email profile
```

## Environment Variables Required

### For the OIDC Bridge Server:
```bash
# Firebase Configuration
GOOGLE_APPLICATION_CREDENTIALS=/path/to/firebase-service-account.json
FIREBASE_PROJECT_ID=your-firebase-project-id

# Server Configuration
PORT=3000
BASE_URL=https://your-oidc-bridge.herokuapp.com
NODE_ENV=production

# Optional: Custom JWT signing key (if not using auto-generated)
JWT_PRIVATE_KEY_PATH=/path/to/private-key.pem
```

### For Apigee Proxy:
```bash
# Target server configuration
TARGET_URL=https://your-oidc-bridge.herokuapp.com
PROXY_BASE_PATH=/oidc-bridge
```

## Shopify App Installation Flow

1. **User clicks "Install App"** → Redirected to Shopify OAuth
2. **Shopify OAuth** → Redirects to your app with authorization code
3. **Your app exchanges code** → Gets Shopify access token
4. **Your app initiates OIDC flow** → Redirects to `/authorize` with Firebase token
5. **OIDC Bridge verifies Firebase token** → Issues authorization code
6. **Your app exchanges OIDC code** → Gets id_token with user claims
7. **Shopify validates id_token** → User is authenticated

## Required Shopify App Permissions

```json
{
  "scopes": [
    "read_customers",
    "write_customers",
    "read_orders"
  ]
}
```

## Example Integration Code

### Frontend (Firebase Authentication)
```javascript
// Initialize Firebase
import { initializeApp } from 'firebase/app';
import { getAuth, signInWithEmailAndPassword } from 'firebase/auth';

const firebaseConfig = {
  // Your Firebase config
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);

// Authenticate user and get ID token
async function authenticateAndRedirect() {
  try {
    const userCredential = await signInWithEmailAndPassword(auth, email, password);
    const idToken = await userCredential.user.getIdToken();
    
    // Redirect to OIDC authorize endpoint with Firebase token
    const params = new URLSearchParams({
      client_id: 'your-shopify-client-id',
      redirect_uri: 'https://your-app.com/callback',
      response_type: 'code',
      scope: 'openid email profile',
      state: 'random-state-value',
      firebase_token: idToken
    });
    
    window.location.href = `https://your-apigee-proxy.com/oidc-bridge/authorize?${params}`;
  } catch (error) {
    console.error('Authentication failed:', error);
  }
}
```

### Backend (Token Exchange)
```javascript
// Handle callback from OIDC bridge
app.get('/callback', async (req, res) => {
  const { code, state } = req.query;
  
  try {
    // Exchange authorization code for tokens
    const tokenResponse = await fetch('https://your-apigee-proxy.com/oidc-bridge/token', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        code: code,
        redirect_uri: 'https://your-app.com/callback',
        client_id: 'your-shopify-client-id',
        client_secret: 'your-shopify-client-secret'
      })
    });
    
    const tokens = await tokenResponse.json();
    
    // Use id_token for Shopify authentication
    console.log('ID Token:', tokens.id_token);
    console.log('Access Token:', tokens.access_token);
    
    res.redirect('/dashboard');
  } catch (error) {
    console.error('Token exchange failed:', error);
    res.status(500).send('Authentication failed');
  }
});
```
