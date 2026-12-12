import type {
  ApiToken,
  ConversionEntry,
  ImageFilter,
  PageFormat,
  QualityPreset,
  ThemeMode,
  User,
} from '../types';

export class ApiError extends Error {
  status: number;
  code: string;

  constructor(status: number, message: string, code = 'ERROR') {
    super(message);
    this.status = status;
    this.code = code;
  }
}

async function request<T>(url: string, options: RequestInit = {}): Promise<T> {
  const response = await fetch(url, {
    credentials: 'include',
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
  });

  const text = await response.text();
  let data: Record<string, unknown> = {};
  if (text) {
    try {
      data = JSON.parse(text) as Record<string, unknown>;
    } catch {
      data = {};
    }
  }

  if (!response.ok) {
    throw new ApiError(
      response.status,
      String(data.error || response.statusText || 'Request failed'),
      String(data.code || 'ERROR')
    );
  }

  return data as T;
}

export const api = {
  getAuthConfig(): Promise<{ allowRegistration: boolean }> {
    return request('/api/auth/config');
  },

  getMe(): Promise<{ user: User; authMethod: string }> {
    return request('/api/auth/me');
  },

  login(payload: { email: string; password: string }): Promise<{ user: User }> {
    return request('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  register(payload: { name: string; email: string; password: string }): Promise<{ user: User }> {
    return request('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  logout(): Promise<{ ok: boolean }> {
    return request('/api/auth/logout', { method: 'POST' });
  },

  updatePreferences(payload: {
    defaultPreset?: Exclude<QualityPreset, 'custom'>;
    defaultPageSize?: PageFormat;
    defaultFilter?: ImageFilter;
    themePreference?: ThemeMode;
  }): Promise<{ user: User }> {
    return request('/api/auth/preferences', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },

  changePassword(payload: {
    currentPassword: string;
    newPassword: string;
  }): Promise<{ ok: boolean }> {
    return request('/api/auth/password', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  listTokens(): Promise<{ tokens: ApiToken[] }> {
    return request('/api/tokens');
  },

  createToken(name: string): Promise<{ token: ApiToken; plaintext: string }> {
    return request('/api/tokens', {
      method: 'POST',
      body: JSON.stringify({ name }),
    });
  },

  revokeToken(id: number): Promise<{ ok: boolean }> {
    return request(`/api/tokens/${id}`, { method: 'DELETE' });
  },

  listConversions(limit = 50): Promise<{ entries: ConversionEntry[] }> {
    return request(`/api/conversions?limit=${limit}`);
  },

  logConversion(payload: {
    filename: string;
    pageCount: number;
    originalBytes: number;
    outputBytes: number;
    pageFormat: string;
    qualityPreset: string;
    tags?: string[];
  }): Promise<{ entry: ConversionEntry }> {
    return request('/api/conversions', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  deleteConversion(id: number): Promise<{ ok: boolean }> {
    return request(`/api/conversions/${id}`, { method: 'DELETE' });
  },
};
