import { SNIPPETS, type Audience, type LandingVideo, BUSINESS_DEMO, PERSONAL_DEMO } from "@/lib/videos";
import { VideoShareButton } from "./video-share-button";
import { WerksLinkText } from "./werks-link-text";

function VideoFrame({ video, kind }: { video: LandingVideo; kind: "main" | "snippet" }) {
  return (
    <figure className={kind === "main" ? "ed-video is-main" : "ed-video is-snippet"} id={video.id}>
      <video controls playsInline preload="metadata" poster={video.poster} aria-label={video.title}>
        <source src={video.src} type="video/mp4" />
        <track kind="captions" srcLang="en" label="English" src={video.src.replace("/videos/", "/videos/captions/").replace(".mp4", ".vtt")} />
      </video>
      <figcaption>
        <span className="ed-video-caption-text">
          <strong>{video.title}</strong>
          <span>
            <WerksLinkText text={video.caption} />
          </span>
        </span>
        <span className="ed-video-actions">
          <VideoShareButton slug={video.slug} title={video.title} />
          <a className="ed-video-share-link" href={"/watch/" + video.slug}>
            Open share page
          </a>
        </span>
      </figcaption>
      <details className="ed-video-transcript">
        <summary>Read the transcript</summary>
        <p>
          <WerksLinkText text={video.transcript} />
        </p>
      </details>
    </figure>
  );
}

export function VideoSlots({ audience }: { audience: Audience }) {
  const demo = audience === "business" ? BUSINESS_DEMO : PERSONAL_DEMO;
  return (
    <section className="ed-section ed-videos" id="videos">
      <div className="ed-wrap">
        <div className="ed-section-head">
          <p className="ed-section-index">See it in action</p>
          <h2 className="ed-section-title">
            {audience === "business" ? "Watch the business checkup." : "Watch the household checkup."}
          </h2>
        </div>
        <VideoFrame video={demo} kind="main" />
        <div className="ed-snippet-strip" role="group" aria-label="Short snippet videos">
          {SNIPPETS.map((clip) => (
            <VideoFrame key={clip.id} video={clip} kind="snippet" />
          ))}
        </div>
      </div>
    </section>
  );
}
