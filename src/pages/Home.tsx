import { useEffect, useRef } from 'react';
import Header from '../components/Header';
import SEO from '../components/SEO';
import NetworkHome from '../components/home/network/NetworkHome';
import Passage from '../components/home/Passage';
import Arrival from '../components/home/Arrival';
import Proof from '../components/home/Proof';
import Principle from '../components/home/Principle';
import Work from '../components/home/Work';
import FlightLog from '../components/home/FlightLog';
import Terminus from '../components/home/Terminus';
import Atmosphere from '../components/home/Atmosphere';
import Interlude from '../components/home/Interlude';
import { heroScene } from '../components/home/scenes';
import { useChapterScene } from '../components/home/useChapterScene';
import { useScrollTo } from '../components/home/useScrollTo';
import { ScrollTrigger } from '../lib/motion';

// Preserve existing art-direction links for the alternate particle and reel studies.
const hero = new URLSearchParams(window.location.search).get('hero');
const film = hero === 'film';
const study = hero !== null && !film;

function Study() {
    const topRef = useRef<HTMLDivElement>(null);
    useChapterScene(topRef, heroScene);
    return <>
        <div ref={topRef}><Arrival /></div>
        <Proof />
        <Principle />
    </>;
}

const Home = () => {
    const scrollTo = useScrollTo();

    // Deep links (/#work from a project page or the console) land on the
    // chapter once pinned sections have measured themselves.
    useEffect(() => {
        const id = window.location.hash.slice(1);
        if (!id || id === 'top') return;
        const t = window.setTimeout(() => {
            ScrollTrigger.refresh();
            scrollTo(`#${id}`, { immediate: true });
        }, 350);
        const cancel = () => window.clearTimeout(t);
        window.addEventListener('pointerdown', cancel, { once: true, passive: true });
        window.addEventListener('keydown', cancel, { once: true });
        return () => {
            cancel();
            window.removeEventListener('pointerdown', cancel);
            window.removeEventListener('keydown', cancel);
        };
    }, [scrollTo]);

    return (
        // Transparent root: the body paints midnight and the scene canvas
        // (z-0) lives between body and this content layer.
        <div className="relative min-h-screen font-sans text-text selection:bg-signal/25">
            <SEO
                title="AI, Analytics & Automation"
                description="Wutcharin Thatan builds AI tools, analytics and automated workflows that help teams make decisions and save time. Explore projects in finance, education and travel."
            />
            <Atmosphere />
            <Header film={film} />

            <main id="main-content">
                {film ? <Passage /> : study ? <Study /> : <NetworkHome />}
                <Work />
                <Interlude />
                <FlightLog />
                <Terminus />
            </main>
        </div>
    );
};

export default Home;
