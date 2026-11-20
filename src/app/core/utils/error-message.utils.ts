const NETWORK_UNAVAILABLE_MESSAGE =
  'Service temporairement indisponible. Vérifiez votre connexion ou réessayez dans quelques instants.';

const AUTH_ERROR_MESSAGES: Record<string, string> = {
  'invalid login credentials': 'Adresse e-mail ou mot de passe incorrect.',
  'email not confirmed': 'Confirmez votre adresse e-mail avant de vous connecter.',
  'user already registered': 'Un compte existe déjà avec cette adresse e-mail.',
  'password should be at least 6 characters': 'Le mot de passe doit contenir au moins 6 caractères.',
};

function extractRawMessage(error: unknown): string | null {
  if (error instanceof TypeError) {
    return error.message;
  }

  if (error instanceof Error) {
    return error.message;
  }

  if (typeof error === 'object' && error !== null && 'message' in error) {
    const message = (error as { message: unknown }).message;
    if (typeof message === 'string' && message.length > 0) {
      return message;
    }
  }

  return null;
}

function isNetworkErrorMessage(message: string): boolean {
  const normalized = message.trim().toLowerCase();

  return (
    normalized === 'failed to fetch' ||
    normalized === 'load failed' ||
    normalized.includes('networkerror') ||
    normalized.includes('network request failed') ||
    normalized.includes('fetch failed') ||
    normalized.includes('err_connection_refused') ||
    normalized.includes('err_connection_reset')
  );
}

function localizeErrorMessage(message: string): string {
  if (isNetworkErrorMessage(message)) {
    return NETWORK_UNAVAILABLE_MESSAGE;
  }

  const authKey = message.trim().toLowerCase();
  const authMessage = AUTH_ERROR_MESSAGES[authKey];
  if (authMessage) {
    return authMessage;
  }

  return message;
}

export function getErrorMessage(error: unknown, fallback = 'Opération impossible'): string {
  const raw = extractRawMessage(error);
  if (!raw) {
    return fallback;
  }

  return localizeErrorMessage(raw);
}
