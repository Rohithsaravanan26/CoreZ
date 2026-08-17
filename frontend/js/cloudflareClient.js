/**
 * CORE Z — Cloudflare Video Upload Client (Browser-Safe)
 * All secret credentials are server-side only.
 * This module calls the Express API to get a one-time upload URL.
 */

import { getApiBaseUrl, supabase } from './supabaseClient.js';

const CF_R2_PUBLIC_URL = import.meta.env?.VITE_CLOUDFLARE_R2_PUBLIC_URL || 'https://pub-44d0a4d852a941f1b260a937b6ed833e.r2.dev';
const CF_STREAM_DOMAIN = import.meta.env?.VITE_CLOUDFLARE_STREAM_DOMAIN || 'videodelivery.net';

export const cloudflare = {
  PUBLIC_R2_URL: CF_R2_PUBLIC_URL,
  STREAM_DOMAIN: CF_STREAM_DOMAIN,

  /**
   * Request a one-time Cloudflare Stream direct upload URL from the Express API.
   * The API server holds the secret credentials — never the browser.
   */
  async getDirectUploadUrl(maxDurationSeconds = 180) {
    try {
      const headers = { 'Content-Type': 'application/json' };
      if (supabase) {
        const { data } = await supabase.auth.getSession();
        const accessToken = data?.session?.access_token;
        if (accessToken) {
          headers.Authorization = `Bearer ${accessToken}`;
        }
      }

      const res = await fetch(`${getApiBaseUrl()}/api/upload/presign`, {
        method: 'POST',
        headers,
        credentials: 'include',
        body: JSON.stringify({ maxDurationSeconds, purpose: 'showcase_reel' })
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.message || `Presign request failed: ${res.status}`);
      }

      const data = await res.json();
      if (data.success) {
        return {
          isMock: false,
          uploadUrl: data.upload_url,
          videoUid: data.video_uid,
          hlsUrl: `https://${CF_STREAM_DOMAIN}/${data.video_uid}/manifest/video.m3u8`,
          posterUrl: `https://${CF_STREAM_DOMAIN}/${data.video_uid}/thumbnails/thumbnail.jpg`
        };
      }
      throw new Error(data.message || 'Presign API returned success: false');
    } catch (err) {
      // Portfolio publishing must never silently fall back to a local preview.
      // The caller needs a real Stream UID before it can save a Supabase reel.
      throw new Error(`Cloudflare Stream authorization/upload setup failed: ${err.message}`);
    }
  },

  /**
   * Upload an original MP4 directly to public Cloudflare R2 using a presigned URL.
   * This is the no-Stream playback path: the stored public MP4 URL is rendered
   * with a native HTML video element in Discover and the editor portfolio.
   */
  async uploadVideoFile(file, onProgress = null) {
    if (!file?.type?.startsWith('video/')) throw new Error('Choose an MP4, MOV, or WebM video file.');

    const headers = { 'Content-Type': 'application/json' };
    if (supabase) {
      const { data } = await supabase.auth.getSession();
      if (data?.session?.access_token) headers.Authorization = `Bearer ${data.session.access_token}`;
    }
    const presignResponse = await fetch(`${getApiBaseUrl()}/api/upload/presign`, {
      method: 'POST',
      headers,
      credentials: 'include',
      body: JSON.stringify({
        purpose: 'showcase_reel_r2',
        file_name: file.name,
        mime_type: file.type
      })
    });
    const meta = await presignResponse.json().catch(() => ({}));
    if (!presignResponse.ok || !meta.success || !meta.upload_url) {
      throw new Error(meta.message || `R2 upload setup failed: ${presignResponse.status}`);
    }

    let uploadResponse;
    try {
      uploadResponse = await fetch(meta.upload_url, {
        method: 'PUT',
        headers: { 'Content-Type': file.type },
        body: file
      });
    } catch (_) {
      throw new Error('R2 blocked the browser upload. Add this frontend origin to the R2 bucket CORS configuration.');
    }
    if (!uploadResponse.ok) {
      throw new Error(`R2 upload failed: ${uploadResponse.status}. Configure R2 bucket CORS for this frontend origin.`);
    }
    if (onProgress) onProgress(100);

    return {
      success: true,
      isMock: false,
      videoUid: null,
      hlsUrl: meta.cdn_url,
      r2ObjectKey: meta.object_key,
      posterUrl: null
    };
  },

  /**
   * Upload a small logo image through the API to R2. This deliberately avoids
   * browser-to-R2 CORS; video files still use direct Cloudflare Stream uploads.
   */
  async uploadToR2(file, purpose = 'avatar') {
    try {
      if (file.size > 5 * 1024 * 1024) {
        throw new Error('Logo image must be smaller than 5 MB.');
      }

      const base64 = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result).split(',')[1] || '');
        reader.onerror = () => reject(new Error('Unable to read logo image.'));
        reader.readAsDataURL(file);
      });

      const res = await fetch(`${getApiBaseUrl()}/api/upload/avatar`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          file_name: file.name,
          mime_type: file.type,
          base64,
          purpose
        })
      });

      const payload = await res.json().catch(() => ({}));
      if (!res.ok || !payload.success) throw new Error(payload.message || `R2 upload failed: ${res.status}`);

      return { success: true, cdnUrl: payload.cdn_url };
    } catch (err) {
      console.warn('[CloudflareClient] R2 upload fallback:', err.message);
      return { success: false, cdnUrl: '' };
    }
  }
};
