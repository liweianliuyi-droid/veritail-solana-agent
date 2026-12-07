# VeriTail — Grounded Long-Tail AI Agent & MCP Server on Solana

> **Built for the CoinGecko API × Superteam "Long Tail" Hackathon (`AI Agents` Track)**  
> **Zero Hallucination by Architecture:** Every price, DEX liquidity reserve, holder concentration percentage, Solana L1 authority flag, and Jupiter slippage metric emitted by VeriTail is cryptographically/structurally bound to an inspectable live API Evidence Receipt (`[cg_*]`, `[sol_l1_*]`, `[jup_v1_*]`).

### 🎬 Official 2m19s Product Demo Video (1440×900 + Voiceover)
- **Watch Instant Web Player (Loom-style HTML5 Stream):** **[https://liweianliuyi-droid.github.io/veritail-solana-agent/](https://liweianliuyi-droid.github.io/veritail-solana-agent/)**
- **Direct MP4 / GitHub Release `v1.0.0`:** **[https://github.com/liweianliuyi-droid/veritail-solana-agent/releases/tag/v1.0.0](https://github.com/liweianliuyi-droid/veritail-solana-agent/releases/tag/v1.0.0)**

---

## Why VeriTail?

Over **50,000+ long-tail tokens** launch and trade across fragmented Solana DEX pools every week. Generic LLM wrappers fail long-tail traders and DAO treasuries in two fatal ways:
1. **Hallucinated or Stale Numbers:** LLMs fabricate market caps, invent liquidity figures, or miss active Mint/Freeze authorities.
2. **Paper NAV Illusion:** Marking a $50,000 treasury position to spot price ignores the reality that selling into a $30,000 Raydium/Meteora reserve incurs catastrophic slippage.

**VeriTail** solves both with an **Evidence-Ledger Grounded Agent Architecture**:
- **100% Verifiable Citations:** Every external call to CoinGecko Onchain/Analyst API, Solana Mainnet JSON-RPC, and Jupiter Metis v1 Router is recorded in an immutable per-run `EvidenceLedger`. Clicking any green `[cg_*]` or `[sol_l1_*]` badge in the UI opens the exact HTTP endpoint, millisecond latency, Solana Mainnet slot number, bound JSON pointer path, and raw JSON payload.
- **Three Real-Work Solana Workflows:**
  1. **Token Due-Diligence & Forensics Memo:** Parallel inspection of multi-DEX pool reserves, 1H OHLCV candles, 100-swap trader dispersion & anomaly flags, CoinGecko GT Score / Top-10 holder concentration, cross-verified against live Solana L1 `MintAuthority` & `FreezeAuthority` state + a $5,000 exit slippage simulation.
  2. **Natural-Language `Megafilter` Radar & Spike Explainer:** Translates plain-English screening theses into CoinGecko Analyst `/onchain/pools/megafilter` (or live multi-feed Onchain queries) and explains *why* the #1 anomaly pool is moving.
  3. **Wallet & Squads Treasury Risk Guard:** Reads live SPL & Token-2022 balances from Solana Mainnet, batch-prices them via CoinGecko `/tokens/multi`, computes **Paper NAV vs. Liquidity-Adjusted Realizable NAV**, and constructs **Jupiter Metis v1 Chunked TWAP Swap transactions** ready for Phantom/Solflare signing (or 1-click simulation).
- **Native Model Context Protocol (MCP) Support:** Includes both a Streamable HTTP MCP endpoint (`/api/mcp`) and a zero-dependency standalone Stdio MCP server (`mcp-server/veritail-mcp.mjs`) for Claude Desktop, Cursor, and Antigravity.

---

## Architecture & CoinGecko API Integration

```text
User / MCP Client
   │
   ▼
VeriTail Agent Orchestrator (src/lib/agent.ts)
   ├──► CoinGecko Analyst Pro & Onchain API (src/lib/coingecko.ts)
   │      • GET /api/v3/onchain/pools/megafilter          (Analyst Pro screening)
   │      • GET /onchain/networks/solana/tokens/{mint}    (Spot, FDV, Aggregate Reserve)
   │      • GET /onchain/networks/solana/tokens/{mint}/info (GT Score, Top-10 Holders %, Honeypot)
   │      • GET /onchain/networks/solana/tokens/{mint}/pools (DEX pool fragmentation)
   │      • GET /onchain/networks/solana/pools/{pool}/ohlcv/{tf} (Candlestick volatility)
   │      • GET /onchain/networks/solana/pools/{pool}/trades (Swap tape & wash forensics)
   │      • GET /onchain/networks/solana/tokens/multi/{mints} (Batch treasury pricing)
   │
   ├──► Solana Mainnet L1 JSON-RPC (src/lib/solana.ts)
   │      • getAccountInfo (jsonParsed) -> Live slot#, MintAuthority, FreezeAuthority, Supply
   │      • getBalance & getTokenAccountsByOwner -> SPL + Token-2022 treasury holdings
   │
   └──► Jupiter Metis v1 Swap Router (src/lib/solana.ts)
          • GET  https://lite-api.jup.ag/swap/v1/quote (Full order vs 1/N TWAP clip impact)
          • POST https://lite-api.jup.ag/swap/v1/swap  (Unsigned base64 VersionedTransaction)
```

### Dual-Mode Zero-Friction Design (Judges Can Test Instantly!)
- **Zero-Key Instant Mode:** Clone and run immediately—no API keys required! VeriTail automatically uses CoinGecko Onchain public v2 feeds + deterministic quantitative synthesis.
- **Analyst Pro Mode:** Paste your CoinGecko Analyst API key in `.env.local` (`COINGECKO_API_KEY=...`) or via the top-right **API Keys** button in the UI to automatically upgrade requests to `https://pro-api.coingecko.com/api/v3/onchain` (unlocking `/pools/megafilter` and Pro rate limits).

---

## Quickstart

```bash
# 1. Install dependencies
pnpm install

# 2. (Optional) Configure CoinGecko Analyst API Key & LLM Key
cp .env.example .env.local

# 3. Start development server (or production build)
pnpm dev
# Open http://localhost:3000
```

---

## Using the VeriTail MCP Server

### Option A: Standalone Stdio MCP Server (Claude Desktop / Cursor / Antigravity)
Add to your `mcp_config.json`:

```json
{
  "mcpServers": {
    "veritail-solana": {
      "command": "node",
      "args": ["/ABSOLUTE/PATH/TO/veritail/mcp-server/veritail-mcp.mjs"],
      "env": {
        "COINGECKO_API_KEY": "optional_analyst_pro_key"
      }
    }
  }
}
```

### Option B: Streamable HTTP MCP Endpoint
Point any HTTP JSON-RPC 2.0 MCP client to `POST http://localhost:3000/api/mcp` (`initialize`, `tools/list`, `tools/call`).

---

## License

MIT License — see [LICENSE](./LICENSE).
