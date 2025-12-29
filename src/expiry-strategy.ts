// Expiry Strategy Implementation

import { IExpiryStrategy } from "./interfaces";

export class FixedTtlStrategy implements IExpiryStrategy {
  constructor(private readonly ttlMs: number) {}

  isExpired(expiresAt: Date, now: Date): boolean {
    return expiresAt < now;
  }

  getTtlMs(): number {
    return this.ttlMs;
  }
}

