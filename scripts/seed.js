require('dotenv').config();
const mongoose = require('mongoose');

const Tenant = require('../src/models/Tenant');
const SsoConnection = require('../src/models/SsoConnection');

// Inserts (or updates) ONE Tenant + ONE SsoConnection from .env values so the
// demo works immediately. Idempotent: re-running just upserts the same records.
async function seed() {
  const MONGO_URI = process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/okta-sso-poc';
  await mongoose.connect(MONGO_URI);

  const {
    SEED_TENANT_NAME = 'Acme Corp',
    SEED_TENANT_SLUG = 'acme',
    SEED_EMAIL_DOMAIN = 'acme.com',
    SEED_ISSUER,
    SEED_CLIENT_ID,
    SEED_CLIENT_SECRET,
  } = process.env;

  if (!SEED_ISSUER || !SEED_CLIENT_ID || !SEED_CLIENT_SECRET) {
    console.error(
      'Missing required seed values. Set SEED_ISSUER, SEED_CLIENT_ID, and ' +
        'SEED_CLIENT_SECRET in .env (see .env.example).'
    );
    process.exit(1);
  }

  // Upsert the tenant (keyed by slug).
  const tenant = await Tenant.findOneAndUpdate(
    { slug: SEED_TENANT_SLUG },
    { $set: { name: SEED_TENANT_NAME }, $setOnInsert: { slug: SEED_TENANT_SLUG } },
    { new: true, upsert: true }
  );

  // Upsert the SSO connection (keyed by email domain).
  const connection = await SsoConnection.findOneAndUpdate(
    { emailDomain: SEED_EMAIL_DOMAIN.toLowerCase() },
    {
      $set: {
        tenantId: tenant._id,
        issuer: SEED_ISSUER,
        clientId: SEED_CLIENT_ID,
        clientSecret: SEED_CLIENT_SECRET,
        enabled: true,
      },
      $setOnInsert: { emailDomain: SEED_EMAIL_DOMAIN.toLowerCase() },
    },
    { new: true, upsert: true }
  );

  console.log('Seeded tenant:', { name: tenant.name, slug: tenant.slug, id: tenant._id.toString() });
  console.log('Seeded connection:', {
    emailDomain: connection.emailDomain,
    issuer: connection.issuer,
    clientId: connection.clientId,
    enabled: connection.enabled,
  });
  console.log(`\nDone. Log in with any ${connection.emailDomain} email to route to this tenant.`);

  await mongoose.disconnect();
}

seed().catch((err) => {
  console.error('Seed failed:', err);
  process.exit(1);
});
