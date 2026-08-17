/** Configures browser CORS for direct, presigned R2 logo uploads. */
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../../.env') });

const { S3Client, PutBucketCorsCommand } = require('@aws-sdk/client-s3');

const required = ['CF_R2_ENDPOINT', 'CF_R2_ACCESS_KEY_ID', 'CF_R2_SECRET_ACCESS_KEY', 'CF_R2_BUCKET'];
const missing = required.filter(key => !process.env[key]);
if (missing.length) throw new Error(`Missing required environment variables: ${missing.join(', ')}`);

const origins = (process.env.R2_CORS_ORIGINS || 'http://localhost:5173')
  .split(',').map(origin => origin.trim()).filter(Boolean);

const client = new S3Client({
  region: 'auto',
  endpoint: process.env.CF_R2_ENDPOINT,
  credentials: {
    accessKeyId: process.env.CF_R2_ACCESS_KEY_ID,
    secretAccessKey: process.env.CF_R2_SECRET_ACCESS_KEY
  }
});

async function configureCors() {
  await client.send(new PutBucketCorsCommand({
    Bucket: process.env.CF_R2_BUCKET,
    CORSConfiguration: {
      CORSRules: [{
        AllowedOrigins: origins,
        AllowedMethods: ['PUT'],
        AllowedHeaders: ['*'],
        ExposeHeaders: ['ETag'],
        MaxAgeSeconds: 3600
      }]
    }
  }));
  console.log(`R2 CORS configured for ${process.env.CF_R2_BUCKET}: ${origins.join(', ')}`);
}

configureCors().catch(err => {
  console.error('Unable to configure R2 CORS:', err.message);
  process.exitCode = 1;
});
