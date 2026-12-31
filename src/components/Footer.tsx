import { Link } from 'react-router-dom';
import { BrandLink } from './Logo';

export function Footer() {
  return (
    <footer className="mt-24 border-t border-line bg-paper">
      <div className="mx-auto flex max-w-7xl flex-col items-center gap-6 px-5 py-14 text-center md:px-8">
        <BrandLink stacked />
        <p className="max-w-md text-sm leading-relaxed text-muted">Second-hand books, laptops, cycles and hostel gear, traded only between students of the same campus.</p>
        <div className="flex flex-wrap justify-center gap-7 text-sm font-medium text-muted">
          <Link to="/browse" className="hover:text-forest">Shop</Link>
          <Link to="/sell" className="hover:text-forest">Sell</Link>
          <Link to="/profile" className="hover:text-forest">Account</Link>
        </div>
        <p className="text-xs text-muted">© {new Date().getFullYear()} CampusMart.</p>
      </div>
    </footer>
  );
}
