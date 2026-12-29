import { createClient } from '@supabase/supabase-js';
import { clientEnv, isSupabaseConfigured } from '../config/env';
import type { Database } from './supabaseDatabase.types';

export const supabase =
  isSupabaseConfigured && clientEnv.supabaseUrl && clientEnv.supabasePublishableKey
    ? createClient<Database>(clientEnv.supabaseUrl, clientEnv.supabasePublishableKey)
    : null;
