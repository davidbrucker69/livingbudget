export type Audience = "personal" | "business";

export interface LandingVideo {
  id: string;
  /** Permanent short slug for the share page https://livingbudget.com/watch/<slug>. */
  slug: string;
  /** Which landing page this video belongs to, for the share page back link. */
  audience: Audience | "both";
  src: string;
  /** Timed captions (WebVTT). Their words are the transcript, word for word. */
  captions: string;
  poster: string;
  title: string;
  caption: string;
  duration: string;
  transcript: string;
  schema: Record<string, unknown>;
}

const PUBLISHER = {
  "@type": "Organization",
  name: "Living Budget",
  url: "https://livingbudget.com",
};

function videoObject(input: {
  id: string;
  name: string;
  description: string;
  poster: string;
  duration: string;
  file: string;
}): Record<string, unknown> {
  return {
    "@type": "VideoObject",
    "@id": `https://livingbudget.com/#${input.id}`,
    name: input.name,
    description: input.description,
    thumbnailUrl: [`https://livingbudget.com/videos/${input.poster}`],
    uploadDate: "2026-12-25T19:00:00-06:00",
    duration: input.duration,
    contentUrl: `https://livingbudget.com/videos/${input.file}`,
    embedUrl: `https://livingbudget.com/#${input.id}`,
    encodingFormat: "video/mp4",
    width: 1920,
    height: 1080,
    inLanguage: "en-US",
    publisher: PUBLISHER,
  };
}

export const PERSONAL_DEMO: LandingVideo = {
  id: "video-personal-demo",
  slug: "personal",
  audience: "personal",
  src: "/videos/livingbudget-personal-demo.mp4",
  captions: "/videos/livingbudget-personal-demo.vtt",
  poster: "/videos/livingbudget-personal-demo-poster.jpg",
  title: "Personal full demo",
  caption: "57 seconds. Household checkup, locked rent, and a dated version.",
  duration: "PT57S",
  transcript:
    "Your budget should keep up when real life changes. Living Budget updates your household budget as your costs move, and shows you what changed and what to do next. It is simple, and it runs in any browser. Import a CSV, Excel, or bank file, and start from what you really spend. Each month, your checkup spots the drift. Here, Groceries ran $130.00 over plan, so Living Budget proposes $930.00. Nothing changes without your OK. Click Accept, type your own number with Change, or click Decline. Accept, and Living Budget saves a new dated version, with Groceries updated to $930.00. You can always look back and see what changed. You can start free, with no card needed. If you want more, Personal is $4.99 a month, or $48.00 a year. Start free at livingbudget.com. Living Budget. Because your budget should keep up with real life.",
  schema: videoObject({
    id: "video-personal-demo",
    name: "Living Budget for Personal Household Budgets: Full Demo",
    description:
      "See how Living Budget keeps a household budget current. Import CSV, Excel, OFX, QFX, or QIF files or sync two bank or card accounts, review a monthly checkup when Groceries runs $130.00 over plan ($800.00 to $930.00), Accept, Change, or Decline, and save a dated version while Rent stays locked at $1,850.00. Personal is $4.99/mo or $48.00/yr. Save $11.88 when paying for the year. Also available for business budgets. Start free at livingbudget.com. No card needed. Patent pending.",
    poster: "livingbudget-personal-demo-poster.jpg",
    duration: "PT57S",
    file: "livingbudget-personal-demo.mp4",
  }),
};

