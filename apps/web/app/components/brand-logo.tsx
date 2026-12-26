// The Living Budget logo (teal L with two houses, plus the wordmark drawn as paths).
// Header: the single-line lockup, at least 32px tall on desktop. Business pages have a deep teal
// header, so the on-dark version is swapped in by CSS (see .lb-logo rules in landing.css).

export function HeaderLogo() {
  return (
    <>
      <img src="/brand/logo-horizontal.svg" alt="Living Budget" className="lb-logo lb-logo-light" width={156} height={40} />
      <img src="/brand/logo-horizontal-on-dark.svg" alt="Living Budget" className="lb-logo lb-logo-dark" width={156} height={40} />
    </>
  );
}

export function FooterLogo() {
  return <img src="/brand/mark.svg" alt="" className="lb-footer-logo" width={37} height={40} />;
}
