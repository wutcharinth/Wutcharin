import { useState } from 'react';
import { ArrowUpRight, Globe2 } from 'lucide-react';
import { eloFocus } from '../../../data/projects';

/** Local dashboard captures keep the preview usable without an external embed. */
export default function EloFocusPreview() {
    const [language, setLanguage] = useState<'en' | 'th'>('en');
    return (
        <figure className="mx-auto flex h-full w-full max-w-[440px] flex-col justify-center sm:max-w-2xl">
            <figcaption className="mb-3 flex items-center justify-between gap-2">
                <span className="flex items-center gap-2 text-sm text-text">
                    <Globe2 size={15} aria-hidden="true" /> Preview
                </span>
                <div role="group" aria-label="Dashboard language" className="flex rounded-full border border-hairline-strong p-1">
                    {(['en', 'th'] as const).map((lang) => (
                        <button
                            type="button"
                            key={lang}
                            lang={lang}
                            aria-pressed={language === lang}
                            onClick={() => setLanguage(lang)}
                            className="min-h-9 min-w-16 rounded-full px-3 text-sm transition-colors hover:bg-panel-strong aria-pressed:bg-text-strong aria-pressed:text-bg"
                        >
                            {lang === 'th' ? 'ไทย' : 'English'}
                        </button>
                    ))}
                </div>
            </figcaption>
            <a
                href={eloFocus.link}
                target="_blank"
                rel="noopener noreferrer"
                data-cursor="open"
                className="group block overflow-hidden rounded-2xl border border-hairline-strong bg-veil shadow-2xl transition-colors hover:border-text-mute"
            >
                <picture>
                    <source media="(max-width: 639px)" srcSet={`/work/elofocus-${language}-mobile.webp`} />
                    <img
                        alt={`EloFocus study dashboard in ${language === 'th' ? 'Thai' : 'English'}`}
                        className="aspect-[420/610] w-full object-cover object-top sm:aspect-[8/5]"
                        src={`/work/elofocus-${language}.webp`}
                        width="1280"
                        height="800"
                    />
                </picture>
                <span className="flex items-center justify-between px-5 py-3 font-mono text-xs text-text">
                    elofocus.com
                    <ArrowUpRight size={16} aria-hidden="true" className="transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
                </span>
            </a>
        </figure>
    );
}
