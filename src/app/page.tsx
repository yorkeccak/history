'use client';

import { useState, useEffect, useCallback, Suspense, useRef } from 'react';
import { AnimatePresence, LazyMotion } from 'framer-motion';
import * as m from 'framer-motion/m';
import { preconnect } from 'react-dom';
import { useRouter, useSearchParams } from 'next/navigation';
import { track } from '@vercel/analytics';
import { CheckCircle, AlertCircle, Sparkles, Shuffle } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import Image from 'next/image';
import dynamic from 'next/dynamic';
import { Globe, GlobeTheme } from '@/components/globe';
import { useAuthStore } from '@/lib/stores/use-auth-store';
import { Sidebar } from '@/components/sidebar';
import BottomBar from '@/components/bottom-bar';
import { useEverOpened } from '@/lib/use-ever-opened';
import { onIdle } from '@/lib/on-idle';

// The research overlay (markdown rendering, galleries, mini globe) only opens after a location is picked,
// so keep it out of the initial bundle.
const HistoryResearchInterface = dynamic(
  () => import('@/components/history-research-interface').then((mod) => mod.HistoryResearchInterface),
  { loading: () => <div className="fixed inset-0 bg-background/70 backdrop-blur-md z-50" /> }
);

// Dialogs open from a click, so they load on demand. The ones a signed-out visitor
// or a globe click can open are fetched once the globe is ready.
const loadAuthModal = () => import('@/components/auth/auth-modal').then((mod) => mod.AuthModal);
const loadConfirmationDialog = () =>
  import('@/components/research-confirmation-dialog').then((mod) => mod.ResearchConfirmationDialog);
const AuthModal = dynamic(loadAuthModal);
const ResearchConfirmationDialog = dynamic(loadConfirmationDialog);
const SettingsModal = dynamic(() => import('@/components/user/settings-modal').then((mod) => mod.SettingsModal));
const SubscriptionModal = dynamic(() => import('@/components/user/subscription-modal').then((mod) => mod.SubscriptionModal));

const loadMotionFeatures = () => import('@/lib/motion-features').then((mod) => mod.default);

function preloadDialogs() {
  onIdle(() => {
    loadAuthModal().catch(() => {});
    loadConfirmationDialog().catch(() => {});
  });
}

const EMPTY_PARAMS = new URLSearchParams();

// useSearchParams opts its nearest Suspense boundary out of prerendering, so it lives in this
// empty component and the page itself stays in the static HTML.
function SearchParamsListener({ onChange }: { onChange: (params: URLSearchParams) => void }) {
  const searchParams = useSearchParams();
  useEffect(() => {
    onChange(new URLSearchParams(searchParams.toString()));
  }, [searchParams, onChange]);
  return null;
}

