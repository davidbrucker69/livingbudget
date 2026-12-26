/** Posts to /signout, which keeps working on pages left open across a deploy. */
export function SignOutButton() {
  return (
    <form className="signout" action="/signout" method="post">
      <button className="plain" type="submit">
        Sign out
      </button>
    </form>
  );
}
