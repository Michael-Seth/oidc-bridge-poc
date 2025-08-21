import express, { Request, Response } from 'express';
import bodyParser from 'body-parser';
import cors from 'cors';
import jwt from 'jsonwebtoken';
import { v4 as uuidv4 } from 'uuid';
import * as admin from 'firebase-admin';
import { JWK } from 'node-jose';
import * as fs from 'fs';

const app = express();
const PORT = process.env.PORT || 3000;
const BASE_URL = process.env.BASE_URL || `http://localhost:${PORT}`;

// Middleware
app.use(cors());
app.use(bodyParser.json());
app.use(bodyParser.urlencoded({ extended: true }));

// OIDC Discovery endpoint - MUST come before static file serving
app.get('/.well-known/openid-configuration', (req: Request, res: Response) => {
  res.json({
    issuer: BASE_URL,
    authorization_endpoint: `${BASE_URL}/authorize`,
    token_endpoint: `${BASE_URL}/token`,
    userinfo_endpoint: `${BASE_URL}/userinfo`,
    jwks_uri: `${BASE_URL}/.well-known/jwks.json`,
    response_types_supported: ['code'],
    subject_types_supported: ['public'],
    id_token_signing_alg_values_supported: ['RS256'],
    scopes_supported: ['openid', 'email', 'profile'],
    token_endpoint_auth_methods_supported: ['client_secret_post', 'client_secret_basic'],
    claims_supported: ['sub', 'email', 'email_verified', 'name', 'iss', 'aud', 'exp', 'iat']
  });
});

// JWKS endpoint - MUST come before static file serving
app.get('/.well-known/jwks.json', (req: Request, res: Response) => {
  if (!jwks) {
    return res.status(500).json({ error: 'Keys not initialized' });
  }
  res.json(jwks);
});

// Serve static files (HTML test clients)
app.use(express.static('.'));

// Initialize Firebase Admin (requires service account key)
// Set GOOGLE_APPLICATION_CREDENTIALS environment variable or initialize with service account
if (!admin.apps.length) {
  try {
    // Try to initialize with service account file first
    const serviceAccountPath = process.env.GOOGLE_APPLICATION_CREDENTIALS || './firebase-service-account.json';
    
    if (fs.existsSync(serviceAccountPath)) {
      admin.initializeApp({
        credential: admin.credential.cert(serviceAccountPath),
        projectId: process.env.FIREBASE_PROJECT_ID
      });
      console.log('✅ Firebase Admin initialized with service account');
    } else {
      // Fallback to application default credentials (for production)
      admin.initializeApp({
        credential: admin.credential.applicationDefault(),
        projectId: process.env.FIREBASE_PROJECT_ID
      });
      console.log('✅ Firebase Admin initialized with default credentials');
    }
  } catch (error) {
    console.error('❌ Firebase Admin initialization failed:', error);
    console.log('🔧 To fix this:');
    console.log('1. Download your Firebase service account JSON from Firebase Console');
    console.log('2. Save it as "firebase-service-account.json" in project root');
    console.log('3. Set FIREBASE_PROJECT_ID environment variable');
    console.log('4. Restart the server');
  }
}

// In-memory stores (POC only - use persistent storage in production)
const authorizationCodes = new Map<string, {
  clientId: string;
  redirectUri: string;
  userId: string;
  email: string;
  expiresAt: number;
}>();

// Generate RSA key pair for JWT signing
let keyPair: JWK.Key;
let jwks: { keys: any[] };

async function initializeKeys() {
  keyPair = await JWK.createKey('RSA', 2048, { alg: 'RS256', use: 'sig' });
  jwks = {
    keys: [keyPair.toJSON()]
  };
}

// OIDC Discovery endpoint
app.get('/.well-known/openid-configuration', (req: Request, res: Response) => {
  res.json({
    issuer: BASE_URL,
    authorization_endpoint: `${BASE_URL}/authorize`,
    token_endpoint: `${BASE_URL}/token`,
    userinfo_endpoint: `${BASE_URL}/userinfo`,
    jwks_uri: `${BASE_URL}/.well-known/jwks.json`,
    response_types_supported: ['code'],
    subject_types_supported: ['public'],
    id_token_signing_alg_values_supported: ['RS256'],
    scopes_supported: ['openid', 'email', 'profile'],
    token_endpoint_auth_methods_supported: ['client_secret_post', 'client_secret_basic'],
    claims_supported: ['sub', 'email', 'email_verified', 'name', 'iss', 'aud', 'exp', 'iat']
  });
});

// JWKS endpoint
app.get('/.well-known/jwks.json', (req: Request, res: Response) => {
  if (!jwks) {
    return res.status(500).json({ error: 'Keys not initialized' });
  }
  res.json(jwks);
});

