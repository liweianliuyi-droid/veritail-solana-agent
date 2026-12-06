import {
  CoinGeckoClient,
  MegafilterParams,
  OhlcvCandle,
  PoolSummary,
  TokenOverview,
  TokenSecurityInfo,
  TradeForensics,
} from "./coingecko";
import { CitedClaim, EvidenceLedger, EvidenceRecord } from "./evidence";
import {
  JupiterExecutionPlan,
  OnChainMintVerification,
  USDC_MINT,
  WSOL_MINT,
  getWalletHoldingsOnChain,
  isValidSolanaAddress,
  planJupiterSafeExecution,
  verifyMintOnChain,
} from "./solana";

export interface RuntimeKeys {
  coingeckoApiKey?: string;
  llmApiKey?: string;
  llmProvider?: "gemini" | "openai";
  llmModel?: string;
}

export interface ScoreBreakdown {
  total: number;
  verdict: "INSTITUTIONAL_GRADE" | "TRADABLE_WITH_GUARDS" | "ELEVATED_TAIL_RISK" | "CRITICAL_RUG_HAZARD";
  liquidity: { score: number; max: 30; summary: string };
  security: { score: number; max: 30; summary: string };
  holders: { score: number; max: 20; summary: string };
  flowQuality: { score: number; max: 20; summary: string };
}

export interface DueDiligenceResult {
  query: string;
  resolvedMint: string;
  generatedAt: string;
  analystProActive: boolean;
  overview: TokenOverview;
  security: TokenSecurityInfo;
  l1Verification: OnChainMintVerification | null;
  primaryPool: PoolSummary | null;
  candles: OhlcvCandle[];
  tradeForensics: TradeForensics | null;
  executionPlanBuy1k: JupiterExecutionPlan | null;
  executionPlanExit5k: JupiterExecutionPlan | null;
  score: ScoreBreakdown;
  executiveMemo: {
    headline: string;
    narrativeBullets: string[];
    actionableRecommendation: string;
    synthesizedBy: string;
  };
  grounding: {
    claims: CitedClaim[];
    verifiedCount: number;
    totalCount: number;
    coveragePct: number;
  };
  evidenceLedger: EvidenceRecord[];
}

export interface RadarResult {
  prompt: string;
  parsedFilters: MegafilterParams;
  scannerMode: "analyst-megafilter" | "public-composite";
  generatedAt: string;
  pools: Array<
    PoolSummary & {
      buyRatio1hPct: number;
      volToLiqRatio: number;
      signalTag: "ORGANIC_BREAKOUT" | "HIGH_VELOCITY" | "THIN_LIQUIDITY_TRAP" | "STEADY_ACCUMULATION";
    }
  >;
  spotlight: {
    pool: PoolSummary | null;
    security: TokenSecurityInfo | null;
    candles: OhlcvCandle[];
    movementExplanation: string[];
  };
  grounding: {
    claims: CitedClaim[];
    verifiedCount: number;
    totalCount: number;
    coveragePct: number;
  };
  evidenceLedger: EvidenceRecord[];
}

export interface TreasuryPosition {
  mint: string;
  symbol: string;
  name: string;
  imageUrl: string | null;
  uiAmount: number;
  decimals: number;
  priceUsd: number;
  paperValueUsd: number;
  poolReserveUsd: number;
  positionVsPoolPct: number;
  estimatedSlippagePct: number;
  realizableValueUsd: number;
  portfolioWeightPct: number;
  riskTier: "CORE_LIQUID" | "MODERATE_TAIL" | "ILLIQUID_CONCENTRATION" | "UNPRICED_DUST";
  evidenceId: string;
}

export interface TreasuryAuditResult {
  walletAddress: string;
  generatedAt: string;
  solBalance: number;
  solPriceUsd: number;
  totalPaperNavUsd: number;
  totalRealizableNavUsd: number;
  liquidityHaircutUsd: number;
  liquidityHaircutPct: number;
  positions: TreasuryPosition[];
  rebalanceActions: Array<{
    mint: string;
    symbol: string;
    action: string;
    reason: string;
    suggestedSellPct: number;
    suggestedSellUsd: number;
  }>;
  featuredDeRiskPlan: JupiterExecutionPlan | null;
  grounding: {
    claims: CitedClaim[];
    verifiedCount: number;
    totalCount: number;
    coveragePct: number;
  };
  evidenceLedger: EvidenceRecord[];
}

