import jwt from 'jsonwebtoken';
import bcrypt from 'bcrypt';
import { Request, Response, NextFunction } from 'express';
import { createAuditLog } from './db.js';

const ACCESS_SECRET = process.env.JWT_ACCESS_SECRET || 'fallback_access_longer_secret_phrase_for_auth';
const REFRESH_SECRET = process.env.JWT_REFRESH_SECRET || 'fallback_refresh_longer_secret_phrase_for_auth';

// Password hashing with cost factor 12
export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, 12);
}

export async function comparePassword(password: string, hash: string): Promise<boolean> {
  return bcrypt.compare(password, hash);
}

// Token generators
export function generateAccessToken(payload: { userId: string; role: 'vip_admin' | 'employee' }): string {
  return jwt.sign(payload, ACCESS_SECRET, { expiresIn: '15m' });
}

export function generateRefreshToken(payload: { userId: string }): string {
  return jwt.sign(payload, REFRESH_SECRET, { expiresIn: '7d' });
}

export function verifyRefreshToken(token: string): { userId: string } | null {
  try {
    return jwt.verify(token, REFRESH_SECRET) as { userId: string };
  } catch {
    return null;
  }
}

// Authentication Middleware
export function authenticateToken(req: Request, res: Response, next: NextFunction) {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1]; // Bearer <token>

  if (!token) {
    const ip = req.ip || req.headers['x-forwarded-for'] || req.socket?.remoteAddress || '127.0.0.1';
    const ua = req.headers['user-agent'] || 'Unknown Agent';
    const context = JSON.stringify({ method: req.method, url: req.originalUrl || req.url });
    
    createAuditLog({
      user_id: null,
      user_email: null,
      user_name: null,
      action: 'auth.unauthorized_access',
      details: 'Access denied: Access token missing.',
      ip_address: String(ip),
      user_agent: ua,
      context
    }).catch(() => {});

    return res.status(401).json({ success: false, message: 'Access token required' });
  }

  jwt.verify(token, ACCESS_SECRET, (err, decoded) => {
    if (err) {
      const ip = req.ip || req.headers['x-forwarded-for'] || req.socket?.remoteAddress || '127.0.0.1';
      const ua = req.headers['user-agent'] || 'Unknown Agent';
      const context = JSON.stringify({ method: req.method, url: req.originalUrl || req.url });
      
      let action = 'auth.unauthorized_access';
      let details = 'Access denied: Token is invalid or tampered with.';
      let userId: string | null = null;

      if (err.name === 'TokenExpiredError') {
        action = 'auth.session_expired';
        details = 'Session expired: Access token has expired.';
        try {
          const decodedAny: any = jwt.decode(token);
          if (decodedAny && decodedAny.userId) {
            userId = decodedAny.userId;
            details = `Session expired: Access token has expired for user ID: ${userId}.`;
          }
        } catch (_) {}
      }

      createAuditLog({
        user_id: userId,
        user_email: null,
        user_name: null,
        action,
        details,
        ip_address: String(ip),
        user_agent: ua,
        context
      }).catch(() => {});

      return res.status(401).json({ success: false, message: 'Invalid or expired access token' });
    }
    (req as any).user = decoded;
    next();
  });
}

// Role Enforcement Middleware
export function requireRole(allowedRoles: ('vip_admin' | 'employee')[]) {
  return (req: Request, res: Response, next: NextFunction) => {
    const user = (req as any).user;
    if (!user || !allowedRoles.includes(user.role)) {
      const ip = req.ip || req.headers['x-forwarded-for'] || req.socket?.remoteAddress || '127.0.0.1';
      const ua = req.headers['user-agent'] || 'Unknown Agent';
      const context = JSON.stringify({ method: req.method, url: req.originalUrl || req.url, requiredRoles: allowedRoles });
      
      createAuditLog({
        user_id: user ? user.userId : null,
        user_email: null,
        user_name: null,
        action: 'auth.forbidden_access',
        details: `Access forbidden: Required roles [${allowedRoles.join(', ')}] was not met by active role [${user ? user.role : 'none'}].`,
        ip_address: String(ip),
        user_agent: ua,
        context
      }).catch(() => {});

      return res.status(403).json({ success: false, message: 'Access denied: insufficient permissions' });
    }
    next();
  };
}
