import type { PostHog } from 'posthog-js';

let client: PostHog | null = null;
let started = false;
const pending: Array<(posthog: PostHog) => void> = [];

/** Run a PostHog call now if the SDK is ready, or in order once it has loaded. */
export function withPostHog(call: (posthog: PostHog) => void) {
  if (client) {
    call(client);
  } else {
    pending.push(call);
  }
}

/** Load and start PostHog in its own chunk, so it does not delay hydration. */
export async function loadPostHog() {
  const key = process.env.NEXT_PUBLIC_POSTHOG_KEY;
  if (started || !key) return;
  started = true;

  try {
    const { default: posthog } = await import('posthog-js');
    posthog.init(key, {
      api_host: process.env.NEXT_PUBLIC_POSTHOG_HOST,
      person_profiles: 'identified_only', // Only create profiles for logged-in users
      capture_pageview: true,
      capture_pageleave: true,
      session_recording: {
        maskAllInputs: true, // Mask sensitive inputs
        maskTextSelector: '.sensitive', // Mask elements with this class
      },
      autocapture: false, // Disable to save quota - only track what we need
    });
    client = posthog;
    pending.splice(0).forEach((call) => call(posthog));
  } catch {
    // Blocked or offline: analytics is optional
    started = false;
  }
}
