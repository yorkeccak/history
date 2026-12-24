import * as db from '@/lib/db';
import { fetchSharedReportImage } from '@/lib/fetch-research';

const KINDS = ['charts', 'images', 'legacy'];

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ token: string; kind: string; file: string }> }
) {
  const { token, kind, file } = await params;
  const notFound = () => new Response('Not found', { status: 404 });

  if (!KINDS.includes(kind) || !/^[\w-]+(\.png)?$/.test(file)) return notFound();

  const { data: task } = await db.getPublicResearchTask(token);
  const deepresearchId = task?.deepresearch_id || task?.deepresearchId;
  if (!deepresearchId) return notFound();

  const image = await fetchSharedReportImage(deepresearchId, kind, file);
  const contentType = image?.headers.get('content-type') || '';
  if (!image || !/^image\/(png|jpeg|webp|gif)\b/.test(contentType)) return notFound();

  return new Response(image.body, {
    headers: {
      'Content-Type': contentType,
      'Cache-Control': 'private, max-age=3600',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
