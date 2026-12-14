import crypto from 'crypto';
import { kvGet, kvSet } from './db';

// Optional PIN for the main window. It protects against casual access to your history; it is not disk encryption.
const hash = (pin: string, salt: string) => crypto.scryptSync(pin, salt, 32).toString('hex');
export function setPin(pin: string) { const salt = crypto.randomBytes(16).toString('hex'); kvSet('lock.pin', { salt, h: hash(pin, salt) }); }
export function clearPin() { kvSet('lock.pin', null); }
export const hasPin = () => !!kvGet<any>('lock.pin', null);
export function verifyPin(pin: string) { const v = kvGet<any>('lock.pin', null); return !!v && crypto.timingSafeEqual(Buffer.from(v.h, 'hex'), Buffer.from(hash(pin, v.salt), 'hex')); }
