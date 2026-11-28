/**
 * Clínica Tamiz
 * Copyright (c) 2026 Lorenzo Ramirez Reyes. Todos los derechos reservados.
 * https://lrzrmzr.github.io/portafolio/
 */
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import { App } from './app/App';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
