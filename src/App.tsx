import { HashRouter, Routes, Route, Navigate, Outlet, useParams } from 'react-router-dom';
import { StoreProvider, useStore } from './lib/store';
import { Messages } from './pages/Messages';
import { ChatProvider } from './lib/chat';
import { Nav } from './components/Nav';
import { Footer } from './components/Footer';
import { Login } from './pages/Login';
import { Landing } from './pages/Landing';
import { Browse } from './pages/Browse';
import { ItemPage } from './pages/ItemPage';
import { Sell } from './pages/Sell';
import { Profile } from './pages/Profile';
import { Pay } from './pages/Pay';
import { Receipt } from './pages/Receipt';

// "/" shows the public landing page to visitors and sends signed-in students straight to Browse.
function Index() {
  const { user, booting } = useStore();
  if (booting) return <div className="grid min-h-screen place-items-center text-sm text-muted">Loading CampusMart…</div>;
  return user ? <Navigate to="/browse" replace /> : <Landing />;
}

function Shell() {
  const { user, booting } = useStore();
  if (booting) return <div className="grid min-h-screen place-items-center text-sm text-muted">Loading CampusMart…</div>;
  if (!user) return <Navigate to="/login" replace />;
  return (
    <ChatProvider key={user.id}><div className="flex min-h-screen flex-col">
      <Nav />
      <main className="flex-1">
        <Outlet />
      </main>
      <Footer />
    </div></ChatProvider>
  );
}

function PayRoute() {
  const { id } = useParams();
  return <Pay key={id} />;
}

function ReceiptRoute() {
  const { txnId } = useParams();
  return <Receipt key={txnId} />;
}

// HashRouter keeps routes like #/browse working on refresh and on any static host.
export default function App() {
  return (
    <StoreProvider>
      <HashRouter>
        <Routes>
          <Route path="/" element={<Index />} />
          <Route path="/login" element={<Login />} />
          <Route element={<Shell />}>
            <Route path="/messages" element={<Messages />} />
            <Route path="/messages/:id" element={<Messages />} />
            <Route path="/browse" element={<Browse />} />
            <Route path="/item/:id" element={<ItemPage />} />
            <Route path="/sell" element={<Sell />} />
            <Route path="/sell/:id" element={<Sell />} />
            <Route path="/reservations" element={<Navigate to="/messages" replace />} />
            <Route path="/checkout" element={<Navigate to="/messages" replace />} />
            <Route path="/checkout/pay" element={<Navigate to="/messages" replace />} />
            <Route path="/payment/:id" element={<PayRoute />} />
            <Route path="/receipt/:txnId" element={<ReceiptRoute />} />
            <Route path="/profile" element={<Profile />} />
            <Route path="/orders" element={<Navigate to="/profile?tab=orders" replace />} />
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </HashRouter>
    </StoreProvider>
  );
}
