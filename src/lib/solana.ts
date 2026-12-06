import { EvidenceLedger, compactJsonPreview, sanitizeUrl } from "./evidence";

export const WSOL_MINT = "So11111111111111111111111111111111111111112";
export const USDC_MINT = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const SPL_TOKEN_PROGRAM = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
const TOKEN_2022_PROGRAM = "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb";

const BASE58_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

export function isValidSolanaAddress(address: string): boolean {
  return BASE58_RE.test(address.trim());
}

export interface OnChainMintVerification {
  slot: number;
  programOwner: string;
  isToken2022: boolean;
  decimals: number;
  uiSupply: number;
  mintAuthority: string | null;
  freezeAuthority: string | null;
  isInitialized: boolean;
  evidenceId: string;
}

export interface RawWalletHolding {
  mint: string;
  uiAmount: number;
  decimals: number;
  rawAmount: string;
  isToken2022: boolean;
}

export interface JupiterExecutionPlan {
  inputMint: string;
  outputMint: string;
  totalUsdOrder: number;
  singleShotOutAmount: string;
  singleShotPriceImpactPct: number;
  recommendedClips: number;
  clipIntervalSec: number;
  perClipPriceImpactPct: number;
  estimatedSlippageSavedUsd: number;
  routeLabels: string[];
  quoteResponse: any;
  evidenceId: string;
}

async function solanaRpcCall(
  method: string,
  params: unknown[],
  ledger: EvidenceLedger,
  customRpcUrl?: string
): Promise<{ result: any; evidenceId: string }> {
  const endpoints = [
    customRpcUrl,
    process.env.SOLANA_RPC_URL,
    "https://api.mainnet-beta.solana.com",
  ].filter(Boolean) as string[];

  let lastErr: Error | null = null;
  for (const rpcUrl of endpoints) {
    const t0 = Date.now();
    try {
      const resp = await fetch(rpcUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "User-Agent": "VeriTail-Solana-Agent/1.0",
        },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method,
          params,
        }),
        cache: "no-store",
        signal: AbortSignal.timeout(12000),
      });
      const latencyMs = Date.now() - t0;
      if (!resp.ok) {
        lastErr = new Error(`Solana RPC HTTP ${resp.status} on ${method}`);
        continue;
      }
      const json = await resp.json();
      if (json.error) {
        lastErr = new Error(`Solana RPC ${method} error: ${json.error.message || JSON.stringify(json.error)}`);
        continue;
      }
      const slot = json?.result?.context?.slot;
      const rec = ledger.record({
        provider: "solana-rpc",
        tierLabel: "Solana Mainnet L1 RPC",
        endpoint: `RPC ${method}`,
        sanitizedUrl: sanitizeUrl(rpcUrl),
        timestamp: new Date().toISOString(),
        latencyMs,
        status: resp.status,
        slot: typeof slot === "number" ? slot : undefined,
        fields: [
          { path: "method", label: "RPC Method", value: method },
          ...(typeof slot === "number"
            ? [{ path: "result.context.slot", label: "Mainnet Slot", value: slot }]
            : []),
        ],
        rawSnippet: compactJsonPreview(json),
      });
      return { result: json.result, evidenceId: rec.id };
    } catch (err: any) {
      lastErr = err instanceof Error ? err : new Error(String(err));
    }
  }

  throw lastErr || new Error(`Solana RPC ${method} failed`);
}

export async function verifyMintOnChain(
  mint: string,
  ledger: EvidenceLedger
): Promise<OnChainMintVerification | null> {
  try {
    const { result, evidenceId } = await solanaRpcCall(
      "getAccountInfo",
      [mint, { encoding: "jsonParsed" }],
      ledger
    );
    const val = result?.value;
    if (!val) return null;

    const owner: string = val.owner || SPL_TOKEN_PROGRAM;
    const info = val.data?.parsed?.info || {};
    const decimals = Number(info.decimals ?? 6);
    const rawSupply = Number(info.supply ?? 0);
    const uiSupply = decimals > 0 ? rawSupply / Math.pow(10, decimals) : rawSupply;

    // Enrich ledger record fields with exact parsed authorities
    const rec = ledger.getById(evidenceId);
    if (rec) {
      rec.fields.push(
        {
          path: "result.value.data.parsed.info.mintAuthority",
          label: "L1 Mint Authority",
          value: info.mintAuthority ?? "REVOKED (null)",
        },
        {
          path: "result.value.data.parsed.info.freezeAuthority",
          label: "L1 Freeze Authority",
          value: info.freezeAuthority ?? "REVOKED (null)",
        }
      );
    }

    return {
      slot: Number(result?.context?.slot ?? 0),
      programOwner: owner,
      isToken2022: owner === TOKEN_2022_PROGRAM,
      decimals,
      uiSupply,
      mintAuthority: info.mintAuthority ?? null,
      freezeAuthority: info.freezeAuthority ?? null,
      isInitialized: Boolean(info.isInitialized),
      evidenceId,
    };
  } catch {
    return null;
  }
}

