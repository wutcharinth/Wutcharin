import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { motion, useScroll, useTransform } from 'framer-motion';
import { ArrowRight, ArrowDown, ArrowUpRight, Download } from 'lucide-react';
import { MagneticButton, usePrefersReducedMotion } from '../../lib/motion';
import { detectTier, heroReelRequested, heroVariant, simsAllowed } from '../../scene/tier';
import { sceneBus } from '../../scene/sceneBus';
import { useTheme } from '../../lib/theme';
import KineticWord from './KineticWord';
import HeroReel from './HeroReel';
import { heroScene } from './scenes';
import { AGENT_COUNT, DOMAINS } from './agents';
import { useBangkokTime } from './useBangkokTime';
import { eloFocus } from '../../data/projects';
import { HOURS_PER_YEAR } from './automation';
import { RESUME } from './contact';
import { useScrollTo } from './useScrollTo';

const Constellation = lazy(() => import('./constellation/Constellation'));

// Keep the existing hero until the original MP4 is included in the build.
const trefoil = import.meta.glob<string>('/src/assets/trefoil.mp4', {
    eager: true, query: '?url', import: 'default',
})['/src/assets/trefoil.mp4'];

const ease = [0.16, 1, 0.3, 1] as const;

/**
 * Chapter 00: show the introduction immediately while the constellation loads.
 */
