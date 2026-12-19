import { useEffect, useRef, useState } from 'react';
import film from '../../assets/passage/passage.mp4';
import hero from '../../assets/passage/hero.jpg';
import impact from '../../assets/passage/impact.jpg';
import principles from '../../assets/passage/principles.jpg';
import { useScrollTo } from './useScrollTo';
import { HOURS_PER_YEAR } from './automation';
import './Passage.css';

const impactMetrics = [
    { value: HOURS_PER_YEAR.toLocaleString('en-US') + '+', label: 'hours saved a year in finance' },
    { value: '20+', label: 'AI agents in production' },
    { value: '12', label: 'analytics engineers' },
    { value: '20', label: 'years across three industries' },
];

const scenes = [
    { id: 'top', title: 'Overview', still: hero, progress: 0 },
    { id: 'proof', title: 'Impact', still: impact, progress: .375 },
    { id: 'principle', title: 'Philosophy', still: principles, progress: .73 },
];
const last = 359 / 24;
// Scene cuts in the supplied film, measured at 24 fps.
const impactCut = 128 / 24;
const principlesCut = 247 / 24;
// The delivered media has twice as many frames after the first cut, allowing
// a slower camera move at 24 fps without halving the browser playback rate.
const mediaTime = (t: number) => t <= impactCut ? t : impactCut + 2 * (t - impactCut);
const cueTime = (t: number) => t <= impactCut ? t : impactCut + (t - impactCut) / 2;
const cues = [[0, 0], [.22, 3.7], [.34, impactCut], [.47, 7.25], [.68, principlesCut], [.84, 12.7], [1, last]];
const heroBeat = 2.52;
const impactBeats = [6.69, 7.83, 8.98];
const principleBeat = 12.75;
const clamp = (v: number) => Math.max(0, Math.min(1, v));
const ease = (v: number) => {
    const t = clamp(v);
    return t * t * (3 - 2 * t);
};
const ramp = (t: number, from: number, to: number) => ease((t - from) / (to - from));
const sceneCuts = [impactCut, principlesCut];
const exitStart = last - .85;
const exitProgress = (time: number) => ramp(time, exitStart, last);