export async function getWalletHoldingsOnChain(
  walletAddress: string,
  ledger: EvidenceLedger
): Promise<{
  solBalance: number;
  solEvidenceId: string;
  tokens: RawWalletHolding[];
  tokensEvidenceId: string;
}> {
  const [balRes, splRes, t22Res] = await Promise.all([
    solanaRpcCall("getBalance", [walletAddress], ledger),
    solanaRpcCall(
      "getTokenAccountsByOwner",
      [walletAddress, { programId: SPL_TOKEN_PROGRAM }, { encoding: "jsonParsed" }],
      ledger
    ),
    solanaRpcCall(
      "getTokenAccountsByOwner",
      [walletAddress, { programId: TOKEN_2022_PROGRAM }, { encoding: "jsonParsed" }],
      ledger
    ).catch(() => ({ result: { value: [] }, evidenceId: "" })),
  ]);

  const solLamports = Number(balRes.result?.value ?? 0);
  const solBalance = solLamports / 1e9;

  const byMint = new Map<string, RawWalletHolding>();

  const ingest = (items: any[], isToken2022: boolean) => {
    for (const item of items) {
      const info = item?.account?.data?.parsed?.info;
      if (!info?.mint) continue;
      const uiAmount = Number(info?.tokenAmount?.uiAmount ?? 0);
      const decimals = Number(info?.tokenAmount?.decimals ?? 0);
      const rawAmount = String(info?.tokenAmount?.amount ?? "0");
      // Skip NFTs (decimals=0, amount=1) and zero balances
      if (uiAmount <= 0 || (decimals === 0 && uiAmount <= 1)) continue;

      const existing = byMint.get(info.mint);
      if (existing) {
        existing.uiAmount += uiAmount;
      } else {
        byMint.set(info.mint, {
          mint: info.mint,
          uiAmount,
          decimals,
          rawAmount,
          isToken2022,
        });
      }
    }
  };

  ingest(Array.isArray(splRes.result?.value) ? splRes.result.value : [], false);
  ingest(Array.isArray(t22Res.result?.value) ? t22Res.result.value : [], true);

  return {
    solBalance,
    solEvidenceId: balRes.evidenceId,
    tokens: Array.from(byMint.values()),
    tokensEvidenceId: splRes.evidenceId,
  };
}