export default function Arrival() {
    const tier = useMemo(() => detectTier(), []);
    const sceneOff = tier === null;
    const reel = useMemo(() => heroReelRequested(), []);
    const reduced = usePrefersReducedMotion();
    const [failed, setFailed] = useState(false);
    const videoRef = useRef<HTMLVideoElement>(null);
    const filmEnabled = useMemo(() => {
        if (!trefoil || typeof window === 'undefined') return false;
        const params = new URLSearchParams(window.location.search);
        return !params.has('hero') && params.get('tier') !== 'off';
    }, []);
    const showFilm = filmEnabled && !failed && !reduced;
    const canShowAgents = useMemo(() => heroVariant() === 'agents' && simsAllowed(), []);
    const agents = canShowAgents && !showFilm && !reduced;
    const hasStage = agents || showFilm;
    const stageRef = useRef<HTMLDivElement>(null);
    const [stageOn, setStageOn] = useState(false);

    useEffect(() => {
        const el = stageRef.current;
        if (!hasStage || !el) return;
        const io = new IntersectionObserver(([e]) => setStageOn(e.isIntersecting), { threshold: 0.05 });
        io.observe(el);
        return () => io.disconnect();
    }, [hasStage]);

    useEffect(() => {
        const video = videoRef.current;
        if (!video || !showFilm) return;
        if (!stageOn) {
            video.pause();
            return;
        }
        let active = true;
        video.play().catch(() => {
            if (active) setFailed(true);
        });
        return () => { active = false; };
    }, [showFilm, stageOn]);

    const time = useBangkokTime();

    const scrollTo = useScrollTo();

    const { scrollY } = useScroll();
    const lift = useTransform(scrollY, [0, 600], [0, -72]);
    const fade = useTransform(scrollY, [0, 440], [1, 0]);

    // The portrait (?hero=portrait) has a map per theme: re-form it when the theme changes.
    const theme = useTheme();
    const firstTheme = useRef(theme);
    useEffect(() => {
        if (theme === firstTheme.current) return;
        firstTheme.current = theme;
        if (sceneOff || window.scrollY >= window.innerHeight * 0.5) return;
        sceneBus.apply(heroScene());
    }, [theme, sceneOff]);

    useEffect(() => {
        if (sceneOff) return;
        const atTop = () => window.scrollY < window.innerHeight * 0.5;
        const t = window.setTimeout(() => atTop() && sceneBus.apply(heroScene()), 650);
        let r = 0;
        const onResize = () => {
            window.clearTimeout(r);
            r = window.setTimeout(() => atTop() && sceneBus.apply(heroScene()), 220);
        };
        window.addEventListener('resize', onResize);
        return () => {
            window.clearTimeout(t);
            window.clearTimeout(r);
            window.removeEventListener('resize', onResize);
        };
    }, [sceneOff]);

    return (
        <section
            id="top"
            aria-label="Introduction"
            className="relative flex min-h-[100svh] flex-col overflow-hidden px-6 md:px-10"
        >
            {reel && <HeroReel />}

            {/* Beside the name on desktop, above it on phones. */}
            {hasStage && (
                <motion.div
                    ref={stageRef}
                    style={{ opacity: fade }}
                    className="absolute inset-x-0 top-16 z-20 h-[clamp(172px,35svh,370px)] md:inset-x-auto md:right-[max(2.5vw,calc(50%-38rem))] md:top-1/2 md:h-[min(74svh,calc(44vw+9rem),49rem)] md:w-[44vw] md:max-w-[35rem] md:-translate-y-1/2"
                >
                    <motion.div
                        className="h-full w-full"
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        transition={{ delay: 0.35, duration: 0.85, ease }}
                    >
                        {showFilm ? (
                            <video
                                ref={videoRef}
                                src={trefoil}
                                muted loop playsInline preload="metadata"
                                aria-hidden="true"
                                className="pointer-events-none h-full w-full object-contain"
                                onError={() => setFailed(true)}
                            />
                        ) : (
                            <Suspense fallback={null}>
                                <Constellation running={stageOn} />
                            </Suspense>
                        )}
                    </motion.div>
                    {agents && <p className="sr-only">
                        An interactive constellation of {AGENT_COUNT} AI agents across {DOMAINS.map((d) => d.name).join(', ')}.
                    </p>}
                </motion.div>
            )}

            {/* Reading floor: soft midnight ramp behind the type so copy never competes with WebGL. */}
            <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 z-10 bg-[linear-gradient(0deg,var(--color-bg)_0%,transparent_55%)] md:bg-[linear-gradient(90deg,var(--color-bg)_0%,color-mix(in_srgb,var(--color-bg)_94%,transparent)_43%,transparent_69%)]"
            />

            <motion.div
                style={{ y: lift, opacity: fade }}
                className={`pointer-events-none relative z-30 mx-auto grid w-full max-w-6xl flex-1 grid-cols-1 content-end gap-5 pb-24 md:grid-cols-12 md:content-center md:pb-28 md:pt-24 ${hasStage ? 'pt-[calc(4.5rem+clamp(172px,35svh,370px))]' : 'pt-20'}`}
            >
                <div className="pointer-events-auto md:col-span-6">
                    <motion.p
                        initial={{ opacity: 0, y: -6 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.6, ease }}
                        className="mb-5 flex items-center gap-3 font-mono text-[10px] uppercase tracking-[0.16em] text-text md:mb-7 md:text-xs"
                    >
                        {!sceneOff && (
                            <img src="/portrait.jpg" alt="" width="40" height="40" className="size-9 rounded-full border border-hairline-strong object-cover grayscale md:size-11" />
                        )}
                        Associate Director
                        <span aria-hidden="true" className="h-px w-6 bg-text-mute" />
                        Agoda
                    </motion.p>

                    <h1 aria-label="Wutcharin Thatan" className="text-[clamp(3rem,16vw,7rem)] leading-[0.9] tracking-[-0.025em] md:text-[clamp(4rem,8.8vw,7.35rem)]">
                        <span className="block">
                            <KineticWord text="Wutcharin" className="text-text-strong" delay={0.04} />
                        </span>
                        <span className="flex items-center gap-[0.22em] font-serif text-[1.12em] font-normal italic leading-[0.96] tracking-[-0.025em]">
                            <span aria-hidden="true" className="h-px w-[0.9em] bg-hairline-strong" />
                            <KineticWord text="Thatan" className="text-text" delay={0.16} />
                        </span>
                    </h1>

                    <motion.div
                        initial={{ opacity: 0, y: 12 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ delay: 0.32, duration: 0.75, ease }}
                        className="mt-6 md:mt-8"
                    >
                        <p className="font-display text-xl font-medium leading-tight tracking-[-0.01em] text-text-strong lg:text-2xl">
                            FinTech Data &amp; Automation
                        </p>
                        <p className="mt-2 max-w-[26em] text-pretty text-[15px] leading-relaxed text-text-mute md:max-w-[min(42vw,26em)] lg:text-lg">
                            My team of 12 engineers uses AI and automation to save <strong className="font-medium text-text-strong">{HOURS_PER_YEAR.toLocaleString('en-US')}+&nbsp;hours</strong> of manual finance work a year.
                        </p>
                    </motion.div>

                    <motion.div
                        initial={{ opacity: 0, y: 8 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ delay: 0.45, duration: 0.7, ease }}
                        className="mt-6 flex flex-wrap items-center gap-2 min-[360px]:gap-3 md:mt-8"
                    >
                        <MagneticButton
                            as="a"
                            href="#work"
                            onClick={(e: { preventDefault: () => void }) => {
                                e.preventDefault();
                                scrollTo('#work');
                            }}
                            className="group rounded-full bg-text-strong px-3 py-3.5 min-[360px]:px-5 sm:px-7 text-sm font-medium tracking-wide text-bg transition-colors hover:bg-text"
                            data-cursor="view"
                        >
                            <span className="flex items-center gap-2">
                                View projects
                                <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
                            </span>
                        </MagneticButton>
                        <a
                            href={RESUME}
                            download="Wutcharin_Thatan_Resume.pdf"
                            data-cursor="open"
                            className="group inline-flex items-center gap-2 rounded-full border border-hairline-strong px-3 py-3.5 min-[360px]:px-4 text-sm font-medium text-text-strong transition-colors hover:border-signal hover:bg-panel-strong sm:px-6"
                        >
                            Résumé
                            <Download size={15} aria-hidden="true" />
                            <span className="sr-only">(PDF download)</span>
                        </a>
                    </motion.div>
                </div>

                {/* Without the live field, the portrait is a black and white plate. */}
                {sceneOff && !reel && !showFilm && (
                    <motion.figure
                        initial={{ opacity: 0, scale: 0.98 }}
                        animate={{ opacity: 1, scale: 1 }}
                        transition={{ delay: 0.25, duration: 1.0, ease }}
                        className="pointer-events-auto relative order-first mx-auto w-[min(22svh,14rem)] md:order-none md:col-span-5 md:w-full md:max-w-md"
                    >
                        <div className="relative aspect-square overflow-hidden [mask-image:radial-gradient(closest-side,#000_62%,transparent)]">
                            <img
                                src="/portrait.jpg"
                                alt="Portrait of Wutcharin Thatan"
                                width={600}
                                height={600}
                                fetchPriority="high"
                                className="block h-full w-full object-cover [filter:grayscale(1)_contrast(1.08)_brightness(0.92)]"
                            />
                            <div aria-hidden="true" className="absolute inset-0 bg-bg/25 mix-blend-multiply" />
                        </div>
                    </motion.figure>
                )}
            </motion.div>

            <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ delay: 0.6, duration: 0.7 }}
                className="absolute inset-x-0 bottom-0 z-30 px-6 md:px-10"
            >
                <div className="mx-auto flex h-20 max-w-6xl items-center justify-between gap-4 border-t border-hairline-strong">
                    <a href={eloFocus.link} target="_blank" rel="noopener noreferrer" data-cursor="open"
                        className="group flex min-h-12 items-center gap-3 text-text-strong">
                        <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-text-mute md:text-[11px]">Latest project</span>
                        <span className="font-display text-lg font-medium">{eloFocus.title}</span>
                        <span className="hidden text-sm text-text-mute lg:inline">{eloFocus.tagline}</span>
                        <ArrowUpRight size={16} aria-hidden="true" className="transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
                    </a>
                    <div className="flex items-center gap-5">
                        <span className="hidden font-mono text-[11px] uppercase tabular-nums tracking-[0.16em] text-text-mute sm:block">
                            Bangkok <span className="text-text-strong">{time}</span> ICT
                        </span>
                        <button type="button" onClick={() => scrollTo('#proof')} aria-label="Scroll to impact"
                            data-cursor="view" className="grid size-11 place-items-center rounded-full border border-hairline-strong text-text-strong transition-colors hover:bg-text-strong hover:text-bg">
                            <ArrowDown size={17} aria-hidden="true" />
                        </button>
                    </div>
                </div>
            </motion.div>
        </section>
    );
}
