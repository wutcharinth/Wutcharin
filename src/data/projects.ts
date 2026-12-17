import {
    Activity, ShieldCheck, SquareKanban, StarHalf, Database,
    FileText, ScanText, Code, Receipt, TrendingUp, Briefcase, Brain,
    Sparkles, Heart, Inbox, Bot, BookCheck, Plane, Hexagon, GraduationCap, type LucideIcon,
} from 'lucide-react';
import type { FormationId } from '../scene/formations';

/**
 * Single source of truth for every showcased project.
 * Consumed by the home Projects index and the sub-page ProjectNavigation;
 * later phases hang scene formation/accent state off the same records.
 */

export type ProjectTier = 'insight' | 'agent' | 'lab';

export type Project = {
    id: string;
    title: string;
    /** Shorter display title used in compact navigation rows. */
    navTitle?: string;
    role: string;
    badge?: string;
    desc: string;
    /** One-line outcome/positioning, used by compact rows. */
    tagline?: string;
    tags: string[];
    /** Internal route, external URL, or static .html artifact. */
    link: string;
    /** True when served as a standalone static page under /public (use <a>, not React Router <Link>). */
    staticPage?: boolean;
    icon: LucideIcon;
    /** Hex accent — ambient glow today, scene accent from Phase 3 on. */
    accent: string;
    tier: ProjectTier;
    /** Case-study rank: presence puts the project in Act 1, value orders it. */
    featured?: number;
    /** Formation the world morphs into when this case study takes attention. */
    formation?: FormationId;
    /** Real screenshot (16:9 WebP in /public/work) for the case-study plate. */
    poster?: string;
    /** What clicking the index row opens, when the default wording does not fit. */
    cta?: string;
};

export const eloFocus: Project = {
    id: 'elofocus',
    featured: 1,
    title: 'EloFocus',
    role: 'Creator & Developer',
    badge: 'Education',
    tagline: 'GMAT practice in Thai and English',
    desc: 'Learners practice in 5, 10 or 20 minutes. Solving a fresh problem without hints unlocks a follow-up seven days later to check what they remember.',
    tags: ['React', 'TypeScript', 'Cloudflare D1'],
    link: 'https://elofocus.com/',
    icon: GraduationCap,
    accent: '#087862',
    tier: 'lab',
};

