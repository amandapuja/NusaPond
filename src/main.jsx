import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
// Gaya global dimuat lebih dulu agar CSS tiap tampilan (.v-<id>-…) bisa menimpanya.
import './styles/tokens.css';
import './styles/base.css';
import './styles/komponen.css';
import './styles/shell.css';
import App from './App.jsx';

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