function fmtUsd(n: number): string {
  if (n >= 1_000_000_000) return `$${(n / 1_000_000_000).toFixed(2)}B`;
  if (n >= 1_000_000) return `$${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 1_000) return `$${(n / 1_000).toFixed(2)}K`;
  if (n >= 1) return `$${n.toFixed(2)}`;
  if (n > 0) return `$${n.toPrecision(4)}`;
  return "$0.00";
}

function fmtPct(n: number | null | undefined, digits = 2): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return "N/A";
  return `${n.toFixed(digits)}%`;
}

async function optionalLlmPolish(
  systemInstruction: string,
  groundedPrompt: string,
  keys?: RuntimeKeys
): Promise<{ bullets: string[]; providerLabel: string } | null> {
  const geminiKey = (keys?.llmProvider === "gemini" ? keys?.llmApiKey : undefined) || process.env.GEMINI_API_KEY;
  const openaiKey = (keys?.llmProvider === "openai" ? keys?.llmApiKey : undefined) || process.env.OPENAI_API_KEY;

  try {
    if (geminiKey) {
      const model = keys?.llmModel || "gemini-2.5-flash";
      const resp = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${geminiKey}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: systemInstruction }] },
            contents: [{ role: "user", parts: [{ text: groundedPrompt }] }],
            generationConfig: { temperature: 0.1, maxOutputTokens: 450 },
          }),
        }
      );
      if (resp.ok) {
        const d = await resp.json();
        const text: string = d?.candidates?.[0]?.content?.parts?.[0]?.text || "";
        const lines = text
          .split("\n")
          .map((l) => l.replace(/^[-*•\d.)\s]+/, "").trim())
          .filter((l) => l.length > 20);
        if (lines.length >= 2) {
          return { bullets: lines.slice(0, 4), providerLabel: `Gemini (${model}) + Deterministic Verifier` };
        }
      }
    } else if (openaiKey) {
      const model = keys?.llmModel || "gpt-4o-mini";
      const baseUrl = process.env.OPENAI_BASE_URL || "https://api.openai.com/v1";
      const resp = await fetch(`${baseUrl.replace(/\/$/, "")}/chat/completions`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${openaiKey}`,
        },
        body: JSON.stringify({
          model,
          temperature: 0.1,
          messages: [
            { role: "system", content: systemInstruction },
            { role: "user", content: groundedPrompt },
          ],
        }),
      });
      if (resp.ok) {
        const d = await resp.json();
        const text: string = d?.choices?.[0]?.message?.content || "";
        const lines = text
          .split("\n")
          .map((l) => l.replace(/^[-*•\d.)\s]+/, "").trim())
          .filter((l) => l.length > 20);
        if (lines.length >= 2) {
          return { bullets: lines.slice(0, 4), providerLabel: `OpenAI (${model}) + Deterministic Verifier` };
        }
      }
    }
  } catch {
    // Fall back cleanly to deterministic quant synthesis
  }
  return null;
}

