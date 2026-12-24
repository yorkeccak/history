/**
 * Server-side helpers for reading and sharing DeepResearch reports
 */
import 'server-only';
import { isSelfHostedMode } from '@/lib/local-db/local-auth';

const VALYU_APP_URL = process.env.VALYU_APP_URL || 'https://platform.valyu.ai';
const VALYU_OAUTH_PROXY_URL = `${VALYU_APP_URL}/api/oauth/proxy`;
const DEEPRESEARCH_API_URL = 'https://api.valyu.ai/v1/deepresearch';
const DEEPRESEARCH_API_KEY = process.env.VALYU_API_KEY;

// The share page shows two lines of each snippet
const MAX_SNIPPET_LENGTH = 300;

export interface SharedReport {
  content: string;
  sources: { title: string; url: string; snippet?: string; doi?: string }[];
  images: { image_url: string; title?: string; image_type?: string }[];
  messages: any[];
}

export type SharedReportResult =
  | { state: 'ready'; report: SharedReport }
  | { state: 'not-public' | 'not-ready' | 'not-found' | 'unavailable' };

export type SetPublicResult = { ok: true } | { ok: false; status: number };

/**
 * Turn a report's public access on or off. Only its owner can do this, so the
 * request uses the owner's own access token. A status of 0 means no answer.
 */
export async function setReportPublic(
  deepresearchId: string,
  isPublic: boolean,
  valyuAccessToken: string
): Promise<SetPublicResult> {
  try {
    const response = await fetch(VALYU_OAUTH_PROXY_URL, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${valyuAccessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        path: `/v1/deepresearch/tasks/${encodeURIComponent(deepresearchId)}/public`,
        method: 'POST',
        body: { public: isPublic },
      }),
      cache: 'no-store',
      signal: AbortSignal.timeout(20_000),
    });

    if (!response.ok) return { ok: false, status: response.status };

    const data = await response.json();
    return data.success === true && data.public === isPublic
      ? { ok: true }
      : { ok: false, status: 0 };
  } catch {
    return { ok: false, status: 0 };
  }
}

/**
 * Read a shared report. Any valid API key can read a public report, so the
 * app's own key is enough and the owner does not need to be signed in.
 */
export async function fetchSharedReport(
  deepresearchId: string,
  shareToken: string
): Promise<SharedReportResult> {
  if (!DEEPRESEARCH_API_KEY) return { state: 'unavailable' };

  try {
    const response = await fetch(
      `${DEEPRESEARCH_API_URL}/tasks/${encodeURIComponent(deepresearchId)}/status`,
      {
        headers: { 'X-API-Key': DEEPRESEARCH_API_KEY },
        cache: 'no-store',
        signal: AbortSignal.timeout(20_000),
      }
    );

    if (response.status === 404) return { state: 'not-found' };
    if (response.status === 403) {
      // A rejected API key is also a 403, with error "Forbidden"
      const body = await response.json().catch(() => null);
      return { state: !body || body.error === 'Forbidden' ? 'unavailable' : 'not-public' };
    }
    if (!response.ok) return { state: 'unavailable' };

    const data = await response.json();

    // Self-hosted reports belong to the app's own key and are never made public
    if (!isSelfHostedMode() && data.public !== true) return { state: 'not-public' };
    if (data.status === 'queued' || data.status === 'running') return { state: 'not-ready' };
    if (data.status !== 'completed' || typeof data.output !== 'string') {
      return { state: 'unavailable' };
    }

    return { state: 'ready', report: toSharedReport(data, deepresearchId, shareToken) };
  } catch {
    return { state: 'unavailable' };
  }
}

/**
 * Read one image of a shared report. Report images need an API key, so the
 * browser cannot load them directly.
 */
export async function fetchSharedReportImage(
  deepresearchId: string,
  kind: string,
  file: string
): Promise<Response | null> {
  if (!DEEPRESEARCH_API_KEY) return null;

  try {
    const response = await fetch(
      `${DEEPRESEARCH_API_URL}/tasks/${encodeURIComponent(deepresearchId)}/shared-view/assets/${kind}/${file}`,
      {
        headers: { 'X-API-Key': DEEPRESEARCH_API_KEY },
        cache: 'no-store',
        signal: AbortSignal.timeout(20_000),
      }
    );
    return response.ok ? response : null;
  } catch {
    return null;
  }
}

// Keep only what the page shows
function toSharedReport(data: any, deepresearchId: string, shareToken: string): SharedReport {
  const assetUrl = new RegExp(
    `${DEEPRESEARCH_API_URL.replace(/\./g, '\\.')}/tasks/${deepresearchId}/(?:shared-view/)?assets/(charts|images|legacy)/([\\w-]+(?:\\.png)?)(?:\\?[^\\s)"'<>]*)?`,
    'g'
  );
  const withLocalImages = (text: string) =>
    text.replace(assetUrl, (_url, kind, file) =>
      `/api/share/${encodeURIComponent(shareToken)}/images/${kind}/${file}`
    );

  const toSource = (source: any) => ({
    title: source.title,
    url: source.url,
    snippet: typeof source.snippet === 'string'
      ? source.snippet.slice(0, MAX_SNIPPET_LENGTH)
      : undefined,
    doi: source.doi,
  });

  const toMessageItem = (item: any) => {
    if (item?.type !== 'tool-result') return item;
    const value = item.output?.value ?? item.output;
    return {
      type: item.type,
      toolCallId: item.toolCallId,
      output: {
        value: {
          text: value?.text,
          sources: Array.isArray(value?.sources)
            ? value.sources.map((source: any) => ({
                ...toSource(source),
                word_count: source.word_count,
              }))
            : undefined,
        },
      },
    };
  };

  return {
    content: withLocalImages(data.output),
    sources: (data.sources || []).map(toSource),
    images: (data.images || [])
      .filter((image: any) => typeof image?.image_url === 'string')
      .map((image: any) => ({
        image_url: withLocalImages(image.image_url),
        title: image.title,
        image_type: image.image_type,
      })),
    messages: (data.messages || [])
      .filter((message: any) =>
        (message?.role === 'assistant' || message?.role === 'tool') && Array.isArray(message.content)
      )
      .map((message: any) => ({
        role: message.role,
        content: message.content.map(toMessageItem),
      })),
  };
}
