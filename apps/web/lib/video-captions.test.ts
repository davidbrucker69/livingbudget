import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ALL_VIDEOS } from "./videos";

const seconds = (t: string) => t.split(":").reduce((s, p) => s * 60 + Number(p), 0);

describe("video captions", () => {
  for (const video of ALL_VIDEOS) {
    it(`${video.slug}: the captions say what the transcript says, in time with the video`, () => {
      const [head, ...cues] = readFileSync(`apps/web/public${video.captions}`, "utf8").trim().split("\n\n");
      expect(head).toBe("WEBVTT");
      const parsed = cues.map((c) => {
        const [time, ...text] = c.split("\n");
        const [from, to] = time!.split(" --> ").map(seconds) as [number, number];
        return { from, to, text: text.join(" "), lines: text.length };
      });
      // If the narration changes, the transcript and the captions have to change with it.
      expect(parsed.map((c) => c.text).join(" ")).toBe(video.transcript);
      const [, m, s] = /^PT(?:(\d+)M)?(\d+)S$/.exec(video.duration)!;
      let last = 0;
      for (const c of parsed) {
        expect(c.from).toBeGreaterThanOrEqual(last);
        expect(c.to).toBeGreaterThan(c.from);
        expect(c.lines).toBeLessThanOrEqual(2);
        last = c.to;
      }
      expect(last).toBeLessThanOrEqual(Number(m ?? 0) * 60 + Number(s));
    });
  }

  it("both players offer the captions", () => {
    for (const f of ["apps/web/app/components/landing/video-slots.tsx", "apps/web/app/watch/[slug]/page.tsx"]) {
      expect(readFileSync(f, "utf8")).toContain('<track kind="captions" src={video.captions} srcLang="en" label="English" />');
    }
  });
});
