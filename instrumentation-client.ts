import { onIdle } from './src/lib/on-idle';
import { loadPostHog } from './src/lib/posthog';

onIdle(() => void loadPostHog());
