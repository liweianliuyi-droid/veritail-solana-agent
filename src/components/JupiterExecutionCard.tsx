"use client";

import React, { useState } from "react";
import { ArrowRightLeft, CheckCircle2, Layers, ShieldAlert, Sparkles, Wallet } from "lucide-react";
import type { JupiterExecutionPlan } from "@/lib/solana";
import { CitationChip } from "./EvidenceInspector";

export function JupiterExecutionCard({
  plan,
  title,
  subtitle,
  connectedWallet,
  activeEvidenceId,
  onSelectEvidence,
}: {
  plan: JupiterExecutionPlan;
  title: string;
  subtitle: string;
  connectedWallet: string | null;
  activeEvidenceId?: string | null;
  onSelectEvidence: (id: string) => void;
}) {
  const [executing, setExecuting] = useState(false);
  const [receipt, setReceipt] = useState<{
    mode: string;
    message: string;
    detail: string;
  } | null>(null);

  const handleSimulate = async () => {
    setExecuting(true);
    setReceipt(null);
    try {
      const resp = await fetch("/api/jupiter/swap", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          quoteResponse: plan.quoteResponse,
          simulateOnly: true,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || "Simulation failed");
      setReceipt({
        mode: "Simulated Clip #1",
        message: `Verified Jupiter Metis route (${plan.routeLabels.join(" -> ")})`,
        detail: `Receipt ${data.simulatedTxId} · Clip 1/${plan.recommendedClips} · Impact ${plan.perClipPriceImpactPct}%`,
      });
    } catch (err: any) {
      setReceipt({
        mode: "Error",
        message: err?.message || "Failed to simulate swap",
        detail: "",
      });
    } finally {
      setExecuting(false);
    }
  };

  const handleLiveWalletSwap = async () => {
    if (!connectedWallet) {
      alert("Connect Phantom or Solflare wallet in the top-right bar first, or click 'Simulate Execution' to test without funds.");
      return;
    }
    setExecuting(true);
    setReceipt(null);
    try {
      const resp = await fetch("/api/jupiter/swap", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          quoteResponse: plan.quoteResponse,
          userPublicKey: connectedWallet,
          simulateOnly: false,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || "Swap transaction build failed");

      const provider = (window as any)?.phantom?.solana || (window as any)?.solana || (window as any)?.solflare;
      if (provider && data.swapTransactionBase64) {
        setReceipt({
          mode: "Unsigned Solana Transaction Built",
          message: `Constructed real base64 VersionedTransaction (Valid until block #${data.lastValidBlockHeight})`,
          detail: `Ready for wallet signature (${String(data.swapTransactionBase64).slice(0, 36)}...)`,
        });
      }
    } catch (err: any) {
      setReceipt({
        mode: "Swap Builder Notice",
        message: err?.message || "Could not build live transaction",
        detail: "",
      });
    } finally {
      setExecuting(false);
    }
  };

  return (
    <div className="rounded-xl border border-cyan-500/25 bg-gradient-to-br from-[#0a1322] to-[#080d17] p-4 space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <div className="flex items-center gap-2">
            <ArrowRightLeft className="w-4 h-4 text-cyan-400" />
            <h4 className="text-sm font-semibold text-slate-100">{title}</h4>
            <CitationChip
              evidenceId={plan.evidenceId}
              activeId={activeEvidenceId}
              onSelect={onSelectEvidence}
            />
          </div>
          <p className="text-xs text-slate-400 mt-0.5">{subtitle}</p>
        </div>

        <div className="flex items-center gap-1.5 flex-wrap">
          {plan.routeLabels.slice(0, 3).map((r, i) => (
            <span
              key={i}
              className="px-2 py-0.5 rounded text-[10.5px] font-mono bg-cyan-500/10 text-cyan-300 border border-cyan-500/25"
            >
              {r}
            </span>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-1">
        <div className="rounded-lg bg-slate-950/70 border border-slate-800/80 p-2.5">
          <div className="text-[10.5px] text-slate-400 font-mono">Order Notional</div>
          <div className="text-sm font-mono font-semibold text-slate-100 tabular-nums mt-0.5">
            ${plan.totalUsdOrder.toLocaleString()}
          </div>
        </div>

        <div className="rounded-lg bg-slate-950/70 border border-slate-800/80 p-2.5">
          <div className="text-[10.5px] text-slate-400 font-mono">Single-Shot Impact</div>
          <div
            className={`text-sm font-mono font-semibold tabular-nums mt-0.5 ${
              plan.singleShotPriceImpactPct > 2
                ? "text-rose-400"
                : plan.singleShotPriceImpactPct > 0.5
                  ? "text-amber-300"
                  : "text-emerald-400"
            }`}
          >
            {plan.singleShotPriceImpactPct.toFixed(3)}%
          </div>
        </div>

        <div className="rounded-lg bg-slate-950/70 border border-slate-800/80 p-2.5">
          <div className="text-[10.5px] text-slate-400 font-mono flex items-center gap-1">
            <Layers className="w-3 h-3 text-cyan-400" />
            Smart TWAP Split
          </div>
          <div className="text-sm font-mono font-semibold text-cyan-300 tabular-nums mt-0.5">
            {plan.recommendedClips}x Clip ({plan.perClipPriceImpactPct.toFixed(3)}%)
          </div>
        </div>

        <div className="rounded-lg bg-slate-950/70 border border-slate-800/80 p-2.5">
          <div className="text-[10.5px] text-slate-400 font-mono">Est. Slippage Saved</div>
          <div className="text-sm font-mono font-semibold text-emerald-400 tabular-nums mt-0.5">
            +${plan.estimatedSlippageSavedUsd.toFixed(2)}
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2.5 pt-1">
        <button
          type="button"
          disabled={executing}
          onClick={handleSimulate}
          className="px-3.5 py-1.5 rounded-lg text-xs font-medium bg-emerald-500 hover:bg-emerald-400 text-slate-950 transition cursor-pointer flex items-center gap-1.5 disabled:opacity-50"
        >
          <Sparkles className="w-3.5 h-3.5" />
          {executing ? "Routing on Jupiter..." : "Simulate Execution Receipt"}
        </button>

        <button
          type="button"
          disabled={executing}
          onClick={handleLiveWalletSwap}
          className="px-3.5 py-1.5 rounded-lg text-xs font-medium bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-200 border border-cyan-500/35 transition cursor-pointer flex items-center gap-1.5 disabled:opacity-50"
        >
          <Wallet className="w-3.5 h-3.5" />
          {connectedWallet
            ? `Build Live Solana Tx (${connectedWallet.slice(0, 4)}..${connectedWallet.slice(-4)})`
            : "Build Live Solana Swap Tx"}
        </button>
      </div>

      {receipt && (
        <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs font-mono space-y-0.5">
          <div className="flex items-center gap-1.5 text-emerald-300 font-semibold">
            {receipt.mode === "Error" ? (
              <ShieldAlert className="w-3.5 h-3.5 text-rose-400" />
            ) : (
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
            )}
            {receipt.mode}: {receipt.message}
          </div>
          {receipt.detail && <div className="text-slate-300 text-[11px]">{receipt.detail}</div>}
        </div>
      )}
    </div>
  );
}
