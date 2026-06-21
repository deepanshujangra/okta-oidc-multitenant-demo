require('dotenv').config();
const mongoose = require('mongoose');
require('./models'); // register all Mongoose models (Tenant needed by populate)
const { createApp } = require('./app');

const PORT = process.env.PORT || 3000;
const MONGO_URI = process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/okta-sso-poc';

async function main() {
  await mongoose.connect(MONGO_URI);
  console.log('Connected to MongoDB:', MONGO_URI);

  const app = createApp();
  app.listen(PORT, () => {
    const base = process.env.BASE_URL || `http://localhost:${PORT}`;
    console.log(`SSO POC listening on ${base}`);
    console.log(`Shared callback URL: ${base.replace(/\/$/, '')}/auth/callback`);
  });
}

main().catch((err) => {
  console.error('Failed to start:', err);
  process.exit(1);
});
