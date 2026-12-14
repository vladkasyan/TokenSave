import { NextRequest, NextResponse } from "next/server";
import Stripe from "stripe";
import { upgradeUserPlan } from "@/lib/db/store";
import { safeErrorLog } from "@/lib/redact";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  const stripeSecret = process.env.STRIPE_SECRET_KEY;
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;

  if (!stripeSecret || !webhookSecret) {
    return NextResponse.json(
      { error: "Stripe webhook secrets are not configured." },
      { status: 400 }
    );
  }

  const signature = req.headers.get("stripe-signature");
  if (!signature) {
    return NextResponse.json(
      { error: "Missing stripe-signature header." },
      { status: 400 }
    );
  }

  const rawBody = await req.text();
  const stripe = new Stripe(stripeSecret);

  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(rawBody, signature, webhookSecret);
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Invalid webhook signature";
    return NextResponse.json({ error: message }, { status: 400 });
  }

  try {
    switch (event.type) {
      case "checkout.session.completed": {
        const session = event.data.object as Stripe.Checkout.Session;
        const userId = session.metadata?.userId;
        if (!userId) break;
        await upgradeUserPlan(
          userId,
          "pro",
          typeof session.customer === "string" ? session.customer : null,
          typeof session.subscription === "string"
            ? session.subscription
            : null
        );
        break;
      }
      case "customer.subscription.updated": {
        const sub = event.data.object as Stripe.Subscription;
        const userId = sub.metadata?.userId;
        if (!userId) break;
        const active =
          sub.status === "active" || sub.status === "trialing";
        await upgradeUserPlan(
          userId,
          active ? "pro" : "free",
          typeof sub.customer === "string" ? sub.customer : null,
          sub.id
        );
        break;
      }
      case "customer.subscription.deleted": {
        const sub = event.data.object as Stripe.Subscription;
        const userId = sub.metadata?.userId;
        if (!userId) break;
        await upgradeUserPlan(userId, "free");
        break;
      }
      default:
        break;
    }

    return NextResponse.json({ received: true });
  } catch (err) {
    safeErrorLog("Stripe webhook processing error", err);
    return NextResponse.json(
      { error: "Webhook handler error." },
      { status: 500 }
    );
  }
}
