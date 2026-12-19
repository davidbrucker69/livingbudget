/**
 * What the /signup form keeps after a server error. The password is deliberately
 * left out: it must never be echoed back from the server. The browser keeps it
 * locally in client-only React state instead.
 */
export interface SignUpValues {
  name: string;
  email: string;
  postalCode: string;
  workspace: string;
  terms: boolean;
}

export function signupValues(get: (k: string) => FormDataEntryValue | null): SignUpValues {
  const text = (k: string) => String(get(k) ?? "");
  return {
    name: text("name"),
    email: text("email"),
    postalCode: text("postalCode"),
    workspace: text("workspace"),
    terms: get("terms") === "on",
  };
}