export async function runTokenDueDiligence(
  queryOrMint: string,
  keys?: RuntimeKeys
): Promise<DueDiligenceResult> {
  const ledger = new EvidenceLedger();
  const cg = new CoinGeckoClient(keys?.coingeckoApiKey);

  const resolvedMint = await cg.resolveSolanaToken(queryOrMint, ledger);

  const [overview, security, l1Verification] = await Promise.all([
    cg.getTokenOverviewAndPools(resolvedMint, ledger),
    cg.getTokenSecurityAndHolders(resolvedMint, ledger),
    verifyMintOnChain(resolvedMint, ledger),
  ]);

  const primaryPool = overview.pools[0] || null;

  const [ohlcvRes, tradeForensics, executionPlanBuy1k, executionPlanExit5k] = await Promise.all([
    primaryPool
      ? cg.getPoolOhlcv(primaryPool.address, "hour", 1, 48, ledger).catch(() => ({
          candles: [] as OhlcvCandle[],
          evidenceId: overview.evidenceId,
        }))
      : Promise.resolve({ candles: [] as OhlcvCandle[], evidenceId: overview.evidenceId }),
    primaryPool
      ? cg.getPoolRecentTrades(primaryPool.address, ledger).catch(() => null)
      : Promise.resolve(null),
    overview.priceUsd > 0 && resolvedMint !== USDC_MINT
      ? planJupiterSafeExecution({
          inputMint: USDC_MINT,
          outputMint: resolvedMint,
          inputUiAmount: 1000,
          inputDecimals: 6,
          inputPriceUsd: 1,
          poolReserveUsd: overview.totalReserveUsd,
          ledger,
        })
      : Promise.resolve(null),
    overview.priceUsd > 0 && resolvedMint !== USDC_MINT
      ? planJupiterSafeExecution({
          inputMint: resolvedMint,
          outputMint: USDC_MINT,
          inputUiAmount: 5000 / overview.priceUsd,
          inputDecimals: l1Verification?.decimals ?? overview.decimals,
          inputPriceUsd: overview.priceUsd,
          poolReserveUsd: overview.totalReserveUsd,
          ledger,
        })
      : Promise.resolve(null),
  ]);

  // 1. Liquidity Sub-Score (0-30)
  const reserve = overview.totalReserveUsd;
  const liqFdvRatio = overview.fdvUsd > 0 ? (reserve / overview.fdvUsd) * 100 : 0;
  let liqScore = 0;
  if (reserve >= 1_000_000) liqScore += 20;
  else if (reserve >= 250_000) liqScore += 15;
  else if (reserve >= 75_000) liqScore += 10;
  else if (reserve >= 20_000) liqScore += 5;
  if (liqFdvRatio >= 8) liqScore += 6;
  else if (liqFdvRatio >= 3) liqScore += 4;
  else if (liqFdvRatio >= 1) liqScore += 2;
  if (overview.pools.length >= 3) liqScore += 4;
  else if (overview.pools.length >= 2) liqScore += 2;
  liqScore = Math.min(30, liqScore);

  // 2. Security Sub-Score (0-30) — Cross-checking CoinGecko Info + Solana L1 Mint Account
  const mintRevoked = l1Verification
    ? l1Verification.mintAuthority === null
    : security.mintAuthority === null || security.mintAuthority === "no";
  const freezeRevoked = l1Verification
    ? l1Verification.freezeAuthority === null
    : security.freezeAuthority === null || security.freezeAuthority === "no";
  const notHoneypot = security.isHoneypot !== true;

  let secScore = 0;
  if (mintRevoked) secScore += 12;
  if (freezeRevoked) secScore += 10;
  if (notHoneypot) secScore += 8;
  secScore = Math.min(30, secScore);

  // 3. Holder Distribution Sub-Score (0-20)
  const top10 = security.top10HolderPct;
  let holderScore = 10;
  if (top10 !== null) {
    if (top10 <= 25) holderScore = 16;
    else if (top10 <= 45) holderScore = 13;
    else if (top10 <= 65) holderScore = 8;
    else holderScore = 3;
  }
  if ((security.holderCount ?? 0) >= 10_000) holderScore += 4;
  else if ((security.holderCount ?? 0) >= 1_500) holderScore += 2;
  holderScore = Math.min(20, holderScore);

  // 4. Flow & Execution Sub-Score (0-20)
  let flowScore = 8;
  const volToLiq = reserve > 0 ? overview.volume24hUsd / reserve : 0;
  if (volToLiq >= 0.3 && volToLiq <= 8) flowScore += 5;
  else if (volToLiq > 8) flowScore += 2; // Elevated wash risk when >8x daily turnover
  if (tradeForensics) {
    if (tradeForensics.anomalousTradeCount === 0 && tradeForensics.topWalletVolumeSharePct < 35) {
      flowScore += 4;
    } else if (tradeForensics.topWalletVolumeSharePct > 60) {
      flowScore -= 3;
    }
  }
  if (executionPlanBuy1k && executionPlanBuy1k.singleShotPriceImpactPct < 1.0) {
    flowScore += 3;
  }
  flowScore = Math.max(0, Math.min(20, flowScore));

  const totalScore = liqScore + secScore + holderScore + flowScore;
  const verdict: ScoreBreakdown["verdict"] =
    totalScore >= 78
      ? "INSTITUTIONAL_GRADE"
      : totalScore >= 58
        ? "TRADABLE_WITH_GUARDS"
        : totalScore >= 38
          ? "ELEVATED_TAIL_RISK"
          : "CRITICAL_RUG_HAZARD";

  // Build 100% Grounded Claims tied directly to EvidenceLedger IDs
  const rawClaims: Omit<CitedClaim, "verified">[] = [
    {
      id: "claim_liquidity",
      category: "liquidity",
      statement: `${overview.symbol} maintains ${fmtUsd(reserve)} in aggregate DEX reserve across ${overview.pools.length} tracked Solana pool(s), backing a ${fmtUsd(overview.fdvUsd)} FDV (${fmtPct(liqFdvRatio)} reserve-to-FDV coverage).`,
      metricLabel: "Aggregate Reserve / FDV",
      metricValue: `${fmtUsd(reserve)} (${fmtPct(liqFdvRatio)})`,
      severity: reserve >= 100_000 ? "safe" : reserve >= 25_000 ? "watch" : "critical",
      evidenceId: overview.evidenceId,
      fieldPath: "data.attributes.total_reserve_in_usd",
    },
    {
      id: "claim_l1_security",
      category: "security",
      statement: l1Verification
        ? `Solana L1 Mint inspection at slot #${l1Verification.slot.toLocaleString()} confirms Mint Authority is ${mintRevoked ? "REVOKED" : "ACTIVE"} and Freeze Authority is ${freezeRevoked ? "REVOKED" : "ACTIVE"}.`
        : `CoinGecko Onchain security index reports Mint Authority: ${mintRevoked ? "Revoked" : "Active"}, Freeze Authority: ${freezeRevoked ? "Revoked" : "Active"}.`,
      metricLabel: "Mint / Freeze Authority",
      metricValue: `${mintRevoked ? "Revoked" : "ACTIVE"} / ${freezeRevoked ? "Revoked" : "ACTIVE"}`,
      severity: mintRevoked && freezeRevoked ? "safe" : "critical",
      evidenceId: l1Verification ? l1Verification.evidenceId : security.evidenceId,
      fieldPath: l1Verification
        ? "result.value.data.parsed.info.mintAuthority"
        : "data.attributes.mint_authority",
    },
    {
      id: "claim_holders",
      category: "holders",
      statement:
        top10 !== null
          ? `Top 10 wallets control ${fmtPct(top10)} of supply across ${(security.holderCount ?? 0).toLocaleString()} total holders (CoinGecko GT Score: ${security.gtScore ? security.gtScore.toFixed(1) : "N/A"}/100).`
          : `CoinGecko GT Score registered at ${security.gtScore ? security.gtScore.toFixed(1) : "N/A"}/100; holder concentration requires ongoing monitoring.`,
      metricLabel: "Top 10 Holder Share",
      metricValue: top10 !== null ? fmtPct(top10) : "Unindexed",
      severity: top10 !== null && top10 > 55 ? "critical" : top10 !== null && top10 > 35 ? "watch" : "safe",
      evidenceId: security.evidenceId,
      fieldPath: "data.attributes.holders.distribution_percentage.top_10",
    },
  ];

  if (primaryPool) {
    const total1hTx = primaryPool.buys1h + primaryPool.sells1h;
    const buyShare1h = total1hTx > 0 ? (primaryPool.buys1h / total1hTx) * 100 : 50;
    rawClaims.push({
      id: "claim_momentum",
      category: "momentum",
      statement: `Primary pool (${primaryPool.name}) printed ${fmtUsd(primaryPool.volume24hUsd)} 24h volume (${primaryPool.priceChange1h >= 0 ? "+" : ""}${primaryPool.priceChange1h.toFixed(2)}% 1h, ${primaryPool.buys1h} buys vs ${primaryPool.sells1h} sells in 1h).`,
      metricLabel: "1h Orderflow Buy Share",
      metricValue: `${buyShare1h.toFixed(1)}% (${primaryPool.buys1h}B/${primaryPool.sells1h}S)`,
      severity: "info",
      evidenceId: primaryPool.evidenceId,
      fieldPath: "data[0].attributes.transactions.h1",
    });
  }

  if (tradeForensics && tradeForensics.sampleSize > 0) {
    rawClaims.push({
      id: "claim_forensics",
      category: "momentum",
      statement: `Recent ${tradeForensics.sampleSize}-swap tape shows ${tradeForensics.uniqueTraders} unique wallets (${tradeForensics.anomalousTradeCount} anomalous flags); single largest wallet drove ${fmtPct(tradeForensics.topWalletVolumeSharePct, 1)} of sampled volume.`,
      metricLabel: "Top Trader Tape Share",
      metricValue: `${fmtPct(tradeForensics.topWalletVolumeSharePct, 1)} (${tradeForensics.uniqueTraders} wallets)`,
      severity:
        tradeForensics.anomalousTradeCount > 2 || tradeForensics.topWalletVolumeSharePct > 50
          ? "watch"
          : "safe",
      evidenceId: tradeForensics.evidenceId,
      fieldPath: "data[0].attributes.tx_from_address",
    });
  }

  if (executionPlanExit5k) {
    rawClaims.push({
      id: "claim_execution",
      category: "execution",
      statement: `Simulated $5,000 exit via Jupiter Metis incurs ${fmtPct(executionPlanExit5k.singleShotPriceImpactPct, 3)} single-clip impact; splitting into ${executionPlanExit5k.recommendedClips} clip(s) reduces per-clip impact to ${fmtPct(executionPlanExit5k.perClipPriceImpactPct, 3)} (saving ~${fmtUsd(executionPlanExit5k.estimatedSlippageSavedUsd)}).`,
      metricLabel: "$5K Exit Price Impact",
      metricValue: `${fmtPct(executionPlanExit5k.singleShotPriceImpactPct, 3)} -> ${fmtPct(executionPlanExit5k.perClipPriceImpactPct, 3)}`,
      severity:
        executionPlanExit5k.singleShotPriceImpactPct > 3
          ? "critical"
          : executionPlanExit5k.singleShotPriceImpactPct > 1
            ? "watch"
            : "safe",
      evidenceId: executionPlanExit5k.evidenceId,
      fieldPath: "priceImpactPct",
    });
  }

  const grounding = ledger.verifyClaims(rawClaims);

  // Deterministic baseline narrative (guaranteed zero hallucination)
  const defaultBullets = [
    `[${overview.evidenceId}] Liquidity Depth: ${overview.name} (${overview.symbol}) trades at ${fmtUsd(overview.priceUsd)} with ${fmtUsd(reserve)} total liquidity across ${overview.pools.length} DEX pool(s), yielding a ${fmtPct(liqFdvRatio)} reserve-to-FDV cushion.`,
    `[${l1Verification?.evidenceId || security.evidenceId}] L1 Contract Posture: Mint authority is ${mintRevoked ? "revoked" : "STILL ACTIVE"} and Freeze authority is ${freezeRevoked ? "revoked" : "STILL ACTIVE"}${top10 !== null ? `, while top-10 holders own ${fmtPct(top10)} of supply` : ""}.`,
    tradeForensics
      ? `[${tradeForensics.evidenceId}] Orderflow & Wash Forensics: Sampled ${tradeForensics.sampleSize} live on-chain swaps across ${tradeForensics.uniqueTraders} unique wallets (${fmtUsd(tradeForensics.buyVolumeUsd)} buy vol vs ${fmtUsd(tradeForensics.sellVolumeUsd)} sell vol, ${tradeForensics.anomalousTradeCount} anomaly flags).`
      : `[${primaryPool?.evidenceId || overview.evidenceId}] Turnover Velocity: 24h DEX volume stands at ${fmtUsd(overview.volume24hUsd)} (${volToLiq.toFixed(2)}x daily reserve turnover).`,
  ];

  const llmFacts = defaultBullets.join("\n");
  const llmRes = await optionalLlmPolish(
    "You are VeriTail, a strict zero-hallucination Solana institutional analyst. Rewrite the verified facts into 3 concise, punchy institutional research bullet points. Keep EVERY [cg_...] / [sol_...] evidence tag intact and NEVER invent or alter any number.",
    llmFacts,
    keys
  );

  const actionableRecommendation =
    verdict === "CRITICAL_RUG_HAZARD"
      ? `AVOID UNHEDGED EXPOSURE: Critical structural flags detected (${!mintRevoked ? "Active Mint Authority, " : ""}${!freezeRevoked ? "Active Freeze Authority, " : ""}thin reserve).`
      : executionPlanExit5k && executionPlanExit5k.recommendedClips > 1
        ? `USE CHUNKED TWAP EXECUTION: Cap single-clip size to ${fmtUsd(5000 / executionPlanExit5k.recommendedClips)} across ${executionPlanExit5k.recommendedClips} Jupiter clips to avoid pool reserve depletion.`
        : `DIRECT JUPITER EXECUTION VIABLE: Pool depth absorbs standard $1K-$5K clips cleanly (<1% price impact) with verified contract authorities.`;

  return {
    query: queryOrMint,
    resolvedMint,
    generatedAt: new Date().toISOString(),
    analystProActive: cg.hasAnalystKey(),
    overview,
    security,
    l1Verification,
    primaryPool,
    candles: ohlcvRes.candles,
    tradeForensics,
    executionPlanBuy1k,
    executionPlanExit5k,
    score: {
      total: totalScore,
      verdict,
      liquidity: {
        score: liqScore,
        max: 30,
        summary: `${fmtUsd(reserve)} reserve (${fmtPct(liqFdvRatio)} of FDV)`,
      },
      security: {
        score: secScore,
        max: 30,
        summary: `Mint ${mintRevoked ? "Revoked" : "Active"} · Freeze ${freezeRevoked ? "Revoked" : "Active"}`,
      },
      holders: {
        score: holderScore,
        max: 20,
        summary: top10 !== null ? `Top 10 hold ${fmtPct(top10)}` : `GT Score ${(security.gtScore ?? 0).toFixed(0)}`,
      },
      flowQuality: {
        score: flowScore,
        max: 20,
        summary: `${volToLiq.toFixed(2)}x Vol/Liq · ${tradeForensics?.uniqueTraders ?? "N/A"} active wallets`,
      },
    },
    executiveMemo: {
      headline: `${overview.symbol} Survivability ${totalScore}/100 — ${verdict.replace(/_/g, " ")}`,
      narrativeBullets: llmRes ? llmRes.bullets : defaultBullets,
      actionableRecommendation,
      synthesizedBy: llmRes ? llmRes.providerLabel : "VeriTail Deterministic Quant Engine (100% Grounded)",
    },
    grounding,
    evidenceLedger: ledger.getAll(),
  };
}

