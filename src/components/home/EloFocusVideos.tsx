import { useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Play, X } from 'lucide-react';
import hashes from '../../data/eloVideos.json';

const lessons = [
    ['overview', 'GMAT overview', 'ภาพรวม GMAT'],
    ['qr-number-properties', 'Number properties', 'สมบัติของจำนวน'],
    ['qr-ratios-percents', 'Ratios and percents', 'อัตราส่วนและร้อยละ'],
    ['qr-rates-work', 'Rates and work', 'อัตราและการทำงาน'],
    ['qr-algebra-inequalities', 'Algebra and inequalities', 'พีชคณิตและอสมการ'],
    ['qr-combinatorics-prob', 'Counting and probability', 'การนับและความน่าจะเป็น'],
    ['vr-cr-core', 'Critical reasoning', 'การใช้เหตุผล'],
    ['vr-cr-weaken-strengthen', 'Weaken and strengthen', 'หักล้างและสนับสนุนข้อสรุป'],
    ['vr-rc-mechanics', 'Reading comprehension', 'การอ่านจับใจความ'],
    ['di-data-sufficiency', 'Data sufficiency', 'ความเพียงพอของข้อมูล'],
    ['di-msr-ta-gi-tpa', 'Tables, graphics and multi-source reasoning', 'ตาราง กราฟ และข้อมูลหลายแหล่ง'],
] as const;

export default function EloFocusVideos() {
    const dialog = useRef<HTMLDialogElement>(null);
    const [open, setOpen] = useState(false);
    const [index, setIndex] = useState(0);
    const [lang, setLang] = useState<'en' | 'th'>('en');
    const [failed, setFailed] = useState('');
    const [id, en, th] = lessons[index];
    const key = ('podcast-' + (index ? 'lesson-' : '') + id + '-' + lang) as keyof typeof hashes;
    const src = 'https://elofocus.com/api/lesson-video?key=' + key + '&v=' + hashes[key];
    const course = 'https://elofocus.com/?podcast=' + (index ? id : 'master-overview') + (lang === 'en' ? '-en' : '');

    return <>
        <button type="button" aria-haspopup="dialog" className="inline-flex items-center gap-2 rounded-full border border-hairline-strong px-4 py-2.5 text-sm text-text-strong hover:bg-text-strong hover:text-bg"
            onClick={() => { setOpen(true); setFailed(''); dialog.current?.showModal(); }}>
            <Play size={14} aria-hidden /> Watch lessons
        </button>
        {typeof document !== 'undefined' && createPortal(
            <dialog ref={dialog} aria-label="EloFocus video lessons" data-lenis-prevent=""
                className="fixed inset-0 m-auto max-h-[92dvh] w-[min(94vw,56rem)] overflow-auto overscroll-contain rounded-2xl bg-[#faf7f1] p-4 text-[#40251f] shadow-2xl backdrop:bg-black/75 sm:p-6"
                onClose={() => setOpen(false)}>
                <div className="mb-3 flex items-center justify-between gap-2">
                    <strong className="text-lg">EloFocus · GMAT</strong>
                    <button type="button" aria-label="Close lessons" className="rounded-full p-2 hover:bg-black/10" onClick={() => dialog.current?.close()}><X size={22} /></button>
                </div>
                <div className="mb-4 flex flex-wrap gap-2">
                    <select aria-label="Lesson" className="min-w-0 flex-[1_1_16rem] rounded-lg border border-black/25 bg-white p-2.5 text-base"
                        value={index} onChange={e => { setFailed(''); setIndex(Number(e.target.value)); }}>
                        {lessons.map(([slug, english, thai], i) => <option key={slug} value={i}>{String(i).padStart(2, '0')} · {lang === 'en' ? english : thai}</option>)}
                    </select>
                    <div className="flex gap-1" role="group" aria-label="Video language">
                        {(['en', 'th'] as const).map(l => <button type="button" key={l} lang={l} aria-pressed={lang === l}
                            className="rounded-lg px-4 py-2 text-sm aria-pressed:bg-[#86432c] aria-pressed:text-white"
                            onClick={() => { setFailed(''); setLang(l); }}>{l === 'en' ? 'English' : 'ไทย'}</button>)}
                    </div>
                </div>
                {open && <video key={key} aria-label={lang === 'en' ? en : th} lang={lang}
                    controls playsInline preload="metadata" src={src} onError={() => setFailed(key)}
                    className="aspect-video max-h-[60dvh] w-full rounded-lg bg-[#40251f]" />}
                <div className="mt-3 flex flex-wrap items-center justify-between gap-3 text-sm">
                    {failed === key ? <button type="button" className="underline" onClick={() => {
                        setFailed(''); dialog.current?.querySelector('video')?.load();
                    }}>{lang === 'en' ? 'Retry loading video' : 'ลองโหลดวิดีโออีกครั้ง'}</button> : <span>{index + 1} / {lessons.length}</span>}
                    <a href={course} target="_blank" rel="noopener noreferrer" className="underline underline-offset-4">
                        {lang === 'en' ? 'Open on EloFocus' : 'เปิดใน EloFocus'} ↗
                    </a>
                </div>
            </dialog>, document.body)}
    </>;
}
