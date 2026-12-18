import { useEffect, useRef, useState } from 'react';
import { Pause, Play } from 'lucide-react';

interface FilmProps {
    src: string;
    poster: string;
    label: string;
    priority?: boolean;
}

function start(video: HTMLVideoElement, src: string) {
    if (!video.src) video.src = src;
    // Autoplay may be blocked. The poster and manual play button stay visible.
    video.play().catch(() => {});
}

// The poster is always available. A film only loads when its own scene is
// in view, and visitors who opt out of motion can play any scene manually.
export default function ArchitecturalFilm({ src, poster, label, priority }: FilmProps) {
    const ref = useRef<HTMLVideoElement>(null);
    const intent = useRef<'auto' | 'play' | 'pause'>('auto');
    const [failed, setFailed] = useState(false);
    const [playing, setPlaying] = useState(false);

    function toggle() {
        const video = ref.current!;
        if (video.paused) {
            intent.current = 'play';
            start(video, src);
        } else {
            intent.current = 'pause';
            video.pause();
        }
    }

    useEffect(() => {
        const video = ref.current!;
        const reduced = matchMedia('(prefers-reduced-motion: reduce)');
        let visible = false;
        function update() {
            const allowed = intent.current === 'play' || (intent.current === 'auto' && !reduced.matches);
            if (!visible || document.hidden || !allowed || failed) {
                video.pause();
                return;
            }
            start(video, src);
        }
        const observer = new IntersectionObserver(([entry]) => {
            visible = entry.intersectionRatio >= .3;
            update();
        }, { threshold: [.3] });
        observer.observe(video);
        document.addEventListener('visibilitychange', update);
        reduced.addEventListener('change', update);
        return () => {
            observer.disconnect();
            document.removeEventListener('visibilitychange', update);
            reduced.removeEventListener('change', update);
            video.pause();
        };
    }, [src, failed]);

    return (
        <div className="architecture-film">
            <img alt="" src={poster} fetchPriority={priority ? 'high' : 'auto'} />
            <video ref={ref} loop={priority} playsInline muted preload="none" aria-hidden="true"
                hidden={failed} poster={poster}
                onPlaying={() => setPlaying(true)} onPause={() => setPlaying(false)}
                onError={() => setFailed(true)} />
            {!failed && <button type="button" aria-label={`${playing ? 'Pause' : 'Play'} ${label} film`}
                onClick={toggle}>
                {playing ? <Pause size={14} /> : <Play size={14} />}
            </button>}
        </div>
    );
}
