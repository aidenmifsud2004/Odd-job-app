/**
 * Chooses the backend at start-up:
 *  • If EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_ANON_KEY are set → shared multi-user beta (Supabase).
 *  • Otherwise → local demo mode (everything stays on this device).
 */
import { LocalBackend } from './local/LocalBackend';
import { SupabaseBackend } from './supabase/SupabaseBackend';
import type { Backend } from './types';

const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const anonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;

export const backend: Backend = url && anonKey ? new SupabaseBackend(url, anonKey) : new LocalBackend();
export const isLocalMode = backend.mode === 'local';
export type { Backend } from './types';
