import {
  SorobanRpc,
  xdr,
  hash,
  StrKey,
  scValToNative,
} from "@stellar/stellar-sdk";
import { config } from "../config.js";
import { createCursorManager } from "./cursor.js";
import { processRewardClaimed } from "./processors/reward-claimed.js";
import { processCredentialMinted } from "./processors/credential-minted.js";
import { processProgressUpdated } from "./processors/progress-updated.js";
import { processTokenTransferred } from "./processors/token-transferred.js";
import pino from "pino";

const logger = pino({ level: config.logLevel });

interface ContractSpec {
  address: string;
  cursorName: string;
  topics: string[];
}

const CONTRACTS: ContractSpec[] = [
  {
    address: config.contracts.learnToken,
    cursorName: "learn_token",
    topics: ["RewardClaimed", "Transfer"],
  },
  {
    address: config.contracts.credentialNft,
    cursorName: "credential_nft",
    topics: ["CredentialMinted"],
  },
  {
    address: config.contracts.progressTracker,
    cursorName: "progress_tracker",
    topics: ["ProgressUpdated"],
  },
];

export interface SorobanEvent {
  topic: string;
  data: Record<string, unknown>;
  contractId: string;
  txHash: string;
  ledgerSeq: number;
  timestamp: number;
}

let running = false;

export interface RetryOptions {
  maxAttempts?: number;
  baseDelayMs?: number;
  maxDelayMs?: number;
  sleepFn?: (ms: number) => Promise<void>;
}

export class RpcCircuitBreaker {
  private consecutiveFailures = 0;
  private openUntilMs = 0;

  constructor(
    private readonly failureThreshold = 5,
    private readonly cooldownMs = 30_000,
    private readonly nowFn: () => number = () => Date.now()
  ) {}

  isOpen(): boolean {
    if (this.openUntilMs === 0) return false;
    if (this.nowFn() >= this.openUntilMs) {
      this.openUntilMs = 0;
      return false;
    }
    return true;
  }

  recordSuccess(): void {
    this.consecutiveFailures = 0;
    this.openUntilMs = 0;
  }

  recordFailure(): void {
    this.consecutiveFailures += 1;
    if (this.consecutiveFailures >= this.failureThreshold) {
      this.openUntilMs = this.nowFn() + this.cooldownMs;
    }
  }

  get failureCount(): number {
    return this.consecutiveFailures;
  }
}

export async function withExponentialBackoff<T>(
  op: () => Promise<T>,
  opts: RetryOptions = {}
): Promise<T> {
  const maxAttempts = opts.maxAttempts ?? 3;
  const baseDelayMs = opts.baseDelayMs ?? 500;
  const maxDelayMs = opts.maxDelayMs ?? 30_000;
  const wait = opts.sleepFn ?? sleep;

  let lastErr: unknown;
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    try {
      return await op();
    } catch (err) {
      lastErr = err;
      if (attempt < maxAttempts - 1) {
        const delay = Math.min(maxDelayMs, baseDelayMs * Math.pow(2, attempt));
        await wait(delay);
      }
    }
  }
  throw lastErr;
}

const rpcBreaker = new RpcCircuitBreaker();