// Authorization endpoint
app.get('/authorize', async (req: Request, res: Response) => {
  const { 
    client_id, 
    redirect_uri, 
    response_type, 
    scope, 
    state,
    firebase_token 
  } = req.query;

  // Validate required parameters
  if (!client_id || !redirect_uri || response_type !== 'code') {
    return res.status(400).json({ 
      error: 'invalid_request',
      error_description: 'Missing or invalid required parameters' 
    });
  }

  if (!firebase_token) {
    return res.status(400).json({
      error: 'invalid_request',
      error_description: 'firebase_token parameter required'
    });
  }

  try {
    // Decode and clean the Firebase token (remove URL encoding issues)
    let cleanToken = decodeURIComponent(firebase_token as string);
    
    // Remove any extra whitespace or newlines
    cleanToken = cleanToken.trim();
    
    console.log('Attempting to verify Firebase token...');
    console.log('Token length:', cleanToken.length);
    console.log('Token starts with:', cleanToken.substring(0, 50));
    
    // Verify Firebase ID token
    const decodedToken = await admin.auth().verifyIdToken(cleanToken);
    const { uid, email } = decodedToken;
    
    console.log('✅ Firebase token verified successfully for user:', email);

    // Generate authorization code
    const code = uuidv4();
    const expiresAt = Date.now() + (10 * 60 * 1000); // 10 minutes

    authorizationCodes.set(code, {
      clientId: client_id as string,
      redirectUri: redirect_uri as string,
      userId: uid,
      email: email || '',
      expiresAt
    });

    // Redirect with authorization code
    const redirectUrl = new URL(redirect_uri as string);
    redirectUrl.searchParams.set('code', code);
    if (state) {
      redirectUrl.searchParams.set('state', state as string);
    }

    res.redirect(redirectUrl.toString());
  } catch (error) {
    console.error('Firebase token verification failed:', error);
    const redirectUrl = new URL(redirect_uri as string);
    redirectUrl.searchParams.set('error', 'access_denied');
    redirectUrl.searchParams.set('error_description', 'Invalid Firebase token');
    if (state) {
      redirectUrl.searchParams.set('state', state as string);
    }
    res.redirect(redirectUrl.toString());
  }
});

// Token endpoint
app.post('/token', async (req: Request, res: Response) => {
  const { grant_type, code, redirect_uri, client_id, client_secret } = req.body;

  if (grant_type !== 'authorization_code') {
    return res.status(400).json({
      error: 'unsupported_grant_type',
      error_description: 'Only authorization_code grant type is supported'
    });
  }

  if (!code || !redirect_uri || !client_id) {
    return res.status(400).json({
      error: 'invalid_request',
      error_description: 'Missing required parameters'
    });
  }

  // Retrieve and validate authorization code
  const authData = authorizationCodes.get(code);
  if (!authData) {
    return res.status(400).json({
      error: 'invalid_grant',
      error_description: 'Invalid or expired authorization code'
    });
  }

  if (authData.expiresAt < Date.now()) {
    authorizationCodes.delete(code);
    return res.status(400).json({
      error: 'invalid_grant',
      error_description: 'Authorization code expired'
    });
  }

  if (authData.clientId !== client_id || authData.redirectUri !== redirect_uri) {
    return res.status(400).json({
      error: 'invalid_grant',
      error_description: 'Client ID or redirect URI mismatch'
    });
  }

  // Remove used authorization code
  authorizationCodes.delete(code);

  try {
    // Create ID token
    const now = Math.floor(Date.now() / 1000);
    const idTokenPayload = {
      iss: BASE_URL,
      sub: authData.userId,
      aud: client_id,
      exp: now + 3600, // 1 hour
      iat: now,
      email: authData.email,
      email_verified: true
    };

    const idToken = jwt.sign(idTokenPayload, keyPair.toPEM(true), {
      algorithm: 'RS256',
      keyid: keyPair.kid
    });

    // Create access token (simple JWT for this POC)
    const accessTokenPayload = {
      iss: BASE_URL,
      sub: authData.userId,
      aud: client_id,
      exp: now + 3600,
      iat: now,
      email: authData.email,
      scope: 'openid email profile'
    };

    const accessToken = jwt.sign(accessTokenPayload, keyPair.toPEM(true), {
      algorithm: 'RS256',
      keyid: keyPair.kid
    });

    res.json({
      access_token: accessToken,
      token_type: 'Bearer',
      expires_in: 3600,
      id_token: idToken,
      scope: 'openid email profile'
    });
  } catch (error) {
    console.error('Token generation failed:', error);
    res.status(500).json({
      error: 'server_error',
      error_description: 'Failed to generate tokens'
    });
  }
});

