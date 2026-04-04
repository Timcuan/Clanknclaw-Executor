import type { Address, Hash } from "viem";

export type Chain = "solana" | "bsc" | "base";
export type AgentRole = "SCREENER" | "MANAGER" | "GENERAL";
export type SignalTier = "high" | "medium" | "low";
export type DeployUrgency = "immediate" | "review" | "skip";
export type MetaTrend = "hot" | "rising" | "cooling";
export type FeeMode = "static" | "dynamic";
export type ThesisType = "meta" | "narrative" | "cto" | "celebrity" | "ai" | "meme" | "infrastructure" | "unknown";
export type PredictedPattern = "instant-spike" | "slow-burn" | "cto-revival" | "news-pop" | "unclear";
export type SelectionVerdict = "front-run" | "watch" | "skip";
export type LaunchStyle = "cto" | "fair_launch" | "stealth_launch" | "utility" | "copycat" | "meme" | "unknown";
export type BaseFactory = "bankr" | "clanker" | "zora" | "doppler" | "virtual";


export type ToolResult<T> = { success: true; data: T } | { success: false; error: string };

export interface ContractAnalysis {
  isVerified: boolean
  hasMint: boolean
  hasTax: boolean
  hasBlacklist: boolean
  isRenounced: boolean
  detectedName?: string | undefined
  features: string[]
  sourceCode?: string | undefined
}

export interface TrendingToken {
  chain: Chain;
  address: string;
  symbol: string;
  name: string;
  volume1h: number;
  swaps1h: number;
  holderCount: number;
  marketCap: number;
  priceChange1h: number;
  source: "twitter" | "base" | "gmgn" | "pumpfun";
  buyRatio?: number;       // h1 buys/(buys+sells) — buy pressure proxy
  volumeVelocity?: number; // (h1*24)/h24 — volume acceleration signal
  signalScore?: number;
  signalTier?: SignalTier;
  deployUrgency?: DeployUrgency;
  thesisType?: ThesisType;
  launchStyle?: LaunchStyle;
  predictedPattern?: PredictedPattern;
  selectionVerdict?: SelectionVerdict;
  selectionRationale?: string;
  reasonCodes?: string[];
  pumpDrivers?: string[];
  riskFlags?: string[];
  catalystScore?: number;
  noveltyScore?: number;
  copycatScore?: number;
  ctoLikelihood?: number;
  narrativeStrength?: number;
  baseFitScore?: number;
  needsTwitterConfirmation?: boolean;
  isExplicitDeploySignal?: boolean;
  signalTimestamp?: number;
  smartWalletCount?: number;
  isNewLaunch?: boolean;
  swapVelocity1m?: number;
  goldenMetadata?: {
    name: string;
    symbol: string;
    description: string;
    imageUrl: string;
  };
  themeTags?: string[];
  confidenceSummary?: string;
  recommendedWalletTags?: string[];
  recommendedFeeMode?: FeeMode;
  blockers?: string[];
  deployable?: boolean;
  originEvidence?: string[];
  crossSourceCount?: number;
  sourceConfidence?: SignalTier;
  freshnessScore?: number;
  baseFactory?: BaseFactory;
  isNewPair?: boolean;
  pairAgeMinutes?: number;
  hasVolumeBurst?: boolean;
  smartWalletIn?: boolean;
  smartWalletMatches?: string[];
  xSignalSource?: "bankr" | "clanker";
  narrativeCluster?: string;
  symbolFamily?: string;
  nextLikelyTickers?: string[];
  triggerQuality?: number;
  metaAlignmentScore?: number;
  frontrunStrength?: number;
  crowdingRisk?: number;
  multiInterval?: boolean;  // true if token appeared in both 1h and 6h GMGN trending
  copycatReady?: boolean;
  copycatRationale?: string;
  imageUrl?: string | undefined;
  description?: string | undefined;
  analysis?: ContractAnalysis;
  socialLinks?: {
    website?: string | undefined;
    twitter?: string | undefined;
    telegram?: string | undefined;
  } | undefined;
}

export interface TokenSnapshot {
  timestamp: number;
  volume24h: number;
  txns24h: number;
  liquidity: number;
  feesClaimedETH: number;
}

export interface DeployedToken {
  address: Address;
  name: string;
  symbol: string;
  chainId: number;
  deployedAt: number;
  txHash: Hash;
  tokenAdmin: Address;
  trackedWalletLabel: string;
  sourceChain: Chain;
  sourceTokenAddress: string;
  sourceTokenSymbol: string;
  triggerSignal: string;
  status: "active" | "dead" | "pending";
  totalFeesClaimedETH: number;
  lastChecked: number;
  volume24h: number;
  snapshotHistory: TokenSnapshot[];
  ipfs?: {
    imageCid: string;
    metadataCid: string;
    unpinnedAt?: string;
  };
  clankerLink?: string;
  entryPriceEth?: string;
  roiPercent?: number;
  pnlEth?: number;
}

export interface TrackedWallet {
  address: Address;
  label: string;
  category: "base_whale" | "sol_influencer" | "bsc_whale" | "known_deployer";
  tags: string[];
  lastUsed: number;
  usageCount: number;
}

export interface Lesson {
  id: string;
  tokenAddress?: Address;
  outcome: "profitable" | "dead" | "pending";
  content: string;
  role: AgentRole;
  pinned: boolean;
  createdAt: number;
  confidence: number;
}

export interface MetaInsight {
  tag: string;
  score: number;
  trend: MetaTrend;
  sampleSize: number;
  activeDeploys: number;
  profitableLessons: number;
  deadLessons: number;
  totalFeesETH: number;
  thesis: string;
}

export interface NarrativeCluster {
  label: string;
  score: number;
  triggerPhrases: string[];
  symbolFamilies: string[];
  nextLikelyTickers: string[];
}

export interface MarketIntelligence {
  currentMeta: string[];
  emergingMeta: string[];
  nextWaveHypotheses: string[];
  lessonSignals: string[];
  priorityFocus: string[];
  avoidTags: string[];
  metaBoard: MetaInsight[];
  narrativeClusters: NarrativeCluster[];
  triggerPhrases: string[];
  operatorConfidence: {
    mode: "aggressive" | "balanced" | "defensive";
    score: number;
    rationale: string;
  };
}

export interface AgentOptions {
  maxSteps?: number;
  onToolCall?: (name: string, args: unknown) => void;
  onResponse?: (text: string) => void;
}

export interface DeployConfig {
  name: string;
  symbol: string;
  imageUrl: string;
  description: string;
  sourceToken: TrendingToken;
  trackedWallet: TrackedWallet;
  targetMarketCap: number;
  devBuyEth?: number;
}
