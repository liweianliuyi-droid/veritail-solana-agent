import { NextRequest, NextResponse } from "next/server";
import { runTreasuryAudit } from "@/lib/agent";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const walletAddress = String(body?.walletAddress || "").trim();
    if (!walletAddress) {
      return NextResponse.json(
        { error: "Please provide a Solana wallet or Squads multisig treasury address." },
        { status: 400 }
      );
    }

    const result = await runTreasuryAudit(walletAddress, {
      coingeckoApiKey: body?.coingeckoApiKey || req.headers.get("x-coingecko-key") || undefined,
      llmApiKey: body?.llmApiKey || undefined,
      llmProvider: body?.llmProvider || undefined,
    });

    return NextResponse.json(result);
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "Failed to execute Solana treasury audit." },
      { status: 500 }
    );
  }
}