export const projects: Project[] = [
    eloFocus,
    // --- Interactive lecture insights & data stories ---
    {
        id: 'thaiciv',
        featured: 2,
        formation: 'lattice',
        poster: '/work/thaiciv.webp',
        title: 'Thailand Strategy Map',
        navTitle: 'Thailand map',
        role: 'Data Storyteller',
        badge: 'Data Story',
        desc: "Explore 928 districts on a map built from satellite imagery. Switch between 29 views of public data to compare income, jobs, tourism and healthcare across Thailand.",
        tagline: "Thailand, as a strategy map",
        tags: ['Open Data', 'Geospatial', 'Canvas', 'Python'],
        link: '/thaiciv/',
        staticPage: true,
        cta: 'Opens the interactive map',
        icon: Hexagon,
        accent: '#e3c06e',
        tier: 'insight',
    },
    {
        id: 'onchain-daily',
        formation: 'wave',
        title: 'Crypto On-Chain Daily',
        navTitle: 'Crypto on-chain daily',
        role: 'AI Pipeline Showcase',
        badge: 'Daily · Gemini AI',
        desc: "An AI automation showcase (not financial advice): automated daily BTC/ETH/SOL on-chain dashboard paired with archived daily market memos powered by Gemini.",
        tagline: "AI showcase · Live dashboard & daily memos",
        tags: ['Gemini AI', 'D3.js', 'Daily Memos', 'Python'],
        link: '/onchain/',
        staticPage: true,
        icon: Activity,
        accent: '#f0a257',
        tier: 'insight',
    },
    {
        id: 'karpathy-deep-dive',
        formation: 'wave',
        title: 'Karpathy LLM Guide',
        role: 'Interactive Article',
        badge: 'Lecture Insight',
        desc: "A clear guide to Andrej Karpathy's lecture on how to use LLMs well. Try the token visualizer. Compare models on Elo charts.",
        tagline: "A practical guide to LLMs",
        tags: ['Andrej Karpathy', 'LLM', 'Interactive', 'Education'],
        link: '/karpathy-deep-dive',
        icon: Brain,
        accent: '#818cf8',
        tier: 'insight',
    },
    {
        id: 'human-edge',
        title: 'The Human Edge',
        role: 'Interactive Article',
        badge: 'Lecture Insight',
        desc: "Based on the ideas of Po-Shen Loh. Test your mental fitness in a short simulation. See the skills that matter in the AI era.",
        tagline: "Skills that AI cannot replace",
        tags: ['Philosophy', 'React', 'Interactive', 'Mental Fitness'],
        link: '/human-edge',
        icon: Heart,
        accent: '#22d3ee',
        tier: 'insight',
    },
    {
        id: 'agentic-ai',
        title: 'Agentic AI Deep Dive',
        navTitle: 'Agentic AI',
        role: 'Technical Writer & Educator',
        badge: 'Lecture Insight',
        desc: "An interactive guide to the Stanford CS230 lecture on agentic AI. See the jagged frontier, prompt design, HyDE and ReAct at work.",
        tagline: "Stanford CS230, made visual",
        tags: ['Stanford CS230', 'Agentic AI', 'Interactive', 'Education'],
        link: '/agentic-ai',
        icon: Brain,
        accent: '#a78bfa',
        tier: 'insight',
    },
    {
        id: 'ai-evolution',
        title: 'AI Evolution Stats',
        role: 'Data Storyteller',
        badge: 'Data Story',
        desc: "The growth of AI in numbers. See model size and context length grow, year by year.",
        tagline: "How fast AI grows",
        tags: ['Data Storytelling', 'Recharts', 'React', 'AI Trends'],
        link: '/ai-evolution',
        icon: TrendingUp,
        accent: '#e879f9',
        tier: 'insight',
    },
    {
        id: 'future-of-work',
        title: 'Future of Work',
        role: 'Data Journalist',
        badge: 'Data Story',
        desc: "Which jobs AI will change, and which new jobs it will make. Global data, shown simply.",
        tagline: "AI and jobs, in data",
        tags: ['Data Journalism', 'React', 'Labor Stats'],
        link: '/future-of-work',
        icon: Briefcase,
        accent: '#22d3ee',
        tier: 'insight',
    },

    // --- AI agents & agentic simulations ---
    {
        id: 'risk-guard',
        formation: 'helix',
        title: 'RiskGuard AI',
        role: 'AI Engineer',
        desc: "An audit agent that reviews each transaction as it happens. It tests policy, finds conflicts of interest and compares prices to the market.",
        tagline: "Audit and compliance agent",
        tags: ['LangGraph', 'React', 'Risk', 'Audit'],
        link: '/risk-guard',
        icon: ShieldCheck,
        accent: '#f43f5e',
        tier: 'agent',
    },
    {
        id: 'project-flow',
        title: 'ProjectFlow AI',
        role: 'AI Engineer',
        desc: "An agent that runs Scrum on Jira. It finds scope creep, grooms the backlog and checks the definition of done.",
        tagline: "Scrum master agent",
        tags: ['Jira API', 'React', 'Agentic AI', 'DevOps'],
        link: '/project-flow',
        icon: SquareKanban,
        accent: '#3b82f6',
        tier: 'agent',
    },
    {
        id: 'review-flow',
        title: 'ReviewFlow AI',
        role: 'AI Engineer',
        desc: "An agent that turns reviews into action. It reads the sentiment, sends each issue to the right team and starts the fix.",
        tagline: "Review and sentiment agent",
        tags: ['NLP', 'React', 'Automation', 'Reputation'],
        link: '/review-flow',
        icon: StarHalf,
        accent: '#f59e0b',
        tier: 'agent',
    },
    {
        id: 'query-flow',
        title: 'QueryFlow AI',
        role: 'Data Engineer',
        desc: "Ask a data question in plain words. The agent finds the right tables, writes the SQL and shows where each number comes from.",
        tagline: "Plain words in, SQL out",
        tags: ['Text-to-SQL', 'React', 'Trino', 'Data'],
        link: '/query-flow',
        icon: Database,
        accent: '#8b5cf6',
        tier: 'agent',
    },
    {
        id: 'collections',
        title: 'Enterprise Collections AI',
        navTitle: 'Collections AI',
        role: 'AI Engineer',
        desc: "An agent that disputes virtual card overcharges. It picks a strategy, writes the rebuttal and follows up until the case closes.",
        tagline: "Finance recovery agent",
        tags: ['LangGraph', 'React', 'Agentic AI', 'FinTech'],
        link: '/collections',
        icon: Sparkles,
        accent: '#10b981',
        tier: 'agent',
    },
    {
        id: 'slip-verify',
        title: 'SlipVerify AI',
        role: 'AI Engineer',
        desc: "A team of agents that checks bank transfer slips. They read each slip with OCR and flag fakes and reused slips.",
        tagline: "Bank slip check agent",
        tags: ['LangGraph', 'React', 'Agentic AI', 'OCR'],
        link: '/slip-verify',
        icon: FileText,
        accent: '#a855f7',
        tier: 'agent',
    },

    // --- AI products & websites ---
    {
        id: 'pidngod',
        poster: '/work/pidngod.webp',
        formation: 'lattice',
        title: 'Pidngod',
        role: 'Founder & Builder',
        badge: 'POC',
        desc: "A proof of concept: the month-end workbench for Thai bookkeepers. It checks each document against the Revenue Code, catches duplicates and suggests the account code. Try the real check engine on 18 sample documents.",
        tagline: "Month-end close for Thai bookkeepers",
        tags: ['Cloudflare Workers', 'D1', 'Gemini', 'Thai tax'],
        link: '/pidngod',
        icon: BookCheck,
        accent: '#43c190',
        tier: 'lab',
    },
    {
        id: 'nava-airlines',
        featured: 3,
        formation: 'route',
        title: 'NAVA Airlines',
        role: 'Creator & Architect',
        badge: 'Aviation · Web',
        desc: "I drew on a decade in airline planning to design 17 routes from Bangkok. Explore the 3D network, choose a seat and try the PromptPay checkout flow.",
        tagline: "Smart-hybrid airline from BKK SAT-1",
        tags: ['React', 'Cloudflare Workers', '3D Route Network', 'Aviation'],
        link: 'https://nava-airlines.wutcharin-th.workers.dev/',
        icon: Plane,
        accent: '#38bdf8',
        tier: 'lab',
    },
    {
        id: 'flowaios',
        formation: 'terminus',
        title: 'FlowAIOS',
        role: 'Founder & Builder',
        desc: "One inbox for LINE, Shopee, Lazada, IG, FB and email. Three AI agents handle service, operations and growth, and learn the brand's voice as they work.",
        tagline: "One inbox, three agents",
        tags: ['Gemini', 'Claude', 'Supabase', 'Vercel'],
        link: 'https://flowaios.vercel.app/',
        icon: Inbox,
        accent: '#06b6d4',
        tier: 'lab',
    },
    {
        id: 'jongtoh',
        featured: 5,
        title: 'Jongtoh',
        role: 'Founder & Builder',
        desc: "An AI host for Thai restaurants, bars, cafés and live venues. It takes bookings and answers questions on LINE OA. Messenger and IG come next.",
        tagline: "AI host for hospitality",
        tags: ['LINE OA', 'Cloudflare', 'Hospitality AI', 'Bilingual'],
        link: 'https://jongtoh.com/',
        icon: Bot,
        accent: '#e8a542',
        tier: 'lab',
    },
    {
        id: 'klikr',
        featured: 6,
        title: 'Klikr',
        role: 'Full Stack Developer',
        desc: "Live quizzes and interactive slides for any audience, scored in real time.",
        tagline: "Live audience quizzes",
        tags: ['React', 'Interactive', 'Platform'],
        link: 'https://www.klikrapp.com/',
        icon: Sparkles,
        accent: '#10b981',
        tier: 'lab',
    },
    {
        id: 'splitbill-ai',
        featured: 4,
        title: 'SplitBill AI',
        role: 'Creator & Developer',
        desc: "Photograph a receipt. Gemini reads each item and the app splits the bill.",
        tagline: "Scan it, split it",
        tags: ['Gemini AI', 'React', 'Firebase'],
        link: 'https://splitbill-ai.com/',
        icon: Receipt,
        accent: '#ec4899',
        tier: 'lab',
    },
    {
        id: 'resume-builder',
        title: 'AI Resume Builder',
        role: 'Full Stack Developer',
        desc: "Build a résumé with AI suggestions. See the result as you type.",
        tagline: "AI résumé builder",
        tags: ['React', 'Gemini AI', 'Tailwind CSS'],
        link: '/resume-builder',
        icon: Code,
        accent: '#14b8a6',
        tier: 'lab',
    },
    {
        id: 'gemini-ocr',
        title: 'Gemini OCR',
        role: 'Frontend Developer',
        desc: "Read complex documents with Gemini Vision. Get clean, structured data back.",
        tagline: "Documents in, data out",
        tags: ['Gemini API', 'React', 'OCR', 'AI'],
        link: '/gemini-ocr',
        icon: ScanText,
        accent: '#818cf8',
        tier: 'lab',
    },
];