// Fade one line out before the next becomes legible, avoiding overlapping words.
function paintBeats(panels: NodeListOf<HTMLElement>, cuts: number[], time: number, half: number) {
    panels.forEach((panel, i) => {
        const enter = cuts[i - 1];
        const exit = cuts[i];
        const inAlpha = enter === undefined ? 1 : ramp(time, enter, enter + half);
        const outAlpha = exit === undefined ? 1 : 1 - ramp(time, exit - half, exit);
        const opacity = Math.min(inAlpha, outAlpha);
        panel.style.opacity = String(opacity);
        panel.style.translate = '0 ' + (8 * (1 - inAlpha) - 8 * (1 - outAlpha)) + 'px';
    });
}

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
    const primeFromGesture = useRef<() => void>(() => {});
    const [needsGesture, setNeedsGesture] = useState(false);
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
        const touch = window.matchMedia('(hover: none) and (pointer: coarse)').matches;
        // Set both DOM flags; the default mute reflects the HTML content attribute.
        if (touch && !fixed) video.defaultMuted = video.muted = true;
        let frame = 0, decodedFrame = 0, desired = 0, active = -1, span = 1;
        let start = 0, workStart = 0;
        let interrupted = false, priming = false, blocked = false, disposed = false;

        function scrollPosition(time: number) {
            const handoff = fixed ? 0 : Math.max(0, workStart - start - span);
            return start + span * mapCue(time, 1) + handoff * exitProgress(time);
        }

        function positionTime(y: number) {
            if (fixed || y <= scrollPosition(exitStart)) return mapCue(clamp((y - start) / span), 0);
            if (y >= scrollPosition(last)) return last;
            // The final shot keeps moving while its sticky viewport leaves the screen.
            let low = exitStart, high = last;
            for (let i = 0; i < 15; i++) {
                const mid = (low + high) / 2;
                if (scrollPosition(mid) < y) low = mid;
                else high = mid;
            }
            return (low + high) / 2;
        }

        function paint(time: number) {
            const id = time < impactCut ? 0 : time < principlesCut ? 1 : 2;
            if (id !== active) {
                active = id;
                screen.dataset.filmChapter = scenes[id].id;
                setCurrent(id);
            }
            const alpha = [
                1 - ramp(time, impactCut - .58, impactCut - .04),
                Math.min(ramp(time, impactCut + .02, impactCut + .52),
                    1 - ramp(time, principlesCut - .48, principlesCut - .04)),
                ramp(time, principlesCut + .02, principlesCut + .57) * (1 - ramp(time, exitStart, last - .08)),
            ];
            copy.forEach((s, i) => {
                const opacity = fixed ? Number(i === id) : alpha[i];
                s.style.opacity = String(opacity);
                s.style.translate = fixed ? 'none' : '0 ' + (1 - opacity) * (i < id || (i === id && time > 7) || i === 0 ? -16 : 16) + 'px';
            });
            // The typography follows the same film time in either scroll direction.
            paintBeats(heroLines, [heroBeat], time, .24);
            paintBeats(metricPanels, impactBeats, time, .16);
            paintBeats(principlePanels, [principleBeat], time, .24);
            const x = portrait.matches ? 70 : 56;
            const focus = fixed ? [x, 51, 58][id]
                : x + (51 - x) * ramp(time, impactCut - .25, impactCut + .42) + 7 * ramp(time, principlesCut - .25, principlesCut + .55);
            screen.style.setProperty('--focus', focus + '%');
        }

        function paintCut(time: number) {
            // Keep the dip on the displayed frame rather than the scroll seek target.
            const gap = Math.min(...sceneCuts.map(cut => Math.abs(cut - time)));
            const shade = .94 * (1 - ramp(gap, .05, .36));
            screen.style.setProperty('--cut-shade', String(shade));
            screen.style.setProperty('--exit-shade', String(.92 * exitProgress(time)));
        }
        const hasFrameCallback = typeof video.requestVideoFrameCallback === 'function';
        function observeDecodedFrame() {
            decodedFrame = video.requestVideoFrameCallback((_, meta) => {
                paintCut(cueTime(meta.mediaTime));
                if (blocked && video.paused && desired > 0 && Math.abs(meta.mediaTime - mediaTime(desired)) < .12) {
                    blocked = false;
                    setNeedsGesture(false);
                }
                observeDecodedFrame();
            });
        }
        function onSeeked() {
            if (!hasFrameCallback) paintCut(cueTime(video.currentTime));
            seek();
        }
        if (!fixed && hasFrameCallback) observeDecodedFrame();
        else paintCut(0);

        function seek() {
            // Let the decoder finish a pending seek, then go to the latest scroll position.
            if (fixed || !video.paused || video.seeking || video.readyState < 1) return;
            const target = mediaTime(desired);
            if (Math.abs(video.currentTime - target) > .019) video.currentTime = target;
        }
        function sync() {
            if (!priming && !video.paused) return;
            const time = positionTime(window.scrollY);
            if (time === desired && active !== -1) return;
            desired = time;
            paint(time);
            seek();
        }
        function measure() {
            start = container.getBoundingClientRect().top + window.scrollY;
            span = Math.max(1, container.offsetHeight - screen.offsetHeight);
            const work = document.getElementById('work');
            workStart = work ? work.getBoundingClientRect().top + window.scrollY : start + container.offsetHeight;
            active = -1;
            sync();
        }
        function playback() {
            if (video.paused) return;
            desired = Math.min(last, cueTime(video.currentTime));
            paint(desired);
            if (!hasFrameCallback) paintCut(desired);
            scrollTo(scrollPosition(desired), { immediate: true });
            frame = requestAnimationFrame(playback);
        }
        function play() {
            if (priming) return;
            if (blocked) {
                blocked = false;
                setNeedsGesture(false);
            }
            cancelAnimationFrame(frame);
            playback();
        }
        function pause() {
            cancelAnimationFrame(frame);
            if (video.ended && !interrupted) scrollTo(scrollPosition(last), { immediate: true });
            sync();
        }
        function stop() {
            autoplayAttempted.current = true;
            interrupted = true;
            video.pause();
        }
        function onKey(event: KeyboardEvent) {
            if (['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' '].includes(event.key)) stop();
        }
        function onVisibility() {
            if (document.hidden && !video.paused) stop();
        }
        function onFirstFrame() {
            if (priming) {
                blocked = false;
                setNeedsGesture(false);
                // Prime the mobile decoder, then let native scrolling own the timeline.
                video.pause();
                priming = false;
            }
            seek();
        }
        function prime() {
            if (!touch || fixed || priming || document.hidden || (!blocked && video.readyState >= 2)) return;
            // Call play inside the trusted gesture, not after a promise or a media event.
            stop();
            priming = true;
            video.play().then(() => {
                if (!disposed && video.readyState >= 2) onFirstFrame();
            }).catch(error => {
                if (disposed) return;
                priming = false;
                if (error.name === 'NotAllowedError') {
                    blocked = true;
                    setNeedsGesture(true);
                }
                if (error.name === 'NotSupportedError') setFailed(true);
            });
        }
        primeFromGesture.current = prime;
        function onTouchEnd() {
            if (interrupted) prime();
        }
        function startAutoplay() {
            if (autoplayAttempted.current || fixed || document.hidden) return;
            autoplayAttempted.current = true;
            if (window.scrollY > start + 4 || (location.hash && location.hash !== '#top')) return;
            video.play().catch(error => {
                // If autoplay is blocked, the poster and scroll scrubbing remain usable.
                if (disposed) return;
                if (error.name === 'NotAllowedError' && touch) {
                    blocked = true;
                    setNeedsGesture(true);
                }
                if (error.name !== 'AbortError' && error.name !== 'NotAllowedError') setFailed(true);
            });
        }
        const resize = new ResizeObserver(measure);
        resize.observe(container);
        measure();
        video.addEventListener('loadedmetadata', seek);
        video.addEventListener('loadeddata', onFirstFrame);
        video.addEventListener('canplay', startAutoplay);
        video.addEventListener('seeked', onSeeked);
        video.addEventListener('play', play);
        video.addEventListener('pause', pause);
        window.addEventListener('scroll', sync, { passive: true });
        window.addEventListener('resize', measure);
        window.addEventListener('wheel', stop, { passive: true });
        window.addEventListener('touchmove', stop, { passive: true });
        window.addEventListener('keydown', onKey);
        window.addEventListener('pointerdown', stop, { passive: true });
        document.addEventListener('visibilitychange', onVisibility);
        if (touch && !fixed) window.addEventListener('touchend', onTouchEnd, { passive: true });
        if (touch || video.readyState >= 3) startAutoplay();
        return () => {
            disposed = true;
            primeFromGesture.current = () => {};
            if (priming) video.pause();
            cancelAnimationFrame(frame);
            if (decodedFrame) video.cancelVideoFrameCallback(decodedFrame);
            resize.disconnect();
            video.removeEventListener('loadedmetadata', seek);
            video.removeEventListener('canplay', startAutoplay);
            video.removeEventListener('loadeddata', onFirstFrame);
            video.removeEventListener('seeked', onSeeked);
            video.removeEventListener('play', play);
            video.removeEventListener('pause', pause);
            window.removeEventListener('scroll', sync);
            window.removeEventListener('resize', measure);
            window.removeEventListener('wheel', stop);
            window.removeEventListener('touchmove', stop);
            window.removeEventListener('touchend', onTouchEnd);
            window.removeEventListener('keydown', onKey);
            window.removeEventListener('pointerdown', stop);
            document.removeEventListener('visibilitychange', onVisibility);
        };
    }, [scrollTo, fixed]);

    return (
        <div className="passage" id="top" ref={root}>
            {scenes.slice(1).map(s => <span key={s.id} id={s.id} aria-hidden="true"
                style={{ position: 'absolute', top: (s.progress * 490) + 'svh' }} />)}
            <div ref={stage} className="passage-stage">
                <video ref={player} hidden={fixed} src={fixed ? undefined : film} poster={hero}
                    muted playsInline preload="auto" aria-hidden="true" onError={() => setFailed(true)} />
                {fixed && <img src={scenes[current].still} alt="" />}
                <div className="passage-cut" aria-hidden="true" />
                <div className="passage-shade" />
                <div className="passage-exit" aria-hidden="true" />
                {!fixed && needsGesture && <button className="passage-enable-motion" type="button"
                    onClick={() => primeFromGesture.current()}>Enable background motion</button>}
                <section>
                    <div className="passage-meta">Associate Director · Agoda</div>
                    <h1>Wutcharin <em>Thatan</em></h1>
                    {fixed ? <p>AI, Analytics &amp; Automation. I build tools that help teams spot trends and save time.</p>
                        : <>
                            <div className="passage-hero-lines" aria-hidden="true">
                                <p data-hero-beat="0">AI, Analytics &amp; Automation</p>
                                <p data-hero-beat="1">I build tools that help teams spot trends and save time.</p>
                            </div>
                            <p className="sr-only">AI, Analytics &amp; Automation. I build tools that help teams spot trends and save time.</p>
                        </>}
                </section>
                <section aria-label="Impact">
                    <div className="passage-meta">Impact · By the numbers</div>
                    {!fixed && <div className="passage-beats" aria-hidden="true">
                        {impactMetrics.map(({ value, label }, i) => (
                            <h2 key={label} data-impact-beat={i}><b>{value}</b><br /><em>{label}</em></h2>
                        ))}
                    </div>}
                    <ul className={fixed ? 'passage-static-metrics' : 'sr-only'}>
                        {impactMetrics.map(({ value, label }) => (
                            <li key={label}><strong>{value}</strong> {label}</li>
                        ))}
                    </ul>
                </section>
                <section aria-label="Principles">
                    <div className="passage-meta">Philosophy · Human judgment</div>
                    {!fixed && <div className="passage-beats" aria-hidden="true">
                        <div data-principle-beat="0">
                            <h2>Automate the routine.<br /><em>Keep human judgment.</em></h2>
                            <p>Let software handle repeat tasks. Give people the context to make the hard calls.</p>
                        </div>
                        <div data-principle-beat="1">
                            <h2>Build in safeguards.<br /><em>Test every release.</em></h2>
                            <p>Define what an AI agent can do. Test where it should stop and ask for help.</p>
                        </div>
                    </div>}
                    <div className={fixed ? 'passage-static-principles' : 'sr-only'}>
                        <h2>Automate the routine. Keep human judgment.</h2>
                        <p>Let software handle repeat tasks. Give people the context to make the hard calls.</p>
                        <h2>Build in safeguards. Test every release.</h2>
                        <p>Define what an AI agent can do. Test where it should stop and ask for help.</p>
                    </div>
                </section>
            </div>
        </div>
    );
}
