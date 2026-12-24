import Link from 'next/link';
import * as db from '@/lib/db';
import { fetchSharedReport } from '@/lib/fetch-research';
import { SharePageClient } from '@/components/share-page-client';

const NOTICES = {
  'not-found': {
    title: 'Research Not Found',
    text: 'This research is no longer available or was not shared.',
  },
  'not-public': {
    title: 'This Report Is Not Shared Right Now',
    text: 'The owner needs to share this report again. If it is yours, open it from your history and select Share. This link will then work.',
  },
  'not-ready': {
    title: 'Research In Progress',
    text: 'This report is not finished yet. Please come back in a few minutes.',
  },
  unavailable: {
    title: 'Report Unavailable',
    text: 'We could not load this report. Please try again in a few minutes.',
  },
};

function ShareNotice({ reason }: { reason: keyof typeof NOTICES }) {
  const { title, text } = NOTICES[reason];

  return (
    <div className="flex h-screen w-full items-center justify-center bg-background px-4">
      <div className="text-center max-w-md">
        <h2 className="text-2xl font-bold mb-2">{title}</h2>
        <p className="text-muted-foreground mb-4">{text}</p>
        <Link
          href="/"
          className="inline-block px-4 py-2 bg-primary text-primary-foreground rounded-lg hover:bg-primary/90 transition-colors"
        >
          Go to Homepage
        </Link>
      </div>
    </div>
  );
}

// location_images can be double-encoded JSON
function parseImages(value: unknown): string[] {
  try {
    let images = value;
    for (let i = 0; i < 2 && typeof images === 'string'; i++) images = JSON.parse(images);
    return Array.isArray(images)
      ? images.filter((url) => typeof url === 'string' && /^https?:\/\//.test(url))
      : [];
  } catch {
    return [];
  }
}

export default async function SharePage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;

  const { data: task, error } = await db.getPublicResearchTask(token);
  const deepresearchId = task?.deepresearch_id || task?.deepresearchId;
  if (error || !deepresearchId) return <ShareNotice reason="not-found" />;

  const result = await fetchSharedReport(deepresearchId, token);
  if (result.state !== 'ready') return <ShareNotice reason={result.state} />;

  const locationName = task.location_name || task.locationName || 'Unknown Location';
  const description = `Explore the fascinating history of ${locationName}. Deep research powered by AI, sourced from historical databases, academic archives, and verified sources.`;

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify({
            '@context': 'https://schema.org',
            '@type': 'Article',
            headline: `${locationName} - Historical Research`,
            description,
            author: {
              '@type': 'Organization',
              name: 'History - AI Deep Research',
            },
            publisher: {
              '@type': 'Organization',
              name: 'History',
            },
          }).replace(/</g, '\\u003c'),
        }}
      />
      <SharePageClient
        location={{
          name: locationName,
          lat: task.location_lat || task.locationLat || 0,
          lng: task.location_lng || task.locationLng || 0,
        }}
        images={parseImages(task.location_images || task.locationImages)}
        report={result.report}
      />
    </>
  );
}
