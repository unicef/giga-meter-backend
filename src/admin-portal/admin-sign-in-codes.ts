import { Inject, Injectable } from '@nestjs/common';
import { createHash, randomBytes, timingSafeEqual } from 'crypto';
import type { Redis } from 'ioredis';
import { ADMIN_SIGN_IN_CODE_TTL_SECONDS } from './admin-portal.constants';

export const ADMIN_PORTAL_REDIS = Symbol('ADMIN_PORTAL_REDIS');

interface CodeRecord {
  userId: number;
  email: string;
  /** base64url(SHA-256(verifier)), sent by the portal when sign-in started. */
  challenge: string;
}

const KEY_PREFIX = 'admin-portal:sign-in-code:';

/**
 * One-time codes that hand a finished Slack sign-in to the portal.
 *
 * The browser only ever sees the code in its URL, never the sign-in token, so
 * nothing reusable lands in browser history. A code works once, for one minute,
 * and only together with the secret `verifier` that the same browser made
 * before it went to Slack (like OAuth PKCE). That also stops someone from
 * sending a victim a link that signs them in as somebody else.
 *
 * Codes live in Redis so they work across several backend instances.
 */
@Injectable()
export class AdminSignInCodes {
  constructor(@Inject(ADMIN_PORTAL_REDIS) private readonly redis: Redis) {}

  async create(record: CodeRecord): Promise<string> {
    const code = randomBytes(32).toString('base64url');
    await this.redis.set(
      KEY_PREFIX + code,
      JSON.stringify(record),
      'EX',
      ADMIN_SIGN_IN_CODE_TTL_SECONDS,
    );
    return code;
  }

  /** The record if the code is live and the verifier matches; the code is used up either way. */
  async redeem(
    code: string,
    verifier: string,
  ): Promise<{ userId: number; email: string } | null> {
    // GET and DEL in one MULTI, so two requests cannot both use the code.
    const results = await this.redis
      .multi()
      .get(KEY_PREFIX + code)
      .del(KEY_PREFIX + code)
      .exec();
    const raw = results?.[0]?.[1];
    if (typeof raw !== 'string') return null;

    let record: CodeRecord;
    try {
      record = JSON.parse(raw);
    } catch {
      return null;
    }
    if (!sameText(challengeFor(verifier), record.challenge)) return null;
    return { userId: record.userId, email: record.email };
  }
}

/** base64url(SHA-256(verifier)), as the portal computes it. */
export function challengeFor(verifier: string): string {
  return createHash('sha256').update(verifier).digest('base64url');
}

export function sameText(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}
