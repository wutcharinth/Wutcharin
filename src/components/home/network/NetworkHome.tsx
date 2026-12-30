import { useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowUpRight, Download, Pause, Play } from 'lucide-react';
import { projects } from '../../../data/projects';
import { usePrefersReducedMotion } from '../../../lib/motion';
import { RESUME } from '../contact';
import { useScrollTo } from '../useScrollTo';
import { impactMetrics } from '../automation';
import ChapterLabel from '../ChapterLabel';
import { height, hubs, width } from './layout';
import './network.css';

const capabilities = [
    { name: 'AI', description: 'Check transactions for risk and spot altered payment slips.', ids: ['risk-guard', 'slip-verify'] },
    { name: 'Analytics', description: 'Trace answers back to data and compare districts across Thailand.', ids: ['query-flow', 'thaiciv'] },
    { name: 'Automation', description: 'Route customer feedback and keep project backlogs up to date.', ids: ['review-flow', 'project-flow'] },
];

function Network() {
    const [active, select] = useState(0);
    const [live, setLive] = useState(false);
    const [paused, pause] = useState(false);
    const reduced = usePrefersReducedMotion();
    const canvas = useRef<HTMLCanvasElement>(null);
    const playback = useRef<(() => void) | null>(null);
    const state = useRef({ active, paused, x: 0, y: 0 });
    useEffect(() => {
        state.current.active = active;
    }, [active]);
    useEffect(() => {
        state.current.paused = paused;
        playback.current?.();
    }, [paused]);

    useEffect(() => {
        const el = canvas.current;
        if (!el || reduced || matchMedia('(prefers-reduced-motion: reduce)').matches ||
            new URLSearchParams(location.search).get('tier') === 'off') return;
        let model: ReturnType<typeof import('./render').createNetwork> | undefined;
        let disposed = false, lost = false, visible = false, loading = false;
        let frame = 0, prev = 0, elapsed = 0, slow = 0, x = 0, y = 0;
        const compact = matchMedia('(max-width: 760px), (pointer: coarse)').matches;
        const interval = 1000 / (compact ? 30 : 60);
        let dpr = Math.min(devicePixelRatio, compact ? 1.6 : 1.5);
        function resize() {
            if (!model || !el) return;
            model.resize(el.clientWidth, dpr);
            model.draw(elapsed, state.current.active, x, y);
        }
        function tick(now: number) {
            if (!model) return;
            const dt = now - prev;
            if (dt >= interval - 1) {
                slow = prev && dt > interval * 1.65 ? slow + 1 : Math.max(0, slow - 1);
                if (dpr > 1 && slow >= 18) {
                    dpr = 1;
                    resize();
                }
                prev = now;
                elapsed += Math.min(dt, 64) / 1000;
                x += (state.current.x - x) * .08;
                y += (state.current.y - y) * .08;
                model.draw(elapsed, state.current.active, x, y);
            }
            frame = requestAnimationFrame(tick);
        }
        function sync() {
            cancelAnimationFrame(frame);
            prev = 0;
            if (!visible || document.hidden || disposed || lost || !el) return;
            if (!model && !loading) {
                loading = true;
                const gl = el.getContext('webgl2', { failIfMajorPerformanceCaveat: true, alpha: false });
                if (!gl) return;
                import('./render').then(({ createNetwork }) => {
                    if (disposed || lost) return;
                    model = createNetwork(el, gl, compact);
                    resize();
                    setLive(true);
                    sync();
                }).catch(stop);
            }
            if (model && !state.current.paused) frame = requestAnimationFrame(tick);
        }
        function stop() {
            lost = true;
            cancelAnimationFrame(frame);
            setLive(false);
        }
        const io = new IntersectionObserver(([entry]) => {
            visible = entry.isIntersecting;
            sync();
        });
        const ro = new ResizeObserver(resize);
        io.observe(el);
        ro.observe(el);
        el.addEventListener('webglcontextlost', stop);
        document.addEventListener('visibilitychange', sync);
        playback.current = sync;
        return () => {
            disposed = true;
            stop();
            io.disconnect();
            ro.disconnect();
            document.removeEventListener('visibilitychange', sync);
            el.removeEventListener('webglcontextlost', stop);
            playback.current = null;
            model?.dispose();
        };
    }, [reduced]);

    const item = capabilities[active];
    return (
        <div className="cap-map" role="group" aria-label="Interactive project network">
            <div className="cap-stage" onPointerMove={e => {
                if (e.pointerType === 'touch') return;
                const bounds = e.currentTarget.getBoundingClientRect();
                state.current.x = (e.clientX - bounds.left) / bounds.width * 2 - 1;
                state.current.y = (e.clientY - bounds.top) / bounds.height * 2 - 1;
            }} onPointerLeave={() => { state.current.x = state.current.y = 0; }}>
                <span className="cap-hint">Explore projects</span>
                <div className="cap-art" aria-hidden="true">
                    <canvas ref={canvas} width={width} height={height} style={{ opacity: live ? 1 : 0 }} />
                </div>
                {capabilities.map(({ name }, i) => (
                    <button key={name} type="button" className="cap-node" aria-pressed={active === i}
                        aria-controls="cap-projects" onClick={() => select(i)}
                        style={{ left: hubs[i][0] / width * 100 + '%', top: hubs[i][1] / height * 100 + '%' }}>
                        <span>{name}</span>
                    </button>
                ))}
                {live && <button className="cap-toggle" type="button" aria-label={paused ? 'Resume network' : 'Pause network'}
                    onClick={() => pause(value => !value)}>
                    {paused ? <Play size={13} /> : <Pause size={13} />}
                </button>}
            </div>
            <div id="cap-projects" aria-live="polite" aria-atomic="true">
                <p>{item.description}</p>
                <div className="cap-links">
                    {item.ids.map(id => {
                        const project = projects.find(p => p.id === id)!;
                        return <a href={project.link} key={id}>{project.title} <ArrowUpRight size={16} aria-hidden /></a>;
                    })}
                </div>
            </div>
        </div>
    );
}

