// OpenAI plugin directory domain verification. OpenAI fetches this address and expects the
// verification token as plain text, with nothing else in the body.
export const dynamic = "force-static";

const TOKEN = "7SRK_X9XX8FBkabglddaPo9kMSms3fkvQ88k2XsaxpM";

export function GET() {
  return new Response(TOKEN, {
    status: 200,
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}
