# Gordiyeh Patch — Build & Security Fixes

**Version:** 2026-12-03  
**Files:** 8 (vite config, StorefrontView icons, shipping, auth, cart, support chat)

## تغییرات (Changes)

### 1. Build Configuration
- **vite.config.ts**: `manualChunks` object → function format (Rolldown compatibility)

### 2. Lucide Icons
- **StorefrontView.tsx**: Replaced invalid icons
  - `Youtube` → `Heart`  
  - `Instagram` → `Share2`

### 3. Features (from previous patch)
- **v1Router.ts**: Server-side shipping, NID/postal validation, order access control
- **adminAuth.ts**: Public read access to shipping rules (`GET /api/v1/shipping/rules`)
- **CartAndCheckoutModal.tsx**: Fetch and display dynamic shipping rules
- **shippingRules.ts**: Shipping fee calculation logic
- **supportChatStore.ts**: Track code masking for unverified users

## نصب (Installation)

```bash
# 1. Extract patch
unzip gordiyeh-patch.zip
cd gordiyeh-patch

# 2. Copy files to your Gordiyeh project
cp vite.config.ts ../gordiyeh/
cp src/components/StorefrontView.tsx ../gordiyeh/src/components/
cp -r server/* ../gordiyeh/server/
cp -r src/components/storefront/* ../gordiyeh/src/components/storefront/
cp -r src/utils/* ../gordiyeh/src/utils/

# 3. Rebuild
cd ../gordiyeh
npm install
npm run build
npm start
```

## Verification

**Local Testing (port 3111):**
- ✓ POST /orders: NID/postal validation, server-side price protection
- ✓ GET /orders, DELETE /orders: 401 auth gate  
- ✓ GET /api/v1/orders/track: Public masking (name, phone)
- ✓ GET /api/v1/shipping/rules: Public read (open)
- ✓ Rate limit: ~27 req/60s → 429

**Deployment:**
- Liara: `npm run build` outputs `dist/server.cjs` + React bundle
- TypeScript compiled to ES2020 JavaScript
- Port 3000, `NODE_ENV=production`

## Notes

- Shipping rules stored in KV (`shipping_rules`)
- Order creation stores: province, city, address, postalCode, phone, nationalId
- Track endpoint masks sensitive data; chat lookup requires phone access
- 29 pre-existing TS errors (non-blocking)

---

**Questions?** Check `/mnt/data/GORDIYEH_LAUNCH_DAY_CHECKLIST.md` for Liara deployment steps.
