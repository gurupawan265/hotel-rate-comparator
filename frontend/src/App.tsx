import { FormEvent, useRef, useState } from 'react';
import './App.css';

interface HotelResult {
  hotelId: string;
  name: string;
  price: number;
  supplier: 'Supplier A' | 'Supplier B';
}

interface SearchResponse {
  hotel: HotelResult | null;
  message?: string;
}

interface ErrorResponse {
  error?: string;
}

const API_URL = 'http://localhost:4000/api/search-hotels';

function isAbortError(err: unknown): boolean {
  return err instanceof DOMException && err.name === 'AbortError';
}

function App() {
  const [city, setCity] = useState('');
  const [checkIn, setCheckIn] = useState('');
  const [checkOut, setCheckOut] = useState('');
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<HotelResult | null>(null);
  const [emptyMessage, setEmptyMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const abortControllerRef = useRef<AbortController | null>(null);

  const clearState = () => {
    setResult(null);
    setEmptyMessage(null);
    setError(null);
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    clearState();

    const controller = new AbortController();
    abortControllerRef.current = controller;
    setLoading(true);

    try {
      const response = await fetch(API_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ city, checkIn, checkOut }),
        signal: controller.signal,
      });

      if (!response.ok) {
        let message = `Request failed with status ${response.status}.`;
        try {
          const data = (await response.json()) as ErrorResponse;
          if (typeof data.error === 'string' && data.error.trim().length > 0) {
            message = data.error;
          }
        } catch {
          // Keep default status error message
        }
        setError(message);
        return;
      }

      const data = (await response.json()) as SearchResponse;
      if (data.hotel === null) {
        setEmptyMessage(data.message ?? 'No hotels found');
      } else {
        setResult(data.hotel);
      }
    } catch (err: unknown) {
      if (isAbortError(err)) {
        setError('Search cancelled');
      } else {
        setError('Network error. Please make sure the backend is running and try again.');
      }
    } finally {
      abortControllerRef.current = null;
      setLoading(false);
    }
  };

  const handleCancel = () => {
    abortControllerRef.current?.abort();
  };

  return (
    <div className="page">
      <main className="container">
        <header className="header">
          <h1>Hotel Rate Comparator</h1>
          <p className="subtitle">Compare rates across two suppliers in parallel</p>
        </header>

        <form className="form" onSubmit={(e) => void handleSubmit(e)}>
          <label className="field">
            <span>City</span>
            <input
              type="text"
              value={city}
              onChange={(e) => setCity(e.target.value)}
              placeholder="e.g. Delhi"
              required
            />
          </label>

          <div className="date-row">
            <label className="field">
              <span>Check-in Date</span>
              <input
                type="date"
                value={checkIn}
                onChange={(e) => setCheckIn(e.target.value)}
                required
              />
            </label>

            <label className="field">
              <span>Check-out Date</span>
              <input
                type="date"
                value={checkOut}
                onChange={(e) => setCheckOut(e.target.value)}
                required
              />
            </label>
          </div>

          <div className="actions">
            <button type="submit" disabled={loading}>
              {loading ? 'Searching...' : 'Search'}
            </button>
            {loading && (
              <button type="button" className="cancel-btn" onClick={handleCancel}>
                Cancel
              </button>
            )}
          </div>
        </form>

        {loading && (
          <p className="status loading" role="status">
            <span className="spinner" aria-hidden="true" />
            <span>Searching suppliers for the best rate...</span>
          </p>
        )}

        {!loading && result && (
          <section className="status result" aria-live="polite">
            <div className="result-header">
              <h2 className="result-name">{result.name}</h2>
              <span className="supplier-badge">{result.supplier}</span>
            </div>
            <p className="result-price">
              <span className="price-amount">${result.price}</span>
            </p>
          </section>
        )}

        {!loading && emptyMessage && (
          <p className="status empty" role="status">
            {emptyMessage}
          </p>
        )}

        {!loading && error && (
          <p className="status error" role="alert">
            {error}
          </p>
        )}
      </main>
    </div>
  );
}

export default App;