export const BUSINESS_DEMO: LandingVideo = {
  id: "video-business-demo",
  slug: "business",
  audience: "business",
  src: "/videos/livingbudget-business-demo.mp4",
  captions: "/videos/livingbudget-business-demo.vtt",
  poster: "/videos/livingbudget-business-demo-poster.jpg",
  title: "Business full demo",
  caption: "76 seconds. Operating checkup, locked overhead, dated versions, and Werks For You.",
  duration: "PT1M16S",
  transcript:
    "Your budget should keep up when your costs change. Living Budget updates your business budget as fuel, materials, and supplier costs move, and shows you what changed and what to do next. It is simple, and it runs in any browser. Start with a 12-month ledger import or guided business setup, built from your real operating numbers. The living checkup compares sales and overhead against your books. Here, crew fuel rises $390.00, to $2,240.00. You decide: Accept, Change, or Decline. Each accepted update saves a dated version, so you can see what changed and when. After a supplier increase, the plan reaches $13,590.00 a month. Single Entity is $29.00 a month, or $278.00 a year. Multi-Entity is $59.00 a month, or $566.00 a year. Living Budget for Business is included free with Werks For You, at werksforyou.com. Run your whole business in one place: estimates, jobs, scheduling, invoicing, payments, payroll, and books. Built by an owner who runs one. Start your 30-day free trial at livingbudget.com. Living Budget. Your costs change. Your budget should too.",
  schema: videoObject({
    id: "video-business-demo",
    name: "Living Budget for Business Operating Budgets: Full Demo",
    description:
      "See how Living Budget keeps a company operating budget current when fuel, materials, and supplier costs move. Start with a 12-month ledger import or guided business setup, compare sales and overhead against your books, Accept, Change, or Decline, and keep dated versions from Version 1 to Version 3. Business Single Entity is $29.00/mo or $278.00/yr; Multi-Entity is $59.00/mo or $566.00/yr. Save $70.00 when paying for the year on Single Entity. Save $142.00 when paying for the year on Multi-Entity. Living Budget for Business is included free with Werks For You (werksforyou.com): run your whole business in one place, estimates, jobs, scheduling, invoicing, payments, payroll, and books, built by an owner who runs one. Also available for personal budgets. Start your 30-day free trial at livingbudget.com. Patent pending.",
    poster: "livingbudget-business-demo-poster.jpg",
    duration: "PT1M16S",
    file: "livingbudget-business-demo.mp4",
  }),
};

