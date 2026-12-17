import { useEffect, useRef, useState } from 'react';
import { ArrowUpRight, Menu } from 'lucide-react';
import film from '../../assets/passage/passage.mp4';
import hero from '../../assets/passage/hero.jpg';
import impact from '../../assets/passage/impact.jpg';
import principles from '../../assets/passage/principles.jpg';
import { openConsole } from '../console/consoleBus';
import { useScrollTo } from './useScrollTo';
import { HOURS_PER_YEAR } from './automation';
import { RESUME } from './contact';
import './Passage.css';

const impactMetrics = [
    { value: HOURS_PER_YEAR.toLocaleString('en-US') + '+', label: 'hours saved a year' },
    { value: '20+', label: 'AI agents in production' },
    { value: '12', label: 'analytics engineers' },
    { value: '20', label: 'years across three industries' },
];

const scenes = [
    { id: 'top', title: 'Hero', still: hero, progress: 0 },
    { id: 'proof', title: 'Impact', still: impact, progress: .375 },
    { id: 'principle', title: 'Principles', still: principles, progress: .73 },
];
const last = 359 / 24;
// Scene cuts in the supplied film, measured at 24 fps.
const impactCut = 128 / 24;
const principlesCut = 247 / 24;
const cues = [[0, 0], [.22, 3.7], [.34, impactCut], [.47, 7.25], [.68, principlesCut], [.84, 12.7], [1, last]];
const heroBeat = 2.52;
const impactBeats = [6.69, 7.83, 8.98];
const principleBeat = 12.75;
const clamp = (v: number) => Math.max(0, Math.min(1, v));

// Scroll and real-time playback share the same piecewise camera timing.
function mapCue(value: number, from: 0 | 1) {
    const i = cues.findIndex(pt => pt[from] >= value);
    const to = 1 - from;
    if (i < 0) return cues[cues.length - 1][to];
    if (i === 0) return 0;
    const a = cues[i - 1], b = cues[i];
    return a[to] + (b[to] - a[to]) * (value - a[from]) / (b[from] - a[from]);
}

const reducedMotion = '(prefers-reduced-motion: reduce)';

