import { CONFIG } from './config.js';

export class ApiError extends Error {
  constructor(status, message, { title = null, fieldErrors = null, traceId = null, retryAfter = null } = {}) {
    super(message);
    this.status = status;
    this.title = title;
    this.fieldErrors = fieldErrors;
    this.traceId = traceId;
    this.retryAfter = retryAfter;
  }
}

export async function apiFetch(endpoint, options = {}) {
  const url = `${CONFIG.API_BASE_URL}${endpoint}`;
  const token = localStorage.getItem(CONFIG.TOKEN_KEY);

  const fetchOptions = { ...options };
  const headers = {
    'Accept': 'application/json',
    ...(fetchOptions.headers || {})
  };

  if (CONFIG.API_BASE_URL.includes('ngrok')) {
    headers['ngrok-skip-browser-warning'] = 'true';
  }

  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  if (fetchOptions.body && !(fetchOptions.body instanceof FormData)) {
    headers['Content-Type'] = 'application/json';
    if (typeof fetchOptions.body !== 'string') {
      fetchOptions.body = JSON.stringify(fetchOptions.body);
    }
  }

  let response;
  try {
    response = await fetch(url, { ...fetchOptions, headers });
  } catch {
    throw new ApiError(
      0,
      'No se pudo confirmar la conexión con el servidor. Verifica tu historial de ventas antes de volver a intentar.'
    );
  }

  if (response.status === 204) {
    return null;
  }

  const contentType = response.headers.get('content-type') || '';
  const isJson = contentType.includes('application/json') || contentType.includes('application/problem+json');
  const data = isJson ? await response.json().catch(() => null) : null;

  if (!response.ok) {
    const retryAfterHeader = response.headers.get('Retry-After');
    const retryAfter = retryAfterHeader ? (parseInt(retryAfterHeader, 10) || 10) : null;
    const apiError = parseProblemDetails(response.status, data, retryAfter);

    if (apiError.traceId) {
      console.error(`[API HTTP ${response.status}] traceId: ${apiError.traceId}`);
    }

    if (
      response.status === 401 ||
      (response.status === 423 && typeof apiError.message === 'string' && apiError.message.toLowerCase().includes('token'))
    ) {
      localStorage.removeItem(CONFIG.TOKEN_KEY);
      if (CONFIG.USER_KEY) localStorage.removeItem(CONFIG.USER_KEY);
      window.dispatchEvent(new CustomEvent('auth:unauthorized', { detail: { message: apiError.message } }));
    }

    throw apiError;
  }

  return data;
}

function parseProblemDetails(status, problem, retryAfter = null) {
  let fieldErrors = null;
  let message = '';
  const title = typeof problem?.title === 'string' && problem.title.trim() ? problem.title.trim() : null;
  const traceId = typeof problem?.traceId === 'string' && problem.traceId.trim() ? problem.traceId.trim() : null;

  if (problem && typeof problem === 'object') {
    if (problem.errors && typeof problem.errors === 'object') {
      fieldErrors = problem.errors;
    }
    if (typeof problem.detail === 'string' && problem.detail.trim()) {
      message = problem.detail.trim();
    } else if (fieldErrors) {
      message = Object.entries(fieldErrors)
        .map(([field, msgs]) => `${field}: ${Array.isArray(msgs) ? msgs.join(', ') : msgs}`)
        .join(' | ');
    } else if (title) {
      message = title;
    }
  }

  const fallbacks = {
    400: 'Revisa los datos de la compra e inténtalo nuevamente.',
    401: 'Tu sesión expiró o no es válida. Inicia sesión nuevamente.',
    403: 'No tienes permisos suficientes para realizar esta acción.',
    404: 'El cliente, producto, venta o paquetería solicitada no existe.',
    409: 'La información cambió mientras se procesaba la compra. Actualizamos los datos; revisa el carrito antes de intentarlo de nuevo.',
    423: 'La cuenta se encuentra bloqueada. Contacta a un administrador.',
    429: 'Se realizaron demasiadas solicitudes. Espera un momento antes de volver a intentarlo.',
    500: 'Ocurrió un error inesperado. Tu carrito se conservó; inténtalo nuevamente más tarde.',
    503: 'El servicio no está disponible temporalmente. Tu carrito se conservó; inténtalo más tarde.'
  };

  if (!message || status === 500 || status === 503) {
    message = fallbacks[status] || `Error inesperado al procesar la solicitud (HTTP ${status}).`;
  }

  return new ApiError(status, message, { title, fieldErrors, traceId, retryAfter });
}