import { authorizationServerMetadata, json, preflight } from "@/lib/assistant";

export const dynamic = "force-dynamic";
export const GET = () => json(authorizationServerMetadata());
export const OPTIONS = preflight;
