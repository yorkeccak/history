import * as db from '@/lib/db';
import { setReportPublic } from '@/lib/fetch-research';
import { isSelfHostedMode } from '@/lib/local-db/local-auth';

const json = (body: unknown, status = 200) => Response.json(body, { status });

const SESSION_EXPIRED = 'Your session has expired. Please sign in again.';

function getValyuAccessToken(req: Request) {
  const authHeader = req.headers.get('Authorization');
  return authHeader?.startsWith('Bearer ') ? authHeader.slice(7) : null;
}

function cleanImages(images: unknown): string[] {
  if (!Array.isArray(images)) return [];
  return images
    .filter((url): url is string => typeof url === 'string' && /^https?:\/\//.test(url))
    .slice(0, 10);
}

// Share a research task
export async function POST(req: Request) {
  const { data: { user } } = await db.getUser();
  if (!user) return json({ error: 'Unauthorized' }, 401);

  const { deepresearchId, images } = await req.json().catch(() => ({}));
  if (typeof deepresearchId !== 'string' || !deepresearchId) {
    return json({ error: 'Missing deepresearchId' }, 400);
  }

  const { data: task } = await db.getOwnedResearchTask(deepresearchId, user.id);
  if (!task) return json({ error: 'Report not found' }, 404);

  const wasShared = task.isPublic && !!task.shareToken;

  // Self-hosted reports are read with the app's own key, so they stay private
  let makePrivate: (() => Promise<boolean>) | null = null;
  if (!isSelfHostedMode()) {
    const valyuAccessToken = getValyuAccessToken(req);
    if (!valyuAccessToken) return json({ error: SESSION_EXPIRED }, 401);

    makePrivate = async () =>
      (await setReportPublic(deepresearchId, false, valyuAccessToken)).ok;

    const result = await setReportPublic(deepresearchId, true, valyuAccessToken);
    if (!result.ok) {
      // Without a clear answer the report may have been made public, so undo it
      if (!wasShared && (result.status === 0 || result.status >= 500)) await makePrivate();

      return result.status === 401
        ? json({ error: SESSION_EXPIRED }, 401)
        : json({ error: 'Could not share this report. Please try again.' }, 502);
    }
  }

  const { data, error } = await db.shareResearchTask(task, user.id, cleanImages(images));

  let shareToken = data?.share_token;
  if (error || !shareToken) {
    if (!wasShared) {
      const undone = makePrivate ? await makePrivate() : true;
      return json({
        error: undone
          ? 'Could not share this report. Please try again.'
          : 'Could not finish sharing this report, and it may still be public. Please try again.',
      }, 500);
    }
    // The existing link still works
    shareToken = task.shareToken;
  }

  return json({
    shareUrl: `${process.env.NEXT_PUBLIC_APP_URL}/share/${shareToken}`,
    shareToken,
  });
}

// Unshare a research task
export async function DELETE(req: Request) {
  const { data: { user } } = await db.getUser();
  if (!user) return json({ error: 'Unauthorized' }, 401);

  const deepresearchId = new URL(req.url).searchParams.get('deepresearchId');
  if (!deepresearchId) return json({ error: 'Missing deepresearchId' }, 400);

  const { data: task } = await db.getOwnedResearchTask(deepresearchId, user.id);
  if (!task) return json({ error: 'Report not found' }, 404);

  if (!isSelfHostedMode()) {
    const valyuAccessToken = getValyuAccessToken(req);
    if (!valyuAccessToken) {
      return json({ error: `This report is still public. ${SESSION_EXPIRED}` }, 401);
    }

    const result = await setReportPublic(deepresearchId, false, valyuAccessToken);
    // A 404 means the report no longer exists, so there is nothing left to hide
    if (!result.ok && result.status !== 404) {
      return result.status === 401
        ? json({ error: `This report is still public. ${SESSION_EXPIRED}` }, 401)
        : json({ error: 'This report is still public. Please try again.' }, 502);
    }
  }

  const { error } = await db.unshareResearchTask(task.id, user.id);
  if (error) {
    return json({ error: 'Could not remove the link. Please try again.' }, 500);
  }

  return json({ success: true });
}
