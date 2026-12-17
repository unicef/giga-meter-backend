import { Injectable, UnauthorizedException } from '@nestjs/common';
import * as jwt from 'jsonwebtoken';
import { AdminPortalConfig } from './admin-portal.config';
import {
  ADMIN_SESSION_AUDIENCE,
  ADMIN_SESSION_ISSUER,
  ADMIN_SESSION_TTL_SECONDS,
} from './admin-portal.constants';

export interface AdminSessionClaims {
  /** users.id */
  userId: number;
  email: string;
}

/**
 * The portal's own sign-in token, handed to the browser after Slack confirms
 * who the person is. It only says who they are: role and on/off status are
 * read from the database on every request, so changes apply at once.
 */
@Injectable()
export class AdminSessionService {
  constructor(private readonly config: AdminPortalConfig) {}

  issue(claims: AdminSessionClaims): string {
    const { sessionSecret } = this.config.get();
    return jwt.sign({ email: claims.email }, sessionSecret, {
      algorithm: 'HS256',
      subject: String(claims.userId),
      issuer: ADMIN_SESSION_ISSUER,
      audience: ADMIN_SESSION_AUDIENCE,
      expiresIn: ADMIN_SESSION_TTL_SECONDS,
    });
  }

  verify(token: string): AdminSessionClaims {
    const { sessionSecret } = this.config.get();
    let payload: jwt.JwtPayload;
    try {
      const decoded = jwt.verify(token, sessionSecret, {
        algorithms: ['HS256'],
        issuer: ADMIN_SESSION_ISSUER,
        audience: ADMIN_SESSION_AUDIENCE,
      });
      if (typeof decoded === 'string') throw new Error('unexpected payload');
      payload = decoded;
    } catch {
      throw new UnauthorizedException('Sign in again.');
    }
    const userId = Number(payload.sub);
    if (
      !Number.isInteger(userId) ||
      userId <= 0 ||
      typeof payload.email !== 'string'
    ) {
      throw new UnauthorizedException('Sign in again.');
    }
    return { userId, email: payload.email };
  }
}
