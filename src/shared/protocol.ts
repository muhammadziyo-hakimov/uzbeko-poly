// Messages between browser and server. Clients send intentions; the server validates and broadcasts numbered state.
import type { Action, GameEvent, PublicState } from './engine.ts';

export const REACTIONS = ['Salom!', 'Good trade!', 'Rahmat!', 'Omad!', 'Voy!', 'Zoʻr!'] as const;
export type Reaction = (typeof REACTIONS)[number];

export interface HelloReq { code: string; token?: string | null }
export interface HelloRes { ok: boolean; error?: string; you?: string | null; state?: PublicState; now?: number }
export interface JoinReq { code: string; name: string; piece?: string; token: string }
export interface JoinRes { ok: boolean; error?: string; you?: string; token?: string; state?: PublicState; now?: number }
export interface ActReq { actionId: string; /** state.act the click was based on */ baseSeq: number; action: Action }
export interface ActRes { ok: boolean; error?: string; duplicate?: boolean; seq?: number }
export interface StateMsg { state: PublicState; events: GameEvent[]; now: number }
export interface ReactionMsg { pid: string; text: Reaction; at: number }

/** Reconnect keys are created in the browser before joining, so a lost reply can never strand a seat. */
export const TOKEN_RE = /^[A-Za-z0-9_-]{32,128}$/;

export const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const CODE_LENGTH = 6;
export const normalizeCode = (c: unknown) => (typeof c === 'string' ? c.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, CODE_LENGTH) : '');
