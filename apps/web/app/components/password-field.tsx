"use client";

import { useState, type InputHTMLAttributes } from "react";

/** A password box with a "Show password" checkbox. The checkbox has no name, so it is never sent. */
export function PasswordField({ label, ...input }: { label: string } & Omit<InputHTMLAttributes<HTMLInputElement>, "type">) {
  const [show, setShow] = useState(false);
  return (
    <>
      <label>
        {label}
        <input {...input} type={show ? "text" : "password"} autoCapitalize="none" spellCheck={false} />
      </label>
      <label className="auth-terms">
        <input type="checkbox" checked={show} onChange={(e) => setShow(e.target.checked)} /> <span>Show password</span>
      </label>
    </>
  );
}
