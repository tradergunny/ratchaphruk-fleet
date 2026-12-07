import { handleLineWebhook, lineReplier } from "@/lib/line-webhook";

// The Workshop's LINE Official Account posts here (issue 28). Public: LINE
// has no session. What protects it is LINE's signature over the body, which
// lib/line-webhook.ts checks with the channel secret before anything else.
// Without the secret set, it accepts nothing.
export async function POST(request: Request) {
  const secret = process.env.LINE_CHANNEL_SECRET?.trim() ?? "";
  if (!secret) return new Response(null, { status: 503 });
  const status = await handleLineWebhook(await request.text(), request.headers.get("x-line-signature"), {
    secret,
    reply: lineReplier(process.env.LINE_CHANNEL_ACCESS_TOKEN),
  });
  return new Response(null, { status });
}
