/**
 * CORE Z — Authentication & Session Manager
 * Handles Supabase auth, local session fallback, role routing & guard protection
 */

import { supabase, isSupabaseConfigured, getApiBaseUrl } from './supabaseClient.js';
import { store } from './store.js';

// Determine relative path prefix based on current page depth
const getPathPrefix = () => {
  const path = window.location.pathname;
  const isInSubdir = path.includes('/client/') || path.includes('/editor/') || path.includes('/ops/');
  return isInSubdir ? '../' : '';
};

export const auth = {
  async init() {
    if (isSupabaseConfigured() && supabase) {
      const { data: { session } } = await supabase.auth.getSession();
      if (session?.user) {
        // Fetch full profile from Supabase profiles table
        try {
          const { data: profile, error } = await supabase
            .from('profiles')
            .select('*')
            .eq('id', session.user.id)
            .single();

          if (profile && !error) {
            store.setUser(profile);
          } else {
            // Fallback to JWT metadata if profile row query has error
            const role = session.user.user_metadata?.role || 'client';
            store.setUser({
              id: session.user.id,
              email: session.user.email,
              role,
              full_name: session.user.user_metadata?.full_name || session.user.email.split('@')[0],
              software_stack: session.user.user_metadata?.software_stack || '',
              upi_id: session.user.user_metadata?.upi_id || '',
              currency_code: session.user.user_metadata?.currency_code || 'USD',
              selected_category: session.user.user_metadata?.selected_category || 'events',
              company_name: session.user.user_metadata?.company_name || '',
              avatar_url: session.user.user_metadata?.avatar_url || ''
            });
          }
        } catch (err) {
          console.warn('[auth.init] Profile fetch notice:', err.message);
        }
      }

      supabase.auth.onAuthStateChange(async (event, session) => {
        if (event === 'SIGNED_IN' && session?.user) {
          try {
            const { data: profile } = await supabase
              .from('profiles')
              .select('*')
              .eq('id', session.user.id)
              .single();

            if (profile) {
              store.setUser(profile);
            } else {
              const role = session.user.user_metadata?.role || 'client';
              store.setUser({
                id: session.user.id,
                email: session.user.email,
                role,
                full_name: session.user.user_metadata?.full_name || session.user.email.split('@')[0],
                software_stack: session.user.user_metadata?.software_stack || '',
                upi_id: session.user.user_metadata?.upi_id || '',
                currency_code: session.user.user_metadata?.currency_code || 'USD',
                selected_category: session.user.user_metadata?.selected_category || 'events',
                company_name: session.user.user_metadata?.company_name || ''
              });
            }
          } catch (err) {
            console.warn('[auth.onAuthStateChange] Profile fetch notice:', err.message);
          }
        } else if (event === 'SIGNED_OUT') {
          store.setUser(null);
        }
      });
    }
  },

  async login({ email, password, role = 'client' }) {
    if (!email || !password) {
      throw new Error('Please fill in both email and password.');
    }

    if (isSupabaseConfigured() && supabase) {
      const { data, error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) throw error;

      // Fetch complete profile from Supabase
      const { data: profile } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', data.user.id)
        .single();

      const userRole = profile?.role || data.user.user_metadata?.role || role;
      const userObj = profile || {
        id: data.user.id,
        email: data.user.email,
        role: userRole,
        full_name: data.user.user_metadata?.full_name || email.split('@')[0],
        software_stack: data.user.user_metadata?.software_stack || '',
        upi_id: data.user.user_metadata?.upi_id || '',
        currency_code: data.user.user_metadata?.currency_code || 'USD',
        selected_category: data.user.user_metadata?.selected_category || 'events'
      };

      store.setUser(userObj);
      return { user: userObj, role: userRole };
    } else {
      // Offline / local session fallback
      const userObj = {
        id: 'usr_' + Date.now().toString(36),
        email,
        role,
        full_name: email.split('@')[0].toUpperCase(),
        created_at: new Date().toISOString()
      };
      store.setUser(userObj);
      return { user: userObj, role };
    }
  },

  async signup(params = {}) {
    const email = params.email;
    const password = params.password;
    const role = params.role || 'client';
    const fullName = params.fullName || params.full_name;
    const company = params.company || params.company_name || '';
    const softwareStack = params.softwareStack || params.software_stack || '';
    const upiId = params.upiId || params.upi_id || '';
    const currency = params.currency || params.currency_code || params.payout_currency || 'USD';
    const category = params.category || params.selected_category || params.focused_category || 'events';
    const avatarUrl = params.avatarUrl || params.avatar_url || '';
    const brandColorHex = params.brandColorHex || params.brand_color_hex || params.brand_color || '#CBF300';
    const countryCode = params.countryCode || params.country_code || '';

    if (!email || !password || !fullName) {
      throw new Error('Please fill in your Full Name, Email, and Password.');
    }

    const payload = {
      email,
      password,
      role,
      full_name: fullName,
      company_name: company,
      software_stack: softwareStack,
      upi_id: upiId,
      currency_code: currency,
      selected_category: category,
      avatar_url: avatarUrl || undefined,
      brand_color_hex: brandColorHex || undefined,
      country_code: countryCode || undefined
    };

    // 1. Call Express API /api/auth/register (uses admin.createUser with email_confirm: true to bypass email rate limit)
    let apiError = null;
    try {
      const apiRes = await fetch(`${getApiBaseUrl()}/api/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const apiData = await apiRes.json();
      if (!apiRes.ok || !apiData.success) {
        const validationDetails = Array.isArray(apiData.errors)
          ? apiData.errors.map(error => error.message).filter(Boolean).join(' ')
          : '';
        throw new Error(validationDetails || apiData.message || 'Registration failed');
      }

      // Automatically sign in via Supabase so the browser session token is initialized
      if (isSupabaseConfigured() && supabase) {
        try {
          await supabase.auth.signInWithPassword({ email, password });
        } catch (_) {}
      }

      const userObj = {
        id: apiData.user?.id || 'usr_' + Date.now(),
        email,
        role,
        full_name: fullName,
        company_name: company,
        software_stack: softwareStack,
        upi_id: upiId,
        currency_code: currency,
        selected_category: category,
        avatar_url: avatarUrl || 'assets/logo.svg',
        brand_color_hex: brandColorHex
      };

      store.setUser(userObj);
      return { user: userObj, role };
    } catch (err) {
      apiError = err;
      console.warn('[auth.signup] Backend register notice:', err.message);
    }

    // If backend gave a specific business error (e.g. invalid input, password policy), throw it
    if (apiError && !apiError.message.includes('Failed to fetch')) {
      throw apiError;
    }

    // 2. Direct Supabase signUp fallback only if backend was completely offline/unreachable
    if (isSupabaseConfigured() && supabase) {
      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: {
          data: {
            role,
            full_name: fullName,
            company_name: company || '',
            software_stack: softwareStack || '',
            upi_id: upiId || '',
            currency_code: currency || 'USD',
            selected_category: category || 'events',
            avatar_url: avatarUrl || '',
            brand_color_hex: brandColorHex || '',
            country_code: countryCode || ''
          }
        }
      });

      if (error) throw error;

      const userObj = {
        id: data.user?.id || 'usr_' + Date.now(),
        email,
        role,
        full_name: fullName,
        company_name: company,
        software_stack: softwareStack,
        upi_id: upiId,
        currency_code: currency,
        selected_category: category,
        avatar_url: avatarUrl || 'assets/logo.svg',
        brand_color_hex: brandColorHex
      };

      store.setUser(userObj);
      return { user: userObj, role };
    }

    throw apiError || new Error('Signup failed. Please try again.');
  },

  async logout() {
    if (isSupabaseConfigured() && supabase) {
      try { await supabase.auth.signOut(); } catch (err) {
        console.warn('Supabase signOut notice:', err);
      }
    }
    store.setUser(null);
    const prefix = getPathPrefix();
    window.location.href = `${prefix}login.html`;
  },

  redirectByRole(role) {
    const prefix = getPathPrefix();
    switch (role) {
      case 'editor': window.location.href = `${prefix}editor/dashboard.html`; break;
      case 'ops':    window.location.href = `${prefix}ops/dashboard.html`; break;
      case 'client':
      default:       window.location.href = `${prefix}client/dashboard.html`; break;
    }
  },

  guardRoute() {
    const user = store.state.user;
    const path = window.location.pathname;

    const isClientPage = path.includes('/client/');
    const isEditorPage = path.includes('/editor/');
    const isOpsPage    = path.includes('/ops/');
    const isAuthPage   = path.includes('login') || path.includes('signup');
    const isProtected  = (isClientPage || isEditorPage || isOpsPage) && !isAuthPage;

    // No session → redirect to login
    if (isProtected && !user) {
      const prefix = getPathPrefix();
      window.location.href = `${prefix}login.html`;
      return false;
    }

    // Ops pages require ops role
    if (isOpsPage && user && user.role !== 'ops') {
      this.redirectByRole(user.role);
      return false;
    }

    // Client pages redirect editors away
    if (isClientPage && user && user.role === 'editor') {
      this.redirectByRole('editor');
      return false;
    }

    // Editor pages redirect clients away
    if (isEditorPage && user && user.role === 'client') {
      this.redirectByRole('client');
      return false;
    }

    return true;
  }
};
