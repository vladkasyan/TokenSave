import { NextRequest, NextResponse } from "next/server";
import Stripe from "stripe";
import { getSession } from "@/lib/auth";
import {
  getDashboardData,
  ProjectAccessError,
  upgradeUserPlan,
} from "@/lib/db/store";
import { safeErrorLog } from "@/lib/redact";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  try {
    const authSession = await getSession();
    let bodyProjectId: string | undefined;
    try {
      const text = await req.text();
      if (text.trim()) {
        const parsed = JSON.parse(text) as { projectId?: string };
        bodyProjectId = parsed.projectId;
      }
    } catch {
      // Ignore empty or non-JSON body
    }

    const projectId =
      bodyProjectId ||
      req.nextUrl.searchParams.get("project") ||
      req.nextUrl.searchParams.get("projectId") ||
      undefined;

    const dashboard = await getDashboardData({
      userId: authSession.userId,
      userEmail: authSession.email,
      userName: authSession.name,
      isDemo: authSession.isDemo,
      projectId,
      strictProjectCheck: Boolean(projectId),
    });
    const origin =
      process.env.NEXT_PUBLIC_APP_URL || req.nextUrl.origin;

    const stripeSecret = process.env.STRIPE_SECRET_KEY;
    const priceId =
      process.env.NEXT_PUBLIC_STRIPE_PRO_PRICE_ID ||
      process.env.STRIPE_PRO_PRICE_ID;

    if (!stripeSecret || !priceId) {
      // Zero-config local demo mode fallback when Stripe keys are omitted
      await upgradeUserPlan(dashboard.user.id, "pro");
      return NextResponse.json({
        mode: "demo",
        url: `${origin}/dashboard?project=${encodeURIComponent(dashboard.project.id)}&billing=demo_upgraded`,
      });
    }

    const stripe = new Stripe(stripeSecret);
    const session = await stripe.checkout.sessions.create({
      mode: "subscription",
      payment_method_types: ["card"],
      customer_email: dashboard.user.email,
      line_items: [
        {
          price: priceId,
          quantity: 1,
        },
      ],
      metadata: {
        userId: dashboard.user.id,
        projectId: dashboard.project.id,
      },
      success_url: `${origin}/dashboard?project=${encodeURIComponent(dashboard.project.id)}&billing=success`,
      cancel_url: `${origin}/?billing=cancelled`,
    });

    return NextResponse.json({
      mode: "stripe",
      url: session.url,
    });
  } catch (err) {
    if (err instanceof ProjectAccessError) {
      return NextResponse.json(
        { error: err.message },
        { status: err.statusCode }
      );
    }
    safeErrorLog("Stripe checkout error", err);
    return NextResponse.json(
      { error: "Unable to create Stripe checkout session." },
      { status: 500 }
    );
  }
}
