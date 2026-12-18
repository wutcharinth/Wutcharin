import { ArrowDown, ArrowUpRight } from 'lucide-react';
import hero from '../../assets/architecture/hero.mp4';
import impact from '../../assets/architecture/impact.mp4';
import principle from '../../assets/architecture/principle.mp4';
import heroPoster from '../../assets/architecture/hero.webp';
import impactPoster from '../../assets/architecture/impact.webp';
import principlePoster from '../../assets/architecture/principle.webp';
import { HOURS_PER_YEAR } from './automation';
import { AGENT_COUNT } from './agents';
import { RESUME } from './contact';
import { useScrollTo } from './useScrollTo';
import ArchitecturalFilm from './ArchitecturalFilm';
import ChapterLabel from './ChapterLabel';
import './Architecture.css';

export default function Architecture() {
    const scrollTo = useScrollTo();
    return (
        <div className="architecture">
            <section id="top" className="gateway surface-dark" aria-labelledby="gateway-name">
                <ArchitecturalFilm src={hero} poster={heroPoster} label="hero" priority />
                <div className="architecture-inner">
                    <div className="gateway-kicker">Associate Director <span>/</span> Agoda</div>
                    <h1 id="gateway-name">Wutcharin <em>Thatan</em></h1>
                    <p>I lead FinTech Data &amp; Automation at Agoda. <br />We build tools that give finance teams time back.</p>
                    <div className="gateway-links">
                        <button className="architecture-link" onClick={() => scrollTo('#proof')}>
                            Explore impact <ArrowDown size={16} />
                        </button>
                        <a href={RESUME} target="_blank" rel="noopener">Résumé <ArrowUpRight size={16} /></a>
                    </div>
                </div>
            </section>

            <section id="proof" className="rotunda" aria-label="Impact">
                <div className="architecture-inner">
                    <ArchitecturalFilm src={impact} poster={impactPoster} label="impact" />
                    <div className="architecture-copy">
                        <ChapterLabel index="01" name="Impact" />
                        <h2>{HOURS_PER_YEAR.toLocaleString('en-US')}+ <em>hours saved a year</em></h2>
                        <p>My team automated the calculations behind collection risk and cashback estimates, freeing finance teams to investigate exceptions.</p>
                        <dl>
                            <div><dt>AI agents in production</dt><dd>{AGENT_COUNT}+</dd></div>
                            <div><dt>Analytics engineers</dt><dd>12</dd></div>
                        </dl>
                    </div>
                </div>
            </section>

            <section id="principle" className="threshold" aria-label="Principles">
                <div className="architecture-inner">
                    <div className="architecture-copy">
                        <ChapterLabel index="02" name="Principles" />
                        <h2>Know when <em>to stop.</em></h2>
                        <p>When a payment matches, let it clear. When it doesn’t, show a reviewer exactly what changed and leave the decision to them.</p>
                        <p>I design that handoff as carefully as the automation.</p>
                        <button className="architecture-link" onClick={() => scrollTo('#work')}>
                            View projects <ArrowDown size={16} />
                        </button>
                    </div>
                    <ArchitecturalFilm src={principle} poster={principlePoster} label="principles" />
                </div>
            </section>
        </div>
    );
}
