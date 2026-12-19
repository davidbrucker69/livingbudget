import { LANDING_VIDEOS } from "@/lib/offer";

function VideoFrame({
  src,
  poster,
  title,
  caption,
  kind,
}: {
  src: string;
  poster?: string;
  title: string;
  caption: string;
  kind: "main" | "snippet";
}) {
  return (
    <figure className={kind === "main" ? "ed-video is-main" : "ed-video is-snippet"}>
      {src ? (
        <video controls playsInline preload="metadata" poster={poster || undefined} aria-label={title}>
          <source src={src} />
        </video>
      ) : (
        <div className="ed-video-placeholder" role="img" aria-label={`${title}. Video coming soon.`}>
          <span className="ed-video-play" aria-hidden="true" />
          <span className="ed-video-placeholder-label">Video slot</span>
        </div>
      )}
      <figcaption>
        <strong>{title}</strong>
        <span>{caption}</span>
      </figcaption>
    </figure>
  );
}

export function VideoSlots() {
  return (
    <section className="ed-section ed-videos" id="videos">
      <div className="ed-wrap">
        <div className="ed-section-head">
          <p className="ed-section-index">See it in action</p>
          <h2 className="ed-section-title">Watch the checkup, then the short cuts.</h2>
        </div>
        <VideoFrame
          src={LANDING_VIDEOS.main.src}
          poster={LANDING_VIDEOS.main.poster}
          title={LANDING_VIDEOS.main.title}
          caption={LANDING_VIDEOS.main.caption}
          kind="main"
        />
        <div className="ed-snippet-strip" aria-label="Short snippet videos">
          {LANDING_VIDEOS.snippets.map((clip) => (
            <VideoFrame key={clip.title} src={clip.src} title={clip.title} caption={clip.caption} kind="snippet" />
          ))}
        </div>
      </div>
    </section>
  );
}