export async function startIndexer(): Promise<void> {
  const server = new SorobanRpc.Server(config.sorobanRpcUrl, {
    allowHttp: config.sorobanRpcUrl.startsWith("http://"),
  });

  running = true;
  logger.info({ rpcUrl: config.sorobanRpcUrl }, "Starting Soroban event indexer");

  const cursorManagers = new Map(
    CONTRACTS.map((c) => [c.cursorName, createCursorManager(c.cursorName)])
  );

  // Load last cursors
  for (const [name, mgr] of cursorManagers) {
    await mgr.getLastLedger();
  }

  // Main polling loop
  while (running) {
    try {
      for (const contract of CONTRACTS) {
        const cursor = cursorManagers.get(contract.cursorName)!;
        const lastLedger = await cursor.getLastLedger();

        const latestLedger = await getLatestLedger(server);
        if (latestLedger <= lastLedger) {
          logger.debug(
            { contract: contract.address, lastLedger, latestLedger },
            "No new ledgers"
          );
          continue;
        }

        const startLedger = lastLedger + 1;
        const endLedger = Math.min(
          latestLedger,
          startLedger + 100 // cap batch size
        );

        logger.info(
          {
            contract: contract.address,
            from: startLedger,
            to: endLedger,
          },
          "Fetching events"
        );

        const events = await fetchContractEvents(
          server,
          contract.address,
          startLedger,
          endLedger
        );

        for (const event of events) {
          await dispatchEvent(event);
          await cursor.commit(event.ledgerSeq);
        }

        await cursor.flush();
      }
    } catch (err) {
      logger.error({ err }, "Error during indexing cycle");
    }

    await sleep(config.pollIntervalMs);
  }
}

export function stopIndexer(): void {
  running = false;
  logger.info("Indexer stop requested");
}

export async function getLatestLedger(
  server: SorobanRpc.Server,
  opts?: RetryOptions,
  breaker: RpcCircuitBreaker = rpcBreaker
): Promise<number> {
  if (breaker.isOpen()) {
    throw new Error("Soroban RPC circuit breaker is open");
  }
  try {
    const ledger = await withExponentialBackoff(async () => {
      const health = await server.getHealth();
      return health.currentLedger;
    }, opts);
    breaker.recordSuccess();
    return ledger;
  } catch (err) {
    breaker.recordFailure();
    throw err;
  }
}

async function fetchContractEvents(
  server: SorobanRpc.Server,
  contractId: string,
  startLedger: number,
  endLedger: number
): Promise<SorobanEvent[]> {
  const events: SorobanEvent[] = [];

  try {
    if (rpcBreaker.isOpen()) {
      logger.warn({ contractId, startLedger }, "Skipping fetchContractEvents: RPC circuit breaker open");
      return events;
    }
    const response = await withExponentialBackoff(() =>
      server.getEvents({
        startLedger,
        endLedger,
        filters: [
          {
            type: "contract",
            contractIds: [contractId],
          },
        ],
        limit: 100,
      })
    );
    rpcBreaker.recordSuccess();

    for (const rawEvent of response.events) {
      const parsed = parseEvent(rawEvent, contractId);
      if (parsed) {
        events.push(parsed);
      }
    }
  } catch (err) {
    rpcBreaker.recordFailure();
    logger.error({ err, contractId, startLedger }, "Failed to fetch events");
  }

  return events;
}

function parseEvent(
  rawEvent: SorobanRpc.Api.EventResponse,
  contractId: string
): SorobanEvent | null {
  try {
    const topicValues = rawEvent.topic.map((t: xdr.ScVal) => scValToNative(t));
    const topic = topicValues[0] as string;

    const data = scValToNative(rawEvent.value) as Record<string, unknown>;

    return {
      topic,
      data,
      contractId,
      txHash: rawEvent.id,
      ledgerSeq: rawEvent.ledger,
      timestamp: rawEvent.ledgerClosedAt
        ? Math.floor(new Date(rawEvent.ledgerClosedAt).getTime() / 1000)
        : Math.floor(Date.now() / 1000),
    };
  } catch (err) {
    logger.warn({ err, event: rawEvent }, "Failed to parse event");
    return null;
  }
}

async function dispatchEvent(event: SorobanEvent): Promise<void> {
  logger.debug({ topic: event.topic, tx: event.txHash }, "Dispatching event");

  switch (event.topic) {
    case "RewardClaimed":
      await processRewardClaimed(event);
      break;

    case "CredentialMinted":
      await processCredentialMinted(event);
      break;

    case "ProgressUpdated":
      await processProgressUpdated(event);
      break;

    case "Transfer":
      await processTokenTransferred(event);
      break;

    default:
      logger.warn({ topic: event.topic }, "Unknown event topic, skipping");
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
