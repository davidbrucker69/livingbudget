import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { VideoShareButton } from "@/app/components/landing/video-share-button";
import { WerksLinkText } from "@/app/components/landing/werks-link-text";
import { FREE_CTA, FREE_HREF, TRIAL_CTA, signupHref } from "@/lib/offer";
import {
  ALL_VIDEOS,
  SITE_URL,
  getVideoBySlug,
  videoSeoDescription,
  videoSeoTitle,
  watchUrl,
  type LandingVideo,
} from "@/lib/videos";

/** Business starts with the trial; households and the shared videos point to Free. */
function startHref(video: LandingVideo) {
  return video.audience === "business" ? signupHref("business", "monthly") : FREE_HREF;
}
function StartLabel({ video }: { video: LandingVideo }) {
  return video.audience === "business" ? <>{TRIAL_CTA}</> : <>{FREE_CTA}</>;
}

type WatchParams = { params: Promise<{ slug: string }> };

export const dynamicParams = false;

export function generateStaticParams() {
  return ALL_VIDEOS.map((video) => ({ slug: video.slug }));
}

function absolute(path: string): string {
  return path.startsWith("http") ? path : SITE_URL + path;
}

export async function generateMetadata({ params }: WatchParams): Promise<Metadata> {
  const { slug } = await params;
  const video = getVideoBySlug(slug);
  if (!video) return { title: "Video not found | Living Budget" };
  const title = videoSeoTitle(video);
  const description = videoSeoDescription(video);
  const url = watchUrl(video.slug);
  const poster = absolute(video.poster);
  return {
    title,
    description,
    alternates: { canonical: url },
    openGraph: {
      type: "video.other",
      url,
      title,
      description,
      siteName: "Living Budget",
      images: [{ url: poster, width: 1920, height: 1080, alt: video.title }],
      videos: [{ url: absolute(video.src), type: "video/mp4", width: 1920, height: 1080 }],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: [poster],
    },
  };
}

function backLinks(video: LandingVideo): { href: string; label: string }[] {
  if (video.audience === "business") return [{ href: "/business", label: "See Business" }];
  if (video.audience === "personal") return [{ href: "/personal", label: "See Personal" }];
  return [
    { href: "/personal", label: "See Personal" },
    { href: "/business", label: "See Business" },
  ];
}

export default async function WatchPage({ params }: WatchParams) {
  const { slug } = await params;
  const video = getVideoBySlug(slug);
  if (!video) notFound();

  const others = ALL_VIDEOS.filter((other) => other.slug !== video.slug);
  const schema = {
    "@context": "https://schema.org",
    ...video.schema,
    "@id": watchUrl(video.slug) + "#video",
    url: watchUrl(video.slug),
    embedUrl: watchUrl(video.slug),
  };

  return (
    <div className="lp-root watch-root">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(schema) }} />

      <header className="lp-header">
        <div className="lp-header-inner">
          <a href="/" className="lp-wordmark">
            <img src="/icon.svg" alt="" width={30} height={30} className="lp-wordmark-icon" />
            <span>Living Budget</span>
            <span className="lp-wordmark-tag">Patent pending</span>
          </a>
          <nav className="lp-nav" aria-label="Primary">
            <a href="/personal" className="lp-nav-link is-desktop">
              Personal
            </a>
            <a href="/business" className="lp-nav-link is-desktop">
              Business
            </a>
            <a href="/about" className="lp-nav-link is-desktop">
              About
            </a>
            <a href="/signin" className="lp-nav-link is-always">
              Sign in
            </a>
            <a href={startHref(video)} className="lp-btn-ink is-header">
              <span className="lp-cta-full"><StartLabel video={video} /></span>
              <span className="lp-cta-short"><StartLabel video={video} /></span>
            </a>
          </nav>
        </div>
      </header>

      <main id="main" tabIndex={-1}>
        <section className="ed-section watch-hero">
          <div className="ed-wrap watch-wrap">
            <p className="ed-section-index">Living Budget video</p>
            <h1 className="watch-title">{video.title}</h1>
            <p className="watch-lead">
              <WerksLinkText text={video.caption} />
            </p>

            <figure className="watch-player" id={video.id}>
              <video controls playsInline preload="metadata" poster={video.poster} aria-label={video.title}>
                <source src={video.src} type="video/mp4" />
                <track kind="captions" src={video.captions} srcLang="en" label="English" />
              </video>
            </figure>

            <div className="watch-actions" role="group" aria-label="Share this video or get started">
              <VideoShareButton slug={video.slug} title={video.title} label="Share video" />
              <VideoShareButton slug={video.slug} title={video.title} label="Copy link" mode="copy" />
              <a href={startHref(video)} className="ed-btn-accept watch-cta">
                <StartLabel video={video} />
              </a>
              {backLinks(video).map((link) => (
                <a key={link.href} href={link.href} className="watch-back">
                  {link.label}
                </a>
              ))}
            </div>
            <p className="watch-link-line">
              Share link: <a href={"/watch/" + video.slug}>{watchUrl(video.slug)}</a>
            </p>
          </div>
        </section>

        <section className="ed-section watch-transcript-section">
          <div className="ed-wrap watch-wrap">
            <div className="watch-card">
              <h2 className="watch-card-title">Transcript</h2>
              <p className="watch-transcript">
                <WerksLinkText text={video.transcript} />
              </p>
            </div>
          </div>
        </section>

        <section className="ed-section watch-more-section">
          <div className="ed-wrap watch-wrap">
            <h2 className="watch-card-title">More Living Budget videos</h2>
            <ul className="watch-more">
              {others.map((other) => (
                <li key={other.slug} className="watch-more-item">
                  <div className="watch-more-link">
                    <a href={"/watch/" + other.slug} className="watch-more-media" tabIndex={-1} aria-hidden="true">
                      <img src={other.poster} alt="" width={320} height={180} loading="lazy" />
                    </a>
                    <span className="watch-more-text">
                      <a href={"/watch/" + other.slug} className="watch-more-title">
                        <strong>{other.title}</strong>
                      </a>
                      <span>
                        <WerksLinkText text={other.caption} />
                      </span>
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </section>
      </main>

      <footer className="ed-footer">
        <div className="ed-wrap ed-footer-inner">
          <div className="ed-footer-brand">
            <strong>Living Budget.</strong>
            <span>Built for Life.</span>
          </div>
          <nav className="ed-footer-links" aria-label="Footer">
            <a href="/">Home</a>
            <a href="/personal">Personal</a>
            <a href="/business">Business</a>
            <a href="/about">About</a>
            <a href="/signin">Sign in</a>
            <a href={startHref(video)}><StartLabel video={video} /></a>
            <a href="/help">Help</a>
            <a href="/privacy">Privacy</a>
            <a href="/terms">Terms</a>
          </nav>
          <p className="ed-footer-legal">Patent pending.</p>
        </div>
      </footer>
    </div>
  );
}
