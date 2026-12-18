import { json, preflight, protectedResourceMetadata } from "@/lib/assistant";

export const dynamic = "force-dynamic";
export const GET = () => json(protectedResourceMetadata());
export const OPTIONS = preflight;
