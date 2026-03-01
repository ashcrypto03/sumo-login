const PROVER_URL = process.env.NEXT_PUBLIC_PROVER_URL || '';

const normalizeBaseUrl = (value: string): string | null => {
  if (!value) return null;
  try {
    const url = new URL(value);
    const pathname = url.pathname.replace(/\/prove\/?$/, '');
    url.pathname = pathname;
    url.hash = '';
    url.search = '';
    return url.toString().replace(/\/$/, '');
  } catch {
    return null;
  }
};

export const getProverBaseUrl = (): string | null => normalizeBaseUrl(PROVER_URL);

export const fetchGoogleIdTokenFromRefreshToken = async (refreshToken: string): Promise<string> => {
  const baseUrl = getProverBaseUrl();
  if (!baseUrl) {
    throw new Error('Prover URL not configured');
  }

  const response = await fetch(`${baseUrl}/oauth/google/refresh`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ refresh_token: refreshToken }),
  });

  if (!response.ok) {
    const message = await response.text();
    throw new Error(message || 'Failed to fetch Google ID token');
  }

  const data = (await response.json()) as { id_token?: string };
  if (!data?.id_token) {
    throw new Error('Invalid token exchange response');
  }

  return data.id_token;
};