export async function planJupiterSafeExecution(params: {
  inputMint: string;
  outputMint: string;
  inputUiAmount: number;
  inputDecimals: number;
  inputPriceUsd: number;
  poolReserveUsd: number;
  slippageBps?: number;
  ledger: EvidenceLedger;
}): Promise<JupiterExecutionPlan | null> {
  const {
    inputMint,
    outputMint,
    inputUiAmount,
    inputDecimals,
    inputPriceUsd,
    poolReserveUsd,
    slippageBps = 100,
    ledger,
  } = params;

  if (inputMint === outputMint || inputUiAmount <= 0) return null;

  const rawFull = Math.max(1, Math.floor(inputUiAmount * Math.pow(10, inputDecimals)));
  const totalUsdOrder = inputUiAmount * inputPriceUsd;

  // Determine smart clip count from order size vs pool depth
  const depthRatio = poolReserveUsd > 0 ? totalUsdOrder / poolReserveUsd : 0.05;
  const recommendedClips =
    depthRatio >= 0.08 ? 6 : depthRatio >= 0.03 ? 4 : depthRatio >= 0.01 ? 2 : 1;
  const rawClip = Math.max(1, Math.floor(rawFull / recommendedClips));

  const fetchQuote = async (amountRaw: number, label: string) => {
    const url = `https://lite-api.jup.ag/swap/v1/quote?inputMint=${inputMint}&outputMint=${outputMint}&amount=${amountRaw}&slippageBps=${slippageBps}`;
    const t0 = Date.now();
    const resp = await fetch(url, {
      headers: { Accept: "application/json", "User-Agent": "VeriTail-Solana-Agent/1.0" },
      cache: "no-store",
    });
    const latencyMs = Date.now() - t0;
    if (!resp.ok) throw new Error(`Jupiter quote HTTP ${resp.status}`);
    const json = await resp.json();
    const rec = ledger.record({
      provider: "jupiter-dex",
      tierLabel: "Jupiter Metis v1 Router",
      endpoint: `GET /swap/v1/quote (${label})`,
      sanitizedUrl: sanitizeUrl(url),
      timestamp: new Date().toISOString(),
      latencyMs,
      status: resp.status,
      fields: [
        { path: "inAmount", label: "In Amount (raw)", value: json.inAmount ?? null },
        { path: "outAmount", label: "Out Amount (raw)", value: json.outAmount ?? null },
        { path: "priceImpactPct", label: "Price Impact %", value: json.priceImpactPct ?? "0" },
      ],
      rawSnippet: compactJsonPreview(json),
    });
    return { json, evidenceId: rec.id };
  };

  try {
    const fullQuote = await fetchQuote(rawFull, "Full Order");
    const singleImpact = Math.abs(Number(fullQuote.json?.priceImpactPct ?? 0) * 100);

    let perClipImpact = singleImpact;
    let activeQuote = fullQuote.json;
    if (recommendedClips > 1) {
      try {
        const clipQuote = await fetchQuote(rawClip, `1/${recommendedClips} TWAP Clip`);
        perClipImpact = Math.abs(Number(clipQuote.json?.priceImpactPct ?? 0) * 100);
        activeQuote = clipQuote.json;
      } catch {
        perClipImpact = singleImpact / recommendedClips;
      }
    }

    const impactDeltaPct = Math.max(0, singleImpact - perClipImpact);
    const estimatedSlippageSavedUsd =
      Math.round(((totalUsdOrder * impactDeltaPct) / 100) * 100) / 100;

    const routeLabels: string[] = Array.isArray(activeQuote?.routePlan)
      ? activeQuote.routePlan
          .map((r: any) => r?.swapInfo?.label)
          .filter(Boolean)
      : ["Jupiter Smart Router"];

    return {
      inputMint,
      outputMint,
      totalUsdOrder: Math.round(totalUsdOrder * 100) / 100,
      singleShotOutAmount: String(fullQuote.json?.outAmount ?? "0"),
      singleShotPriceImpactPct: Math.round(singleImpact * 1000) / 1000,
      recommendedClips,
      clipIntervalSec: recommendedClips > 1 ? 45 : 0,
      perClipPriceImpactPct: Math.round(perClipImpact * 1000) / 1000,
      estimatedSlippageSavedUsd,
      routeLabels: Array.from(new Set(routeLabels)),
      quoteResponse: activeQuote,
      evidenceId: fullQuote.evidenceId,
    };
  } catch {
    return null;
  }
}

export async function buildJupiterSwapTx(params: {
  quoteResponse: any;
  userPublicKey: string;
  ledger: EvidenceLedger;
}): Promise<{ swapTransactionBase64: string; lastValidBlockHeight: number; evidenceId: string }> {
  const url = "https://lite-api.jup.ag/swap/v1/swap";
  const t0 = Date.now();
  const resp = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
      "User-Agent": "VeriTail-Solana-Agent/1.0",
    },
    body: JSON.stringify({
      quoteResponse: params.quoteResponse,
      userPublicKey: params.userPublicKey,
      wrapAndUnwrapSol: true,
      dynamicComputeUnitLimit: true,
      prioritizationFeeLamports: "auto",
    }),
    cache: "no-store",
  });
  const latencyMs = Date.now() - t0;
  if (!resp.ok) {
    const errText = await resp.text();
    throw new Error(`Jupiter swap build failed (${resp.status}): ${errText.slice(0, 180)}`);
  }
  const json = await resp.json();
  const rec = params.ledger.record({
    provider: "jupiter-dex",
    tierLabel: "Jupiter Metis v1 Swap Builder",
    endpoint: "POST /swap/v1/swap",
    sanitizedUrl: url,
    timestamp: new Date().toISOString(),
    latencyMs,
    status: resp.status,
    fields: [
      {
        path: "lastValidBlockHeight",
        label: "Last Valid Block Height",
        value: json.lastValidBlockHeight ?? null,
      },
    ],
    rawSnippet: compactJsonPreview({
      lastValidBlockHeight: json.lastValidBlockHeight,
      prioritizationFeeLamports: json.prioritizationFeeLamports,
      swapTransactionPreview: String(json.swapTransaction || "").slice(0, 96) + "...",
    }),
  });

  return {
    swapTransactionBase64: json.swapTransaction,
    lastValidBlockHeight: Number(json.lastValidBlockHeight ?? 0),
    evidenceId: rec.id,
  };
}
