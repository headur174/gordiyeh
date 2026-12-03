import { Router, Request, Response } from 'express';
import multer from 'multer';
import sharp from 'sharp';
import fs from 'fs';
import path from 'path';
import { requireAdminAuth } from './cmsApi';

export const mediaRouter = Router();

// Memory storage for inspection, conversion, and validation
const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 5 * 1024 * 1024, // 5MB limit
  },
  fileFilter: (_req, file, cb) => {
    const allowedMimes = ['image/jpeg', 'image/png', 'image/webp'];
    if (allowedMimes.includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error('InvalidFileType: Only JPEG, PNG, and WebP images are permitted'));
    }
  },
});

function resolveUploadsDir(): string {
  if (process.env.UPLOADS_DIR) return path.resolve(process.env.UPLOADS_DIR);
  if ((process.env.NODE_ENV === 'production' || process.env.NODE_ENV === 'test') && process.env.COMMERCE_DB_PATH) {
    return path.join(path.dirname(path.resolve(process.env.COMMERCE_DB_PATH)), 'uploads');
  }
  return path.resolve(process.cwd(), 'public', 'uploads');
}

export const uploadsDir = resolveUploadsDir();
if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true });
}

/**
 * GET /api/admin/media
 * Lists uploaded image assets stored in uploadsDir (admin-only)
 */
mediaRouter.get('/', requireAdminAuth, async (_req: Request, res: Response) => {
  try {
    if (!fs.existsSync(uploadsDir)) {
      return res.json({ success: true, data: [], items: [] });
    }
    const entries = await fs.promises.readdir(uploadsDir, { withFileTypes: true });
    const items: Array<{ filename: string; url: string; sizeBytes: number; updatedAt: string }> = [];

    for (const entry of entries) {
      if (!entry.isFile()) continue;
      if (!/\.(webp|png|jpe?g)$/i.test(entry.name)) continue;
      const fullPath = path.join(uploadsDir, entry.name);
      const stat = await fs.promises.stat(fullPath).catch(() => null);
      if (!stat) continue;
      items.push({
        filename: entry.name,
        url: `/uploads/${entry.name}`,
        sizeBytes: stat.size,
        updatedAt: stat.mtime.toISOString(),
      });
    }

    items.sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
    return res.json({ success: true, data: items, items });
  } catch (err: any) {
    console.error('[Media:List] Error listing uploads:', err);
    return res.status(500).json({ error: 'InternalServerError: Failed to list media assets' });
  }
});

/**
 * POST /api/admin/media/upload
 * Requires Admin Role; Converts to WebP; Extracts exact width/height via sharp
 */
mediaRouter.post(
  '/upload',
  requireAdminAuth,
  (req: Request, res: Response, next) => {
    upload.any()(req, res, (err: any) => {
      if (err instanceof multer.MulterError) {
        if (err.code === 'LIMIT_FILE_SIZE') {
          return res.status(400).json({ error: 'PayloadTooLarge: Maximum allowed image size is 5MB' });
        }
        return res.status(400).json({ error: `UploadError: ${err.message}` });
      } else if (err) {
        return res.status(400).json({ error: err.message });
      }

      if (req.files && Array.isArray(req.files) && req.files.length > 0) {
        req.file = req.files[0];
      }
      next();
    });
  },
  async (req: Request, res: Response) => {
    try {
      const file = req.file;
      if (!file) {
        return res.status(400).json({ error: 'BadRequest: No image file provided' });
      }

      // Process image using sharp: convert to webp and extract geometry
      const imageInstance = sharp(file.buffer);
      const metadata = await imageInstance.metadata();

      const width = metadata.width || 800;
      const height = metadata.height || 600;

      const filename = `media_${Date.now()}_${Math.random().toString(36).substring(2, 8)}.webp`;
      const targetPath = path.join(uploadsDir, filename);

      await imageInstance
        .webp({ quality: 85 })
        .toFile(targetPath);

      const publicUrl = `/uploads/${filename}`;

      return res.status(201).json({
        success: true,
        data: {
          url: publicUrl,
          width,
          height,
          format: 'webp',
          sizeBytes: file.size,
        },
        url: publicUrl,
        width,
        height,
        format: 'webp',
        sizeBytes: file.size,
      });
    } catch (err: any) {
      console.error('[Media:Upload] Error processing image:', err);
      return res.status(500).json({
        error: 'InternalServerError: Failed to process and convert image asset',
      });
    }
  }
);
