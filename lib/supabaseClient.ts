import { createClient } from '@supabase/supabase-js';

// Vite replaces these exact expressions at build time (see `define` in vite.config.ts).
// They must be written out in full: a dynamic lookup such as process.env[key] is not replaced.
const SUPABASE_URL = process.env.REACT_APP_SUPABASE_URL as string;
const SUPABASE_ANON_KEY = process.env.REACT_APP_SUPABASE_ANON_KEY as string;

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
