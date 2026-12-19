import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { signupValues } from "./signup-values";

function form(entries: Record<string, string>) {
  const f = new FormData();
  for (const [k, v] of Object.entries(entries)) f.set(k, v);
  return f;
}

describe("/signup error state", () => {
  it("keeps the non-password fields the visitor typed", () => {
    const f = form({
      name: "Pat",
      email: "pat@example.com",
      password: "a very secret password",
      postalCode: "66062",
      workspace: "Our household",
      terms: "on",
    });
    expect(signupValues((k) => f.get(k))).toEqual({
      name: "Pat",
      email: "pat@example.com",
      postalCode: "66062",
      workspace: "Our household",
      terms: true,
    });
  });

  it("never returns the password", () => {
    const f = form({ email: "pat@example.com", password: "a very secret password" });
    const values = signupValues((k) => f.get(k));
    expect(Object.keys(values)).not.toContain("password");
    expect(JSON.stringify(values)).not.toContain("secret");
  });

  it("the server action and form never put the password back into the returned state", () => {
    const actions = readFileSync(new URL("../app/actions.ts", import.meta.url), "utf8");
    expect(actions).not.toMatch(/password:\s*text\(/);
    expect(actions).not.toMatch(/values\.password|v\?\.password/);
    const src = readFileSync(new URL("../app/signup/signup-form.tsx", import.meta.url), "utf8");
    expect(src).toContain('const [password, setPassword] = useState("")');
    expect(src).toContain("value={password}");
    expect(src).not.toContain("password ??");
  });
});
