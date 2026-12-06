import { NextRequest, NextResponse } from "next/server";
import { runTokenDueDiligence } from "@/lib/agent";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const query = String(body?.query || "").trim();
    if (!query) {
      return NextResponse.json({ error: "Please provide a Solana token ticker or mint address." }, { status: 400 });
    }

    const result = await runTokenDueDiligence(query, {
      coingeckoApiKey: body?.coingeckoApiKey || req.headers.get("x-coingecko-key") || undefined,
      llmApiKey: body?.llmApiKey || undefined,
      llmProvider: body?.llmProvider || undefined,
    });

    return NextResponse.json(result);
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "Failed to execute due-diligence workflow." },
      { status: 500 }
    );
  }
}
