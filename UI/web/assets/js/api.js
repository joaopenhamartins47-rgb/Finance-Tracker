const sessionKey = "finance-tracker.token";

export function getToken() {
  return sessionStorage.getItem(sessionKey);
}

export function setToken(token) {
  if (token) {
    sessionStorage.setItem(sessionKey, token);
  } else {
    sessionStorage.removeItem(sessionKey);
  }
}

function errorMessage(detail, status) {
  let message = "Não foi possível concluir a operação. Tente novamente.";
  if (typeof detail === "string" && status < 500) {
    message = detail;
  } else if (Array.isArray(detail)) {
    const fields = detail.map(item => item.loc?.at(-1)).filter(Boolean);
    message = "Confira os campos informados" + (fields.length ? " (" + fields.join(", ") + ")." : ".");
  }
  return message;
}

export async function request(path, {method = "GET", body, signal} = {}) {
  const headers = new Headers({Accept: "application/json"});
  const token = getToken();
  const authenticated = Boolean(token) && !path.startsWith("/auth/");
  if (authenticated) headers.set("Authorization", "Bearer " + token);
  if (body !== undefined && !(body instanceof FormData) && !(body instanceof URLSearchParams)) {
    headers.set("Content-Type", "application/json");
    body = JSON.stringify(body);
  }
  let response;
  try {
    response = await fetch(path, {method, headers, body, signal, cache: "no-store"});
  } catch (error) {
    if (error.name === "AbortError") throw error;
    throw new Error("Falha na conexão. Confira sua rede e tente novamente.");
  }
  const isJson = response.headers.get("content-type")?.includes("application/json");
  const data = isJson && response.status !== 204 ? await response.json() : null;
  if (!response.ok) {
    if (response.status === 401 && authenticated && getToken() === token &&
        (path !== "/users/me/password" || data?.detail === "Could not validate user")) {
      setToken(null);
      window.dispatchEvent(new Event("finance-session-expired"));
      throw new Error("Sua sessão expirou. Entre novamente.");
    }
    throw new Error(errorMessage(data?.detail, response.status));
  }
  return data;
}
