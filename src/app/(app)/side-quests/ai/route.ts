import { NextResponse } from "next/server";
import { autoOfferSideQuests, planMyDay, reviewMyWeek } from "../actions";

/** Up to three tries with different AI models. */
export const maxDuration = 120;

/**
 * The slow AI requests, as plain requests instead of server actions. Next.js runs a page's
 * server actions one at a time, so an AI that takes a minute would hold up every save and
 * every quick add behind it.
 */
export async function POST(request: Request) {
  // Server actions refuse other sites by themselves; a route has to do it here.
  const origin = request.headers.get("origin");
  if (!origin || new URL(origin).host !== request.headers.get("host")) return new NextResponse(null, { status: 403 });
  const form = await request.formData();
  switch (form.get("task")) {
    case "auto":
      return NextResponse.json(await autoOfferSideQuests());
    case "plan":
      return NextResponse.json(await planMyDay());
    case "review":
      return NextResponse.json(await reviewMyWeek(null, form));
    default:
      return new NextResponse(null, { status: 400 });
  }
}
