import { BrowserRouter, Link, Route, Routes } from 'react-router-dom';
import Home from './__HOME__';

export default function AppRouter() {
  return (
    <BrowserRouter>
      <nav aria-label="Pages"><Link to="/">Home</Link><Link to="/guide/routing">Routing guide</Link></nav>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/guide/routing" element={<main><h1>Routing guide</h1><p>Refresh this nested URL or use the browser Back button.</p></main>} />
        <Route path="*" element={<main><h1>Page not found</h1><Link to="/">Return home</Link></main>} />
      </Routes>
    </BrowserRouter>
  );
}
