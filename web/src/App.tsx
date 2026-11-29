import { useState } from 'react';
import { api, type Rider } from './api';
import { OrderLookup } from './components/OrderLookup';
import { PurchaseForm } from './components/PurchaseForm';
import { SaleStatusCard } from './components/SaleStatusCard';
import { VerifyPanel } from './components/VerifyPanel';
import { useSaleStatus } from './hooks/useSaleStatus';
import type { OutcomeCode } from './messages';

const RIDER_KEY = 'flash-sale.rider';
const BOOKED: OutcomeCode[] = ['SECURED', 'ALREADY_PURCHASED'];

function loadRider(): Rider | null {
  try {
    return JSON.parse(sessionStorage.getItem(RIDER_KEY) ?? 'null') as Rider | null;
  } catch {
    return null;
  }
}

export function App() {
  const { sale, error, now } = useSaleStatus();
  const [rider, setRider] = useState<Rider | null>(loadRider);
  const [booked, setBooked] = useState(false);

  function saveRider(next: Rider | null) {
    if (next) sessionStorage.setItem(RIDER_KEY, JSON.stringify(next));
    else sessionStorage.removeItem(RIDER_KEY);
    setRider(next);
    setBooked(false);
  }

  function handleOutcome(code: OutcomeCode) {
    if (code === 'VERIFICATION_REQUIRED') saveRider(null);
    setBooked(BOOKED.includes(code));
  }

  return (
    <main className="page">
      <header className="product">
        <h1 className="product__name">Royal Enfield Shotgun 650 Limited Edition</h1>
        <p className="product__blurb">
          A numbered run of limited-edition Shotgun 650s. One per rider, while they last.
        </p>
      </header>

      {sale ? (
        <SaleStatusCard sale={sale} now={now} />
      ) : (
        <p className="notice">{error ? "Can't reach the store. Retrying…" : 'Loading the sale…'}</p>
      )}

      {rider ? (
        <p className="rider">
          Verified as <strong>{rider.email}</strong>, {rider.maskedPhone}.{' '}
          <button type="button" className="link" onClick={() => saveRider(null)}>
            Not you?
          </button>
        </p>
      ) : (
        <VerifyPanel api={api} onVerified={saveRider} />
      )}

      <PurchaseForm
        saleStatus={sale?.status}
        verified={rider !== null}
        onPurchase={() => api.purchase(rider!.pass)}
        onOutcome={handleOutcome}
      />

      {rider && booked && <OrderLookup lookup={() => api.getMyPurchase(rider.pass)} />}

      <footer className="disclaimer">
        Demo project. Not affiliated with Royal Enfield. Codes are shown on screen; no SMS or email
        is sent.
      </footer>
    </main>
  );
}