export const SNIPPETS: LandingVideo[] = [
  {
    id: "video-personal-and-business",
    slug: "personal-and-business",
    audience: "both",
    src: "/videos/snippet-1-personal-and-business.mp4",
    captions: "/videos/snippet-1-personal-and-business.vtt",
    poster: "/videos/snippet-1-personal-and-business-poster.jpg",
    title: "Personal and Business mode",
    caption: "34 seconds.",
    duration: "PT34S",
    transcript:
      "Living Budget keeps your household budget up to date when real life changes, and it runs in any browser. Personal is $4.99 a month, or $48.00 a year. For your business, Single Entity is $29.00 a month, or $278.00 a year. Multi-Entity is $59.00 a month, or $566.00 a year. Start your 30-day free trial at livingbudget.com. Living Budget. Because your budget should keep up with real life. Living Budget. Your costs change. Your budget should too.",
    schema: videoObject({
      id: "video-personal-and-business",
      name: "Living Budget: Personal and Business Mode in One System",
      description:
        "Run your household budget in Personal mode ($4.99/mo or $48.00/yr) and your company in Business Single Entity ($29.00/mo or $278.00/yr) or Multi-Entity ($59.00/mo or $566.00/yr) with one system. Start your 30-day free trial at livingbudget.com. Patent pending.",
      poster: "snippet-1-personal-and-business-poster.jpg",
      duration: "PT34S",
      file: "snippet-1-personal-and-business.mp4",
    }),
  },
  {
    id: "video-locked-bills",
    slug: "locked-bills",
    audience: "both",
    src: "/videos/snippet-2-locked-bills.mp4",
    captions: "/videos/snippet-2-locked-bills.vtt",
    poster: "/videos/snippet-2-locked-bills-poster.jpg",
    title: "Fixed bills stay locked",
    caption: "25 seconds.",
    duration: "PT25S",
    transcript:
      "Your rent or mortgage does not change just because groceries went up. In Living Budget, fixed bills like rent stay locked. Only flexible categories change. Here, Groceries drifts up $130.00, to $930.00, and Living Budget proposes the update for your OK. Start free at livingbudget.com. Living Budget. Because your budget should keep up with real life.",
    schema: videoObject({
      id: "video-locked-bills",
      name: "Living Budget: Fixed Bills Stay Locked While Variable Categories Adjust",
      description:
        "Keep fixed bills like Rent ($1,850.00) locked while flexible categories like Groceries adjust from $800.00 to $930.00 based on real spending. Start free at livingbudget.com. No card needed. Patent pending.",
      poster: "snippet-2-locked-bills-poster.jpg",
      duration: "PT25S",
      file: "snippet-2-locked-bills.mp4",
    }),
  },
  {
    id: "video-version-history",
    slug: "version-history",
    audience: "both",
    src: "/videos/snippet-3-version-history.mp4",
    captions: "/videos/snippet-3-version-history.vtt",
    poster: "/videos/snippet-3-version-history-poster.jpg",
    title: "Dated version history",
    caption: "19 seconds.",
    duration: "PT19S",
    transcript:
      "When you edit a spreadsheet, your old budget disappears. Living Budget saves every accepted update as its own dated version. You can see what changed and when, and earlier months stay measured against the budget you had at the time. Start free at livingbudget.com. Living Budget. Because your budget should keep up with real life.",
    schema: videoObject({
      id: "video-version-history",
      name: "Living Budget: Dated Version History and Audit Trail",
      description:
        "Every accepted budget update saves a new dated version (Version 1, Version 2, Version 3, Version 4) so earlier months stay measured against the budget you had at the time. Start free at livingbudget.com. No card needed. Patent pending.",
      poster: "snippet-3-version-history-poster.jpg",
      duration: "PT19S",
      file: "snippet-3-version-history.mp4",
    }),
  },
  {
    id: "video-you-decide",
    slug: "you-decide",
    audience: "both",
    src: "/videos/snippet-4-you-decide.mp4",
    captions: "/videos/snippet-4-you-decide.vtt",
    poster: "/videos/snippet-4-you-decide-poster.jpg",
    title: "You decide every change",
    caption: "23 seconds.",
    duration: "PT23S",
    transcript:
      "Living Budget spots when spending drifts and shows you the exact math. Here, Groceries averaged $930.00 over three months. Nothing changes until you say so. Click Accept to adopt $930.00, click Change to type your own number, or click Decline. Start free at livingbudget.com. Living Budget. Because your budget should keep up with real life.",
    schema: videoObject({
      id: "video-you-decide",
      name: "Living Budget: You Decide Every Single Update",
      description:
        "Living Budget proposes budget updates with the exact math attached, and nothing changes until you click Accept, enter your own figure with Change, or click Decline. Start free at livingbudget.com. No card needed. Patent pending.",
      poster: "snippet-4-you-decide-poster.jpg",
      duration: "PT23S",
      file: "snippet-4-you-decide.mp4",
    }),
  },
];

export function videosFor(audience: Audience): LandingVideo[] {
  return [audience === "business" ? BUSINESS_DEMO : PERSONAL_DEMO, ...SNIPPETS];
}

export const SITE_URL = "https://livingbudget.com";

export const ALL_VIDEOS: LandingVideo[] = [PERSONAL_DEMO, BUSINESS_DEMO, ...SNIPPETS];

export function getVideoBySlug(slug: string): LandingVideo | undefined {
  return ALL_VIDEOS.find((video) => video.slug === slug);
}

/** Public share link for a video, e.g. https://livingbudget.com/watch/personal. */
export function watchUrl(slug: string): string {
  return `${SITE_URL}/watch/${slug}`;
}

/** Search and social title for a video, taken from its VideoObject name. */
export function videoSeoTitle(video: LandingVideo): string {
  const name = video.schema.name;
  return typeof name === "string" ? name : `Living Budget: ${video.title}`;
}

export function videoSeoDescription(video: LandingVideo): string {
  const description = video.schema.description;
  return typeof description === "string" ? description : video.caption;
}
