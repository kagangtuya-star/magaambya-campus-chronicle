import fs from 'node:fs';
import path from 'node:path';
import { NextRequest, NextResponse } from 'next/server';
import { getDb } from '@/db';
import { uploadedAssets } from '@/db/schema';
import { generateId } from '@/lib/id';
import { requireCurrentUser } from '@/services/auth.service';
import { AppError, toErrorResponse } from '@/services/errors';

const ALLOWED_MIME = new Map<string, string>([
  ['image/png', '.png'],
  ['image/jpeg', '.jpg'],
  ['image/webp', '.webp'],
  ['image/gif', '.gif'],
]);

const MAX_BYTES = 5 * 1024 * 1024; // 5MB

export async function POST(req: NextRequest) {
  try {
    const user = await requireCurrentUser();
    const form = await req.formData();
    const file = form.get('file');
    const campaignId = (form.get('campaignId') as string | null) || null;

    if (!(file instanceof File)) {
      throw new AppError(400, 'VALIDATION_ERROR', '缺少上传文件');
    }
    const ext = ALLOWED_MIME.get(file.type);
    if (!ext) {
      throw new AppError(400, 'VALIDATION_ERROR', '仅支持 PNG / JPEG / WEBP / GIF 图片');
    }
    if (file.size > MAX_BYTES) {
      throw new AppError(400, 'VALIDATION_ERROR', '图片大小不能超过 5MB');
    }

    const uploadDir = path.resolve(
      process.env.UPLOAD_DIR || path.join(process.cwd(), 'data', 'uploads')
    );
    fs.mkdirSync(uploadDir, { recursive: true });

    const assetId = generateId('img');
    const filename = `${assetId}${ext}`;
    const fullPath = path.join(uploadDir, filename);
    const buffer = Buffer.from(await file.arrayBuffer());
    fs.writeFileSync(fullPath, buffer);

    const db = getDb();
    db.insert(uploadedAssets)
      .values({
        id: assetId,
        campaignId,
        uploadedByUserId: user.id,
        filename,
        mimeType: file.type,
        sizeBytes: buffer.length,
        storagePath: fullPath,
        createdAt: new Date().toISOString(),
      })
      .run();

    return NextResponse.json({
      id: assetId,
      url: `/api/uploads/${filename}`,
      mimeType: file.type,
      sizeBytes: buffer.length,
    });
  } catch (err) {
    return toErrorResponse(err);
  }
}
