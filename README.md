# OIDC Bridge POC

A minimal Node.js OIDC bridge that integrates Firebase authentication with Shopify's OIDC requirements.

## Features

- **OIDC Endpoints**: Discovery, JWKS, authorize, token, userinfo
- **Firebase Integration**: Verifies Firebase ID tokens
- **RS256 JWT Signing**: Issues id_tokens compatible with Shopify
- **In-memory Storage**: Authorization codes (POC only)
- **Apigee Ready**: Includes proxy configuration snippets

## Quick Start

### 1. Install Dependencies
```bash
npm install
```

### 2. Set Environment Variables
```bash
# Firebase service account key
export GOOGLE_APPLICATION_CREDENTIALS=/path/to/firebase-service-account.json

# Server configuration
export PORT=3000
export BASE_URL=https://your-domain.com
```

### 3. Run the Server
```bash
npm start
```

### 4. Test Endpoints
```bash
# Discovery
curl http://localhost:3000/.well-known/openid-configuration

# JWKS
curl http://localhost:3000/.well-known/jwks.json

# Health check
curl http://localhost:3000/health
```

## Testing Tips

### 1. Firebase Token Testing
```javascript
// Get Firebase ID token for testing
const auth = getAuth();
const user = auth.currentUser;
const idToken = await user.getIdToken();
console.log('Firebase ID Token:', idToken);
```

### 2. Authorization Flow Testing
```bash
# Step 1: Get authorization code (replace FIREBASE_TOKEN)
curl "http://localhost:3000/authorize?client_id=test&redirect_uri=http://localhost:3000/callback&response_type=code&firebase_token=FIREBASE_TOKEN"

# Step 2: Exchange code for tokens
curl -X POST http://localhost:3000/token \
  -H "Content-Type: application/x-www-form-urlencoded" \
  -d "grant_type=authorization_code&code=AUTH_CODE&redirect_uri=http://localhost:3000/callback&client_id=test"
```

### 3. UserInfo Testing
```bash
# Test userinfo endpoint (replace ACCESS_TOKEN)
curl -H "Authorization: Bearer ACCESS_TOKEN" http://localhost:3000/userinfo
```

### 4. JWT Verification
```javascript
// Verify issued tokens
const jwt = require('jsonwebtoken');
const jwksClient = require('jwks-rsa');

const client = jwksClient({
  jwksUri: 'http://localhost:3000/.well-known/jwks.json'
});

function getKey(header, callback) {
  client.getSigningKey(header.kid, (err, key) => {
    const signingKey = key.publicKey || key.rsaPublicKey;
    callback(null, signingKey);
  });
}

jwt.verify(token, getKey, { algorithms: ['RS256'] }, (err, decoded) => {
  console.log(decoded);
});
```

## Security Caveats

### ⚠️ POC Limitations
- **In-memory storage**: Authorization codes are stored in memory and will be lost on restart
- **No client authentication**: Client secrets are not validated
- **No rate limiting**: Endpoints are not rate limited
- **No HTTPS enforcement**: Should use HTTPS in production
- **No PKCE support**: Code challenge/verifier not implemented

### 🔒 Production Requirements

#### 1. Persistent Storage
```javascript
// Replace in-memory Map with Redis or database
const redis = require('redis');
const client = redis.createClient();

// Store authorization code
await client.setex(`auth_code:${code}`, 600, JSON.stringify(authData));

// Retrieve authorization code
const authData = JSON.parse(await client.get(`auth_code:${code}`));
```

#### 2. Client Authentication
```javascript
// Validate client credentials
const validClients = {
  'shopify-client-id': 'shopify-client-secret'
};

if (validClients[client_id] !== client_secret) {
  return res.status(401).json({ error: 'invalid_client' });
}
```

#### 3. Rate Limiting
```javascript
const rateLimit = require('express-rate-limit');

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 100, // limit each IP to 100 requests per windowMs
  message: 'Too many authorization requests'
});

app.use('/authorize', authLimiter);
```

#### 4. HTTPS & Security Headers
```javascript
// Force HTTPS
app.use((req, res, next) => {
  if (req.header('x-forwarded-proto') !== 'https') {
    res.redirect(`https://${req.header('host')}${req.url}`);
  } else {
    next();
  }
});

// Security headers
const helmet = require('helmet');
app.use(helmet());
```

#### 5. Key Management
```javascript
// Use external key management (AWS KMS, Azure Key Vault, etc.)
const AWS = require('aws-sdk');
const kms = new AWS.KMS();

// Rotate keys periodically
async function rotateKeys() {
  const newKeyPair = await jose.JWK.createKey('RSA', 2048, { alg: 'RS256', use: 'sig' });
  // Store in secure key storage
  // Update JWKS endpoint
}
```

#### 6. Monitoring & Logging
```javascript
const winston = require('winston');

const logger = winston.createLogger({
  level: 'info',
  format: winston.format.json(),
  transports: [
    new winston.transports.File({ filename: 'error.log', level: 'error' }),
    new winston.transports.File({ filename: 'combined.log' })
  ]
});

// Log security events
logger.info('Authorization attempt', { 
  clientId, 
  userId, 
  timestamp: new Date().toISOString() 
});
```

## Deployment

### Heroku
```bash
# Create Heroku app
heroku create your-oidc-bridge

# Set environment variables
heroku config:set GOOGLE_APPLICATION_CREDENTIALS="$(cat firebase-service-account.json)"
heroku config:set BASE_URL=https://your-oidc-bridge.herokuapp.com

# Deploy
git push heroku main
```

### Docker
```dockerfile
FROM node:18-alpine

WORKDIR /app
COPY package*.json ./
RUN npm ci --only=production

COPY . .
EXPOSE 3000

CMD ["npm", "start"]
```

## Architecture

```
┌─────────────┐    ┌──────────────┐    ┌─────────────┐
│   Shopify   │───▶│ Apigee Proxy │───▶│ OIDC Bridge │
│             │    │              │    │             │
└─────────────┘    └──────────────┘    └─────────────┘
                                              │
                                              ▼
                                    ┌─────────────────┐
                                    │ Firebase Admin  │
                                    │                 │
                                    └─────────────────┘
```

## Troubleshooting

### Common Issues

1. **Firebase Admin not initialized**
   - Ensure `GOOGLE_APPLICATION_CREDENTIALS` is set
   - Verify service account has proper permissions

2. **JWT verification fails**
   - Check key rotation timing
   - Verify algorithm matches (RS256)

3. **Authorization code expired**
   - Codes expire after 10 minutes
   - Implement proper error handling

4. **CORS issues**
   - Configure CORS headers properly
   - Use Apigee proxy for production

### Debug Mode
```bash
DEBUG=* npm start
```

## License

MIT
