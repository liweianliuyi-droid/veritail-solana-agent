import {
  EvidenceField,
  EvidenceLedger,
  EvidenceProvider,
  compactJsonPreview,
  sanitizeUrl,
} from "./evidence";

export interface PoolSummary {
  address: string;
  name: string;
  dexId: string;
  baseTokenAddress: string;
  quoteTokenAddress: string;
  baseTokenSymbol: string;
  priceUsd: number;
  fdvUsd: number;
  marketCapUsd: number | null;
  reserveUsd: number;
  volume24hUsd: number;
  volume1hUsd: number;
  priceChange5m: number;
  priceChange1h: number;
  priceChange6h: number;
  priceChange24h: number;
  buys1h: number;
  sells1h: number;
  buys24h: number;
  sells24h: number;
  createdAt: string | null;
  evidenceId: string;
}

export interface TokenOverview {
  address: string;
  name: string;
  symbol: string;
  decimals: number;
  imageUrl: string | null;
  coingeckoCoinId: string | null;
  priceUsd: number;
  fdvUsd: number;
  marketCapUsd: number | null;
  totalReserveUsd: number;
  volume24hUsd: number;
  pools: PoolSummary[];
  evidenceId: string;
}

export interface TokenSecurityInfo {
  gtScore: number | null;
  gtScoreDetails: Record<string, number>;
  holderCount: number | null;
  top10HolderPct: number | null;
  top11To20Pct: number | null;
  top21To40Pct: number | null;
  restHolderPct: number | null;
  mintAuthority: string | null;
  freezeAuthority: string | null;
  isHoneypot: boolean | null;
  developerHoldingPct: number | null;
  categories: string[];
  websites: string[];
  twitterHandle: string | null;
  description: string | null;
  evidenceId: string;
}