// UserInfo endpoint
app.get('/userinfo', async (req: Request, res: Response) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({
      error: 'invalid_token',
      error_description: 'Missing or invalid authorization header'
    });
  }

  const accessToken = authHeader.substring(7);

  try {
    const decoded = jwt.verify(accessToken, keyPair.toPEM(false), {
      algorithms: ['RS256']
    }) as jwt.JwtPayload & { sub: string; email?: string; };

    res.json({
      sub: decoded.sub,
      email: decoded.email || '',
      email_verified: true
    });
  } catch (error) {
    console.error('Access token verification failed:', error);
    res.status(401).json({
      error: 'invalid_token',
      error_description: 'Invalid access token'
    });
  }
});

// Health check
app.get('/health', (req: Request, res: Response) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// Simple callback endpoint for testing
app.get('/callback', (req: Request, res: Response) => {
  const { code, state, error, error_description } = req.query;
  
  if (error) {
    res.send(`
      <html>
        <body style="font-family: Arial, sans-serif; padding: 40px;">
          <h2>❌ Authorization Error</h2>
          <p><strong>Error:</strong> ${error}</p>
          <p><strong>Description:</strong> ${error_description || 'Unknown error'}</p>
          <p><strong>State:</strong> ${state || 'None'}</p>
          <a href="/">← Back to Home</a>
        </body>
      </html>
    `);
  } else {
    res.send(`
      <html>
        <body style="font-family: Arial, sans-serif; padding: 40px;">
          <h2>✅ Authorization Successful!</h2>
          <p><strong>Authorization Code:</strong></p>
          <div style="background: #f8f9fa; padding: 15px; border-radius: 4px; font-family: monospace; word-break: break-all; margin: 10px 0;">
            ${code}
          </div>
          <p><strong>State:</strong> ${state || 'None'}</p>
          <p>Copy the authorization code above and use it in the token exchange step.</p>
          <button onclick="navigator.clipboard.writeText('${code}')">📋 Copy Code</button>
          <br><br>
          <a href="/">← Back to Home</a>
        </body>
      </html>
    `);
  }
});

// Home page with links to test clients
app.get('/', (req: Request, res: Response) => {
  res.send(`
    <html>
      <head>
        <title>OIDC Bridge Server</title>
        <style>
          body { font-family: Arial, sans-serif; padding: 40px; background: #f5f5f5; }
          .container { background: white; padding: 30px; border-radius: 8px; max-width: 600px; margin: 0 auto; }
          .endpoint { background: #f8f9fa; padding: 10px; border-radius: 4px; margin: 10px 0; font-family: monospace; }
          a { color: #007cba; text-decoration: none; }
          a:hover { text-decoration: underline; }
          .test-links { margin: 20px 0; }
          .test-links a { display: inline-block; margin: 10px 10px 10px 0; padding: 10px 15px; background: #007cba; color: white; border-radius: 4px; }
        </style>
      </head>
      <body>
        <div class="container">
          <h1>🔐 OIDC Bridge Server</h1>
          <p>Firebase OIDC Bridge for Shopify Integration</p>
          
          <h3>Test Clients</h3>
          <div class="test-links">
            <a href="/get-firebase-token.html">🔥 Get Firebase Token</a>
            <a href="/test-client.html">🧪 Full Test Client</a>
          </div>
          
          <h3>OIDC Endpoints</h3>
          <div class="endpoint">GET <a href="/.well-known/openid-configuration">/.well-known/openid-configuration</a></div>
          <div class="endpoint">GET <a href="/.well-known/jwks.json">/.well-known/jwks.json</a></div>
          <div class="endpoint">GET /authorize</div>
          <div class="endpoint">POST /token</div>
          <div class="endpoint">GET /userinfo</div>
          <div class="endpoint">GET <a href="/health">/health</a></div>
          
          <h3>Quick Start</h3>
          <ol>
            <li>Use <a href="/get-firebase-token.html">Firebase Token Generator</a> to get your ID token</li>
            <li>Test the authorization flow with the generated token</li>
            <li>Exchange authorization code for JWT tokens</li>
          </ol>
        </div>
      </body>
    </html>
  `);
});

// Initialize and start server
async function startServer() {
  try {
    await initializeKeys();
    app.listen(PORT, () => {
      console.log(`OIDC Bridge server running on ${BASE_URL}`);
      console.log(`Test clients: ${BASE_URL}/get-firebase-token.html`);
      console.log(`Discovery endpoint: ${BASE_URL}/.well-known/openid-configuration`);
      console.log(`JWKS endpoint: ${BASE_URL}/.well-known/jwks.json`);
    });
  } catch (error) {
    console.error('Failed to start server:', error);
    process.exit(1);
  }
}

startServer();