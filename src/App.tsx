import { BrowserRouter as Router, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { useEffect, useState, lazy, Suspense } from 'react';
import Home from './pages/Home';
import { detectTier, type Tier } from './scene/tier';
import { CustomCursor, PageTransition } from './lib/motion';
import ScrollProvider, { useLenis } from './lib/scroll/ScrollProvider';
import CommandPalette from './components/console/CommandPalette';
import IntroDialog from './components/intro/IntroDialog';

// The persistent WebGL world ships in its own chunk and mounts after first
// paint — the DOM hero owns the LCP, the field fades in behind it.
const SceneRoot = lazy(() => import('./scene/SceneRoot'));

const DeferredScene = () => {
  const [tier, setTier] = useState<Tier | null>(null);
  useEffect(() => {
    // Check the static fallback before requesting the Three.js bundle.
    const prepare = () => setTier(detectTier());
    // requestIdleCallback is missing on older Safari — fall back to a timer.
    const ric: typeof window.requestIdleCallback | undefined = window.requestIdleCallback;
    if (ric) {
      const id = ric(prepare, { timeout: 2500 });
      return () => window.cancelIdleCallback(id);
    }
    const t = window.setTimeout(prepare, 1200);
    return () => window.clearTimeout(t);
  }, []);
  if (!tier) return null;
  return (
    <Suspense fallback={null}>
      <SceneRoot tier={tier} />
    </Suspense>
  );
};

// Project sub-pages are code-split — each becomes its own chunk loaded on
// navigation. This keeps the initial bundle lean since most visitors only
// hit a handful of routes.
const GeminiOCRPage = lazy(() => import('./pages/GeminiOCRPage'));
const ResumeBuilderPage = lazy(() => import('./pages/ResumeBuilderPage'));
const SlipVerifyPage = lazy(() => import('./pages/SlipVerifyPage'));
const PidngodPage = lazy(() => import('./pages/PidngodPage'));
const CollectionsPage = lazy(() => import('./pages/CollectionsPage'));
const RiskGuardPage = lazy(() => import('./pages/RiskGuardPage'));
const ProjectFlowPage = lazy(() => import('./pages/ProjectFlowPage'));
const ReviewFlowPage = lazy(() => import('./pages/ReviewFlowPage'));
const QueryFlowPage = lazy(() => import('./pages/QueryFlowPage'));
const FutureOfWorkPage = lazy(() => import('./pages/FutureOfWorkPage'));
const AIEvolutionPage = lazy(() => import('./pages/AIEvolutionPage'));
const AgenticAIPage = lazy(() => import('./pages/AgenticAIPage'));
const HumanEdgePage = lazy(() => import('./pages/HumanEdgePage'));
const KarpathyDeepDivePage = lazy(() => import('./pages/KarpathyDeepDivePage'));

const ScrollToTop = () => {
  const { pathname } = useLocation();
  const lenis = useLenis();
  useEffect(() => {
    // Reset through Lenis when it owns the scroll, so its internal position
    // stays in sync; plain window scroll otherwise.
    if (lenis) {
      lenis.scrollTo(0, { immediate: true });
    } else {
      window.scrollTo(0, 0);
    }
  }, [pathname, lenis]);
  return null;
};

// Minimal branded loader shown during a chunk fetch. Transparent over the
// persistent field — the world keeps moving while the chunk arrives.
const RouteLoader = () => (
  <div className="fixed inset-0 z-[8000] flex flex-col items-center justify-center gap-4 bg-bg/60">
    <div className="relative h-8 w-8">
      <div className="absolute inset-0 rounded-full border border-white/10" />
      <div className="absolute inset-0 rounded-full border-t border-signal animate-spin [animation-duration:0.9s]" />
    </div>
    <span className="font-mono text-[9px] uppercase tracking-[0.3em] text-white/35">
      Resolving / Signal
    </span>
  </div>
);

const AnimatedRoutes = () => {
  const location = useLocation();
  return (
    <PageTransition>
      <Suspense fallback={<RouteLoader />}>
        <Routes location={location} key={location.pathname}>
          <Route path="/" element={<Home />} />
          <Route path="/gemini-ocr" element={<GeminiOCRPage />} />
          <Route path="/resume-builder" element={<ResumeBuilderPage />} />
          <Route path="/slip-verify" element={<SlipVerifyPage />} />
          <Route path="/pidngod" element={<PidngodPage />} />
          <Route path="/collections" element={<CollectionsPage />} />
          <Route path="/risk-guard" element={<RiskGuardPage />} />
          <Route path="/project-flow" element={<ProjectFlowPage />} />
          <Route path="/review-flow" element={<ReviewFlowPage />} />
          <Route path="/query-flow" element={<QueryFlowPage />} />
          <Route path="/ai-evolution" element={<AIEvolutionPage />} />
          <Route path="/future-of-work" element={<FutureOfWorkPage />} />
          <Route path="/agentic-ai" element={<AgenticAIPage />} />
          <Route path="/human-edge" element={<HumanEdgePage />} />
          <Route path="/karpathy-deep-dive" element={<KarpathyDeepDivePage />} />
          {/* Retired or mistyped paths go home rather than to a blank page. */}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
    </PageTransition>
  );
};

function App() {
  return (
    <Router>
      <a href="#main-content" className="skip-link">Skip to main content</a>
      <ScrollProvider>
        <ScrollToTop />
        <DeferredScene />
        <CustomCursor />
        <CommandPalette />
        <IntroDialog />
        {/* DOM content layer — sits above the fixed z-0 scene canvas. */}
        <div className="relative z-10">
          <AnimatedRoutes />
        </div>
      </ScrollProvider>
    </Router>
  );
}

export default App;