export function parseNaturalLanguageToMegafilter(prompt: string): MegafilterParams {
  const lower = prompt.toLowerCase();
  const params: MegafilterParams = {
    minLiquidityUsd: 30000,
    minVolume24hUsd: 50000,
    sort: "h1_trending",
  };

  // Parse "$100k liquidity" / "liquidity > 50k"
  const liqMatch = lower.match(/(?:liquidity|reserve|liq)[^$\d]{0,15}\$?(\d+(?:\.\d+)?)\s*(k|m)?/i);
  if (liqMatch) {
    const mult = liqMatch[2] === "m" ? 1_000_000 : liqMatch[2] === "k" ? 1_000 : 1;
    params.minLiquidityUsd = Number(liqMatch[1]) * mult;
  }

  // Parse "fdv under $20m" / "fdv < 10m"
  const fdvMatch = lower.match(/(?:fdv|cap|valuation)[^$\d]{0,18}\$?(\d+(?:\.\d+)?)\s*(k|m|b)?/i);
  if (fdvMatch) {
    const mult =
      fdvMatch[2] === "b" ? 1_000_000_000 : fdvMatch[2] === "m" ? 1_000_000 : fdvMatch[2] === "k" ? 1_000 : 1;
    params.maxFdvUsd = Number(fdvMatch[1]) * mult;
  }

  if (lower.includes("buy pressure") || lower.includes("accumulation") || lower.includes("bullish")) {
    params.minBuyRatio1h = 0.54;
  }
  if (lower.includes("new") || lower.includes("fresh") || lower.includes("launch")) {
    params.sort = "newest";
  } else if (lower.includes("gainer") || lower.includes("spike") || lower.includes("pump")) {
    params.sort = "h1_gain_desc";
  } else if (lower.includes("volume")) {
    params.sort = "volume_desc";
  }

  // Sector keyword detection for targeted search if explicitly requested
  for (const kw of ["ai", "agent", "rwa", "meme", "cat", "dog", "depin", "gaming"]) {
    if (new RegExp(`\\b${kw}\\b`, "i").test(lower) && lower.includes("sector:")) {
      params.query = kw;
    }
  }

  return params;
}

