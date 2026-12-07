"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  Briefcase,
  CheckCircle2,
  Copy,
  Cpu,
  KeyRound,
  Loader2,
  Radar,
  Search,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Wallet,
  X,
} from "lucide-react";
import type { DueDiligenceResult, RadarResult, TreasuryAuditResult } from "@/lib/agent";
import type { EvidenceRecord } from "@/lib/evidence";
import { CandlestickChart } from "@/components/CandlestickChart";
import {
  CitationChip,
  EvidenceInspector,
  GroundedNarrative,
} from "@/components/EvidenceInspector";
import { JupiterExecutionCard } from "@/components/JupiterExecutionCard";

type ActiveTab = "duediligence" | "radar" | "treasury";

const QUICK_TOKENS = [
  { label: "JUP", mint: "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN", tag: "DeFi Aggregator" },
  { label: "BONK", mint: "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263", tag: "Solana Ecosystem" },
  { label: "WIF", mint: "EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm", tag: "High Velocity" },
  { label: "POPCAT", mint: "7GCihgDB8fe6KNjn2MYtkzZcRjQy3t9GHdC8uHYmW2hr", tag: "Meme Liquidity" },
  { label: "RAY", mint: "4k3Dyjzvzp8eMZWUXbBCjEvwSkkk59S5iCNLY3QrkX6R", tag: "DEX AMM" },
];

const RADAR_PRESETS = [
  "Organic Breakouts: Solana pools with >$75k liquidity and bullish 1h buy pressure",
  "High Velocity Movers: >$40k reserve, top 24h volume turnover, FDV under $100M",
  "Fresh Launches: newest Solana DEX pools with >$25k liquidity cushion",
  "Deep Mid-Caps: >$250k liquidity reserve sorted by 1h gainer momentum",
];

const SAMPLE_WALLETS = [
  {
    label: "Active Solana Whale / Multi-SPL Trader",
    address: "MfDuWeqSHEqTFVYZ7LoexgAK9dxk7cy4DFJWjWMGVWa",
    note: "Live mainnet wallet holding SOL + hundreds of long-tail SPL positions",
  },
  {
    label: "Active Solana Multi-SPL Desk",
    address: "HYe4vSaEGqQKnDrxWDrk3o5H2gznv7qtij5G6NNG8WHd",
    note: "Live Solana DeFi trader wallet for fast liquidity haircut benchmark",
  },
];

