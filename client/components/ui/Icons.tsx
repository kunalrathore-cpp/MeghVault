type IconProps = React.SVGProps<SVGSVGElement>;

const baseProps = {
  fill: "none",
  stroke: "currentColor",
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
  strokeWidth: 1.8,
};

export function ShieldIcon(props: IconProps) {
  return <svg viewBox="0 0 24 24" {...baseProps} {...props}><path d="M12 3.5 19 6v5.4c0 4.2-2.9 7.7-7 9.1-4.1-1.4-7-4.9-7-9.1V6l7-2.5Z" /><path d="m9 12 2 2 4-4" /></svg>;
}

export function BoltIcon(props: IconProps) {
  return <svg viewBox="0 0 24 24" {...baseProps} {...props}><path d="m13.3 2.8-8 10.1h6.1l-.7 8.3 8-10.1h-6.1l.7-8.3Z" /></svg>;
}

export function UsersIcon(props: IconProps) {
  return <svg viewBox="0 0 24 24" {...baseProps} {...props}><circle cx="9" cy="8" r="3" /><path d="M3.7 19.2c.4-3 2.1-4.7 5.3-4.7s4.9 1.7 5.3 4.7" /><path d="M16 5.6a3 3 0 0 1 0 5.8M17.1 14.2c2 .5 3.1 2 3.2 4" /></svg>;
}

export function CloudIcon(props: IconProps) {
  return <svg viewBox="0 0 24 24" {...baseProps} {...props}><path d="M7.4 18.5h9.2a4.1 4.1 0 0 0 .6-8.2 5.8 5.8 0 0 0-11.2.9 3.7 3.7 0 0 0 1.4 7.3Z" /></svg>;
}

export function MailIcon(props: IconProps) {
  return <svg viewBox="0 0 24 24" {...baseProps} {...props}><rect x="3.5" y="5.5" width="17" height="13" rx="2" /><path d="m4.8 7 7.2 5.2L19.2 7" /></svg>;
}

export function ArrowRightIcon(props: IconProps) {
  return <svg viewBox="0 0 24 24" {...baseProps} {...props}><path d="M5 12h13M13 6l6 6-6 6" /></svg>;
}

export function UploadIcon(props: IconProps) {
  return <svg viewBox="0 0 24 24" {...baseProps} {...props}><path d="M12 16V4M7 9l5-5 5 5M5 19.5h14" /></svg>;
}

export function LoaderIcon(props: IconProps) {
  return <svg viewBox="0 0 24 24" {...baseProps} {...props}><path d="M12 3a9 9 0 1 0 9 9" /></svg>;
}

export function GoogleIcon(props: IconProps) {
  return <svg viewBox="0 0 24 24" {...props}><path fill="#4285F4" d="M21.35 12.23c0-.71-.06-1.4-.18-2.06H12v3.9h5.24a4.48 4.48 0 0 1-1.94 2.94v2.44h3.14c1.84-1.69 2.91-4.18 2.91-7.22Z" /><path fill="#34A853" d="M12 21.75c2.63 0 4.84-.87 6.45-2.36l-3.14-2.44c-.87.58-1.98.92-3.31.92-2.54 0-4.69-1.72-5.46-4.03H3.3v2.52A9.75 9.75 0 0 0 12 21.75Z" /><path fill="#FBBC05" d="M6.54 13.84a5.86 5.86 0 0 1 0-3.68V7.64H3.3a9.76 9.76 0 0 0 0 8.72l3.24-2.52Z" /><path fill="#EA4335" d="M12 6.13c1.43 0 2.72.49 3.73 1.46l2.8-2.8C16.84 3.24 14.63 2.25 12 2.25a9.75 9.75 0 0 0-8.7 5.39l3.24 2.52C7.31 7.85 9.46 6.13 12 6.13Z" /></svg>;
}

export function GithubIcon(props: IconProps) {
  return <svg viewBox="0 0 24 24" {...props}><path fill="currentColor" d="M12 2.4a9.6 9.6 0 0 0-3.04 18.71c.48.09.66-.21.66-.46v-1.72c-2.68.58-3.25-1.14-3.25-1.14-.44-1.11-1.07-1.4-1.07-1.4-.87-.6.07-.59.07-.59.96.07 1.47.99 1.47.99.86 1.47 2.25 1.05 2.8.81.09-.63.34-1.05.61-1.29-2.14-.24-4.39-1.07-4.39-4.77 0-1.05.38-1.91.99-2.59-.1-.24-.43-1.23.09-2.56 0 0 .8-.26 2.64.99a9.13 9.13 0 0 1 4.8 0c1.84-1.25 2.64-.99 2.64-.99.52 1.33.19 2.32.09 2.56.62.68.99 1.54.99 2.59 0 3.71-2.25 4.53-4.4 4.77.35.3.65.87.65 1.76v2.6c0 .25.18.55.67.46A9.6 9.6 0 0 0 12 2.4Z" /></svg>;
}

