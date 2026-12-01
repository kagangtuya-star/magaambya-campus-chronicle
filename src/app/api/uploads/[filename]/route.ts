import fs from 'node:fs';
import path from 'node:path';
import { NextRequest, NextResponse } from 'next/server';

const MIME_BY_EXT: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
};

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ filename: string }> }
) {
  const { filename } = await context.params;
  if (!/^[a-zA-Z0-9_-]+\.(png|jpg|jpeg|webp|gif)$/.test(filename)) {
    return NextResponse.json({ error: '无效文件名' }, { status: 400 });
  }
  const uploadDir = path.resolve(
    process.env.UPLOAD_DIR || path.join(process.cwd(), 'data', 'uploads')
  );
  const fullPath = path.join(uploadDir, filename);
  if (!fullPath.startsWith(uploadDir) || !fs.existsSync(fullPath)) {
    return NextResponse.json({ error: '文件不存在' }, { status: 404 });
  }
  const ext = path.extname(filename).toLowerCase();
  const data = fs.readFileSync(fullPath);
  return new NextResponse(data, {
    status: 200,
    headers: {
      'Content-Type': MIME_BY_EXT[ext] || 'application/octet-stream',
      'Cache-Control': 'public, max-age=31536000, immutable',
    },
  });
}