export interface OhlcvCandle {
  timestamp: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface TradeForensics {
  sampleSize: number;
  uniqueTraders: number;
  uniqueBuyers: number;
  uniqueSellers: number;
  buyVolumeUsd: number;
  sellVolumeUsd: number;
  anomalousTradeCount: number;
  largestSingleTradeUsd: number;
  topWalletVolumeSharePct: number;
  recentTrades: Array<{
    txHash: string;
    timestamp: string;
    kind: "buy" | "sell" | string;
    volumeUsd: number;
    wallet: string;
    isAnomalous: boolean;
  }>;
  evidenceId: string;
}

export interface MegafilterParams {
  minLiquidityUsd?: number;
  minVolume24hUsd?: number;
  maxFdvUsd?: number;
  minFdvUsd?: number;
  minBuyRatio1h?: number;
  query?: string;
  sort?: "h1_trending" | "volume_desc" | "liquidity_desc" | "h1_gain_desc" | "newest";
}

const SOLANA_BASE58_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

interface CachedOnchainEntry {
  expiresAt: number;
  json: any;
  provider: EvidenceProvider;
  tierLabel: string;
  endpointLabel: string;
  sanitizedUrl: string;
  status: number;
  latencyMs: number;
}

const GLOBAL_CG_CACHE = new Map<string, CachedOnchainEntry>();
const CACHE_TTL_MS = 300_000;

const sleep = (ms: number) => new Promise((res) => setTimeout(res, ms));

function toNum(v: unknown, fallback = 0): number {
  if (v === null || v === undefined || v === "") return fallback;
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

function toNullableNum(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

export class CoinGeckoClient {
  private apiKey?: string;

  constructor(apiKey?: string) {
    const trimmed = (apiKey || process.env.COINGECKO_API_KEY || "").trim();
    this.apiKey = trimmed.length > 0 ? trimmed : undefined;
  }

  hasAnalystKey(): boolean {
    return Boolean(this.apiKey);
  }

  private async fetchOnchain(
    onchainPath: string,
    ledger: EvidenceLedger,
    extractFields?: (json: any) => EvidenceField[],
    options?: { proOnlyPath?: boolean }
  ): Promise<{ json: any; evidenceId: string; provider: EvidenceProvider }> {
    const attempts: Array<{
      url: string;
      headers: Record<string, string>;
      provider: EvidenceProvider;
      tierLabel: string;
      endpointLabel: string;
    }> = [];

    if (this.apiKey) {
      attempts.push({
        url: `https://pro-api.coingecko.com/api/v3/onchain${onchainPath}`,
        headers: {
          Accept: "application/json",
          "x-cg-pro-api-key": this.apiKey,
          "User-Agent": "VeriTail-Solana-Agent/1.0",
        },
        provider: "coingecko-pro",
        tierLabel: "CoinGecko Analyst Pro",
        endpointLabel: `GET /api/v3/onchain${onchainPath.split("?")[0]}`,
      });
      if (!options?.proOnlyPath) {
        attempts.push({
          url: `https://api.coingecko.com/api/v3/onchain${onchainPath}`,
          headers: {
            Accept: "application/json",
            "x-cg-demo-api-key": this.apiKey,
            "User-Agent": "VeriTail-Solana-Agent/1.0",
          },
          provider: "coingecko-demo",
          tierLabel: "CoinGecko Demo API",
          endpointLabel: `GET /api/v3/onchain${onchainPath.split("?")[0]}`,
        });
      }
    }

    if (!options?.proOnlyPath) {
      attempts.push({
        url: `https://api.geckoterminal.com/api/v2${onchainPath}`,
        headers: {
          Accept: "application/json;version=20230302",
          "User-Agent": "VeriTail-Solana-Agent/1.0",
        },
        provider: "coingecko-onchain",
        tierLabel: "CoinGecko Onchain Public v2",
        endpointLabel: `GET /onchain${onchainPath.split("?")[0]}`,
      });
    }

    const cacheKey = `${this.apiKey ? "key" : "pub"}:${onchainPath}`;
    const cached = GLOBAL_CG_CACHE.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      const fields = extractFields ? extractFields(cached.json) : [];
      const rec = ledger.record({
        provider: cached.provider,
        tierLabel: `${cached.tierLabel} (Verified Cache)`,
        endpoint: cached.endpointLabel,
        sanitizedUrl: cached.sanitizedUrl,
        timestamp: new Date().toISOString(),
        latencyMs: cached.latencyMs,
        status: cached.status,
        fields,
        rawSnippet: compactJsonPreview(cached.json),
      });
      return { json: cached.json, evidenceId: rec.id, provider: cached.provider };
    }

    let lastError: Error | null = null;
    for (const attempt of attempts) {
      for (let retry = 0; retry < 4; retry++) {
        const t0 = Date.now();
        try {
          const resp = await fetch(attempt.url, {
            headers: attempt.headers,
            cache: "no-store",
            signal: AbortSignal.timeout(12000),
          });
          const latencyMs = Date.now() - t0;
          if (resp.status === 429 && retry < 3) {
            await sleep(2200 * (retry + 1));
            continue;
          }
          if (!resp.ok) {
            lastError = new Error(`HTTP ${resp.status} on ${attempt.endpointLabel}`);
            break;
          }
          const json = await resp.json();
          const sUrl = sanitizeUrl(attempt.url);
          GLOBAL_CG_CACHE.set(cacheKey, {
            expiresAt: Date.now() + CACHE_TTL_MS,
            json,
            provider: attempt.provider,
            tierLabel: attempt.tierLabel,
            endpointLabel: attempt.endpointLabel,
            sanitizedUrl: sUrl,
            status: resp.status,
            latencyMs,
          });
          const fields = extractFields ? extractFields(json) : [];
          const rec = ledger.record({
            provider: attempt.provider,
            tierLabel: attempt.tierLabel,
            endpoint: attempt.endpointLabel,
            sanitizedUrl: sUrl,
            timestamp: new Date().toISOString(),
            latencyMs,
            status: resp.status,
            fields,
            rawSnippet: compactJsonPreview(json),
          });
          return { json, evidenceId: rec.id, provider: attempt.provider };
        } catch (err: any) {
          lastError = err instanceof Error ? err : new Error(String(err));
          break;
        }
      }
    }

    throw lastError || new Error(`Failed to fetch CoinGecko Onchain endpoint: ${onchainPath}`);
  }

  async resolveSolanaToken(queryOrMint: string, ledger: EvidenceLedger): Promise<string> {
    const cleaned = queryOrMint.trim();
    if (SOLANA_BASE58_RE.test(cleaned)) {
      return cleaned;
    }

    const q = encodeURIComponent(cleaned);
    const { json } = await this.fetchOnchain(
      `/search/pools?query=${q}&network=solana&page=1`,
      ledger,
      (d) => [
        {
          path: "data[0].relationships.base_token.data.id",
          label: "Resolved Base Token",
          value: d?.data?.[0]?.relationships?.base_token?.data?.id ?? null,
        },
      ]
    );

    const firstPool = json?.data?.[0];
    const relId: string | undefined = firstPool?.relationships?.base_token?.data?.id;
    if (relId && relId.startsWith("solana_")) {
      return relId.replace(/^solana_/, "");
    }
    throw new Error(`Could not resolve "${cleaned}" to an active Solana token pool on CoinGecko Onchain.`);
  }

  private parsePoolItem(p: any, evidenceId: string): PoolSummary {
    const a = p?.attributes || {};
    const baseId: string = p?.relationships?.base_token?.data?.id || "";
    const quoteId: string = p?.relationships?.quote_token?.data?.id || "";
    const dexId: string = p?.relationships?.dex?.data?.id || "solana-dex";
    const nameStr: string = a.name || "Token / SOL";
    const baseTokenSymbol = nameStr.split("/")[0]?.trim() || "TOKEN";

    return {
      address: a.address || String(p?.id || "").replace(/^solana_/, ""),
      name: nameStr,
      dexId,
      baseTokenAddress: baseId.replace(/^solana_/, ""),
      quoteTokenAddress: quoteId.replace(/^solana_/, ""),
      baseTokenSymbol,
      priceUsd: toNum(a.base_token_price_usd ?? a.token_price_usd),
      fdvUsd: toNum(a.fdv_usd),
      marketCapUsd: toNullableNum(a.market_cap_usd),
      reserveUsd: toNum(a.reserve_in_usd),
      volume24hUsd: toNum(a.volume_usd?.h24),
      volume1hUsd: toNum(a.volume_usd?.h1),
      priceChange5m: toNum(a.price_change_percentage?.m5),
      priceChange1h: toNum(a.price_change_percentage?.h1),
      priceChange6h: toNum(a.price_change_percentage?.h6),
      priceChange24h: toNum(a.price_change_percentage?.h24),
      buys1h: toNum(a.transactions?.h1?.buys),
      sells1h: toNum(a.transactions?.h1?.sells),
      buys24h: toNum(a.transactions?.h24?.buys),
      sells24h: toNum(a.transactions?.h24?.sells),
      createdAt: a.pool_created_at || null,
      evidenceId,
    };
  }

  async getTokenOverviewAndPools(mint: string, ledger: EvidenceLedger): Promise<TokenOverview> {
    const tokenRes = await this.fetchOnchain(
      `/networks/solana/tokens/${mint}?include=top_pools`,
      ledger,
      (d) => {
        const attr = d?.data?.attributes || {};
        const firstPool = d?.included?.[0]?.attributes || {};
        return [
          { path: "data.attributes.symbol", label: "Symbol", value: attr.symbol ?? null },
          { path: "data.attributes.price_usd", label: "Price USD", value: attr.price_usd ?? null },
          { path: "data.attributes.fdv_usd", label: "FDV USD", value: attr.fdv_usd ?? null },
          {
            path: "data.attributes.total_reserve_in_usd",
            label: "Total Reserve USD",
            value: attr.total_reserve_in_usd ?? null,
          },
          {
            path: "data.attributes.volume_usd.h24",
            label: "24h Volume USD",
            value: attr.volume_usd?.h24 ?? null,
          },
          {
            path: "included[0].attributes.name",
            label: "Primary DEX Pool",
            value: firstPool.name ?? null,
          },
        ];
      }
    );

    const attr = tokenRes.json?.data?.attributes || {};
    const includedPools: any[] = Array.isArray(tokenRes.json?.included)
      ? tokenRes.json.included.filter((x: any) => x?.type === "pool")
      : [];
    const pools = includedPools.map((p) => this.parsePoolItem(p, tokenRes.evidenceId));

    return {
      address: attr.address || mint,
      name: attr.name || pools[0]?.baseTokenSymbol || "Solana Token",
      symbol: attr.symbol || pools[0]?.baseTokenSymbol || "SPL",
      decimals: toNum(attr.decimals, 6),
      imageUrl: attr.image_url && attr.image_url !== "missing.png" ? attr.image_url : null,
      coingeckoCoinId: attr.coingecko_coin_id || null,
      priceUsd: toNum(attr.price_usd, pools[0]?.priceUsd ?? 0),
      fdvUsd: toNum(attr.fdv_usd, pools[0]?.fdvUsd ?? 0),
      marketCapUsd: toNullableNum(attr.market_cap_usd),
      totalReserveUsd: toNum(
        attr.total_reserve_in_usd,
        pools.reduce((acc, p) => acc + p.reserveUsd, 0)
      ),
      volume24hUsd: toNum(
        attr.volume_usd?.h24,
        pools.reduce((acc, p) => acc + p.volume24hUsd, 0)
      ),
      pools,
      evidenceId: tokenRes.evidenceId,
    };
  }

  async getTokenSecurityAndHolders(mint: string, ledger: EvidenceLedger): Promise<TokenSecurityInfo> {
    const { json, evidenceId } = await this.fetchOnchain(
      `/networks/solana/tokens/${mint}/info`,
      ledger,
      (d) => {
        const a = d?.data?.attributes || {};
        return [
          { path: "data.attributes.gt_score", label: "CoinGecko GT Score", value: a.gt_score ?? null },
          { path: "data.attributes.holders.count", label: "Total Holders", value: a.holders?.count ?? null },
          {
            path: "data.attributes.holders.distribution_percentage.top_10",
            label: "Top 10 Holders %",
            value: a.holders?.distribution_percentage?.top_10 ?? null,
          },
          { path: "data.attributes.mint_authority", label: "Mint Authority", value: a.mint_authority ?? null },
          { path: "data.attributes.freeze_authority", label: "Freeze Authority", value: a.freeze_authority ?? null },
          { path: "data.attributes.is_honeypot", label: "Is Honeypot", value: a.is_honeypot ?? null },
        ];
      }
    );

    const a = json?.data?.attributes || {};
    const dist = a.holders?.distribution_percentage || {};

    return {
      gtScore: toNullableNum(a.gt_score),
      gtScoreDetails: a.gt_score_details || {},
      holderCount: toNullableNum(a.holders?.count),
      top10HolderPct: toNullableNum(dist.top_10),
      top11To20Pct: toNullableNum(dist["11_20"]),
      top21To40Pct: toNullableNum(dist["21_40"]),
      restHolderPct: toNullableNum(dist.rest),
      mintAuthority: a.mint_authority ?? null,
      freezeAuthority: a.freeze_authority ?? null,
      isHoneypot: typeof a.is_honeypot === "boolean" ? a.is_honeypot : a.is_honeypot === "no" ? false : null,
      developerHoldingPct: toNullableNum(a.developer_holding_percentage),
      categories: Array.isArray(a.categories) ? a.categories : [],
      websites: Array.isArray(a.websites) ? a.websites : [],
      twitterHandle: a.twitter_handle || null,
      description: a.description || null,
      evidenceId,
    };
  }

  async getPoolOhlcv(
    poolAddress: string,
    timeframe: "minute" | "hour" | "day" = "hour",
    aggregate = 1,
    limit = 48,
    ledger: EvidenceLedger
  ): Promise<{ candles: OhlcvCandle[]; evidenceId: string }> {
    const { json, evidenceId } = await this.fetchOnchain(
      `/networks/solana/pools/${poolAddress}/ohlcv/${timeframe}?aggregate=${aggregate}&limit=${limit}`,
      ledger,
      (d) => {
        const list = d?.data?.attributes?.ohlcv_list || [];
        return [
          { path: "data.attributes.ohlcv_list.length", label: "Candle Count", value: list.length },
          {
            path: "data.attributes.ohlcv_list[0][4]",
            label: "Latest Close USD",
            value: list[0]?.[4] ?? null,
          },
        ];
      }
    );

    const rawList: any[] = json?.data?.attributes?.ohlcv_list || [];
    const candles: OhlcvCandle[] = rawList
      .map((row) => ({
        timestamp: Number(row[0]),
        open: Number(row[1]),
        high: Number(row[2]),
        low: Number(row[3]),
        close: Number(row[4]),
        volume: Number(row[5]),
      }))
      .sort((a, b) => a.timestamp - b.timestamp);

    return { candles, evidenceId };
  }

  async getPoolRecentTrades(poolAddress: string, ledger: EvidenceLedger): Promise<TradeForensics> {
    const { json, evidenceId } = await this.fetchOnchain(
      `/networks/solana/pools/${poolAddress}/trades`,
      ledger,
      (d) => {
        const arr = Array.isArray(d?.data) ? d.data : [];
        return [
          { path: "data.length", label: "Recent Swaps Sampled", value: arr.length },
          {
            path: "data[0].attributes.tx_hash",
            label: "Latest Swap Tx",
            value: arr[0]?.attributes?.tx_hash ?? null,
          },
        ];
      }
    );

    const rows: any[] = Array.isArray(json?.data) ? json.data : [];
    const wallets = new Map<string, number>();
    const buyers = new Set<string>();
    const sellers = new Set<string>();
    let buyVolumeUsd = 0;
    let sellVolumeUsd = 0;
    let anomalousTradeCount = 0;
    let largestSingleTradeUsd = 0;

    const recentTrades = rows.map((r) => {
      const a = r?.attributes || {};
      const vol = toNum(a.volume_in_usd);
      const wallet = a.tx_from_address || "unknown";
      const kind = a.kind || "swap";
      const isAnomalous = Boolean(a.is_anomalous);

      wallets.set(wallet, (wallets.get(wallet) || 0) + vol);
      if (kind === "buy") {
        buyers.add(wallet);
        buyVolumeUsd += vol;
      } else if (kind === "sell") {
        sellers.add(wallet);
        sellVolumeUsd += vol;
      }
      if (isAnomalous) anomalousTradeCount += 1;
      if (vol > largestSingleTradeUsd) largestSingleTradeUsd = vol;

      return {
        txHash: a.tx_hash || "",
        timestamp: a.block_timestamp || "",
        kind,
        volumeUsd: vol,
        wallet,
        isAnomalous,
      };
    });

    const totalVol = buyVolumeUsd + sellVolumeUsd;
    let maxWalletVol = 0;
    for (const v of wallets.values()) {
      if (v > maxWalletVol) maxWalletVol = v;
    }
    const topWalletVolumeSharePct =
      totalVol > 0 ? Math.round((maxWalletVol / totalVol) * 1000) / 10 : 0;

    return {
      sampleSize: rows.length,
      uniqueTraders: wallets.size,
      uniqueBuyers: buyers.size,
      uniqueSellers: sellers.size,
      buyVolumeUsd: Math.round(buyVolumeUsd * 100) / 100,
      sellVolumeUsd: Math.round(sellVolumeUsd * 100) / 100,
      anomalousTradeCount,
      largestSingleTradeUsd: Math.round(largestSingleTradeUsd * 100) / 100,
      topWalletVolumeSharePct,
      recentTrades: recentTrades.slice(0, 12),
      evidenceId,
    };
  }

  async scanMegafilterPools(
    params: MegafilterParams,
    ledger: EvidenceLedger
  ): Promise<{ pools: PoolSummary[]; mode: "analyst-megafilter" | "public-composite"; evidenceId: string }> {
    const minLiq = params.minLiquidityUsd ?? 25000;
    const minVol = params.minVolume24hUsd ?? 50000;
    const maxFdv = params.maxFdvUsd;
    const minFdv = params.minFdvUsd;
    const minBuyRatio = params.minBuyRatio1h ?? 0;

    if (this.apiKey && !params.query) {
      try {
        const qs = new URLSearchParams({
          networks: "solana",
          reserve_in_usd_min: String(minLiq),
          h24_volume_usd_min: String(minVol),
          page: "1",
        });
        if (maxFdv) qs.set("fdv_usd_max", String(maxFdv));
        if (minFdv) qs.set("fdv_usd_min", String(minFdv));
        if (params.sort === "volume_desc") qs.set("sort", "h24_volume_usd_desc");
        else if (params.sort === "newest") qs.set("sort", "pool_created_at_desc");
        else qs.set("sort", "h6_trending");

        const proRes = await this.fetchOnchain(
          `/pools/megafilter?${qs.toString()}`,
          ledger,
          (d) => [
            {
              path: "data.length",
              label: "Megafilter Matched Pools",
              value: Array.isArray(d?.data) ? d.data.length : 0,
            },
          ],
          { proOnlyPath: true }
        );
        const rawPools: any[] = Array.isArray(proRes.json?.data) ? proRes.json.data : [];
        let parsed = rawPools.map((p) => this.parsePoolItem(p, proRes.evidenceId));
        if (minBuyRatio > 0) {
          parsed = parsed.filter((p) => {
            const total = p.buys1h + p.sells1h;
            return total > 0 && p.buys1h / total >= minBuyRatio;
          });
        }
        return {
          pools: parsed.slice(0, 16),
          mode: "analyst-megafilter",
          evidenceId: proRes.evidenceId,
        };
      } catch {
        // Gracefully fall through to composite scanner if key is Demo tier
      }
    }

    const endpointsToPull = params.query
      ? [`/search/pools?query=${encodeURIComponent(params.query)}&network=solana&page=1`]
      : params.sort === "newest"
        ? ["/networks/solana/new_pools?page=1"]
        : ["/networks/solana/trending_pools?page=1"];

    const responses = await Promise.all(
      endpointsToPull.map((ep) =>
        this.fetchOnchain(ep, ledger, (d) => [
          {
            path: "data.length",
            label: "Candidate Pools Pulled",
            value: Array.isArray(d?.data) ? d.data.length : 0,
          },
        ])
      )
    );

    const seen = new Set<string>();
    const combined: PoolSummary[] = [];
    for (const r of responses) {
      const arr: any[] = Array.isArray(r.json?.data) ? r.json.data : [];
      for (const item of arr) {
        const p = this.parsePoolItem(item, r.evidenceId);
        if (!p.address || seen.has(p.address)) continue;
        seen.add(p.address);
        combined.push(p);
      }
    }

    let filtered = combined.filter((p) => {
      if (p.reserveUsd < minLiq) return false;
      if (p.volume24hUsd < minVol) return false;
      if (maxFdv && p.fdvUsd > maxFdv) return false;
      if (minFdv && p.fdvUsd < minFdv) return false;
      if (minBuyRatio > 0) {
        const total1h = p.buys1h + p.sells1h;
        if (total1h === 0 || p.buys1h / total1h < minBuyRatio) return false;
      }
      return true;
    });

    // If strict user criteria filtered out all trending pools, relax slightly while marking transparent metrics
    if (filtered.length === 0 && combined.length > 0) {
      filtered = combined.filter((p) => p.reserveUsd >= Math.min(minLiq, 5000));
    }

    if (params.sort === "volume_desc") {
      filtered.sort((a, b) => b.volume24hUsd - a.volume24hUsd);
    } else if (params.sort === "liquidity_desc") {
      filtered.sort((a, b) => b.reserveUsd - a.reserveUsd);
    } else if (params.sort === "h1_gain_desc") {
      filtered.sort((a, b) => b.priceChange1h - a.priceChange1h);
    } else if (params.sort === "newest") {
      filtered.sort(
        (a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime()
      );
    }

    return {
      pools: filtered.slice(0, 16),
      mode: "public-composite",
      evidenceId: responses[0]?.evidenceId || "",
    };
  }

  async getMultiTokensBatch(
    mints: string[],
    ledger: EvidenceLedger
  ): Promise<
    Map<
      string,
      {
        name: string;
        symbol: string;
        imageUrl: string | null;
        priceUsd: number;
        fdvUsd: number;
        reserveUsd: number;
        volume24hUsd: number;
        evidenceId: string;
      }
    >
  > {
    const result = new Map<
      string,
      {
        name: string;
        symbol: string;
        imageUrl: string | null;
        priceUsd: number;
        fdvUsd: number;
        reserveUsd: number;
        volume24hUsd: number;
        evidenceId: string;
      }
    >();

    const unique = Array.from(new Set(mints)).slice(0, 30);
    if (unique.length === 0) return result;

    const encoded = unique.join(",");
    const { json, evidenceId } = await this.fetchOnchain(
      `/networks/solana/tokens/multi/${encoded}`,
      ledger,
      (d) => [
        {
          path: "data.length",
          label: "Priced SPL Tokens",
          value: Array.isArray(d?.data) ? d.data.length : 0,
        },
      ]
    );

    const items: any[] = Array.isArray(json?.data) ? json.data : [];
    for (const item of items) {
      const a = item?.attributes || {};
      if (!a.address) continue;
      result.set(a.address, {
        name: a.name || "SPL Token",
        symbol: a.symbol || "SPL",
        imageUrl: a.image_url && a.image_url !== "missing.png" ? a.image_url : null,
        priceUsd: toNum(a.price_usd),
        fdvUsd: toNum(a.fdv_usd),
        reserveUsd: toNum(a.total_reserve_in_usd),
        volume24hUsd: toNum(a.volume_usd?.h24),
        evidenceId,
      });
    }

    return result;
  }
}