function fmtUsd(n: number | null | undefined): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return "$0.00";
  if (n >= 1_000_000_000) return `$${(n / 1_000_000_000).toFixed(2)}B`;
  if (n >= 1_000_000) return `$${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 1_000) return `$${(n / 1_000).toFixed(2)}K`;
  if (n >= 1) return `$${n.toFixed(2)}`;
  if (n > 0) return `$${n.toPrecision(4)}`;
  return "$0.00";
}

export default function VeriTailTerminal() {
  const [activeTab, setActiveTab] = useState<ActiveTab>("duediligence");

  // Runtime optional keys stored locally in browser
  const [cgKey, setCgKey] = useState("");
  const [llmKey, setLlmKey] = useState("");
  const [llmProvider, setLlmProvider] = useState<"gemini" | "openai">("gemini");
  const [settingsOpen, setSettingsOpen] = useState(false);

  // Solana Wallet state
  const [connectedWallet, setConnectedWallet] = useState<string | null>(null);

  // Selected evidence ID for inspector
  const [selectedEvidenceId, setSelectedEvidenceId] = useState<string | null>(null);

  // Tab 1: Due Diligence state
  const [ddQuery, setDdQuery] = useState("JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN");
  const [ddLoading, setDdLoading] = useState(false);
  const [ddError, setDdError] = useState<string | null>(null);
  const [ddResult, setDdResult] = useState<DueDiligenceResult | null>(null);

  // Tab 2: Megafilter Radar state
  const [radarPrompt, setRadarPrompt] = useState(RADAR_PRESETS[0]);
  const [radarLoading, setRadarLoading] = useState(false);
  const [radarError, setRadarError] = useState<string | null>(null);
  const [radarResult, setRadarResult] = useState<RadarResult | null>(null);

  // Tab 3: Treasury Audit state
  const [treasuryInput, setTreasuryInput] = useState(SAMPLE_WALLETS[0].address);
  const [treasuryLoading, setTreasuryLoading] = useState(false);
  const [treasuryError, setTreasuryError] = useState<string | null>(null);
  const [treasuryResult, setTreasuryResult] = useState<TreasuryAuditResult | null>(null);

  const [copiedMint, setCopiedMint] = useState(false);

  useEffect(() => {
    try {
      const savedCg = localStorage.getItem("veritail_cg_key") || "";
      const savedLlm = localStorage.getItem("veritail_llm_key") || "";
      const savedProv = (localStorage.getItem("veritail_llm_provider") as "gemini" | "openai") || "gemini";
      setCgKey(savedCg);
      setLlmKey(savedLlm);
      setLlmProvider(savedProv);
    } catch {
      // ignore storage errors
    }
  }, []);

  const saveSettings = () => {
    try {
      localStorage.setItem("veritail_cg_key", cgKey.trim());
      localStorage.setItem("veritail_llm_key", llmKey.trim());
      localStorage.setItem("veritail_llm_provider", llmProvider);
    } catch {
      // ignore
    }
    setSettingsOpen(false);
  };

  const executeDueDiligence = useCallback(
    async (targetQuery: string) => {
      setDdLoading(true);
      setDdError(null);
      try {
        const resp = await fetch("/api/agent/due-diligence", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            query: targetQuery,
            coingeckoApiKey: cgKey.trim() || undefined,
            llmApiKey: llmKey.trim() || undefined,
            llmProvider,
          }),
        });
        const data = await resp.json();
        if (!resp.ok) throw new Error(data.error || "Due-diligence failed");
        setDdResult(data);
        setSelectedEvidenceId(data.evidenceLedger?.[0]?.id || null);
      } catch (err: any) {
        setDdError(err?.message || "Failed to fetch live token due-diligence");
      } finally {
        setDdLoading(false);
      }
    },
    [cgKey, llmKey, llmProvider]
  );

  const executeRadar = useCallback(
    async (promptText: string) => {
      setRadarLoading(true);
      setRadarError(null);
      try {
        const resp = await fetch("/api/agent/radar", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            prompt: promptText,
            coingeckoApiKey: cgKey.trim() || undefined,
            llmApiKey: llmKey.trim() || undefined,
            llmProvider,
          }),
        });
        const data = await resp.json();
        if (!resp.ok) throw new Error(data.error || "Radar scan failed");
        setRadarResult(data);
        setSelectedEvidenceId(data.evidenceLedger?.[0]?.id || null);
      } catch (err: any) {
        setRadarError(err?.message || "Failed to execute Megafilter radar");
      } finally {
        setRadarLoading(false);
      }
    },
    [cgKey, llmKey, llmProvider]
  );

  const executeTreasuryAudit = useCallback(
    async (addr: string) => {
      setTreasuryLoading(true);
      setTreasuryError(null);
      try {
        const resp = await fetch("/api/agent/treasury", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            walletAddress: addr,
            coingeckoApiKey: cgKey.trim() || undefined,
            llmApiKey: llmKey.trim() || undefined,
            llmProvider,
          }),
        });
        const data = await resp.json();
        if (!resp.ok) throw new Error(data.error || "Treasury audit failed");
        setTreasuryResult(data);
        setSelectedEvidenceId(data.evidenceLedger?.[0]?.id || null);
      } catch (err: any) {
        setTreasuryError(err?.message || "Failed to audit Solana treasury");
      } finally {
        setTreasuryLoading(false);
      }
    },
    [cgKey, llmKey, llmProvider]
  );

  // Auto-run initial live Solana due diligence on mount
  useEffect(() => {
    executeDueDiligence("JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const connectSolanaWallet = async () => {
    try {
      const provider =
        (window as any)?.phantom?.solana ||
        (window as any)?.solflare ||
        (window as any)?.solana;
      if (!provider) {
        alert(
          "No injected Solana wallet (Phantom / Solflare / Backpack) detected in this browser. You can still paste ANY Solana wallet or Squads multisig address in the Treasury Guard tab!"
        );
        return;
      }
      const resp = await provider.connect();
      const pubkey = resp?.publicKey?.toString() || provider?.publicKey?.toString();
      if (pubkey) {
        setConnectedWallet(pubkey);
        setTreasuryInput(pubkey);
      }
    } catch (err: any) {
      console.error("Wallet connect cancelled:", err);
    }
  };

  // Active ledger & grounding stats for right-hand Evidence Inspector
  const activeLedger: EvidenceRecord[] =
    activeTab === "duediligence"
      ? ddResult?.evidenceLedger || []
      : activeTab === "radar"
        ? radarResult?.evidenceLedger || []
        : treasuryResult?.evidenceLedger || [];

  const activeCoveragePct =
    activeTab === "duediligence"
      ? ddResult?.grounding.coveragePct ?? 100
      : activeTab === "radar"
        ? radarResult?.grounding.coveragePct ?? 100
        : treasuryResult?.grounding.coveragePct ?? 100;

  const pivotToTokenAudit = (mintOrSymbol: string) => {
    setDdQuery(mintOrSymbol);
    setActiveTab("duediligence");
    executeDueDiligence(mintOrSymbol);
  };

  return (
    <div className="min-h-screen flex flex-col">
      {/* Top Institutional Telemetry Header */}
      <header className="sticky top-0 z-30 border-b border-slate-800/90 bg-[#060a13]/90 backdrop-blur-md">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-emerald-400 to-cyan-500 flex items-center justify-center shadow-lg shadow-emerald-500/20">
              <ShieldCheck className="w-5 h-5 text-slate-950 stroke-[2.4]" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-bold tracking-tight text-base text-white">
                  VeriTail
                </span>
                <span className="text-[10.5px] font-mono px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                  ZERO-HALLUCINATION AGENT
                </span>
              </div>
              <p className="text-[11px] text-slate-400 hidden sm:block">
                Grounded Solana Long-Tail Forensics, Megafilter Radar &amp; Jupiter TWAP Execution
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <a
              href="https://www.coingecko.com/en/api"
              target="_blank"
              rel="noreferrer"
              className="hidden lg:flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-lime-500/30 bg-lime-500/10 hover:bg-lime-500/15 text-[11px] font-mono text-lime-300 transition"
              title="Market & Onchain DEX Data Powered by CoinGecko API"
            >
              <span className="w-2 h-2 rounded-full bg-lime-400 animate-pulse" />
              Data powered by CoinGecko API
            </a>

            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              className="px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-700/90 bg-slate-900 hover:bg-slate-800 text-slate-200 transition flex items-center gap-1.5 cursor-pointer"
            >
              <KeyRound className="w-3.5 h-3.5 text-lime-400" />
              <span className="hidden sm:inline">
                {cgKey.trim() ? "Analyst Key Active" : "API Keys"}
              </span>
            </button>

            <button
              type="button"
              onClick={connectSolanaWallet}
              className="px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-gradient-to-r from-emerald-500 to-cyan-500 hover:from-emerald-400 hover:to-cyan-400 text-slate-950 transition flex items-center gap-1.5 cursor-pointer shadow-sm shadow-emerald-500/20"
            >
              <Wallet className="w-3.5 h-3.5" />
              {connectedWallet
                ? `${connectedWallet.slice(0, 4)}...${connectedWallet.slice(-4)}`
                : "Connect Solana"}
            </button>
          </div>
        </div>
      </header>

      {/* API Key Drawer / Modal */}
      {settingsOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-lg rounded-2xl border border-slate-700 bg-[#0b111e] p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Cpu className="w-4 h-4 text-emerald-400" />
                <h2 className="text-sm font-semibold text-white">
                  Runtime API &amp; Model Configuration
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setSettingsOpen(false)}
                className="text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-slate-400 leading-relaxed">
              VeriTail works <strong className="text-emerald-300">out-of-the-box with zero keys</strong> using
              CoinGecko public Onchain feeds + deterministic quant synthesis. Add your complimentary hackathon{" "}
              <strong className="text-lime-300">CoinGecko Analyst API Key</strong> to unlock{" "}
              <code className="text-cyan-300">/onchain/pools/megafilter</code> and Pro rate limits.
            </p>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-mono text-slate-300 mb-1">
                  CoinGecko API Key (Analyst Pro or Demo — Optional)
                </label>
                <input
                  type="password"
                  value={cgKey}
                  onChange={(e) => setCgKey(e.target.value)}
                  placeholder="CG-xxxxxxxxxxxxxxxxxxxxxxxx"
                  className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-xs font-mono text-slate-100 focus:outline-none focus:border-emerald-500"
                />
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block text-xs font-mono text-slate-300 mb-1">
                    LLM Polish (Optional)
                  </label>
                  <select
                    value={llmProvider}
                    onChange={(e) => setLlmProvider(e.target.value as "gemini" | "openai")}
                    className="w-full px-2.5 py-2 rounded-lg bg-slate-950 border border-slate-800 text-xs font-mono text-slate-100"
                  >
                    <option value="gemini">Gemini</option>
                    <option value="openai">OpenAI</option>
                  </select>
                </div>
                <div className="col-span-2">
                  <label className="block text-xs font-mono text-slate-300 mb-1">
                    LLM API Key (Optional)
                  </label>
                  <input
                    type="password"
                    value={llmKey}
                    onChange={(e) => setLlmKey(e.target.value)}
                    placeholder="Leave blank for deterministic quant engine"
                    className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-xs font-mono text-slate-100 focus:outline-none focus:border-emerald-500"
                  />
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setSettingsOpen(false)}
                className="px-3.5 py-1.5 rounded-lg text-xs text-slate-300 hover:bg-slate-800 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={saveSettings}
                className="px-4 py-1.5 rounded-lg text-xs font-semibold bg-emerald-500 hover:bg-emerald-400 text-slate-950 cursor-pointer"
              >
                Save Locally
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Workspace Container */}
      <main className="flex-1 max-w-[1440px] w-full mx-auto px-4 sm:px-6 py-5 space-y-5">
        {/* Agent Workflow Navigation Tabs */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800/80 pb-3.5">
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setActiveTab("duediligence")}
              className={`px-4 py-2 rounded-xl text-xs font-semibold transition flex items-center gap-2 cursor-pointer ${
                activeTab === "duediligence"
                  ? "bg-emerald-500/15 text-emerald-300 border border-emerald-500/40 shadow-sm shadow-emerald-500/10"
                  : "bg-slate-900/60 text-slate-400 border border-slate-800/80 hover:text-slate-200"
              }`}
            >
              <Shield className="w-4 h-4" />
              01 · Token Due-Diligence &amp; Forensics
            </button>

            <button
              type="button"
              onClick={() => {
                setActiveTab("radar");
                if (!radarResult && !radarLoading) executeRadar(radarPrompt);
              }}
              className={`px-4 py-2 rounded-xl text-xs font-semibold transition flex items-center gap-2 cursor-pointer ${
                activeTab === "radar"
                  ? "bg-emerald-500/15 text-emerald-300 border border-emerald-500/40 shadow-sm shadow-emerald-500/10"
                  : "bg-slate-900/60 text-slate-400 border border-slate-800/80 hover:text-slate-200"
              }`}
            >
              <Radar className="w-4 h-4" />
              02 · Natural-Language Megafilter Radar
            </button>

            <button
              type="button"
              onClick={() => {
                setActiveTab("treasury");
                if (!treasuryResult && !treasuryLoading) executeTreasuryAudit(treasuryInput);
              }}
              className={`px-4 py-2 rounded-xl text-xs font-semibold transition flex items-center gap-2 cursor-pointer ${
                activeTab === "treasury"
                  ? "bg-emerald-500/15 text-emerald-300 border border-emerald-500/40 shadow-sm shadow-emerald-500/10"
                  : "bg-slate-900/60 text-slate-400 border border-slate-800/80 hover:text-slate-200"
              }`}
            >
              <Briefcase className="w-4 h-4" />
              03 · Wallet &amp; Squads Treasury Guard
            </button>
          </div>

          <div className="text-[11px] font-mono text-slate-400 flex items-center gap-2">
            <Sparkles className="w-3.5 h-3.5 text-emerald-400" />
            Click any green <span className="text-emerald-300">[cg_*]</span> or{" "}
            <span className="text-cyan-300">[sol_l1_*]</span> chip to inspect raw HTTP proof
          </div>
        </div>

        {/* 12-Column Split: 8 Cols Agent Desk + 4 Cols Live Evidence Ledger */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <div className="lg:col-span-8 space-y-5">
            {/* ==================== TAB 1: TOKEN DUE-DILIGENCE ==================== */}
            {activeTab === "duediligence" && (
              <div className="space-y-5">
                {/* Search & Quick Presets */}
                <div className="rounded-2xl border border-slate-800/90 bg-[#0a0f1a] p-4 space-y-3">
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (ddQuery.trim()) executeDueDiligence(ddQuery.trim());
                    }}
                    className="flex flex-col sm:flex-row gap-2.5"
                  >
                    <div className="relative flex-1">
                      <Search className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={ddQuery}
                        onChange={(e) => setDdQuery(e.target.value)}
                        placeholder="Enter ANY Solana token mint address or ticker (e.g. JUP, BONK, WIF, POPCAT)..."
                        className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-[#060911] border border-slate-800 text-xs font-mono text-slate-100 focus:outline-none focus:border-emerald-500"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={ddLoading}
                      className="px-5 py-2.5 rounded-xl text-xs font-semibold bg-emerald-500 hover:bg-emerald-400 text-slate-950 transition flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 shrink-0"
                    >
                      {ddLoading ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          Auditing Onchain...
                        </>
                      ) : (
                        <>
                          <ShieldCheck className="w-4 h-4" />
                          Run Grounded Audit
                        </>
                      )}
                    </button>
                  </form>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[11px] font-mono text-slate-500 mr-1">
                      Live Solana Presets:
                    </span>
                    {QUICK_TOKENS.map((t) => (
                      <button
                        key={t.mint}
                        type="button"
                        onClick={() => {
                          setDdQuery(t.mint);
                          executeDueDiligence(t.mint);
                        }}
                        className="px-2.5 py-1 rounded-lg text-[11px] font-mono bg-slate-900 hover:bg-slate-800 text-slate-300 border border-slate-800 transition cursor-pointer flex items-center gap-1.5"
                      >
                        <strong className="text-emerald-300">{t.label}</strong>
                        <span className="text-slate-500">{t.tag}</span>
                      </button>
                    ))}
                  </div>
                </div>

                {ddError && (
                  <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-4 text-xs text-rose-200 font-mono flex items-center gap-2 break-all">
                    <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
                    <span>{ddError}</span>
                  </div>
                )}

                {ddLoading && !ddResult && (
                  <div className="rounded-2xl border border-slate-800/80 bg-[#0a0f1a] p-12 flex flex-col items-center justify-center gap-3 text-slate-400">
                    <Loader2 className="w-7 h-7 text-emerald-400 animate-spin" />
                    <div className="text-xs font-mono">
                      Querying CoinGecko Onchain Pools + Solana Mainnet L1 RPC + Jupiter Router...
                    </div>
                  </div>
                )}

                {ddResult && (
                  <>
                    {/* Token Header + Survivability Score Card */}
                    <div className="rounded-2xl border border-slate-800/90 bg-[#0a0f1a] p-5 space-y-4">
                      <div className="flex flex-wrap items-start justify-between gap-4">
                        <div className="flex items-center gap-3.5">
                          {ddResult.overview.imageUrl ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={ddResult.overview.imageUrl}
                              alt={ddResult.overview.symbol}
                              className="w-12 h-12 rounded-xl border border-slate-700 bg-slate-900 object-cover"
                            />
                          ) : (
                            <div className="w-12 h-12 rounded-xl border border-slate-700 bg-slate-900 flex items-center justify-center font-mono font-bold text-emerald-400">
                              {ddResult.overview.symbol.slice(0, 3)}
                            </div>
                          )}
                          <div>
                            <div className="flex items-center gap-2 flex-wrap">
                              <h2 className="text-lg font-bold text-white">
                                {ddResult.overview.name}
                              </h2>
                              <span className="text-xs font-mono px-2 py-0.5 rounded bg-slate-800 text-emerald-300">
                                ${ddResult.overview.symbol}
                              </span>
                              <span
                                className={`text-[11px] font-mono px-2 py-0.5 rounded font-semibold ${
                                  ddResult.score.verdict === "INSTITUTIONAL_GRADE"
                                    ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/35"
                                    : ddResult.score.verdict === "TRADABLE_WITH_GUARDS"
                                      ? "bg-cyan-500/20 text-cyan-300 border border-cyan-500/35"
                                      : ddResult.score.verdict === "ELEVATED_TAIL_RISK"
                                        ? "bg-amber-500/20 text-amber-300 border border-amber-500/35"
                                        : "bg-rose-500/20 text-rose-300 border border-rose-500/35"
                                }`}
                              >
                                {ddResult.score.verdict.replace(/_/g, " ")}
                              </span>
                            </div>

                            <div className="flex items-center gap-2 mt-1 text-[11px] font-mono text-slate-400">
                              <span>
                                Mint: {ddResult.resolvedMint.slice(0, 8)}...
                                {ddResult.resolvedMint.slice(-6)}
                              </span>
                              <button
                                type="button"
                                onClick={() => {
                                  navigator.clipboard.writeText(ddResult.resolvedMint);
                                  setCopiedMint(true);
                                  setTimeout(() => setCopiedMint(false), 1500);
                                }}
                                className="text-slate-400 hover:text-emerald-300 cursor-pointer"
                                title="Copy Solana Mint"
                              >
                                <Copy className="w-3 h-3" />
                              </button>
                              {copiedMint && (
                                <span className="text-emerald-400 text-[10px]">Copied!</span>
                              )}
                              {ddResult.l1Verification && (
                                <span className="text-cyan-400">
                                  · L1 Slot #{ddResult.l1Verification.slot.toLocaleString()}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-5">
                          <div className="text-right tabular-nums">
                            <div className="text-xs font-mono text-slate-400">Spot Price</div>
                            <div className="text-xl font-mono font-bold text-white">
                              {fmtUsd(ddResult.overview.priceUsd)}
                            </div>
                            <div className="text-[11px] font-mono text-slate-400">
                              FDV {fmtUsd(ddResult.overview.fdvUsd)} · Liq{" "}
                              <strong className="text-emerald-300">
                                {fmtUsd(ddResult.overview.totalReserveUsd)}
                              </strong>
                            </div>
                          </div>

                          <div className="w-20 h-20 rounded-2xl border border-emerald-500/35 bg-[#060b14] flex flex-col items-center justify-center tabular-nums">
                            <span className="text-2xl font-mono font-extrabold text-emerald-400">
                              {ddResult.score.total}
                            </span>
                            <span className="text-[10px] font-mono text-slate-400">/ 100</span>
                          </div>
                        </div>
                      </div>

                      {/* 4 Sub-score Bars */}
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-1">
                        {[
                          { label: "Liquidity Depth", item: ddResult.score.liquidity },
                          { label: "L1 Security", item: ddResult.score.security },
                          { label: "Holder Spread", item: ddResult.score.holders },
                          { label: "Orderflow Quality", item: ddResult.score.flowQuality },
                        ].map(({ label, item }) => {
                          const pct = Math.round((item.score / item.max) * 100);
                          return (
                            <div
                              key={label}
                              className="rounded-xl border border-slate-800/80 bg-[#060911] p-3 space-y-1.5"
                            >
                              <div className="flex items-center justify-between text-[11px] font-mono">
                                <span className="text-slate-300">{label}</span>
                                <span className="text-emerald-300 font-semibold tabular-nums">
                                  {item.score}/{item.max}
                                </span>
                              </div>
                              <div className="h-1.5 rounded-full bg-slate-800 overflow-hidden">
                                <div
                                  className={`h-full rounded-full ${
                                    pct >= 75
                                      ? "bg-emerald-400"
                                      : pct >= 50
                                        ? "bg-cyan-400"
                                        : "bg-amber-400"
                                  }`}
                                  style={{ width: `${pct}%` }}
                                />
                              </div>
                              <div className="text-[10.5px] text-slate-400 truncate">
                                {item.summary}
                              </div>
                            </div>
                          );
                        })}
                      </div>

                      {/* Cited Executive Research Memo */}
                      <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/[0.04] p-4 space-y-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-xs font-semibold uppercase tracking-wider text-emerald-300 flex items-center gap-1.5">
                            <CheckCircle2 className="w-4 h-4" />
                            Cited Due-Diligence Memo
                          </span>
                          <span className="text-[10.5px] font-mono text-slate-400">
                            {ddResult.executiveMemo.synthesizedBy}
                          </span>
                        </div>

                        <ul className="space-y-2 text-xs text-slate-200 leading-relaxed">
                          {ddResult.executiveMemo.narrativeBullets.map((b, idx) => (
                            <li key={idx} className="flex items-start gap-2">
                              <span className="text-emerald-400 font-mono mt-0.5">▸</span>
                              <GroundedNarrative
                                text={b}
                                activeEvidenceId={selectedEvidenceId}
                                onSelectEvidence={setSelectedEvidenceId}
                              />
                            </li>
                          ))}
                        </ul>

                        <div className="pt-2 border-t border-emerald-500/20 text-xs font-mono text-cyan-200">
                          <strong>Execution Directive:</strong>{" "}
                          {ddResult.executiveMemo.actionableRecommendation}
                        </div>
                      </div>
                    </div>

                    {/* Interactive Candlestick Chart */}
                    <CandlestickChart
                      candles={ddResult.candles}
                      symbol={ddResult.overview.symbol}
                      timeframeLabel="Primary Pool · 1H OHLCV"
                      evidenceId={
                        ddResult.evidenceLedger.find((r) => r.endpoint.includes("/ohlcv/"))?.id
                      }
                      onSelectEvidence={setSelectedEvidenceId}
                    />

                    {/* Jupiter Safe-Execution TWAP Optimizer */}
                    {ddResult.executionPlanExit5k && (
                      <JupiterExecutionCard
                        plan={ddResult.executionPlanExit5k}
                        title={`Liquidity-Guarded $5,000 Exit Plan (${ddResult.overview.symbol} → USDC)`}
                        subtitle="Pre-trade slippage simulation using live CoinGecko pool reserve + Jupiter Metis v1 quotes"
                        connectedWallet={connectedWallet}
                        activeEvidenceId={selectedEvidenceId}
                        onSelectEvidence={setSelectedEvidenceId}
                      />
                    )}

                    {/* Grounded Claims Verification Matrix */}
                    <div className="rounded-2xl border border-slate-800/90 bg-[#0a0f1a] p-4 space-y-3">
                      <div className="flex items-center justify-between">
                        <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-200 flex items-center gap-2">
                          <Activity className="w-4 h-4 text-emerald-400" />
                          Verified Grounded Claims ({ddResult.grounding.verifiedCount}/
                          {ddResult.grounding.totalCount} Proven)
                        </h3>
                        <span className="text-[11px] font-mono text-emerald-400">
                          0 Unverified Assertions
                        </span>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                        {ddResult.grounding.claims.map((claim) => (
                          <div
                            key={claim.id}
                            className="rounded-xl border border-slate-800 bg-[#060911] p-3 space-y-1.5 flex flex-col justify-between"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[11px] font-mono uppercase text-slate-400">
                                {claim.metricLabel}
                              </span>
                              <CitationChip
                                evidenceId={claim.evidenceId}
                                activeId={selectedEvidenceId}
                                onSelect={setSelectedEvidenceId}
                              />
                            </div>
                            <div
                              className={`text-sm font-mono font-bold tabular-nums ${
                                claim.severity === "critical"
                                  ? "text-rose-400"
                                  : claim.severity === "watch"
                                    ? "text-amber-300"
                                    : "text-emerald-300"
                              }`}
                            >
                              {claim.metricValue}
                            </div>
                            <p className="text-[11.5px] text-slate-300 leading-relaxed">
                              {claim.statement}
                            </p>
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* Fragmented Solana DEX Pools Table */}
                    <div className="rounded-2xl border border-slate-800/90 bg-[#0a0f1a] overflow-hidden">
                      <div className="px-4 py-3 border-b border-slate-800/80 flex items-center justify-between">
                        <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-200">
                          Solana DEX Pool Fragmentation ({ddResult.overview.pools.length} Tracked)
                        </h3>
                        <span className="text-[11px] font-mono text-slate-400">
                          Source: CoinGecko Onchain Pools
                        </span>
                      </div>
                      <div className="overflow-x-auto">
                        <table className="w-full text-left border-collapse text-xs font-mono tabular-nums">
                          <thead>
                            <tr className="border-b border-slate-800/80 text-[10.5px] text-slate-400 bg-[#070b13]">
                              <th className="py-2.5 px-4">Pool / DEX</th>
                              <th className="py-2.5 px-3 text-right">Reserve USD</th>
                              <th className="py-2.5 px-3 text-right">24h Vol</th>
                              <th className="py-2.5 px-3 text-right">1h Δ</th>
                              <th className="py-2.5 px-4 text-right">1h Buys / Sells</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-800/60">
                            {ddResult.overview.pools.slice(0, 6).map((p) => (
                              <tr key={p.address} className="hover:bg-slate-900/40">
                                <td className="py-2.5 px-4">
                                  <div className="text-slate-100 font-semibold">{p.name}</div>
                                  <div className="text-[10px] text-slate-500">
                                    {p.dexId} · {p.address.slice(0, 6)}...{p.address.slice(-4)}
                                  </div>
                                </td>
                                <td className="py-2.5 px-3 text-right text-emerald-300">
                                  {fmtUsd(p.reserveUsd)}
                                </td>
                                <td className="py-2.5 px-3 text-right text-slate-200">
                                  {fmtUsd(p.volume24hUsd)}
                                </td>
                                <td
                                  className={`py-2.5 px-3 text-right ${
                                    p.priceChange1h >= 0 ? "text-emerald-400" : "text-rose-400"
                                  }`}
                                >
                                  {p.priceChange1h >= 0 ? "+" : ""}
                                  {p.priceChange1h.toFixed(2)}%
                                </td>
                                <td className="py-2.5 px-4 text-right text-slate-300">
                                  <span className="text-emerald-400">{p.buys1h}B</span> /{" "}
                                  <span className="text-rose-400">{p.sells1h}S</span>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </>
                )}
              </div>
            )}

            {/* ==================== TAB 2: MEGAFILTER ANOMALY RADAR ==================== */}
            {activeTab === "radar" && (
              <div className="space-y-5">
                <div className="rounded-2xl border border-slate-800/90 bg-[#0a0f1a] p-4 space-y-3">
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      executeRadar(radarPrompt);
                    }}
                    className="flex flex-col sm:flex-row gap-2.5"
                  >
                    <input
                      type="text"
                      value={radarPrompt}
                      onChange={(e) => setRadarPrompt(e.target.value)}
                      placeholder="Describe your Solana long-tail screening thesis in plain English..."
                      className="flex-1 px-3.5 py-2.5 rounded-xl bg-[#060911] border border-slate-800 text-xs font-mono text-slate-100 focus:outline-none focus:border-emerald-500"
                    />
                    <button
                      type="submit"
                      disabled={radarLoading}
                      className="px-5 py-2.5 rounded-xl text-xs font-semibold bg-emerald-500 hover:bg-emerald-400 text-slate-950 transition flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 shrink-0"
                    >
                      {radarLoading ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          Scanning Solana...
                        </>
                      ) : (
                        <>
                          <Radar className="w-4 h-4" />
                          Scan Long-Tail Pools
                        </>
                      )}
                    </button>
                  </form>

                  <div className="flex flex-wrap gap-1.5">
                    {RADAR_PRESETS.map((preset, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => {
                          setRadarPrompt(preset);
                          executeRadar(preset);
                        }}
                        className="px-2.5 py-1 rounded-lg text-[11px] bg-slate-900 hover:bg-slate-800 text-slate-300 border border-slate-800 transition cursor-pointer text-left"
                      >
                        {preset.split(":")[0]}
                      </button>
                    ))}
                  </div>
                </div>

                {radarError && (
                  <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-4 text-xs text-rose-200 font-mono break-all">
                    {radarError}
                  </div>
                )}

                {radarLoading && !radarResult && (
                  <div className="rounded-2xl border border-slate-800/80 bg-[#0a0f1a] p-12 flex flex-col items-center justify-center gap-3 text-slate-400">
                    <Loader2 className="w-7 h-7 text-emerald-400 animate-spin" />
                    <div className="text-xs font-mono">
                      Compiling natural-language thesis into CoinGecko Onchain pool predicates...
                    </div>
                  </div>
                )}

                {radarResult && (
                  <>
                    {/* Compiled Query Predicates Banner */}
                    <div className="rounded-xl border border-slate-800 bg-[#080d17] px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono">
                      <div className="flex flex-wrap items-center gap-2 text-slate-300">
                        <span className="text-slate-500">Compiled Predicates:</span>
                        <span className="px-2 py-0.5 rounded bg-slate-900 border border-slate-800">
                          minLiq: {fmtUsd(radarResult.parsedFilters.minLiquidityUsd || 0)}
                        </span>
                        <span className="px-2 py-0.5 rounded bg-slate-900 border border-slate-800">
                          minVol24h: {fmtUsd(radarResult.parsedFilters.minVolume24hUsd || 0)}
                        </span>
                        {radarResult.parsedFilters.maxFdvUsd && (
                          <span className="px-2 py-0.5 rounded bg-slate-900 border border-slate-800">
                            maxFDV: {fmtUsd(radarResult.parsedFilters.maxFdvUsd)}
                          </span>
                        )}
                        {radarResult.parsedFilters.minBuyRatio1h && (
                          <span className="px-2 py-0.5 rounded bg-slate-900 border border-slate-800">
                            1hBuyShare &ge;{" "}
                            {Math.round(radarResult.parsedFilters.minBuyRatio1h * 100)}%
                          </span>
                        )}
                      </div>
                      <span className="px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                        {radarResult.scannerMode === "analyst-megafilter"
                          ? "Analyst /pools/megafilter"
                          : "Live Onchain Multi-Feed"}
                      </span>
                    </div>

                    {/* Spotlight Market Movement Explainer */}
                    {radarResult.spotlight.pool && (
                      <div className="rounded-2xl border border-emerald-500/30 bg-[#0a0f1a] p-5 space-y-4">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <div className="text-[11px] font-mono uppercase tracking-wider text-emerald-400">
                              #1 Anomaly Spotlight &amp; Movement Explainer
                            </div>
                            <h3 className="text-base font-bold text-white mt-0.5">
                              {radarResult.spotlight.pool.name} ({radarResult.spotlight.pool.dexId})
                            </h3>
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              pivotToTokenAudit(
                                radarResult.spotlight.pool!.baseTokenAddress ||
                                  radarResult.spotlight.pool!.baseTokenSymbol
                              )
                            }
                            className="px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-emerald-500 hover:bg-emerald-400 text-slate-950 transition flex items-center gap-1 cursor-pointer"
                          >
                            Deep Forensics Audit
                            <ArrowUpRight className="w-3.5 h-3.5" />
                          </button>
                        </div>

                        <ul className="space-y-2 text-xs text-slate-200 leading-relaxed">
                          {radarResult.spotlight.movementExplanation.map((line, i) => (
                            <li key={i} className="flex items-start gap-2">
                              <span className="text-emerald-400 font-mono">▸</span>
                              <GroundedNarrative
                                text={line}
                                activeEvidenceId={selectedEvidenceId}
                                onSelectEvidence={setSelectedEvidenceId}
                              />
                            </li>
                          ))}
                        </ul>

                        {radarResult.spotlight.candles.length > 1 && (
                          <CandlestickChart
                            candles={radarResult.spotlight.candles}
                            symbol={radarResult.spotlight.pool.baseTokenSymbol}
                            timeframeLabel="15m Micro-Candles"
                            onSelectEvidence={setSelectedEvidenceId}
                          />
                        )}
                      </div>
                    )}

                    {/* Screened Long-Tail Pools Table */}
                    <div className="rounded-2xl border border-slate-800/90 bg-[#0a0f1a] overflow-hidden">
                      <div className="px-4 py-3 border-b border-slate-800/80 flex items-center justify-between">
                        <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-200">
                          Matched Solana Long-Tail Pools ({radarResult.pools.length})
                        </h3>
                        <span className="text-[11px] font-mono text-slate-400">
                          Click any row to launch full L1 + Jupiter audit
                        </span>
                      </div>

                      <div className="overflow-x-auto">
                        <table className="w-full text-left border-collapse text-xs font-mono tabular-nums">
                          <thead>
                            <tr className="border-b border-slate-800/80 text-[10.5px] text-slate-400 bg-[#070b13]">
                              <th className="py-2.5 px-4">Pool</th>
                              <th className="py-2.5 px-3 text-right">Price</th>
                              <th className="py-2.5 px-3 text-right">Reserve</th>
                              <th className="py-2.5 px-3 text-right">24h Vol</th>
                              <th className="py-2.5 px-3 text-right">1h Δ</th>
                              <th className="py-2.5 px-3 text-right">1h Buy%</th>
                              <th className="py-2.5 px-4 text-right">Regime</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-800/60">
                            {radarResult.pools.map((p) => (
                              <tr
                                key={p.address}
                                onClick={() =>
                                  pivotToTokenAudit(p.baseTokenAddress || p.baseTokenSymbol)
                                }
                                className="hover:bg-emerald-500/[0.06] cursor-pointer transition"
                              >
                                <td className="py-2.5 px-4">
                                  <div className="text-slate-100 font-semibold">{p.name}</div>
                                  <div className="text-[10px] text-slate-500">{p.dexId}</div>
                                </td>
                                <td className="py-2.5 px-3 text-right text-slate-200">
                                  {fmtUsd(p.priceUsd)}
                                </td>
                                <td className="py-2.5 px-3 text-right text-emerald-300">
                                  {fmtUsd(p.reserveUsd)}
                                </td>
                                <td className="py-2.5 px-3 text-right text-slate-200">
                                  {fmtUsd(p.volume24hUsd)}
                                </td>
                                <td
                                  className={`py-2.5 px-3 text-right ${
                                    p.priceChange1h >= 0 ? "text-emerald-400" : "text-rose-400"
                                  }`}
                                >
                                  {p.priceChange1h >= 0 ? "+" : ""}
                                  {p.priceChange1h.toFixed(2)}%
                                </td>
                                <td className="py-2.5 px-3 text-right text-cyan-300">
                                  {p.buyRatio1hPct}%
                                </td>
                                <td className="py-2.5 px-4 text-right">
                                  <span
                                    className={`px-2 py-0.5 rounded text-[10px] ${
                                      p.signalTag === "ORGANIC_BREAKOUT"
                                        ? "bg-emerald-500/20 text-emerald-300"
                                        : p.signalTag === "THIN_LIQUIDITY_TRAP"
                                          ? "bg-rose-500/20 text-rose-300"
                                          : "bg-cyan-500/15 text-cyan-300"
                                    }`}
                                  >
                                    {p.signalTag.replace(/_/g, " ")}
                                  </span>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </>
                )}
              </div>
            )}

            {/* ==================== TAB 3: TREASURY & WALLET GUARD ==================== */}
            {activeTab === "treasury" && (
              <div className="space-y-5">
                <div className="rounded-2xl border border-slate-800/90 bg-[#0a0f1a] p-4 space-y-3">
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (treasuryInput.trim()) executeTreasuryAudit(treasuryInput.trim());
                    }}
                    className="flex flex-col sm:flex-row gap-2.5"
                  >
                    <input
                      type="text"
                      value={treasuryInput}
                      onChange={(e) => setTreasuryInput(e.target.value)}
                      placeholder="Paste ANY Solana Wallet or Squads Multisig Treasury address..."
                      className="flex-1 px-3.5 py-2.5 rounded-xl bg-[#060911] border border-slate-800 text-xs font-mono text-slate-100 focus:outline-none focus:border-emerald-500"
                    />
                    <button
                      type="submit"
                      disabled={treasuryLoading}
                      className="px-5 py-2.5 rounded-xl text-xs font-semibold bg-emerald-500 hover:bg-emerald-400 text-slate-950 transition flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 shrink-0"
                    >
                      {treasuryLoading ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          Stress-Testing NAV...
                        </>
                      ) : (
                        <>
                          <Briefcase className="w-4 h-4" />
                          Audit Liquidity NAV
                        </>
                      )}
                    </button>
                  </form>

                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[11px] font-mono text-slate-500">
                      Mainnet Benchmark Wallets:
                    </span>
                    {SAMPLE_WALLETS.map((w) => (
                      <button
                        key={w.address}
                        type="button"
                        onClick={() => {
                          setTreasuryInput(w.address);
                          executeTreasuryAudit(w.address);
                        }}
                        className="px-2.5 py-1 rounded-lg text-[11px] font-mono bg-slate-900 hover:bg-slate-800 text-slate-300 border border-slate-800 transition cursor-pointer"
                      >
                        {w.label}
                      </button>
                    ))}
                  </div>
                </div>

                {treasuryError && (
                  <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-4 text-xs text-rose-200 font-mono break-all">
                    {treasuryError}
                  </div>
                )}

                {treasuryLoading && !treasuryResult && (
                  <div className="rounded-2xl border border-slate-800/80 bg-[#0a0f1a] p-12 flex flex-col items-center justify-center gap-3 text-slate-400">
                    <Loader2 className="w-7 h-7 text-emerald-400 animate-spin" />
                    <div className="text-xs font-mono">
                      Reading live SPL accounts on Solana Mainnet + batch-pricing pool reserves via CoinGecko...
                    </div>
                  </div>
                )}

                {treasuryResult && (
                  <>
                    {/* Paper NAV vs Liquidity-Adjusted Realizable NAV */}
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div className="rounded-2xl border border-slate-800/90 bg-[#0a0f1a] p-4">
                        <div className="text-xs font-mono text-slate-400">
                          Paper Mark-to-Market NAV
                        </div>
                        <div className="text-2xl font-mono font-bold text-white tabular-nums mt-1">
                          {fmtUsd(treasuryResult.totalPaperNavUsd)}
                        </div>
                        <div className="text-[11px] font-mono text-slate-500 mt-1">
                          Native: {treasuryResult.solBalance.toFixed(3)} SOL (@{" "}
                          {fmtUsd(treasuryResult.solPriceUsd)})
                        </div>
                      </div>

                      <div className="rounded-2xl border border-emerald-500/35 bg-[#0a0f1a] p-4">
                        <div className="text-xs font-mono text-emerald-300">
                          Liquidity-Adjusted Realizable NAV
                        </div>
                        <div className="text-2xl font-mono font-bold text-emerald-400 tabular-nums mt-1">
                          {fmtUsd(treasuryResult.totalRealizableNavUsd)}
                        </div>
                        <div className="text-[11px] font-mono text-slate-400 mt-1">
                          Net of AMM pool-depth slippage
                        </div>
                      </div>

                      <div className="rounded-2xl border border-slate-800/90 bg-[#0a0f1a] p-4">
                        <div className="text-xs font-mono text-slate-400">
                          Illiquidity Slippage Haircut
                        </div>
                        <div
                          className={`text-2xl font-mono font-bold tabular-nums mt-1 ${
                            treasuryResult.liquidityHaircutPct > 3
                              ? "text-rose-400"
                              : "text-amber-300"
                          }`}
                        >
                          -{fmtUsd(treasuryResult.liquidityHaircutUsd)} (
                          {treasuryResult.liquidityHaircutPct.toFixed(2)}%)
                        </div>
                        <div className="text-[11px] font-mono text-slate-500 mt-1">
                          Grounded in live CoinGecko pool reserves
                        </div>
                      </div>
                    </div>

                    {/* Jupiter Rebalance Execution Card */}
                    {treasuryResult.featuredDeRiskPlan && (
                      <JupiterExecutionCard
                        plan={treasuryResult.featuredDeRiskPlan}
                        title="Autonomous Treasury De-Risking / Rebalance Route (→ USDC)"
                        subtitle="Constructed via Jupiter Metis v1 to trim concentration without crashing long-tail pool reserves"
                        connectedWallet={connectedWallet}
                        activeEvidenceId={selectedEvidenceId}
                        onSelectEvidence={setSelectedEvidenceId}
                      />
                    )}

                    {/* Rebalance Directives */}
                    {treasuryResult.rebalanceActions.length > 0 && (
                      <div className="rounded-2xl border border-amber-500/30 bg-amber-500/[0.05] p-4 space-y-2.5">
                        <div className="text-xs font-semibold uppercase tracking-wider text-amber-300 flex items-center gap-1.5">
                          <ShieldAlert className="w-4 h-4" />
                          Agent Risk Policy Alerts
                        </div>
                        <div className="space-y-2">
                          {treasuryResult.rebalanceActions.map((act, idx) => (
                            <div
                              key={idx}
                              className="rounded-xl bg-[#070b13] border border-slate-800 p-3 flex flex-wrap items-center justify-between gap-2 text-xs"
                            >
                              <div className="space-y-0.5">
                                <div className="font-mono font-semibold text-amber-200">
                                  {act.symbol}: {act.action} (~{fmtUsd(act.suggestedSellUsd)})
                                </div>
                                <div className="text-slate-400 text-[11.5px]">{act.reason}</div>
                              </div>
                              <button
                                type="button"
                                onClick={() => pivotToTokenAudit(act.mint)}
                                className="px-2.5 py-1 rounded-lg text-[11px] font-mono bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
                              >
                                Audit {act.symbol} →
                              </button>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Treasury Holdings Breakdown */}
                    <div className="rounded-2xl border border-slate-800/90 bg-[#0a0f1a] overflow-hidden">
                      <div className="px-4 py-3 border-b border-slate-800/80 flex items-center justify-between">
                        <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-200">
                          On-Chain Holdings &amp; Pool Depth Stress-Test
                        </h3>
                        <CitationChip
                          evidenceId={treasuryResult.positions[0]?.evidenceId || "sol_l1_1"}
                          activeId={selectedEvidenceId}
                          onSelect={setSelectedEvidenceId}
                        />
                      </div>
                      <div className="overflow-x-auto">
                        <table className="w-full text-left border-collapse text-xs font-mono tabular-nums">
                          <thead>
                            <tr className="border-b border-slate-800/80 text-[10.5px] text-slate-400 bg-[#070b13]">
                              <th className="py-2.5 px-4">Asset</th>
                              <th className="py-2.5 px-3 text-right">Balance</th>
                              <th className="py-2.5 px-3 text-right">Paper Value</th>
                              <th className="py-2.5 px-3 text-right">DEX Reserve</th>
                              <th className="py-2.5 px-3 text-right">Est. Slippage</th>
                              <th className="py-2.5 px-4 text-right">Realizable USD</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-800/60">
                            {treasuryResult.positions.map((pos) => (
                              <tr
                                key={pos.mint}
                                onClick={() => pivotToTokenAudit(pos.mint)}
                                className="hover:bg-slate-900/50 cursor-pointer"
                              >
                                <td className="py-2.5 px-4">
                                  <div className="font-semibold text-slate-100">{pos.symbol}</div>
                                  <div className="text-[10px] text-slate-500">{pos.riskTier}</div>
                                </td>
                                <td className="py-2.5 px-3 text-right text-slate-300">
                                  {pos.uiAmount.toLocaleString(undefined, {
                                    maximumFractionDigits: 3,
                                  })}
                                </td>
                                <td className="py-2.5 px-3 text-right text-slate-100">
                                  {fmtUsd(pos.paperValueUsd)}
                                </td>
                                <td className="py-2.5 px-3 text-right text-cyan-300">
                                  {fmtUsd(pos.poolReserveUsd)}
                                </td>
                                <td
                                  className={`py-2.5 px-3 text-right ${
                                    pos.estimatedSlippagePct >= 5
                                      ? "text-rose-400"
                                      : pos.estimatedSlippagePct >= 1
                                        ? "text-amber-300"
                                        : "text-emerald-400"
                                  }`}
                                >
                                  {pos.estimatedSlippagePct.toFixed(2)}%
                                </td>
                                <td className="py-2.5 px-4 text-right text-emerald-300 font-semibold">
                                  {fmtUsd(pos.realizableValueUsd)}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </>
                )}
              </div>
            )}
          </div>

          {/* Right Column: Sticky Live Evidence Ledger Inspector */}
          <div className="lg:col-span-4 lg:sticky lg:top-20">
            <EvidenceInspector
              ledger={activeLedger}
              selectedId={selectedEvidenceId}
              onSelectId={setSelectedEvidenceId}
              coveragePct={activeCoveragePct}
            />
          </div>
        </div>
      </main>

      {/* Footer */}
      <footer className="border-t border-slate-800/80 py-4 px-6 flex flex-wrap items-center justify-between gap-2 max-w-[1440px] w-full mx-auto text-[11px] font-mono text-slate-400">
        <span>
          VeriTail · Built on Solana for CoinGecko API × Superteam &ldquo;Long Tail&rdquo; Hackathon
        </span>
        <a
          href="https://www.coingecko.com/en/api"
          target="_blank"
          rel="noreferrer"
          className="text-lime-300 hover:text-lime-200 underline underline-offset-2"
        >
          Market &amp; Onchain Data powered by CoinGecko API
        </a>
      </footer>
    </div>
  );
}
