"use client";

import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";

interface MissingKeysDialogContentProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  missingDeepResearch: boolean;
  missingMapbox: boolean;
}

export function MissingKeysDialogContent({
  open,
  onOpenChange,
  missingDeepResearch,
  missingMapbox,
}: MissingKeysDialogContentProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Setup Required</DialogTitle>
          <DialogDescription>
            This app requires API keys for full functionality. Some features are disabled until keys are added.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3 text-sm">
          {missingDeepResearch && (
            <div className="rounded-md border p-3">
              <div className="font-medium">Missing DeepResearch API Key</div>
              <div className="text-muted-foreground">
                Add DEEPRESEARCH_API_KEY or VALYU_API_KEY to your environment to enable historical research.
              </div>
            </div>
          )}
          {missingMapbox && (
            <div className="rounded-md border p-3">
              <div className="font-medium">Missing Mapbox Access Token</div>
              <div className="text-muted-foreground">
                Add NEXT_PUBLIC_MAPBOX_ACCESS_TOKEN to enable the interactive globe.
              </div>
            </div>
          )}
        </div>
        <div className="mt-4 flex justify-end gap-2">
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Dismiss
          </Button>
          <a
            href="https://platform.valyu.ai"
            target="_blank"
            rel="noreferrer"
          >
            <Button>Get API Key</Button>
          </a>
        </div>
      </DialogContent>
    </Dialog>
  );
}
