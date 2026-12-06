import { NextRequest, NextResponse } from "next/server";
import { EvidenceLedger } from "@/lib/evidence";
import { buildJupiterSwapTx, isValidSolanaAddress } from "@/lib/solana";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { quoteResponse, userPublicKey, simulateOnly } = body || {};

    if (!quoteResponse) {
      return NextResponse.json({ error: "Missing Jupiter quoteResponse payload." }, { status: 400 });
    }

    if (simulateOnly || !userPublicKey) {
      return NextResponse.json({
        mode: "simulated",
        simulatedTxId: `sim_sol_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`,
        inAmount: quoteResponse.inAmount,
        outAmount: quoteResponse.outAmount,
        priceImpactPct: quoteResponse.priceImpactPct,
        timestamp: new Date().toISOString(),
      });
    }

    if (!isValidSolanaAddress(String(userPublicKey))) {
      return NextResponse.json({ error: "Invalid Solana wallet public key." }, { status: 400 });
    }

    const ledger = new EvidenceLedger();
    const swapRes = await buildJupiterSwapTx({
      quoteResponse,
      userPublicKey: String(userPublicKey),
      ledger,
    });

    return NextResponse.json({
      mode: "live-unsigned-tx",
      ...swapRes,
      evidenceLedger: ledger.getAll(),
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "Failed to construct Jupiter Solana swap transaction." },
      { status: 500 }
    );
  }
}
