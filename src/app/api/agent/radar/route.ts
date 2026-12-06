import { NextRequest, NextResponse } from "next/server";
import { runMegafilterRadar } from "@/lib/agent";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const prompt = String(
      body?.prompt ||
        "Find Solana pools with >$50k liquidity, strong 1h buy pressure, and high volume velocity"
    ).trim();

    const result = await runMegafilterRadar(prompt, body?.filters || undefined, {
      coingeckoApiKey: body?.coingeckoApiKey || req.headers.get("x-coingecko-key") || undefined,
      llmApiKey: body?.llmApiKey || undefined,
      llmProvider: body?.llmProvider || undefined,
    });

    return NextResponse.json(result);
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "Failed to execute Megafilter radar scan." },
      { status: 500 }
    );
  }
}
