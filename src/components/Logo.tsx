import { Link } from 'react-router-dom';

// Brand mark (icon) and wordmark, both taken from the supplied branding file.
export function LogoIcon({ className = 'h-10 w-auto' }: { className?: string }) {
  return <img src="/brand/logo-icon.png" alt="" aria-hidden className={className} />;
}

export function LogoWordmark({ light = false, className = 'h-8 w-auto' }: { light?: boolean; className?: string }) {
  return <img src={light ? '/brand/logo-wordmark-light.png' : '/brand/logo-wordmark.png'} alt="CampusMart" className={className} />;
}

export function BrandLink({ light = false, stacked = false }: { light?: boolean; stacked?: boolean }) {
  return (
    <Link to="/" className={`flex items-center ${stacked ? 'flex-col gap-1' : 'gap-2'}`}>
      <LogoIcon className={stacked ? 'h-16 w-auto' : 'h-9 w-auto'} />
      <LogoWordmark light={light} className={stacked ? 'h-9 w-auto' : 'h-7 w-auto'} />
    </Link>
  );
}