export default function Passage() {
    const root = useRef<HTMLDivElement>(null);
    const stage = useRef<HTMLDivElement>(null);
    const player = useRef<HTMLVideoElement>(null);
    const scrollTo = useScrollTo();
    const [current, setCurrent] = useState(0);
    const autoplayAttempted = useRef(false);
    const [failed, setFailed] = useState(false);
    const [stills, setStills] = useState(() => window.matchMedia(reducedMotion).matches);
    const fixed = stills || failed;

    useEffect(() => {
        const mq = window.matchMedia(reducedMotion);
        const change = () => {
            if (mq.matches) player.current?.pause();
            setStills(mq.matches);
        };
        mq.addEventListener('change', change);
        return () => mq.removeEventListener('change', change);
    }, []);

    useEffect(() => {
        const container = root.current!, screen = stage.current!, video = player.current!;
        const copy = screen.querySelectorAll('section');
        const heroLines = screen.querySelectorAll<HTMLElement>('[data-hero-beat]');
        const metricPanels = screen.querySelectorAll<HTMLElement>('[data-impact-beat]');
        const principlePanels = screen.querySelectorAll<HTMLElement>('[data-principle-beat]');
        const portrait = window.matchMedia('(max-aspect-ratio: 4/5)');
        let frame = 0, desired = 0, active = -1, span = 1;
        let start = 0;

        function paint(time: number) {
            const id = time < impactCut ? 0 : time < principlesCut ? 1 : 2;
            if (id !== active) {
                active = id;
                setCurrent(id);
            }
            const alpha = [
                1 - clamp((time - impactCut + .48) / .48),
                Math.min(clamp((time - impactCut) / .55), 1 - clamp((time - principlesCut + .48) / .48)),
                clamp((time - principlesCut) / .65),
            ];
            copy.forEach((s, i) => {
                const opacity = fixed ? Number(i === id) : alpha[i];
                s.style.opacity = String(opacity);
                s.style.translate = fixed ? 'none' : '0 ' + (1 - opacity) * (i < id || (i === id && time > 7) || i === 0 ? -16 : 16) + 'px';
            });
            // The typography follows the same film time in either scroll direction.
            const heroBlend = clamp((time - heroBeat + .13) / .26);
            heroLines.forEach((el, i) => { el.style.opacity = String(i === 0 ? 1 - heroBlend : heroBlend); });
            const metric = impactBeats.filter(cut => time >= cut).length;
            const principle = Number(time >= principleBeat);
            metricPanels.forEach((el, i) => { el.hidden = i !== metric; });
            principlePanels.forEach((el, i) => { el.hidden = i !== principle; });
            const x = portrait.matches ? 70 : 56;
            const focus = fixed ? [x, 51, 58][id]
                : x + (51 - x) * clamp((time - impactCut + .18) / .55) + 7 * clamp((time - principlesCut) / 1.5);
            screen.style.setProperty('--focus', focus + '%');
        }

        function seek() {
            // Let the decoder finish a pending seek, then go to the latest scroll position.
            if (fixed || !video.paused || video.seeking || video.readyState < 1) return;
            if (Math.abs(video.currentTime - desired) > .019) video.currentTime = desired;
        }
        function sync() {
            if (!video.paused) return;
            const time = mapCue(clamp((window.scrollY - start) / span), 0);
            if (time === desired && active !== -1) return;
            desired = time;
            paint(time);
            seek();
        }
        function measure() {
            start = container.getBoundingClientRect().top + window.scrollY;
            span = Math.max(1, container.offsetHeight - screen.offsetHeight);
            active = -1;
            sync();
        }
        function playback() {
            if (video.paused) return;
            desired = Math.min(last, video.currentTime);
            paint(desired);
            // Leave enough reading time at the existing cuts without changing the source.
            const rate = desired >= impactCut ? .5 : 1;
            if (video.playbackRate !== rate) video.playbackRate = rate;
            scrollTo(start + span * mapCue(desired, 1), { immediate: true });
            frame = requestAnimationFrame(playback);
        }
        function play() {
            cancelAnimationFrame(frame);
            playback();
        }
        function pause() {
            cancelAnimationFrame(frame);
            if (video.ended) scrollTo(start + span, { immediate: true });
            sync();
        }
        function stop() {
            autoplayAttempted.current = true;
            video.pause();
        }
        function onKey(event: KeyboardEvent) {
            if (['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' '].includes(event.key)) stop();
        }
        function onVisibility() {
            if (document.hidden && !video.paused) stop();
        }
        function startAutoplay() {
            if (autoplayAttempted.current || fixed || document.hidden) return;
            autoplayAttempted.current = true;
            if (window.scrollY > start + 4 || (location.hash && location.hash !== '#top')) return;
            video.play().catch(error => {
                // If autoplay is blocked, the poster and scroll scrubbing remain usable.
                if (error.name !== 'AbortError' && error.name !== 'NotAllowedError') setFailed(true);
            });
        }
        const resize = new ResizeObserver(measure);
        resize.observe(container);
        measure();
        video.addEventListener('loadedmetadata', seek);
        video.addEventListener('canplay', startAutoplay);
        if (video.readyState >= 3) startAutoplay();
        video.addEventListener('seeked', seek);
        video.addEventListener('play', play);
        video.addEventListener('pause', pause);
        window.addEventListener('scroll', sync, { passive: true });
        window.addEventListener('resize', measure);
        window.addEventListener('wheel', stop, { passive: true });
        window.addEventListener('touchmove', stop, { passive: true });
        window.addEventListener('keydown', onKey);
        window.addEventListener('pointerdown', stop, { passive: true });
        document.addEventListener('visibilitychange', onVisibility);
        return () => {
            cancelAnimationFrame(frame);
            resize.disconnect();
            video.removeEventListener('loadedmetadata', seek);
            video.removeEventListener('canplay', startAutoplay);
            video.removeEventListener('seeked', seek);
            video.removeEventListener('play', play);
            video.removeEventListener('pause', pause);
            window.removeEventListener('scroll', sync);
            window.removeEventListener('resize', measure);
            window.removeEventListener('wheel', stop);
            window.removeEventListener('touchmove', stop);
            window.removeEventListener('keydown', onKey);
            window.removeEventListener('pointerdown', stop);
            document.removeEventListener('visibilitychange', onVisibility);
        };
    }, [scrollTo, fixed]);

    function jump(id: string) {
        player.current?.pause();
        scrollTo('#' + id, { immediate: fixed });
    }
    return (
        <div className="passage" id="top" ref={root}>
            {scenes.slice(1).map(s => <span key={s.id} id={s.id} aria-hidden="true"
                style={{ position: 'absolute', top: (s.progress * 490) + 'svh' }} />)}
            <div ref={stage} className="passage-stage">
                <video ref={player} hidden={fixed} src={fixed ? undefined : film} poster={hero}
                    muted playsInline preload="auto" aria-hidden="true" onError={() => setFailed(true)} />
                {fixed && <img src={scenes[current].still} alt="" />}
                <div className="passage-shade" />
                <header>
                    <button className="passage-brand" onClick={() => jump('top')} aria-label="Back to start">WT.</button>
                    <div className="passage-menu">
                        <a href={RESUME} target="_blank" rel="noopener">Résumé <ArrowUpRight size={17} /></a>
                        <button aria-label="Search projects, career and contact" onClick={() => { player.current?.pause(); openConsole(); }}>
                            <Menu size={21} />
                        </button>
                    </div>
                </header>
                <section>
                    <div className="passage-meta">Associate Director · Agoda</div>
                    <h1>Wutcharin <em>Thatan</em></h1>
                    {fixed ? <p>I lead FinTech Data &amp; Automation at Agoda. We build tools that give finance teams time back.</p>
                        : <>
                            <div className="passage-hero-lines" aria-hidden="true">
                                <p data-hero-beat="0">I lead FinTech Data &amp; Automation at Agoda.</p>
                                <p data-hero-beat="1">We build tools that give finance teams time back.</p>
                            </div>
                            <p className="sr-only">I lead FinTech Data &amp; Automation at Agoda. We build tools that give finance teams time back.</p>
                        </>}
                </section>
                <section aria-label="Impact">
                    <div className="passage-meta">Impact · Finance operations</div>
                    {!fixed && <div aria-hidden="true">
                        {impactMetrics.map(({ value, label }, i) => (
                            <h2 key={label} data-impact-beat={i} hidden={i !== 0}><b>{value}</b><br /><em>{label}</em></h2>
                        ))}
                    </div>}
                    <ul className={fixed ? 'passage-static-metrics' : 'sr-only'}>
                        {impactMetrics.map(({ value, label }) => (
                            <li key={label}><strong>{value}</strong> {label}</li>
                        ))}
                    </ul>
                </section>
                <section aria-label="Principles">
                    <div className="passage-meta">Principles · Human judgment</div>
                    {!fixed && <div aria-hidden="true">
                        <div data-principle-beat="0">
                            <h2>Automate the routine.<br /><em>Keep human judgment.</em></h2>
                            <p>Matched payments clear. Exceptions go to a person with the evidence.</p>
                        </div>
                        <div data-principle-beat="1" hidden>
                            <h2>Build in safeguards.<br /><em>Test every release.</em></h2>
                            <p>Set clear limits, flag exceptions, and test agents before and after release.</p>
                        </div>
                    </div>}
                    <div className={fixed ? 'passage-static-principles' : 'sr-only'}>
                        <h2>Automate the routine. Keep human judgment.</h2>
                        <p>Matched payments clear. Exceptions go to a person with the evidence.</p>
                        <h2>Build in safeguards. Test every release.</h2>
                        <p>Set clear limits, flag exceptions, and test agents before and after release.</p>
                    </div>
                </section>
            </div>
        </div>
    );
}