export default function NetworkHome() {
    const scrollTo = useScrollTo();
    return (
        <div className="cap-home">
            <section id="top" className="cap-hero" aria-label="Introduction">
                <div className="cap-intro">
                    <div className="cap-role">Associate Director <span /> Agoda</div>
                    <h1>Wutcharin <em>Thatan</em></h1>
                    <h2>AI, Analytics &amp; Automation</h2>
                    <p>I build tools that help teams spot trends and save time.</p>
                    <div className="cap-actions">
                        <a href="#work" onClick={e => { e.preventDefault(); scrollTo('#work'); }}>View projects <ArrowDown size={16} aria-hidden /></a>
                        <a href={RESUME} download="Wutcharin_Thatan_Resume.pdf">Résumé <Download size={16} aria-hidden /></a>
                    </div>
                </div>
                <Network />
            </section>
            <section id="proof" className="cap-proof" aria-label="Impact">
                <ChapterLabel index="01" name="Impact" />
                <h2>From AI roadmap to <em>production.</em></h2>
                <p>At Agoda, I set the AI roadmap for FinTech and lead the analytics engineering team.
                    We automate finance workflows, build AI agents and run workshops to help teams use them.</p>
                <ul>{impactMetrics.map(({ value, label }) => <li key={label}><strong>{value}</strong>{label}</li>)}</ul>
            </section>
            <section id="principle" className="cap-principle" aria-label="Principles">
                <ChapterLabel index="02" name="Philosophy" />
                <div>
                    <article>
                        <h2>Automate the routine.<br /><em>Keep human judgment.</em></h2>
                        <p>Let software handle repeat tasks. Give people the context to make the hard calls.</p>
                    </article>
                    <article>
                        <h2>Build in safeguards.<br /><em>Test every release.</em></h2>
                        <p>Define what an AI agent can do. Test where it should stop and ask for help.</p>
                    </article>
                </div>
            </section>
        </div>
    );
}
