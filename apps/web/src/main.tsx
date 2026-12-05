import React from 'react';
import ReactDOM from 'react-dom/client';
import { QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter } from 'react-router-dom';
import App from './App';
import './index.css';

import { queryClient } from './lib/query-client';
import '@fontsource-variable/atkinson-hyperlegible-next';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <App />
      </BrowserRouter>
    </QueryClientProvider>
  </React.StrictMode>
);

// The service worker is registered by vite-plugin-pwa (registerType: 'autoUpdate')
// in production builds. There is no service worker in `npm run dev`.
