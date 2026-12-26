import { LbError, saveEmailImage } from "@livingbudget/core";
import { currentAdmin } from "@/lib/admin";

/** A picture picked in the email editor. Answers with its address. */
export async function POST(req: Request) {
  const a = await currentAdmin();
  if (!a) return Response.json({ error: "Sign in to admin again." }, { status: 404 });
  // Room for the form around a 2 MB picture.
  if (Number(req.headers.get("content-length") ?? 0) > 2.2 * 1024 * 1024) return Response.json({ error: "Use a picture of 2 MB or less." }, { status: 413 });
  const file = (await req.formData()).get("file");
  if (!(file instanceof File)) return Response.json({ error: "Pick a picture." }, { status: 400 });
  try {
    return Response.json({ url: await saveEmailImage(a, file.name, new Uint8Array(await file.arrayBuffer())) });
  } catch (e) {
    if (e instanceof LbError) return Response.json({ error: e.message }, { status: 400 });
    throw e;
  }
}
