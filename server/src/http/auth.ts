import type { RequestHandler, Response } from 'express';
import { readPass, type VerifiedRider } from '../domain/riderPass.js';

/** Requires `Authorization: Bearer <rider pass>`; exposes the verified rider to the route. */
export function requireRider(secret: string): RequestHandler {
  return (req, res, next) => {
    const header = req.get('authorization') ?? '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : undefined;
    res.locals.rider = readPass(token, secret); // throws InvalidPassError → 401
    next();
  };
}

export function riderOf(res: Response): VerifiedRider {
  return res.locals.rider as VerifiedRider;
}
