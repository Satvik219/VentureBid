// Raw authenticated assets CDN par open nahi hote. Express har PDF read se pehle permission dekhta hai.
import { v2 as cloudinary } from 'cloudinary';
import { AppError } from '../../utils/app-error.js';

export function createPrivateDocumentStorage(env) {
  const configured = Boolean(
    env.CLOUDINARY_CLOUD_NAME && env.CLOUDINARY_API_KEY && env.CLOUDINARY_API_SECRET,
  );
  const credentials = {
    cloud_name: env.CLOUDINARY_CLOUD_NAME,
    api_key: env.CLOUDINARY_API_KEY,
    api_secret: env.CLOUDINARY_API_SECRET,
    secure: true,
    resource_type: 'raw',
    type: 'authenticated',
    timeout: 15000,
  };
  function requireStorage() {
    if (!configured)
      throw new AppError(
        503,
        'DOCUMENT_STORAGE_UNAVAILABLE',
        'Private document storage is unavailable.',
      );
  }
  return {
    async upload(buffer, publicId) {
      requireStorage();
      try {
        await new Promise((resolve, reject) => {
          const stream = cloudinary.uploader.upload_stream(
            {
              ...credentials,
              public_id: publicId,
              overwrite: false,
              unique_filename: false,
            },
            (error, result) =>
              error || result?.public_id !== publicId
                ? reject(error ?? new Error('Unexpected private storage response'))
                : resolve(),
          );
          stream.on('error', reject).end(buffer);
        });
      } catch (error) {
        console.error('Private document upload failed', {
          status: Number(error?.http_code) || undefined,
        });
        throw new AppError(502, 'DOCUMENT_UPLOAD_FAILED', 'The PDF could not be stored securely.');
      }
    },
    async read(publicId, maxBytes) {
      requireStorage();
      // Short-lived provider URL sirf server use karta hai; browser ko bearer URL nahi milta.
      const url = cloudinary.utils.private_download_url(publicId, null, {
        ...credentials,
        attachment: false,
        expires_at: Math.floor(Date.now() / 1000) + 60,
      });
      try {
        const response = await fetch(url, {
          signal: AbortSignal.timeout(15000),
          redirect: 'error',
        });
        if (!response.ok || !response.body) throw new Error('Private download failed');
        const chunks = [];
        let total = 0;
        for await (const chunk of response.body) {
          total += chunk.length;
          if (total > maxBytes) throw new Error('Private download exceeds expected size');
          chunks.push(chunk);
        }
        return Buffer.concat(chunks, total);
      } catch {
        throw new AppError(502, 'DOCUMENT_READ_FAILED', 'The private PDF could not be downloaded.');
      }
    },
    async remove(publicId) {
      requireStorage();
      const result = await cloudinary.uploader.destroy(publicId, {
        ...credentials,
        invalidate: true,
      });
      if (!['ok', 'not found'].includes(result?.result))
        throw new Error('Private storage deletion failed');
    },
  };
}
