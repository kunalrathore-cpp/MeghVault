import { Link, type LinkProps } from "react-router-dom";
export function NavigationLink({
  href,
  ...props
}: Omit<LinkProps, "to"> & { href: string }) {
  return <Link to={href} {...props} />;
}
