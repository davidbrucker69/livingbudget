"use client";

export interface PlaidHandler {
  open(): void;
  destroy(): void;
}

declare global {
  interface Window {
    Plaid?: {
      create(o: { token: string; receivedRedirectUri?: string; onSuccess(publicToken: string): void; onExit(err: unknown): void }): PlaidHandler;
    };
  }
}

export function loadLink(): Promise<void> {
  if (window.Plaid) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = "https://cdn.plaid.com/link/v2/stable/link-initialize.js";
    s.onload = () => resolve();
    s.onerror = () => {
      s.remove();
      reject(new Error("load"));
    };
    document.head.appendChild(s);
  });
}
