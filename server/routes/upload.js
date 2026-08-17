/**
 * CORE Z — Cloudflare Upload Presign Route (Server-Side Only)
 * POST /api/upload/presign
 *
 * SECURITY: CF_API_TOKEN and CF_R2_SECRET_ACCESS_KEY NEVER leave this file.
 * The browser calls this endpoint → gets a one-time upload URL → uploads directly to Cloudflare.
 * Zero backend proxying of video bytes.
 */

const { Router } = require('express');
const { PutObjectCommand, S3Client } = require('@aws-sdk/client-s3');
const { getSignedUrl } = require('@aws-sdk/s3-request-presigner');
const { authenticate, optionalAuth } = require('../middleware/authenticate');

const router = Router();
const MAX_AVATAR_BYTES = 5 * 1024 * 1024; // 5 MB
const IMAGE_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/svg+xml']);
const R2_PUBLIC_URL = (process.env.CF_R2_PUBLIC_URL || 'https://pub-44d0a4d852a941f1b260a937b6ed833e.r2.dev').replace(/\/$/, '');

// Cloudflare R2 via S3-compatible SDK — credentials server-side only
const r2Client = new S3Client({
  region: 'auto',
  endpoint: process.env.CF_R2_ENDPOINT,
  credentials: {
    accessKeyId:     process.env.CF_R2_ACCESS_KEY_ID,
    secretAccessKey: process.env.CF_R2_SECRET_ACCESS_KEY
  }
});

/**
 * POST /api/upload/presign
 * Body: { maxDurationSeconds?, purpose?, file_name?, mime_type? }
 *
 * For video (showcase reel, deliverable): calls Cloudflare Stream direct upload API.
 * For image (avatar, thumbnail):          generates an R2 presigned PUT URL.
 */
router.post('/presign', optionalAuth, async (req, res) => {
  try {
    const { purpose = 'showcase_reel', maxDurationSeconds = 180, file_name, mime_type } = req.body;
    const userId = req.userId || 'guest_' + Date.now().toString(36);

    // --- VIDEO: Use Cloudflare Stream TUS direct upload ---
    if (purpose === 'showcase_reel' || purpose === 'deliverable') {
      const cfAccountId = process.env.CF_ACCOUNT_ID;
      const cfApiToken  = process.env.CF_API_TOKEN;

      if (!cfAccountId || !cfApiToken) {
        return res.status(503).json({ success: false, message: 'Cloudflare Stream not configured on server.' });
      }

      const cfRes = await fetch(
        `https://api.cloudflare.com/client/v4/accounts/${cfAccountId}/stream/direct_upload`,
        {
          method:  'POST',
          headers: {
            Authorization:  `Bearer ${cfApiToken}`,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            maxDurationSeconds,
            creator: `corez_${purpose}_${userId}`
          })
        }
      );

      const cfData = await cfRes.json();
      if (!cfData.success) {
        const message = cfData.errors?.[0]?.message || 'Cloudflare Stream presign failed';
        if (cfRes.status === 401 || cfRes.status === 403 || /authenti|permission/i.test(message)) {
          throw new Error('Cloudflare Stream authentication failed. Check CF_ACCOUNT_ID and use a CF_API_TOKEN with Account:Stream Edit permission.');
        }
        throw new Error(message);
      }

      return res.json({
        success:    true,
        upload_url: cfData.result.uploadURL,
        video_uid:  cfData.result.uid,
        hls_url:    `https://videodelivery.net/${cfData.result.uid}/manifest/video.m3u8`,
        poster_url: `https://videodelivery.net/${cfData.result.uid}/thumbnails/thumbnail.jpg`
      });
    }

    // --- R2 assets: browser uploads logos and original MP4 showcase reels ---
    if (purpose === 'avatar' || purpose === 'thumbnail' || purpose === 'showcase_reel_r2') {
      if (!file_name || !mime_type) {
        return res.status(400).json({ success: false, message: 'file_name and mime_type required for R2 upload.' });
      }
      if (purpose === 'showcase_reel_r2' && !mime_type.startsWith('video/')) {
        return res.status(400).json({ success: false, message: 'Showcase uploads must be video files.' });
      }

      const ext        = file_name.split('.').pop().toLowerCase();
      const folder     = purpose === 'showcase_reel_r2' ? 'showcase' : purpose;
      const objectKey  = `${folder}/${userId}/${Date.now()}.${ext}`;
      const command    = new PutObjectCommand({
        Bucket:      process.env.CF_R2_BUCKET,
        Key:         objectKey,
        ContentType: mime_type
      });

      const uploadUrl = await getSignedUrl(r2Client, command, { expiresIn: 300 }); // 5 min
      const cdnUrl    = `${R2_PUBLIC_URL}/${objectKey}`;

      return res.json({
        success:    true,
        upload_url: uploadUrl,
        cdn_url:    cdnUrl,
        object_key: objectKey,
        storage:    'r2'
      });
    }

    return res.status(400).json({ success: false, message: `Unknown upload purpose: ${purpose}` });

  } catch (err) {
    console.error('[Upload Presign]', err.message);
    return res.status(500).json({ success: false, message: err.message });
  }
});

// POST /api/upload/avatar
// Logo images use the API as a small upload proxy to avoid browser-to-R2 CORS
// requirements. Video files continue to upload directly to Cloudflare Stream.
router.post('/avatar', optionalAuth, async (req, res) => {
  try {
    const { file_name, mime_type, base64 } = req.body || {};
    if (!file_name || !mime_type || !base64) {
      return res.status(400).json({ success: false, message: 'file_name, mime_type, and base64 are required.' });
    }
    if (!IMAGE_MIME_TYPES.has(mime_type)) {
      return res.status(400).json({ success: false, message: 'Only JPG, PNG, WEBP, and SVG logo images are allowed.' });
    }

    const fileBuffer = Buffer.from(base64, 'base64');
    if (!fileBuffer.length || fileBuffer.length > MAX_AVATAR_BYTES) {
      return res.status(400).json({ success: false, message: 'Logo image must be smaller than 5 MB.' });
    }

    const extension = (file_name.split('.').pop() || 'png').toLowerCase().replace(/[^a-z0-9]/g, '');
    const userId = req.userId || `guest_${Date.now().toString(36)}`;
    const objectKey = `avatar/${userId}/${Date.now()}.${extension || 'png'}`;

    await r2Client.send(new PutObjectCommand({
      Bucket: process.env.CF_R2_BUCKET,
      Key: objectKey,
      Body: fileBuffer,
      ContentType: mime_type
    }));

    return res.status(201).json({
      success: true,
      cdn_url: `${R2_PUBLIC_URL}/${objectKey}`,
      object_key: objectKey
    });
  } catch (err) {
    console.error('[Avatar Upload]', err.message);
    return res.status(500).json({ success: false, message: err.message });
  }
});

module.exports = router;