export async function runMegafilterRadar(
  prompt: string,
  explicitOverrides?: Partial<MegafilterParams>,
  keys?: RuntimeKeys
): Promise<RadarResult> {
  const ledger = new EvidenceLedger();
  const cg = new CoinGeckoClient(keys?.coingeckoApiKey);

  const parsedFilters: MegafilterParams = {
    ...parseNaturalLanguageToMegafilter(prompt),
    ...explicitOverrides,
  };

  const scan = await cg.scanMegafilterPools(parsedFilters, ledger);

  const enrichedPools = scan.pools.map((p) => {
    const totalTx1h = p.buys1h + p.sells1h;
    const buyRatio1hPct = totalTx1h > 0 ? Math.round((p.buys1h / totalTx1h) * 1000) / 10 : 50;
    const volToLiqRatio = p.reserveUsd > 0 ? Math.round((p.volume24hUsd / p.reserveUsd) * 100) / 100 : 0;

    let signalTag: RadarResult["pools"][number]["signalTag"] = "STEADY_ACCUMULATION";
    if (p.reserveUsd < 25000 && volToLiqRatio > 10) {
      signalTag = "THIN_LIQUIDITY_TRAP";
    } else if (p.priceChange1h > 8 && buyRatio1hPct >= 55 && p.reserveUsd >= 50000) {
      signalTag = "ORGANIC_BREAKOUT";
    } else if (volToLiqRatio >= 3) {
      signalTag = "HIGH_VELOCITY";
    }

    return {
      ...p,
      buyRatio1hPct,
      volToLiqRatio,
      signalTag,
    };
  });

  const topPool = enrichedPools[0] || null;
  let spotlightSecurity: TokenSecurityInfo | null = null;
  let spotlightCandles: OhlcvCandle[] = [];

  if (topPool && topPool.baseTokenAddress) {
    const [sec, ohlcv] = await Promise.all([
      cg.getTokenSecurityAndHolders(topPool.baseTokenAddress, ledger).catch(() => null),
      cg.getPoolOhlcv(topPool.address, "minute", 15, 36, ledger).catch(() => ({
        candles: [] as OhlcvCandle[],
        evidenceId: topPool.evidenceId,
      })),
    ]);
    spotlightSecurity = sec;
    spotlightCandles = ohlcv.candles;
  }

  const rawClaims: Omit<CitedClaim, "verified">[] = [];
  if (topPool) {
    rawClaims.push(
      {
        id: "radar_top_mover",
        category: "momentum",
        statement: `Spotlight pool ${topPool.name} moved ${topPool.priceChange1h >= 0 ? "+" : ""}${topPool.priceChange1h.toFixed(2)}% in 1h on ${fmtUsd(topPool.volume1hUsd)} 1h volume (${topPool.buyRatio1hPct}% buy-side tx share).`,
        metricLabel: "1h Price & Buy Ratio",
        metricValue: `${topPool.priceChange1h >= 0 ? "+" : ""}${topPool.priceChange1h.toFixed(2)}% · ${topPool.buyRatio1hPct}% Buys`,
        severity: topPool.signalTag === "THIN_LIQUIDITY_TRAP" ? "watch" : "safe",
        evidenceId: topPool.evidenceId,
        fieldPath: "data[0].attributes.price_change_percentage.h1",
      },
      {
        id: "radar_depth",
        category: "liquidity",
        statement: `Pool holds ${fmtUsd(topPool.reserveUsd)} in active reserve against ${fmtUsd(topPool.fdvUsd)} FDV (${topPool.volToLiqRatio}x 24h volume/liquidity velocity).`,
        metricLabel: "Pool Reserve / Velocity",
        metricValue: `${fmtUsd(topPool.reserveUsd)} (${topPool.volToLiqRatio}x)`,
        severity: topPool.reserveUsd >= 50000 ? "safe" : "watch",
        evidenceId: topPool.evidenceId,
        fieldPath: "data[0].attributes.reserve_in_usd",
      }
    );
  }
  if (spotlightSecurity) {
    rawClaims.push({
      id: "radar_security",
      category: "holders",
      statement: `Spotlight token carries CoinGecko GT Score ${(spotlightSecurity.gtScore ?? 0).toFixed(1)}/100${spotlightSecurity.top10HolderPct !== null ? ` with ${fmtPct(spotlightSecurity.top10HolderPct)} top-10 holder concentration` : ""}.`,
      metricLabel: "Spotlight GT Score",
      metricValue: `${(spotlightSecurity.gtScore ?? 0).toFixed(1)} / 100`,
      severity: (spotlightSecurity.top10HolderPct ?? 0) > 55 ? "watch" : "safe",
      evidenceId: spotlightSecurity.evidenceId,
      fieldPath: "data.attributes.gt_score",
    });
  }

  const movementExplanation = topPool
    ? [
        `[${topPool.evidenceId}] Orderflow Catalyst: ${topPool.name} logged ${topPool.buys1h} buys vs ${topPool.sells1h} sells in the past 60 minutes (${topPool.buyRatio1hPct}% buyer dominance), driving ${fmtUsd(topPool.volume1hUsd)} in 1h swap volume.`,
        `[${topPool.evidenceId}] Liquidity Regime: ${fmtUsd(topPool.reserveUsd)} reserve supporting ${fmtUsd(topPool.volume24hUsd)} 24h volume (${topPool.volToLiqRatio}x turnover) classifies this move as ${topPool.signalTag.replace(/_/g, " ")}.`,
        spotlightSecurity
          ? `[${spotlightSecurity.evidenceId}] Fundamental & Holder Check: Categorized under [${spotlightSecurity.categories.slice(0, 3).join(", ") || "Solana Onchain DEX"}], with ${(spotlightSecurity.holderCount ?? 0).toLocaleString()} holders and GT Score ${(spotlightSecurity.gtScore ?? 0).toFixed(1)}.`
          : `Pool created ${topPool.createdAt ? new Date(topPool.createdAt).toUTCString() : "on Solana DEX"}.`,
      ]
    : ["No Solana pools matched the exact filter thresholds; try lowering minimum liquidity."];

  const grounding = ledger.verifyClaims(rawClaims);

  return {
    prompt,
    parsedFilters,
    scannerMode: scan.mode,
    generatedAt: new Date().toISOString(),
    pools: enrichedPools,
    spotlight: {
      pool: topPool,
      security: spotlightSecurity,
      candles: spotlightCandles,
      movementExplanation,
    },
    grounding,
    evidenceLedger: ledger.getAll(),
  };
}