function HomeContent({ searchParams }: { searchParams: URLSearchParams }) {
  const { user, valyuAccessToken, loading } = useAuthStore();
  const queryClient = useQueryClient();
  const router = useRouter();
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [pendingLocation, setPendingLocation] = useState<{ name: string; lat: number; lng: number; taskId?: string } | null>(null);
  const [notification, setNotification] = useState<{ type: 'success' | 'error' | 'info'; message: string } | null>(null);
  const [selectedLocation, setSelectedLocation] = useState<{ name: string; lat: number; lng: number } | null>(null);
  const [showConfirmDialog, setShowConfirmDialog] = useState(false);
  const [confirmLocation, setConfirmLocation] = useState<{ name: string; lat: number; lng: number } | null>(null);
  const [customInstructions, setCustomInstructions] = useState<string | undefined>(undefined);
  const [excludedSources, setExcludedSources] = useState<string[] | undefined>(undefined);
  const [globeTheme, setGlobeTheme] = useState<GlobeTheme>('satellite-streets-v12');
  const globeRef = useRef<any>(null);
  const [showMobileSettings, setShowMobileSettings] = useState(false);
  const [showMobileSubscription, setShowMobileSubscription] = useState(false);
  const [showMobileHistory, setShowMobileHistory] = useState(false);

  const mountAuthModal = useEverOpened(showAuthModal);
  const mountMobileSettings = useEverOpened(showMobileSettings);
  const mountMobileSubscription = useEverOpened(showMobileSubscription);

  // Check if user is signed in with Valyu
  const isSignedIn = !!user && !!valyuAccessToken;
  const isSelfHosted = process.env.NEXT_PUBLIC_APP_MODE === 'self-hosted';

  // Handle URL messages from auth callbacks
  useEffect(() => {
    const message = searchParams.get('message');
    const error = searchParams.get('error');

    if (message === 'email_updated') {
      setNotification({ type: 'success', message: 'Email address successfully updated!' });
      router.replace('/');
    } else if (message === 'email_link_expired') {
      setNotification({ type: 'error', message: 'Email confirmation link has expired. Please request a new email change.' });
      router.replace('/');
    } else if (error === 'auth_failed') {
      setNotification({ type: 'error', message: 'Authentication failed. Please try again.' });
      router.replace('/');
    }

    // Handle checkout success
    const checkoutSuccess = searchParams.get('checkout');
    if (checkoutSuccess === 'success') {
      setNotification({ type: 'success', message: 'Payment setup successful!' });
      queryClient.invalidateQueries({ queryKey: ['user-subscription'] });
      router.replace('/');
    }
  }, [searchParams, router, queryClient]);

  // Auto-dismiss notifications
  useEffect(() => {
    if (notification) {
      const timer = setTimeout(() => {
        setNotification(null);
      }, 5000);
      return () => clearTimeout(timer);
    }
  }, [notification]);

  const handleLocationClick = useCallback(async (location: { name: string; lat: number; lng: number }, taskId?: string) => {
    track('location_clicked', { location: location.name });
    // Warm the research overlay chunk while the user confirms
    void import('@/components/history-research-interface');

    // If this is loading existing research (has taskId), allow it
    if (taskId) {
      setSelectedLocation(location);
      const params = new URLSearchParams(window.location.search);
      params.set('research', taskId);
      window.history.pushState({}, '', `?${params.toString()}`);
      return;
    }

    // Require Valyu sign-in (except in self-hosted mode)
    if (!isSelfHosted && !isSignedIn) {
      setShowAuthModal(true);
      return;
    }

    // Show confirmation dialog
    setConfirmLocation(location);
    setShowConfirmDialog(true);
  }, [isSignedIn, isSelfHosted]);

  const handleConfirmResearch = useCallback((instructions?: string, sources?: string[]) => {
    if (confirmLocation) {
      // Double-check sign-in before starting research
      if (!isSelfHosted && !isSignedIn) {
        setShowConfirmDialog(false);
        setShowAuthModal(true);
        return;
      }

      setCustomInstructions(instructions);
      setExcludedSources(sources);
      setSelectedLocation(confirmLocation);
      setShowConfirmDialog(false);
      setConfirmLocation(null);
    }
  }, [confirmLocation, isSignedIn, isSelfHosted]);

  const handleCancelResearch = useCallback(() => {
    setShowConfirmDialog(false);
    setConfirmLocation(null);
  }, []);

  const handleCloseResearch = useCallback(() => {
    setSelectedLocation(null);

    // Remove research ID from URL
    const params = new URLSearchParams(window.location.search);
    params.delete('research');
    const newUrl = params.toString() ? `?${params.toString()}` : '/';
    window.history.pushState({}, '', newUrl);

    // Trigger popstate to update searchParams
    window.dispatchEvent(new PopStateEvent('popstate'));
  }, []);

  // Handle URL-based research loading
  useEffect(() => {
    const researchId = searchParams.get('research');
    if (researchId && !selectedLocation) {
      // Fetch task data to get the actual location
      const fetchTaskData = async () => {
        try {
          const response = await fetch('/api/research/tasks');
          const data = await response.json();
          const tasks = data?.tasks || [];
          const task = tasks.find((t: any) => t.deepresearchId === researchId);

          if (task) {
            setSelectedLocation({
              name: task.locationName,
              lat: task.locationLat,
              lng: task.locationLng,
            });
          } else {
            // Fallback if task not found
            setSelectedLocation({
              name: 'Loading research...',
              lat: 0,
              lng: 0,
            });
          }
        } catch (error) {
          // Fallback on error
          setSelectedLocation({
            name: 'Loading research...',
            lat: 0,
            lng: 0,
          });
        }
      };

      fetchTaskData();
    }
  }, [searchParams]); // Remove selectedLocation from deps to prevent re-opening

  // Handle show-auth-modal event from sidebar
  useEffect(() => {
    const handleShowAuthModal = () => {
      setShowAuthModal(true);
    };

    window.addEventListener('show-auth-modal', handleShowAuthModal);
    return () => window.removeEventListener('show-auth-modal', handleShowAuthModal);
  }, []);

  const handleFeelingLucky = useCallback(() => {
    // Require Valyu sign-in (except in self-hosted mode)
    if (!isSelfHosted && !isSignedIn) {
      setShowAuthModal(true);
      return;
    }

    if (globeRef.current) {
      globeRef.current.selectRandomLocation();
    }
  }, [isSignedIn, isSelfHosted]);

  return (
    <div className="flex h-screen w-full bg-background overflow-hidden">
      {/* Sidebar */}
      <Sidebar globeTheme={globeTheme} onGlobeThemeChange={(theme) => setGlobeTheme(theme as GlobeTheme)} />

      {/* Main content */}
      <div className="flex-1 flex flex-col overflow-hidden">
        {/* Header - Clean Layout */}
        <header className="absolute top-0 left-0 right-0 z-20 pointer-events-none">
          {/* Title Section - Centered */}
          <div
            className="enter-from [--enter-opacity:1] [--enter-y:-20px] flex justify-center pt-6 sm:pt-8 md:pt-12 pb-3 sm:pb-4 pointer-events-auto px-4"
          >
            <div className="text-center">
              <div
                className="enter-from [--enter-opacity:1] [--enter-scale:0.9] [--enter-duration:0.8s] [--enter-delay:0.2s] relative inline-block group cursor-pointer"
              >
                <h1 className="text-4xl sm:text-5xl md:text-6xl lg:text-7xl font-light tracking-tight mb-3 sm:mb-4 relative inline-block transition-transform duration-300 ease-out group-hover:-rotate-[5deg]">
                  <span className="font-serif italic bg-gradient-to-br from-primary-foreground via-primary-foreground/95 to-primary-foreground/90 bg-clip-text text-transparent drop-shadow-lg">
                    History
                  </span>
                  <span
                    className="enter-from [--enter-opacity:1] [--enter-scale-x:0] [--enter-duration:1s] [--enter-delay:0.6s] block w-full absolute -bottom-1 left-1/2 -translate-x-1/2 h-[2px] bg-gradient-to-r from-transparent via-primary-foreground/60 to-transparent"
                  />
                </h1>

                {/* By Valyu Logo - Hidden on mobile, slides out on desktop */}
                <div className="hidden sm:flex absolute left-full top-1/2 -translate-y-1/2 items-center gap-2.5 ml-4 whitespace-nowrap opacity-0 -translate-x-5 transition-all duration-300 ease-out group-hover:opacity-100 group-hover:translate-x-0 pointer-events-none">
                  <span className="text-base md:text-lg text-primary-foreground/70 drop-shadow-md font-light">By</span>
                  <Image
                    src="/valyu.svg"
                    alt="Valyu"
                    width={140}
                    height={140}
                    className="h-8 md:h-10 w-auto opacity-90 drop-shadow-md invert brightness-0 contrast-200"
                  />
                </div>
              </div>
              <p
                className="text-sm sm:text-base text-primary-foreground/90 font-light tracking-wide drop-shadow-md px-4"
              >
                Discover the stories behind every place on Earth
              </p>
            </div>
          </div>

          {/* I'm Feeling Lucky - Top Right */}
          <div
            className="enter-from [--enter-x:20px] [--enter-delay:0.3s] absolute top-4 sm:top-6 md:top-8 right-4 sm:right-6 md:right-8 pointer-events-auto"
          >
            <button
              onClick={handleFeelingLucky}
              className="group relative px-3 sm:px-4 md:px-6 py-2 sm:py-2.5 md:py-3 text-xs sm:text-sm font-semibold bg-card/90 backdrop-blur-xl text-card-foreground border border-border rounded-full transition-all hover:scale-105 hover:-translate-y-0.5 active:scale-95 shadow-xl hover:shadow-2xl hover:bg-card hover:border-border/80 flex items-center gap-1.5 sm:gap-2 md:gap-2.5 min-h-11"
            >
              <Shuffle className="h-3.5 w-3.5 sm:h-4 sm:w-4 group-hover:rotate-180 transition-transform duration-500" />
              <span className="hidden sm:inline">Random Location</span>
              <span className="sm:hidden">Random</span>
            </button>
          </div>
        </header>

        {/* Globe container */}
        <div className="flex-1 overflow-hidden relative">
          <Globe ref={globeRef} onLocationClick={handleLocationClick} theme={globeTheme} onReady={preloadDialogs} />
        </div>

        {/* Bottom bar */}
        <BottomBar
          onShowAuth={() => setShowAuthModal(true)}
          onShowSettings={() => setShowMobileSettings(true)}
          onShowSubscription={() => setShowMobileSubscription(true)}
          onShowHistory={() => setShowMobileHistory(true)}
        />
      </div>

      {/* Research interface overlay */}
      <AnimatePresence>
        {selectedLocation && (
          <m.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
          >
            <HistoryResearchInterface
              location={selectedLocation}
              onClose={handleCloseResearch}
              onTaskCreated={(taskId) => {
                // Update URL with research ID
                const params = new URLSearchParams(window.location.search);
                params.set('research', taskId);
                window.history.pushState({}, '', `?${params.toString()}`);
              }}
              initialTaskId={searchParams.get('research') || undefined}
              customInstructions={customInstructions}
              excludedSources={excludedSources}
            />
          </m.div>
        )}
      </AnimatePresence>

      {/* Modals and dialogs */}
      {showConfirmDialog && (
        <ResearchConfirmationDialog
          location={confirmLocation}
          onConfirm={handleConfirmResearch}
          onCancel={handleCancelResearch}
          onSignUp={() => {
            setShowConfirmDialog(false);
            setShowAuthModal(true);
          }}
        />
      )}

      {mountAuthModal && (
        <AuthModal
          open={showAuthModal}
          onClose={() => setShowAuthModal(false)}
          onSignUpSuccess={(message) => {
            // Don't close modal - let user see success message and click "Got it"
            // Just show notification as well
            setNotification({ type: 'success', message });
          }}
        />
      )}

      {mountMobileSettings && (
        <SettingsModal
          open={showMobileSettings}
          onClose={() => setShowMobileSettings(false)}
        />
      )}

      {mountMobileSubscription && (
        <SubscriptionModal
          open={showMobileSubscription}
          onClose={() => setShowMobileSubscription(false)}
        />
      )}

      {/* Notifications */}
      <AnimatePresence>
        {notification && (
          <m.div
            initial={{ opacity: 0, y: -50 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -50 }}
            className="fixed top-4 right-4 z-50"
          >
            <div
              className={`flex items-center gap-3 px-4 py-3 rounded-lg shadow-lg border ${
                notification.type === 'success'
                  ? 'bg-green-500/10 border-green-500/20'
                  : notification.type === 'info'
                  ? 'bg-blue-500/10 border-blue-500/20'
                  : 'bg-red-500/10 border-red-500/20'
              }`}
            >
              {notification.type === 'success' ? (
                <CheckCircle className="h-5 w-5 text-green-600" />
              ) : notification.type === 'info' ? (
                <Sparkles className="h-5 w-5 text-blue-600" />
              ) : (
                <AlertCircle className="h-5 w-5 text-red-600" />
              )}
              <p className="text-sm font-medium">{notification.message}</p>
            </div>
          </m.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export default function Home() {
  const [searchParams, setSearchParams] = useState(EMPTY_PARAMS);

  // Mapbox fetches its style and tiles from here as soon as it starts
  preconnect('https://api.mapbox.com', { crossOrigin: 'anonymous' });

  return (
    <LazyMotion features={loadMotionFeatures}>
      <Suspense fallback={null}>
        <SearchParamsListener onChange={setSearchParams} />
      </Suspense>
      <HomeContent searchParams={searchParams} />
    </LazyMotion>
  );
}
