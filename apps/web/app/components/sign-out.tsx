/** Posts to /signout, which keeps working on pages left open across a deploy. */
export function SignOutButton({ className = "plain" }: { className?: string }) {
  return (
    <form action="/signout" method="post">
      <button className={className} type="submit">
        Sign out
      </button>
    </form>
  );
}