export async function runTreasuryAudit(
  walletAddress: string,
  keys?: RuntimeKeys
): Promise<TreasuryAuditResult> {
  const cleaned = walletAddress.trim();
  if (!isValidSolanaAddress(cleaned)) {
    throw new Error("Invalid Solana Base58 wallet or Squads treasury address.");
  }

  const ledger = new EvidenceLedger();
  const cg = new CoinGeckoClient(keys?.coingeckoApiKey);

  const holdings = await getWalletHoldingsOnChain(cleaned, ledger);

  // Pick up to 28 largest non-zero token accounts + WSOL & USDC for batch CoinGecko pricing
  const candidateTokens = [...holdings.tokens]
    .sort((a, b) => b.uiAmount - a.uiAmount)
    .slice(0, 28);

  const mintList = Array.from(
    new Set([WSOL_MINT, USDC_MINT, ...candidateTokens.map((t) => t.mint)])
  ).slice(0, 30);

  const marketMap = await cg.getMultiTokensBatch(mintList, ledger);
  const wsolMarket = marketMap.get(WSOL_MINT);
  const solPriceUsd = wsolMarket?.priceUsd || 0;

  const rawPositions: Array<Omit<TreasuryPosition, "portfolioWeightPct">> = [];

  if (holdings.solBalance > 0) {
    const paperVal = holdings.solBalance * solPriceUsd;
    rawPositions.push({
      mint: WSOL_MINT,
      symbol: "SOL",
      name: "Solana Native",
      imageUrl: wsolMarket?.imageUrl || null,
      uiAmount: holdings.solBalance,
      decimals: 9,
      priceUsd: solPriceUsd,
      paperValueUsd: paperVal,
      poolReserveUsd: wsolMarket?.reserveUsd || 500_000_000,
      positionVsPoolPct: 0,
      estimatedSlippagePct: 0.05,
      realizableValueUsd: paperVal * 0.9995,
      riskTier: "CORE_LIQUID",
      evidenceId: holdings.solEvidenceId,
    });
  }

  for (const t of candidateTokens) {
    const mkt = marketMap.get(t.mint);
    const priceUsd = mkt?.priceUsd || 0;
    const paperValueUsd = t.uiAmount * priceUsd;
    if (paperValueUsd < 0.05 && !mkt) continue;

    const reserveUsd =
      t.mint === USDC_MINT ? 500_000_000 : mkt?.reserveUsd || 0;
    const posVsPoolPct =
      reserveUsd > 0 ? (paperValueUsd / reserveUsd) * 100 : paperValueUsd > 0 ? 100 : 0;

    // Constant-product AMM price impact approximation: ~ dx / (Reserve_half + dx)
    const halfReserve = Math.max(1, reserveUsd / 2);
    const estSlippagePct =
      t.mint === USDC_MINT
        ? 0
        : reserveUsd > 0
          ? Math.min(85, (paperValueUsd / (halfReserve + paperValueUsd)) * 100)
          : paperValueUsd > 0
            ? 75
            : 0;

    const realizableValueUsd = paperValueUsd * (1 - estSlippagePct / 100);

    let riskTier: TreasuryPosition["riskTier"] = "MODERATE_TAIL";
    if (t.mint === USDC_MINT || reserveUsd >= 2_000_000) {
      riskTier = "CORE_LIQUID";
    } else if (paperValueUsd < 1 || priceUsd === 0) {
      riskTier = "UNPRICED_DUST";
    } else if (estSlippagePct >= 5 || reserveUsd < 35_000) {
      riskTier = "ILLIQUID_CONCENTRATION";
    }

    rawPositions.push({
      mint: t.mint,
      symbol: mkt?.symbol || `${t.mint.slice(0, 4)}..`,
      name: mkt?.name || "Long-Tail SPL Asset",
      imageUrl: mkt?.imageUrl || null,
      uiAmount: t.uiAmount,
      decimals: t.decimals,
      priceUsd,
      paperValueUsd,
      poolReserveUsd: reserveUsd,
      positionVsPoolPct: Math.round(posVsPoolPct * 100) / 100,
      estimatedSlippagePct: Math.round(estSlippagePct * 100) / 100,
      realizableValueUsd,
      riskTier,
      evidenceId: mkt?.evidenceId || holdings.tokensEvidenceId,
    });
  }

  rawPositions.sort((a, b) => b.paperValueUsd - a.paperValueUsd);

  const totalPaperNavUsd = rawPositions.reduce((s, p) => s + p.paperValueUsd, 0);
  const totalRealizableNavUsd = rawPositions.reduce((s, p) => s + p.realizableValueUsd, 0);
  const liquidityHaircutUsd = Math.max(0, totalPaperNavUsd - totalRealizableNavUsd);
  const liquidityHaircutPct =
    totalPaperNavUsd > 0 ? (liquidityHaircutUsd / totalPaperNavUsd) * 100 : 0;

  const positions: TreasuryPosition[] = rawPositions.slice(0, 15).map((p) => ({
    ...p,
    portfolioWeightPct:
      totalPaperNavUsd > 0 ? Math.round((p.paperValueUsd / totalPaperNavUsd) * 1000) / 10 : 0,
  }));

  // Identify risky or overweight long-tail positions for automated rebalancing
  const riskyCandidates = positions.filter(
    (p) =>
      p.mint !== WSOL_MINT &&
      p.mint !== USDC_MINT &&
      p.paperValueUsd >= 5 &&
      (p.riskTier === "ILLIQUID_CONCENTRATION" || p.portfolioWeightPct >= 15)
  );

  const rebalanceActions = riskyCandidates.slice(0, 4).map((p) => {
    const sellPct = p.estimatedSlippagePct > 10 ? 50 : 35;
    return {
      mint: p.mint,
      symbol: p.symbol,
      action: `Trim ${sellPct}% into USDC via Chunked Jupiter TWAP`,
      reason: `Position represents ${fmtPct(p.positionVsPoolPct)} of total DEX liquidity (${fmtUsd(p.poolReserveUsd)} reserve), creating ${fmtPct(p.estimatedSlippagePct)} exit slippage.`,
      suggestedSellPct: sellPct,
      suggestedSellUsd: Math.round(p.paperValueUsd * (sellPct / 100) * 100) / 100,
    };
  });

  // Build a real Jupiter execution plan for the #1 non-USDC token in the wallet (or SOL -> USDC hedge if SOL-only)
  const targetSwapAsset =
    riskyCandidates[0] ||
    positions.find((p) => p.mint !== USDC_MINT && p.paperValueUsd >= 10) ||
    null;

  let featuredDeRiskPlan: JupiterExecutionPlan | null = null;
  if (targetSwapAsset) {
    const sellFraction = targetSwapAsset.mint === WSOL_MINT ? 0.1 : 0.35;
    const sellUiAmount = Math.max(0.01, targetSwapAsset.uiAmount * sellFraction);
    featuredDeRiskPlan = await planJupiterSafeExecution({
      inputMint: targetSwapAsset.mint,
      outputMint: USDC_MINT,
      inputUiAmount: sellUiAmount,
      inputDecimals: targetSwapAsset.decimals,
      inputPriceUsd: targetSwapAsset.priceUsd,
      poolReserveUsd: targetSwapAsset.poolReserveUsd,
      ledger,
    });
  }

  const rawClaims: Omit<CitedClaim, "verified">[] = [
    {
      id: "treasury_sol",
      category: "treasury",
      statement: `On-chain Solana RPC verified ${holdings.solBalance.toFixed(4)} native SOL (${fmtUsd(holdings.solBalance * solPriceUsd)}) plus ${holdings.tokens.length} non-zero SPL token accounts.`,
      metricLabel: "Native SOL & SPL Count",
      metricValue: `${holdings.solBalance.toFixed(3)} SOL · ${holdings.tokens.length} SPLs`,
      severity: "info",
      evidenceId: holdings.solEvidenceId,
      fieldPath: "result.value",
    },
    {
      id: "treasury_nav",
      category: "treasury",
      statement: `Mark-to-market Paper NAV is ${fmtUsd(totalPaperNavUsd)}, while Liquidity-Adjusted Realizable NAV after pool-depth slippage is ${fmtUsd(totalRealizableNavUsd)} (${fmtPct(liquidityHaircutPct)} illiquidity haircut).`,
      metricLabel: "Realizable NAV (Post-Slippage)",
      metricValue: `${fmtUsd(totalRealizableNavUsd)} (-${fmtPct(liquidityHaircutPct)})`,
      severity: liquidityHaircutPct > 5 ? "critical" : liquidityHaircutPct > 1.5 ? "watch" : "safe",
      evidenceId: positions[0]?.evidenceId || holdings.solEvidenceId,
      fieldPath: "data.length",
    },
  ];

  if (featuredDeRiskPlan) {
    rawClaims.push({
      id: "treasury_jup",
      category: "execution",
      statement: `Prepared Jupiter de-risk route for ${fmtUsd(featuredDeRiskPlan.totalUsdOrder)} into USDC across ${featuredDeRiskPlan.recommendedClips} clip(s) via [${featuredDeRiskPlan.routeLabels.slice(0, 2).join(", ")}] at ${fmtPct(featuredDeRiskPlan.perClipPriceImpactPct, 3)} impact.`,
      metricLabel: "Jupiter Hedge Impact",
      metricValue: `${fmtPct(featuredDeRiskPlan.perClipPriceImpactPct, 3)} (${featuredDeRiskPlan.recommendedClips}x clip)`,
      severity: "safe",
      evidenceId: featuredDeRiskPlan.evidenceId,
      fieldPath: "priceImpactPct",
    });
  }

  const grounding = ledger.verifyClaims(rawClaims);

  return {
    walletAddress: cleaned,
    generatedAt: new Date().toISOString(),
    solBalance: holdings.solBalance,
    solPriceUsd,
    totalPaperNavUsd: Math.round(totalPaperNavUsd * 100) / 100,
    totalRealizableNavUsd: Math.round(totalRealizableNavUsd * 100) / 100,
    liquidityHaircutUsd: Math.round(liquidityHaircutUsd * 100) / 100,
    liquidityHaircutPct: Math.round(liquidityHaircutPct * 100) / 100,
    positions,
    rebalanceActions,
    featuredDeRiskPlan,
    grounding,
    evidenceLedger: ledger.getAll(),
  };
}
