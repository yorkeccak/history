'use client';

import { HistoryResearchInterface } from '@/components/history-research-interface';
import type { SharedReport } from '@/lib/fetch-research';

interface SharePageClientProps {
  location: { name: string; lat: number; lng: number };
  images: string[];
  report: SharedReport;
}

export function SharePageClient({ location, images, report }: SharePageClientProps) {
  return (
    <div className="h-screen w-full bg-background">
      <HistoryResearchInterface
        location={location}
        onClose={() => window.location.href = '/'}
        initialImages={images}
        sharedReport={report}
      />
    </div>
  );
}
